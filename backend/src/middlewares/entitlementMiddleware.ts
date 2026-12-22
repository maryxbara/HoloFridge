/**
 * Entitlement Middleware
 * Express middleware that checks plan + usage + AI cost cap before allowing a request.
 *
 * Which counters are charged comes from the entitlement matrix, not from the
 * route: a feature that declares both a monthly quota and a daily guard has both
 * incremented, so a cap the matrix promises is a cap that actually applies.
 *
 * Usage increment strategy:
 * - By default, the counter is incremented BEFORE next() (pre-increment).
 *   Use this for routes where the action is cheap / always succeeds.
 * - Set `incrementAfter: true` to attach `req.recordUsage()` instead.
 *   The controller calls it after a successful action (e.g. after AI response).
 *   If the action fails, no quota is consumed.
 *
 * Behaviour when the check itself fails (see `isAi` below):
 * - A route that spends money on a model fails CLOSED. A Supabase blip used to
 *   lift every limit at once, which is the one moment an unmetered path is most
 *   expensive; refusing for a few seconds is cheaper than serving the whole
 *   month's allowance to everyone.
 * - Every other route keeps failing open, because refusing a database read to
 *   protect a counter costs availability for nothing.
 *
 * Ledger attribution: a gate that passes also names the feature on the
 * request's AI-usage context, so every model call the route goes on to make is
 * filed under `featureKey` in `ai_cost_tracking` rather than `ai.unattributed`.
 * Until this was added, photo, receipt and multi-scan spend was unreadable per
 * feature — only voice transcription named itself. A service that knows better
 * (`withAiUsageFeature`, `aiCall`'s `attribution`) still overrides it.
 */

import type { Request, Response, NextFunction } from 'express';
import { hasAiConsent } from '../utils/aiConsent.js';
import { setAiUsageFeature, setAiUsagePlan, setAiUsageWelcome } from '../utils/aiUsageContext.js';
import { giftedPlan, openForRequest } from '../utils/featureGift.js';
import { releaseWelcome, reserveWelcome, type WelcomeKind } from '../utils/welcomeAllowance.js';
import {
  canUseFeatureServer,
  checkAiCostCap,
  featureLimitPeriods,
  incrementUsageServer,
  getUserPlan,
  noteFeatureUsage,
  type FeatureCheckResult,
} from '../utils/userTier.js';

interface AuthRequest extends Request {
  user?: { id: string };
  recordUsage?: () => Promise<void>;
}

/**
 * The refusal used when the entitlement lookup itself could not be completed on
 * a route that calls a paid model. 503 rather than 429: nothing about the user
 * is over a limit, the server simply could not find out, and the client should
 * treat it as retryable. The message is a code the app localises — see
 * frontend/src/services/limitErrorToast.ts.
 */
function refuseUnverifiable(res: Response, featureKey: string, message?: string) {
  return res.status(503).json({
    success: false,
    error: 'entitlement_check_failed',
    featureKey,
    message: message ?? 'Could not verify your plan right now. Please try again in a moment.',
  });
}

/**
 * The user's explicit yes to AI, checked before anything reaches a model.
 *
 * `ai_consent_accepted` has three states and only one of them is a yes: NULL is
 * "never asked", FALSE is "declined", TRUE is "allowed". So the test is
 * `!== true` rather than a falsiness check — an unanswered column must refuse
 * exactly as firmly as a declined one, because neither is consent.
 *
 * Fails closed for the same reason `isAi: true` does above, and more plainly:
 * this gate is not protecting a counter, it is protecting a promise we made to
 * the user about when their food and their words are sent to a model. A consent
 * record we cannot read is not permission, so an unreadable row refuses. Unlike
 * the entitlement failures it does not answer 503 either — there is nothing here
 * for the client to retry into, and a request that silently proceeded on a
 * database blip would be the one outcome this whole gate exists to prevent.
 *
 * Signed-out callers pass through, having no row to hold an answer. That is not
 * a hole: `utils/paidCallGuard.ts` refuses every request-origin paid call with
 * no user id (`no_attribution`), at the provider boundary, so a guest reaches no
 * model regardless of what this middleware decides. The app asks guests for the
 * same consent and keeps their answer on the device.
 *
 * Uncached on purpose. `requireFeatureFlag` caches for 30s because an operator's
 * kill switch can afford to land late; a user's own consent cannot. Someone who
 * has just tapped "Allow AI features" and gone straight back to what they were
 * doing must not be refused by a copy of the answer they replaced.
 */
export function requireAiConsent(featureKey: string) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const userId = req.user?.id;
    if (!userId) return next();

    // `hasAiConsent` answers false for a missing row and for an unreadable one,
    // which is why there is nothing to catch here — see utils/aiConsent.ts.
    if (!(await hasAiConsent(userId))) {
      return res.status(403).json({
        success: false,
        code: 'AI_CONSENT_REQUIRED',
        featureKey,
        message: 'Holo needs your permission to use AI features.',
      });
    }

    next();
  };
}

/**
 * Plan gate with no counter behind it.
 *
 * For endpoints that should be premium-only but have no entry in the
 * entitlement matrix, where `requireFeature` would either refuse everyone (no
 * rule means locked) or charge the request to a counter that is not about it.
 * Answers the same 403 shape as a `plan_locked` result from `requireFeature`,
 * so the client's existing paywall handling applies unchanged.
 */
export function requirePremium(featureKey: string, options?: { isAi?: boolean }) {
  const isAi = options?.isAi ?? false;

  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'authentication_required',
        message: 'Authentication required',
      });
    }

    try {
      if ((await openForRequest(userId, await getUserPlan(userId), featureKey)) !== 'premium') {
        return res.status(403).json({
          success: false,
          error: 'feature_locked',
          featureKey,
          requiredPlan: 'premium',
          message: 'This feature requires the premium plan.',
        });
      }
    } catch (error) {
      console.error('[entitlementMiddleware] Error checking plan:', error);
      if (isAi) return refuseUnverifiable(res, featureKey);
      // Matches requireFeature: a lookup that failed is not a refusal.
      return next();
    }

    next();
  };
}

/**
 * Keep a reserved welcome allowance for this request.
 *
 * Spent when the controller calls `recordUsage` (its action succeeded); given
 * back when the response finishes without that. A request whose client went
 * away never finishes, so it keeps the reservation: refusing a retry is the
 * cheap mistake, a second free model call is not.
 */
export function holdWelcome(req: AuthRequest, res: Response, userId: string, kind: WelcomeKind): void {
  let spent = false;
  req.recordUsage = async () => {
    spent = true;
  };
  setAiUsageWelcome();
  res.once('finish', () => {
    if (!spent) void releaseWelcome(userId, kind);
  });
}

export function requireFeature(
  featureKey: string,
  options?: {
    skipIncrement?: boolean;
    incrementAfter?: boolean;
    /**
     * This route reaches a paid model, so an entitlement lookup that fails must
     * refuse rather than wave the request through. Set per route rather than
     * read from the matrix's `isAi`: the plan is exactly what could not be
     * looked up when this decision has to be made.
     */
    isAi?: boolean;
    /**
     * A plan-locked caller may spend their welcome allowance of this kind
     * instead (utils/welcomeAllowance.ts). Only with `incrementAfter`: the
     * controller's `recordUsage` is what marks it spent.
     */
    welcome?: WelcomeKind;
  },
) {
  const skipIncrement = options?.skipIncrement ?? false;
  const incrementAfter = options?.incrementAfter ?? false;
  const isAi = options?.isAi ?? false;
  const welcome = incrementAfter ? options?.welcome : undefined;

  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        error: 'authentication_required',
        message: 'Authentication required',
      });
    }

    try {
      const result: FeatureCheckResult = await canUseFeatureServer(userId, featureKey);

      if (!result.allowed) {
        if (result.reason === 'plan_locked') {
          if (welcome && result.planId && (await reserveWelcome(userId, result.planId, welcome))) {
            holdWelcome(req, res, userId, welcome);
            setAiUsageFeature(featureKey);
            return next();
          }
          return res.status(403).json({
            success: false,
            error: 'feature_locked',
            featureKey,
            requiredPlan: result.requiredPlan,
            message: `This feature requires the ${result.requiredPlan} plan.`,
          });
        }

        if (result.reason === 'limit_reached') {
          return res.status(429).json({
            success: false,
            error: 'usage_limit_reached',
            featureKey,
            limit: result.limit,
            used: result.used,
            // Which window was spent. A feature can hold a monthly quota and a
            // daily guard, and only the server knows which of the two refused
            // this call — without it the app cannot say when it comes back.
            period: result.period,
            message: `Usage limit reached (${result.used}/${result.limit}).`,
          });
        }

        if (result.reason === 'ai_cost_cap') {
          return res.status(429).json({
            success: false,
            error: 'ai_cost_cap_reached',
            featureKey,
            message: result.message ?? 'AI cost cap reached. Your limit refreshes at the start of the next month.',
          });
        }

        // The spend ledger could not be read, or a company-wide limit is in
        // force. Neither is anything about this user, and both are retryable, so
        // this must not read as a paywall or as a spent allowance.
        if (result.reason === 'unverifiable') {
          return refuseUnverifiable(res, featureKey, result.message);
        }

        return res.status(403).json({
          success: false,
          error: 'feature_locked',
          featureKey,
        });
      }

      // Every window the feature declares for this plan, not a period the route
      // names. A caller that picks its own can name one the limit check does not
      // read, which increments a row nothing looks at and leaves the cap
      // permanently unreached — so the matrix is the only thing that decides.
      const charge = async () => {
        const planId = result.planId ?? (await getUserPlan(userId));
        for (const period of featureLimitPeriods(planId, featureKey)) {
          noteFeatureUsage(planId, featureKey, period, await incrementUsageServer(userId, featureKey, period));
        }
      };

      if (skipIncrement) {
        // No increment at all
      } else if (incrementAfter) {
        // Attach a callback the controller can invoke after a successful action
        req.recordUsage = charge;
      } else {
        // Pre-increment (default for cheap/always-succeed routes)
        await charge();
      }

      if (result.gift) setAiUsagePlan('premium');
      setAiUsageFeature(featureKey);
      next();
    } catch (error) {
      console.error('[entitlementMiddleware] Error checking entitlement:', error);
      if (isAi) return refuseUnverifiable(res, featureKey);
      next();
    }
  };
}

/**
 * The spend ceilings on their own, for routes that reach a paid provider but have
 * no feature counter to hang a quota on — the Gemini proxy, transcription.
 *
 * Checks three things, all from one atomic read: the user's monthly AI budget,
 * the per-user emergency breaker above it, and the company-wide day and month
 * limits. The company-wide part is why this now runs for signed-out callers too:
 * it used to wave them through on the grounds that only premium has a budget,
 * which was true of the per-user cap and says nothing about a limit that belongs
 * to all of us. A guest reaches no paid provider anyway — the paid-call guard
 * sees to that — so the only behaviour this changes is that an emergency limit
 * now holds for everyone rather than for signed-in users only.
 */
export function requireAiCostCap(featureKey: string) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const userId = req.user?.id;

    try {
      const plan = userId ? await giftedPlan(userId, await getUserPlan(userId), featureKey) : 'free';
      const cap = await checkAiCostCap(userId, plan);

      if (!cap.allowed) {
        if (!cap.verified || cap.limit === 'global_day' || cap.limit === 'global_month') {
          return refuseUnverifiable(
            res,
            featureKey,
            cap.verified
              ? 'Holo is briefly at capacity. Please try again later.'
              : undefined,
          );
        }

        return res.status(429).json({
          success: false,
          error: 'ai_cost_cap_reached',
          featureKey,
          message:
            'Your Premium AI limit refreshes soon. Until then, Holo can still help with your saved food, recipes and shopping list.',
        });
      }
    } catch (error) {
      console.error('[entitlementMiddleware] Error checking AI cost cap:', error);
      // Every caller of this middleware spends money on a model, so an
      // unreadable cap refuses for the same reason `isAi` does above.
      return refuseUnverifiable(res, featureKey);
    }

    setAiUsageFeature(featureKey);
    next();
  };
}
