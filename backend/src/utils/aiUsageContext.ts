/**
 * Who to bill for an AI call.
 *
 * The problem this solves: of the ~109 places the backend calls a paid model,
 * roughly two thirds sit in helpers that never received a user id. Recipe
 * generation, vision, categorisation and expiry prediction all take a
 * `userTier` and nothing else — enough to pick a model, useless for billing.
 * Threading a user id down through all of them would mean changing every
 * signature on every path between the route and the model, in services that
 * have no other reason to change.
 *
 * So the user travels out of band. One middleware opens an AsyncLocalStorage
 * store per request, auth drops the id into it once it knows it, and the
 * billing wrappers read it at the moment a call returns. Call sites are
 * untouched and, more to the point, a call site added next year is billed
 * without anyone remembering to bill it.
 *
 * AsyncLocalStorage is `node:async_hooks` from the standard library — no new
 * dependency — and it follows promises and callbacks across awaits, which is
 * exactly the shape of the problem.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Where the work came from, which decides what an absent user id means.
 *
 * 'request' with no user is a signed-out caller, and a signed-out caller must
 * never reach a paid provider — there is no plan to check and no row to bill.
 * 'job' and 'script' with no user are our own background and operator runs,
 * which are not customer traffic and are not gated by a customer's plan.
 * Without this distinction the guard cannot tell a guest from a cron job, and
 * would have to either let guests through or break ingestion.
 */
export type AiUsageOrigin = 'request' | 'job' | 'script';

export interface AiUsageContext {
  /** Absent for guests, who have no row to bill and no cap to reach. */
  userId?: string;
  /**
   * Which entitlement the spend belongs to. Best-effort: it makes the ledger
   * readable per feature, and nothing depends on it being exact.
   */
  featureKey: string;
  /** Request id, so a spend line can be traced back to a log line. */
  requestId?: string;
  /** Defaults to 'script' when unset — see AiUsageOrigin. */
  origin?: AiUsageOrigin;
  /**
   * The caller's plan, cached after the first lookup.
   *
   * The paid-call guard runs at every provider boundary and a request can cross
   * several. Without this it would read `user_settings` once per model call on a
   * path that already has the answer.
   */
  planId?: 'free' | 'standard' | 'premium';
  /**
   * A completion ceiling this call site chose for itself, in tokens.
   *
   * Set only by callers that state a ceiling deliberately — in practice
   * `callResponsesAPI`, whose contract is that every caller names its own. The
   * billing wrapper honours it in place of the default roof, bounded by
   * `PAID_CALL_LIMITS.maxDeclaredOutputTokens`. Absent everywhere else, which is
   * what keeps the default roof meaningful for the call sites that never
   * considered the question.
   */
  declaredOutputCeiling?: number;
  /**
   * Allowances this request left nearly or fully used, sent back to the app in
   * a response header (utils/limitNotices.ts). Shared by reference with nested
   * contexts, so a notice raised inside one still reaches the response.
   */
  limitNotices?: Set<string>;
  /**
   * Tokens this action has sent and been allowed back so far, against
   * ACTION_TOKEN_LIMITS (utils/actionTokenBudget.ts). Opened once per request
   * and shared by reference with nested contexts, so every call the request
   * makes draws on the same allowance. Absent for jobs and scripts.
   */
  actionTokens?: ActionTokenLedger;
  /**
   * This request holds the user's welcome allowance (utils/welcomeAllowance.ts),
   * so the paid-call guard lets a Free or Standard plan through for it. Every
   * other limit still applies.
   */
  welcomeAllowance?: boolean;
}

export interface ActionTokenLedger {
  input: number;
  output: number;
  /** Each call gets the whole allowance on its own (a chat message). */
  perCall: boolean;
}

export function newActionTokenLedger(): ActionTokenLedger {
  return { input: 0, output: 0, perCall: false };
}

const storage = new AsyncLocalStorage<AiUsageContext>();

/** Run `fn` with a billing context attached to everything it awaits. */
export function runWithAiUsageContext<T>(context: AiUsageContext, fn: () => T): T {
  return storage.run(context, fn);
}

export function getAiUsageContext(): AiUsageContext | undefined {
  return storage.getStore();
}

/**
 * Attach the user to the context already in flight.
 *
 * Auth is the only thing that knows who is calling, and it runs after the
 * context is opened — the store is mutated in place rather than re-run, since
 * by then the middleware chain is already inside it.
 */
export function setAiUsageUser(userId: string | undefined): void {
  const store = storage.getStore();
  if (store) {
    // A different user in the same store means the cached plan belongs to
    // somebody else, which would be a plan gate answering for the wrong person.
    if (store.userId !== userId) store.planId = undefined;
    store.userId = userId;
  }
}

/** Remember the caller's plan for the rest of the request. */
export function setAiUsagePlan(planId: 'free' | 'standard' | 'premium'): void {
  const store = storage.getStore();
  if (store) store.planId = planId;
}

/**
 * Name the feature the current work belongs to, for attribution in the ledger.
 * Safe to call when no context exists (background jobs, tests).
 */
export function setAiUsageFeature(featureKey: string): void {
  const store = storage.getStore();
  if (store) store.featureKey = featureKey;
}

/** Mark the current request as holding the welcome allowance. No-op outside a request. */
export function setAiUsageWelcome(): void {
  const store = storage.getStore();
  if (store) store.welcomeAllowance = true;
}

/** Queue a limit notice for the current response. No-op outside a request. */
export function addLimitNotice(notice: string): void {
  storage.getStore()?.limitNotices?.add(notice);
}

/**
 * Run a block under a more specific feature name, restoring the previous one
 * afterwards. For work that fans out across features inside one request.
 */
export async function withAiUsageFeature<T>(
  featureKey: string,
  fn: () => Promise<T>,
): Promise<T> {
  const store = storage.getStore();
  if (!store) return fn();

  const previous = store.featureKey;
  store.featureKey = featureKey;
  try {
    return await fn();
  } finally {
    store.featureKey = previous;
  }
}

/**
 * Run a block billed to an explicitly named user and feature.
 *
 * For the few callers that already know exactly who and what a call is for and
 * should not depend on the ambient context — they are more reliable than it is.
 * Opens a nested context so the outer one is untouched when the block returns.
 */
export async function withAiUsageAttribution<T>(
  attribution: { userId?: string; featureKey: string; declaredOutputCeiling?: number },
  fn: () => Promise<T>,
): Promise<T> {
  const parent = storage.getStore();
  const userId = attribution.userId || parent?.userId;

  return storage.run(
    {
      userId,
      featureKey: attribution.featureKey,
      // Not inherited: a ceiling belongs to the call that chose it, and an outer
      // block's number must not silently become the default for a nested call
      // that never asked for it.
      declaredOutputCeiling: attribution.declaredOutputCeiling,
      requestId: parent?.requestId,
      // Inherited, not defaulted. `origin` is the field that decides what an
      // absent user id means, and a nested store that dropped it turned a
      // signed-out request into 'script' — the one value the guard waves through.
      // The block being more specific about who to bill is no reason for it to
      // forget where the work came from.
      origin: parent?.origin,
      // Only when it is the same person's plan. A named user different from the
      // ambient one must be looked up rather than inherit a plan gate's answer
      // about somebody else.
      planId: userId === parent?.userId ? parent?.planId : undefined,
      // Same person only, for the same reason as the plan.
      welcomeAllowance: userId === parent?.userId ? parent?.welcomeAllowance : undefined,
      limitNotices: parent?.limitNotices,
      actionTokens: parent?.actionTokens,
    },
    fn,
  );
}

/**
 * Hold each model call of the current request to the whole token allowance on
 * its own, instead of all of them together. For a chat message, whose router
 * and answer are two calls of one turn.
 */
export function countTokensPerCall(): void {
  const ledger = storage.getStore()?.actionTokens;
  if (ledger) ledger.perCall = true;
}

/**
 * Run `fn` as an action of its own, with a fresh token allowance. For work
 * that does one independent thing per item, like translating one recipe of a
 * batch. Outside a request there is no allowance to renew.
 */
export async function withOwnTokenAllowance<T>(fn: () => Promise<T>): Promise<T> {
  const parent = storage.getStore();
  if (!parent?.actionTokens) return fn();
  return storage.run({ ...parent, actionTokens: newActionTokenLedger() }, fn);
}

/**
 * The feature key to file a spend under when nothing more specific was set.
 * Distinct from a real entitlement key so these are easy to find and name
 * properly later.
 */
export const UNATTRIBUTED_FEATURE_KEY = 'ai.unattributed';
