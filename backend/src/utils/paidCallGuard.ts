/**
 * The one gate in front of every paid external call.
 *
 * The full ordered chain a paid call passes is:
 *
 *   plan check → feature entitlement → quota → rate limit
 *     → user cost cap → global cost protection → provider call → record cost
 *
 * Plan, entitlement and quota are route middleware (`requireFeature`,
 * `requireAiCostCap`, `chatRateLimit`) because they need the request to answer
 * properly — a 403 naming the required plan, a 429 with a reset time. This module
 * is everything after them, and it lives at the provider boundary rather than on
 * the route on purpose: a route gate protects the routes somebody remembered to
 * gate.
 *
 * The rate limit is here rather than on the routes for a second reason. Per-feature
 * quotas cannot see each other, so a user with three untouched allowances can fire
 * all three at once; `consumePaidAiRate` is the cross-feature ceiling and only
 * works if it sits where every feature passes. See utils/paidAiRateLimiter.ts.
 *
 * `installAiBilling` already wraps every model SDK method in the codebase so it
 * can bill the call; the same wrapper now asks this module first. That is what
 * makes the rule un-bypassable in the only sense that matters: a new call site
 * added next year is gated the day it is written, by the same wrapper that bills
 * it, without anyone remembering either. `fetch`-based paid calls — Google
 * Vision, the image endpoints — call `guardRawCall` by hand,
 * and tests/utils/rawProviderCalls.test.ts reads the source to enumerate them so
 * that "by hand" cannot quietly mean "not at all".
 *
 * Everything here fails closed. A plan that cannot be read, a ledger that cannot
 * be summed, a context that says a signed-out caller: all refuse. The reasoning
 * is the same as in the entitlement middleware — an unverifiable limit is most
 * expensive in exactly the moment it becomes unverifiable.
 */

import {
  GLOBAL_AI_DAILY_LIMIT_EUR,
  GLOBAL_AI_MONTHLY_LIMIT_EUR,
  PAID_AI_PLANS,
  PAID_CALL_LIMITS,
  PREMIUM_AI_CAP_EUR,
  PREMIUM_AI_EMERGENCY_CEILING_EUR,
} from '../config/costGuard.js';
import { getAiUsageContext, setAiUsagePlan } from './aiUsageContext.js';
import { readSpend, reserveSpend, type SpendReservation } from './aiSpendLedger.js';
import { noteAiBudget } from './limitNotices.js';
import { consumePaidAiRate } from './paidAiRateLimiter.js';
import { getUserPlan, type PlanId } from './userTier.js';
import { logger } from './logger.js';

export type PaidCallBlockReason =
  /** Free and Standard cost us nothing, by business rule. */
  | 'plan_not_entitled'
  /** Signed-out caller on an HTTP path. */
  | 'no_attribution'
  /** The user's monthly AI budget is spent. */
  | 'user_cap_reached'
  /** Past the per-user circuit breaker, which the cap should have prevented. */
  | 'user_emergency_ceiling'
  /** Company-wide day or month limit reached. */
  | 'global_limit_reached'
  /** Too many paid calls in a minute, an hour or a day, across all features. */
  | 'rate_limited'
  /** Plan or ledger could not be read, so nothing could be verified. */
  | 'unverifiable'
  /** The call would take the action past its tokens (ACTION_TOKEN_LIMITS). */
  | 'action_token_limit';

/**
 * Thrown instead of making the call. Carries an HTTP status so a route that
 * lets it escape answers something sensible rather than a bare 500.
 */
export class PaidCallBlockedError extends Error {
  readonly reason: PaidCallBlockReason;
  readonly httpStatus: number;
  readonly featureKey?: string;
  /** Read by middlewares/errorMiddleware.ts, for the cases that reach it. */
  readonly statusCode: number;
  readonly code: string;
  readonly upgradeRequired?: boolean;
  /** Seconds until the caller may retry, when the reason has a known window. */
  readonly retryAfterSeconds?: number;

  constructor(
    reason: PaidCallBlockReason,
    message: string,
    featureKey?: string,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'PaidCallBlockedError';
    this.reason = reason;
    this.featureKey = featureKey;
    this.retryAfterSeconds = retryAfterSeconds;
    this.httpStatus = HTTP_STATUS[reason];
    this.statusCode = this.httpStatus;
    this.code = reason.toUpperCase();
    // The app's paywall keys off this flag, and a plan refusal is the one reason
    // here that an upgrade actually fixes.
    if (reason === 'plan_not_entitled') this.upgradeRequired = true;
  }
}

const HTTP_STATUS: Record<PaidCallBlockReason, number> = {
  plan_not_entitled: 403,
  no_attribution: 401,
  user_cap_reached: 429,
  user_emergency_ceiling: 429,
  rate_limited: 429,
  // 503, not 429: nothing about this caller is over a limit. The service is
  // protecting itself and the request is retryable later.
  global_limit_reached: 503,
  unverifiable: 503,
  // The request is too big, not the caller over a limit.
  action_token_limit: 413,
};

const PAID_PLAN_SET: ReadonlySet<string> = new Set(PAID_AI_PLANS);

/**
 * Refuse unless the current caller may spend money right now.
 *
 * Called from the billing wrappers, so it runs on every SDK model call without a
 * call site knowing it exists. `model` and `featureKey` are for the log line
 * only; the decision does not depend on them.
 *
 * For a user's call it also reserves `reserveEur` — the most the call can cost —
 * against PREMIUM_AI_EMERGENCY_CEILING_EUR, and returns the reservation. The
 * caller must settle it (the billing helpers take it), or the amount stays
 * counted. Scripts and jobs without a user get undefined: there is no month to
 * reserve against.
 */
export async function assertPaidCallAllowed(details?: {
  model?: string;
  featureKey?: string;
  /**
   * Skip the rate windows and the reservation, for a caller only asking whether
   * it would be allowed.
   *
   * The windows count as they check, so asking twice about one call — once to
   * decide, once when making it — would spend two slots for one provider request.
   */
  countRate?: boolean;
  /** The most this call can cost, in EUR. */
  reserveEur?: number;
}): Promise<SpendReservation | undefined> {
  const countRate = details?.countRate ?? true;
  const ctx = getAiUsageContext();
  const featureKey = details?.featureKey ?? ctx?.featureKey;

  // No context at all is a CLI script or an operator run — recipe ingestion,
  // image matching, the reliability checks. Those are not customer traffic and
  // there is no plan they belong to. They are loud in the log so an accidental
  // ungated path is visible rather than silent.
  if (!ctx) {
    logger.debug({ model: details?.model, featureKey }, 'Paid call with no usage context (script or test)');
    return undefined;
  }

  const origin = ctx.origin ?? 'script';

  if (!ctx.userId) {
    if (origin === 'request') {
      // A guest reaching a model is the leak this whole exercise is about: no
      // plan to check, no row to bill, no cap that can ever be reached.
      throw blocked('no_attribution', 'Please sign in to use this feature.', featureKey);
    }
    // A job or script without a user cannot be charged to anyone, but it is our
    // own code on our own schedule, not somebody gaming a free tier.
    logger.warn({ model: details?.model, featureKey, origin }, 'Paid call with no user to bill');
    return undefined;
  }

  const plan = await resolvePlan(ctx.userId, ctx.planId, featureKey);

  // The welcome allowance lifts the plan check for its one request; the rate
  // windows, the ledger and every limit below still hold.
  if (!PAID_PLAN_SET.has(plan) && !ctx.welcomeAllowance) {
    // Reached only when a caller was supposed to have taken a deterministic path
    // and did not, so it is a bug report as well as a refusal.
    logger.warn(
      { userId: ctx.userId, plan, model: details?.model, featureKey },
      'Non-paying plan reached a paid provider — a deterministic path was missed',
    );
    throw blocked(
      'plan_not_entitled',
      'This feature is part of Premium.',
      featureKey,
    );
  }

  // Rate limit before the ledger read, so a hammering client is turned away by the
  // cheapest check that can turn it away rather than after two Postgres round
  // trips. The windows are per user and span every paid feature.
  if (countRate) {
    const rate = await consumePaidAiRate(ctx.userId);
    if (!rate.allowed) {
      throw blocked(
        'rate_limited',
        'Holo is working through your last few requests. Please try again shortly.',
        featureKey,
        rate.retryAfterSeconds,
      );
    }
  }

  const spend = await readSpend(ctx.userId);
  if (!spend) {
    throw blocked(
      'unverifiable',
      'Could not check your usage right now. Please try again in a moment.',
      featureKey,
    );
  }

  if (spend.globalDayEur >= GLOBAL_AI_DAILY_LIMIT_EUR) {
    throw blocked('global_limit_reached', 'Holo is briefly at capacity. Please try again later.', featureKey);
  }
  if (spend.globalMonthEur >= GLOBAL_AI_MONTHLY_LIMIT_EUR) {
    throw blocked('global_limit_reached', 'Holo is briefly at capacity. Please try again later.', featureKey);
  }

  if (spend.userMonthEur > PREMIUM_AI_EMERGENCY_CEILING_EUR) {
    // Reservations stop at the ceiling, so a total above it means a call cost more
    // than its reserved worst case: a bound is wrong and wants finding.
    logger.error(
      { userId: ctx.userId, spentEur: spend.userMonthEur, featureKey },
      'Per-user AI spend is above the hard limit — a call cost more than it reserved',
    );
    throw blocked('user_emergency_ceiling', AI_BUDGET_MESSAGE, featureKey);
  }

  if (spend.userMonthEur >= PREMIUM_AI_CAP_EUR) {
    throw blocked('user_cap_reached', AI_BUDGET_MESSAGE, featureKey);
  }

  noteAiBudget(spend.userMonthEur);
  if (!countRate) return undefined;

  const requested = Number(details?.reserveEur);
  const amount = Number.isFinite(requested) && requested > 0 ? requested : PAID_CALL_LIMITS.defaultReservationEur;
  const verdict = await reserveSpend(ctx.userId, amount, PREMIUM_AI_EMERGENCY_CEILING_EUR);
  if (!verdict) {
    throw blocked(
      'unverifiable',
      'Could not check your usage right now. Please try again in a moment.',
      featureKey,
    );
  }
  if (!verdict.allowed) {
    throw blocked('user_cap_reached', AI_BUDGET_MESSAGE, featureKey);
  }
  return verdict.reservation;
}

/**
 * Whether an error is this module refusing, rather than a provider failing.
 *
 * The distinction matters to every retry and every fallback chain in the codebase.
 * A provider that timed out might succeed on a second attempt or at a second
 * vendor; a refusal from here will not, and retrying it either spends money the
 * guard just declined or burns rate-limit slots on a verdict that cannot change.
 * Every such loop must re-throw when this returns true.
 *
 * Matched on `name` rather than with `instanceof`, so it still holds for an error
 * that has crossed a module boundary a bundler duplicated.
 */
export function isPaidCallBlocked(error: unknown): boolean {
  return (error as any)?.name === 'PaidCallBlockedError';
}

/**
 * Whether the AI could not answer: a limit refused the call, the AI service
 * failed, or the context was over its size. A plan or sign-in refusal is not
 * one of these; it keeps its own answer. Matched on `name`, so this module
 * needs neither error class.
 */
export function aiCouldNotAnswer(error: unknown): boolean {
  const name = (error as any)?.name;
  if (name === 'PaidCallBlockedError') {
    const reason = (error as PaidCallBlockedError).reason;
    return reason !== 'plan_not_entitled' && reason !== 'no_attribution';
  }
  return name === 'AiCallError' || name === 'ContextTooLargeError';
}

/** Refused for its size against the action's tokens (utils/actionTokenBudget.ts), not for money. */
export function isActionTokenLimit(error: unknown): boolean {
  return isPaidCallBlocked(error) && (error as PaidCallBlockedError).reason === 'action_token_limit';
}

/**
 * The same gate for a paid call made with `fetch` rather than an SDK.
 *
 * Pairs with `billRawCall`: guard before, bill after. Google Vision and the
 * image endpoints are the callers.
 */
export async function guardRawCall(details: {
  model: string;
  featureKey?: string;
  reserveEur?: number;
}): Promise<SpendReservation | undefined> {
  return assertPaidCallAllowed(details);
}

/**
 * Whether the current caller may spend, without throwing and without consuming.
 *
 * For services that have a deterministic answer ready and want to use it rather
 * than surface a refusal — the recipe library falling back to untranslated
 * titles, for instance. Spends no rate-limit slot, so the real call that follows a
 * `true` is charged once and not twice.
 */
export async function canMakePaidCall(featureKey?: string): Promise<boolean> {
  try {
    await assertPaidCallAllowed({ featureKey, countRate: false });
    return true;
  } catch (err) {
    if (err instanceof PaidCallBlockedError) return false;
    // Anything else is a bug in the guard, not a verdict. Fail closed.
    logger.error({ err }, 'Paid-call guard threw unexpectedly');
    return false;
  }
}

/**
 * The plan, from the request context when it is already there.
 *
 * A lookup that throws refuses rather than defaulting. `getUserPlan` swallows
 * its own errors and returns 'free', which is the safe default for a feature
 * gate and the wrong one here: it would turn a Supabase blip into a 403 for
 * every paying user mid-request. So the read is repeated explicitly and a
 * genuine failure becomes 'unverifiable' — retryable — rather than 'not
 * entitled', which the app would show as a paywall.
 */
async function resolvePlan(
  userId: string,
  cached: PlanId | undefined,
  featureKey: string | undefined,
): Promise<PlanId> {
  if (cached) return cached;

  try {
    const plan = await getUserPlan(userId);
    setAiUsagePlan(plan);
    return plan;
  } catch (err: any) {
    logger.error({ err: err?.message, userId }, 'Could not read the plan for a paid call');
    throw blocked(
      'unverifiable',
      'Could not verify your plan right now. Please try again in a moment.',
      featureKey,
    );
  }
}

/**
 * The copy shown when a Premium user's AI budget is spent.
 *
 * Deliberately not a paywall and not an error: every deterministic feature is
 * still there, which is most of the app. Kept identical to the entitlement
 * middleware's wording so the same month reads the same way whichever gate
 * happened to catch it.
 */
const AI_BUDGET_MESSAGE =
  'Your Premium AI limit refreshes soon. Until then, Holo can still help with your saved food, recipes and shopping list.';

function blocked(
  reason: PaidCallBlockReason,
  message: string,
  featureKey?: string,
  retryAfterSeconds?: number,
): PaidCallBlockedError {
  return new PaidCallBlockedError(reason, message, featureKey, retryAfterSeconds);
}

export const __testables = { PAID_PLAN_SET, AI_BUDGET_MESSAGE };
