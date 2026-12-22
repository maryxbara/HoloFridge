/**
 * The premium chat allowance, in one place.
 *
 * `chat.premium_holo` is the only chat key that reaches a model, and it is spent
 * from more than one endpoint: `/api/holo-chat/respond`, which the app talks to,
 * and the older `/api/chat` and `/api/chat/stream`. Those older two counted
 * nothing at all, so a premium user refused at 150 messages on the first door
 * still had an uncounted GPT-4o route through the second.
 *
 * Both now spend through this function rather than each carrying its own copy of
 * the rule, because a cap enforced in two hand-written places is a cap that
 * drifts: the endpoints already disagreed about whether it existed.
 *
 * Not middleware. The endpoints that serve this feature also serve guests and
 * the free deterministic pipeline on the same path, so the decision has to be
 * made after the request knows whose it is and which branch it is taking —
 * `requireFeature` on the route would refuse free chat outright.
 */

import {
  canUseFeatureServer,
  featureLimitPeriods,
  incrementUsageServer,
  noteFeatureUsage,
  type PlanId,
  type UsagePeriod,
} from './userTier.js';

export const PREMIUM_CHAT_FEATURE_KEY = 'chat.premium_holo';

/**
 * The 429 body a refused chat message answers with.
 *
 * `code` rather than `error`, matching the controllers this came from — the app
 * reads both, but changing which field carries it would be a client-visible
 * change for no reason (see frontend/src/services/limitErrorToast.ts).
 */
export interface PremiumChatRefusal {
  success: false;
  error: string;
  code: 'usage_limit_reached';
  feature: string;
  limit?: number;
  used?: number;
  /**
   * Which window was spent, so the app can say when it comes back: the monthly
   * quota resets on the 1st, the daily guard tomorrow.
   */
  period?: UsagePeriod;
}

/**
 * Spend one premium chat message, or describe why it cannot be spent.
 *
 * Returns `null` when the message may proceed — including for every plan that is
 * not premium, because premium is the only one whose chat reaches a model and so
 * the only one with an allowance to spend.
 *
 * Counted on the way in. Counting answers instead would let a conversation that
 * keeps erroring retry forever, and it is the request that costs the model call.
 *
 * The read and the increment are not atomic, which leaves two requests in the
 * same instant able to both see the same count and both pass. At 150 a day that
 * window costs one extra model call; `spendFeatureServer` exists for the caps
 * where it would cost the whole allowance (see utils/userTier.ts).
 */
export async function spendPremiumChatMessage(
  userId: string,
  planId: PlanId,
): Promise<PremiumChatRefusal | null> {
  if (planId !== 'premium') return null;

  const allowance = await canUseFeatureServer(userId, PREMIUM_CHAT_FEATURE_KEY);

  if (!allowance.allowed) {
    return {
      success: false,
      error: 'Chat limit reached',
      code: 'usage_limit_reached',
      feature: PREMIUM_CHAT_FEATURE_KEY,
      limit: allowance.limit,
      used: allowance.used,
      period: allowance.period,
    };
  }

  // Every window the matrix declares, not just the month. Charging one of two
  // caps leaves the other permanently unreached.
  for (const period of featureLimitPeriods(planId, PREMIUM_CHAT_FEATURE_KEY)) {
    void incrementUsageServer(userId, PREMIUM_CHAT_FEATURE_KEY, period);
    noteFeatureUsage(planId, PREMIUM_CHAT_FEATURE_KEY, period, (allowance.usage?.[period] ?? 0) + 1);
  }

  return null;
}
