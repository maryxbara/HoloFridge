/**
 * Limit & Entitlement Error Surfacing
 *
 * Turns the backend's limit/entitlement refusals into a branded Holo toast, so a
 * blocked request explains itself instead of failing silently or showing a raw
 * "Server error: 429".
 *
 * Codes handled (see backend/src/middlewares/entitlementMiddleware.ts and
 * rateLimiter.ts — note the middleware puts the code in `error`, while
 * controllers put it in `code`, so both fields are read):
 *
 *   usage_limit_reached       429  per-feature counter is spent
 *   feature_locked            403  plan does not include the feature
 *   PREMIUM_REQUIRED          403  same, from controllers that predate the matrix
 *   ai_cost_cap_reached       429  monthly AI spend cap (premium-only, see below)
 *   rate_limit_exceeded       429  too many requests in the current window
 *   entitlement_check_failed  503  the plan could not be read — see below
 *
 * `entitlement_check_failed` is the odd one out: it says nothing about this
 * user's plan, only that the server could not look it up (the spend ledger timed
 * out, or a company-wide ceiling is in force). It is here so that a failure to
 * verify reads as "try again" instead of reaching the UI as a raw
 * "Server error: 503" — but it deliberately offers no upgrade, because there is
 * nothing to buy and the plan the user already has may well be fine.
 *
 * A `usage_limit_reached` body may also name the `period` it spent, which the
 * copy needs once a feature carries both a monthly allowance and a daily burst
 * guard; without it the wording falls back to the mirrored matrix.
 *
 * The Pricing link is only offered when a higher tier would actually raise the
 * limit. A premium user who spent a monthly AI allowance has nothing to buy, and
 * the AI cost cap applies to premium itself, so neither gets an upgrade prompt.
 *
 * The toast carries the action via `onPress` (the whole card is tappable — see
 * components/ui/HoloToast.tsx); the copy says so rather than adding new UI.
 */

import i18n from '@/i18n';
import { holoToast } from '@/store/useHoloToastStore';
import { navigate } from '@/navigation/navigationRef';
import {
  LIMIT_PERIOD_ORDER,
  PLAN_ENTITLEMENTS,
  normalizePlanId,
  type FeatureKey,
  type FeatureLimits,
  type LimitPeriod,
  type PlanId,
} from '@/features/subscription/plans';
import { getRequiredPlan, nextPlanWithHigherLimit } from '@/features/subscription/entitlements';
import { dailyRenewalTime, monthlyRenewalDate } from './limitRenewal';

export type LimitErrorCode =
  | 'usage_limit_reached'
  | 'feature_locked'
  | 'PREMIUM_REQUIRED'
  | 'ai_cost_cap_reached'
  | 'rate_limit_exceeded'
  | 'entitlement_check_failed';

const LIMIT_ERROR_CODES: readonly LimitErrorCode[] = [
  'usage_limit_reached',
  'feature_locked',
  'PREMIUM_REQUIRED',
  'ai_cost_cap_reached',
  'rate_limit_exceeded',
  'entitlement_check_failed',
];

/**
 * The paid-call guard's own codes for a spent AI budget (backend
 * utils/paidCallGuard.ts), raised past the route gates by a call whose
 * worst case no longer fits the month. Same news as `ai_cost_cap_reached`.
 */
const LIMIT_ERROR_ALIASES: Readonly<Record<string, LimitErrorCode>> = {
  USER_CAP_REACHED: 'ai_cost_cap_reached',
  USER_EMERGENCY_CEILING: 'ai_cost_cap_reached',
};

export interface LimitError {
  code: LimitErrorCode;
  /** Matrix key, when the server named one (`featureKey`, or `feature` in chat). */
  featureKey?: string;
  /**
   * Which cap was spent, when the server says. A feature can hold a monthly
   * allowance and a daily burst guard at once, and only the server knows which
   * of the two refused this call — so "resets tomorrow" vs "resets on the 1st"
   * cannot be inferred from the matrix any more.
   */
  period?: LimitPeriod;
}

const LIMIT_PERIODS: readonly LimitPeriod[] = ['daily', 'monthly', 'total'];

/**
 * Recognise a limit/entitlement refusal in a parsed error body.
 * Returns null for every other failure, which keeps generic errors untouched.
 */
export function parseLimitError(body: unknown): LimitError | null {
  if (!body || typeof body !== 'object') return null;
  const raw = body as Record<string, unknown>;

  const code =
    [raw.error, raw.code].find(
      (candidate): candidate is LimitErrorCode =>
        typeof candidate === 'string' && (LIMIT_ERROR_CODES as readonly string[]).includes(candidate),
    ) ??
    [raw.error, raw.code]
      .map((candidate) => (typeof candidate === 'string' ? LIMIT_ERROR_ALIASES[candidate] : undefined))
      .find((candidate): candidate is LimitErrorCode => candidate !== undefined);
  if (!code) return null;

  const featureKey = [raw.featureKey, raw.feature].find(
    (candidate): candidate is string => typeof candidate === 'string' && candidate.length > 0,
  );

  const period = [raw.period, raw.limitPeriod].find((candidate): candidate is LimitPeriod =>
    typeof candidate === 'string' && (LIMIT_PERIODS as readonly string[]).includes(candidate),
  );

  return { code, featureKey, period };
}

/**
 * The user's plan, read lazily: useSubscriptionStore imports the api client, so
 * importing it at module scope would close an import cycle.
 */
function getCurrentPlan(): PlanId {
  try {
    const { useSubscriptionStore } = require('@/store/useSubscriptionStore');
    return normalizePlanId(useSubscriptionStore.getState().planId);
  } catch {
    return 'free';
  }
}

const PLAN_ORDER: readonly PlanId[] = ['free', 'standard', 'premium'];

function isFeatureKey(key: string): key is FeatureKey {
  return PLAN_ORDER.some((plan) => key in PLAN_ENTITLEMENTS[plan]);
}

/**
 * Guess which cap was spent, for a server that did not say. Read from the
 * mirrored matrix, longest period first: that is the allowance the plan sells,
 * and the likelier one to be spent over a subscription's life. It also decides
 * whether the copy may promise a reset at all (a `total` cap never resets).
 *
 * Only a fallback — `LimitError.period` is the truth when present.
 */
function inferLimitPeriod(featureKey: FeatureKey, plan: PlanId): LimitPeriod | undefined {
  const longest = (limits: FeatureLimits | undefined): LimitPeriod | undefined =>
    limits && LIMIT_PERIOD_ORDER.find((period) => limits[period] != null);

  const own = longest(PLAN_ENTITLEMENTS[plan]?.[featureKey]?.limits);
  if (own) return own;
  for (const candidate of PLAN_ORDER) {
    const period = longest(PLAN_ENTITLEMENTS[candidate]?.[featureKey]?.limits);
    if (period) return period;
  }
  return undefined;
}

/**
 * Localised feature name, or null when this key has no label — in which case the
 * copy falls back to a wording that names no feature.
 *
 * Matrix keys contain dots, which i18next reads as nesting, so the lookup uses
 * underscores (`scan.photo` -> `scan_photo`).
 */
export function getFeatureLabel(featureKey: string | undefined): string | null {
  if (!featureKey) return null;
  const label = i18n.t(`holoToast.limits.features.${featureKey.replace(/\./g, '_')}`, {
    defaultValue: '',
  });
  return label ? label : null;
}

/**
 * Two requests refused at once (parallel calls, or a retry) must not stack two
 * identical toasts. Only one toast exists at a time, so without this the card
 * would replay its entry animation for every refusal in the burst.
 */
const DEDUPE_WINDOW_MS = 4000;
const lastShownAt = new Map<string, number>();

function shouldThrottle(dedupeKey: string): boolean {
  const now = Date.now();
  const previous = lastShownAt.get(dedupeKey);

  if (lastShownAt.size > 20) {
    for (const [key, at] of lastShownAt) {
      if (now - at > DEDUPE_WINDOW_MS) lastShownAt.delete(key);
    }
  }

  if (previous !== undefined && now - previous < DEDUPE_WINDOW_MS) return true;
  lastShownAt.set(dedupeKey, now);
  return false;
}

/** Test seam — clears the burst-suppression window. */
export function resetLimitErrorThrottle(): void {
  lastShownAt.clear();
}

function openPricing(featureKey: string | undefined, requiredPlan: PlanId): () => void {
  return () =>
    navigate('Pricing', {
      source: 'locked_feature',
      sourceFeature: featureKey,
      requiredPlan,
    });
}

/**
 * Which window was spent: the server's word when it said, the mirrored matrix
 * otherwise. Shared by every surface that words a refusal, because naming a
 * different window in two places describes two different limits — a toast that
 * promises tomorrow beside a card that promises the 1st.
 */
function resolveSpentPeriod(
  featureKey: string | undefined,
  plan: PlanId,
  spentPeriod: LimitPeriod | undefined,
): LimitPeriod | undefined {
  return (
    spentPeriod ??
    (featureKey && isFeatureKey(featureKey) ? inferLimitPeriod(featureKey, plan) : undefined)
  );
}

/** A daily allowance is spent; names the local time it renews. */
export function dailyUsedMessage(label: string | null): string {
  const time = dailyRenewalTime();
  return label
    ? i18n.t('holoToast.limits.usageDaily', {
        feature: label,
        time,
        defaultValue: "Today's {{feature}} are used up and renew at {{time}}.",
      })
    : i18n.t('holoToast.limits.usageDailyGeneric', {
        time,
        defaultValue: "Today's limit is used up and renews at {{time}}.",
      });
}

/** The month's AI limit is spent; names the date it renews, never an amount. */
function aiCostCapMessage(): string {
  return i18n.t('holoToast.limits.aiCostCap', {
    date: monthlyRenewalDate(),
    defaultValue: "This month's AI limit is used up and renews on {{date}}.",
  });
}

function usageMessage(
  featureKey: string | undefined,
  plan: PlanId,
  spentPeriod: LimitPeriod | undefined,
): string {
  const label = getFeatureLabel(featureKey);
  const period = resolveSpentPeriod(featureKey, plan, spentPeriod);

  // An unknown period is treated as monthly: it is the most common cap in the
  // matrix, and it is the safer of the two to promise — a user told "resets on
  // the 1st" who gets it back tomorrow is pleased, not misled.
  switch (period ?? 'monthly') {
    case 'daily':
      return dailyUsedMessage(label);
    case 'total':
      return label
        ? i18n.t('holoToast.limits.usageTotal', {
            feature: label,
            defaultValue: "You've reached your {{feature}} limit.",
          })
        : i18n.t('holoToast.limits.usageTotalGeneric', {
            defaultValue: "You've reached the limit for this feature.",
          });
    default:
      return label
        ? i18n.t('holoToast.limits.usageMonthly', {
            feature: label,
            defaultValue: "You've used all {{feature}} for this month. Resets on the 1st.",
          })
        : i18n.t('holoToast.limits.usageMonthlyGeneric', {
            defaultValue: "You've reached this month's limit. Resets on the 1st.",
          });
  }
}

/**
 * A request the server refused because an allowance was spent, raised as an
 * exception by the services that report failure that way.
 *
 * Exists so a caller can tell a refusal from a genuine failure after the fact:
 * the toast has already explained a refusal, so the screen must not add its own
 * alert on top, and any "try again" fallback would be answering the wrong
 * question. A plain Error carrying the server's message loses both facts — and
 * that message is untranslated, which is how raw English reaches the UI.
 */
export class LimitRefusedError extends Error {
  constructor(
    message: string,
    public readonly limit: LimitError,
  ) {
    super(message);
    this.name = 'LimitRefusedError';
  }
}

/** True when this failure was an allowance refusing the request. */
export function isLimitRefusedError(error: unknown): error is LimitRefusedError {
  return error instanceof LimitRefusedError;
}

/**
 * Turn a failed response into the error to throw, keeping a refusal identifiable
 * and translated. Use it anywhere a failure is raised as an exception, so that
 * `response.message` — English, and written for a developer — never becomes the
 * text a user reads.
 */
export function toLimitAwareError(
  response: {
    message?: string;
    code?: string;
    errorCode?: string;
    limitError?: LimitError | null;
  },
  fallbackMessage: string,
): Error {
  // The refusal the api client already parsed, when it kept one: it carries the
  // spent window, which the codes alone do not, and reusing it is what keeps this
  // message and the toast naming the same reset date.
  const limit =
    response.limitError ?? parseLimitError({ error: response.errorCode, code: response.code });
  if (limit) {
    return new LimitRefusedError(limitRefusalMessage(limit) ?? fallbackMessage, limit);
  }
  return new Error(response.message || fallbackMessage);
}

/**
 * The same news as the toast, worded for a surface that shows it inline — a chat
 * bubble, or a screen's error line. Names no feature, because the surface it
 * appears on is already the feature.
 *
 * Returns null for anything that is not a "come back later" refusal, so genuine
 * failures keep their own contextual message.
 */
export function limitRefusalMessage(limit: LimitError | null | undefined): string | null {
  if (!limit) return null;
  switch (limit.code) {
    case 'rate_limit_exceeded':
      return i18n.t('holoToast.limits.rateLimited', {
        defaultValue: 'Too many requests. Try again in a minute.',
      });
    case 'ai_cost_cap_reached':
      return aiCostCapMessage();
    case 'entitlement_check_failed':
      return i18n.t('holoToast.limits.checkFailed', {
        defaultValue: "We couldn't check your plan just now. Please try again in a moment.",
      });
    case 'usage_limit_reached': {
      const period = resolveSpentPeriod(limit.featureKey, getCurrentPlan(), limit.period);
      if (period === 'daily') return dailyUsedMessage(null);
      if (period === 'total') {
        return i18n.t('holoToast.limits.usageTotalGeneric', {
          defaultValue: "You've reached the limit for this feature.",
        });
      }
      return i18n.t('holoToast.limits.usageMonthlyGeneric', {
        defaultValue: "You've reached this month's limit. Resets on the 1st.",
      });
    }
    default:
      return null;
  }
}

export interface SurfaceLimitErrorOptions {
  /**
   * Marks a refusal that answers a direct tap. The Premium-feature upsell is
   * shown only for these; every other refusal is announced either way.
   */
  userAction?: boolean;
}

/**
 * Show the toast for a recognised limit error.
 * A spent allowance is announced every time: hitting a limit is the answer to
 * what the user just tried, so it is never withheld. A locked feature is the
 * exception — screens load locked data on their own (a Free user's Home fetches
 * the meal plan and analytics), and the upsell must answer a tap on the locked
 * feature, not appear on every visit. The other toast not shown is a second
 * identical one inside the same burst (see `DEDUPE_WINDOW_MS`), which would
 * stack duplicate cards for a single attempt.
 *
 * Suppressing that duplicate changes nothing else: the request still resolves as
 * an ordinary failure, so callers settle their loading state and apply their
 * fallbacks exactly as before.
 */
export function surfaceLimitError(
  error: LimitError,
  options?: SurfaceLimitErrorOptions,
): boolean {
  const { code, featureKey, period } = error;
  const isLocked = code === 'feature_locked' || code === 'PREMIUM_REQUIRED';

  // Checked before the burst window, so a background refusal cannot use it up
  // and swallow the tap that follows.
  if (isLocked && options?.userAction !== true) return false;

  // Keyed by period too: a spent daily burst and a spent monthly allowance are
  // different news about the same feature, and the second must not be swallowed
  // as a repeat of the first.
  const dedupeKey = `${code}:${featureKey ?? ''}:${period ?? ''}`;

  if (shouldThrottle(dedupeKey)) return false;

  if (code === 'rate_limit_exceeded') {
    holoToast.error(
      i18n.t('holoToast.limits.rateLimited', {
        defaultValue: 'Too many requests. Try again in a minute.',
      }),
      { title: i18n.t('holoToast.limits.rateLimitedTitle', 'One moment') },
    );
    return true;
  }

  // Not a refusal — the plan could not be read. No upgrade is offered on
  // purpose: sending a user to Pricing here would sell a plan to someone who may
  // already own it, over a fault that clears on its own.
  if (code === 'entitlement_check_failed') {
    holoToast.error(
      i18n.t('holoToast.limits.checkFailed', {
        defaultValue: "We couldn't check your plan just now. Please try again in a moment.",
      }),
      { title: i18n.t('holoToast.limits.checkFailedTitle', 'One moment') },
    );
    return true;
  }

  // The AI cost cap applies to premium itself, so there is nothing to upgrade to.
  if (code === 'ai_cost_cap_reached') {
    holoToast.error(aiCostCapMessage(), {
      title: i18n.t('holoToast.limits.aiCostCapTitle', 'AI limit reached'),
    });
    return true;
  }

  if (isLocked) {
    const requiredPlan =
      featureKey && isFeatureKey(featureKey) ? getRequiredPlan(featureKey) : 'premium';

    holoToast.error(
      i18n.t('holoToast.limits.locked', {
        defaultValue: 'This is part of Premium. Tap to see plans.',
      }),
      {
        title: i18n.t('holoToast.limits.lockedTitle', 'Premium feature'),
        onPress: openPricing(featureKey, requiredPlan),
      },
    );
    return true;
  }

  const plan = getCurrentPlan();
  const upgradePlan =
    featureKey && isFeatureKey(featureKey)
      ? nextPlanWithHigherLimit(plan, featureKey)
      : undefined;
  const message = usageMessage(featureKey, plan, period);

  // No higher tier raises this limit (typically premium on a monthly counter):
  // say what happened and stop, rather than selling an upgrade that adds nothing.
  if (!upgradePlan) {
    holoToast.error(message, {
      title: i18n.t('holoToast.limits.usageTitle', 'Limit reached'),
    });
    return true;
  }

  const hint = i18n.t('holoToast.limits.upgradeHint', { defaultValue: 'Tap to see plans.' });
  holoToast.error(`${message} ${hint}`, {
    title: i18n.t('holoToast.limits.usageTitle', 'Limit reached'),
    onPress: openPricing(featureKey, upgradePlan),
  });
  return true;
}
