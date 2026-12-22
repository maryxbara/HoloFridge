/**
 * The welcome allowance: one AI fridge scan, one AI recipe and three Holo chat
 * messages, once per account, so a new user sees what Holo does before being
 * asked to pay.
 *
 * Who: Free and Standard accounts created on or after WELCOME_ALLOWANCE_FROM
 * (an ISO date set at deploy). Unset or unreadable means nobody is eligible,
 * which is also what keeps existing accounts out: they were created before the
 * date. Premium never needs it. The chat messages are Free's only: Standard is
 * a paid plan and its chat stays as it is.
 *
 * Where it is stored: lifetime ('total') rows in `usage_counters`, keyed
 * `welcome.scan`, `welcome.recipe` and `welcome.chat`. That table already has the atomic
 * `increment_usage_counter` RPC, a row per feature and no client write path, so
 * the allowance needs no schema change. `premium_trial_actions_remaining` was
 * the other candidate and is the wrong one: it is one shared pool of three with
 * no atomic decrement, and every existing account already holds three.
 *
 * Reserve = increment; a request that takes the count to 1..limit holds one of
 * the allowance. Release = a compare-and-set decrement of the same row, for a call
 * that produced nothing. Anything that cannot be read or written refuses.
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from './logger.js';
import { getUsageCount, incrementUsageServer, usagePeriodStart, type PlanId } from './userTier.js';

export type WelcomeKind = 'scan' | 'recipe' | 'chat';

export const WELCOME_FEATURE_KEYS: Record<WelcomeKind, string> = {
  scan: 'welcome.scan',
  recipe: 'welcome.recipe',
  chat: 'welcome.chat',
};

/** How many of each kind an account gets, once. */
export const WELCOME_LIMITS: Record<WelcomeKind, number> = {
  scan: 1,
  recipe: 1,
  chat: 3,
};

const WELCOME_PLANS: ReadonlySet<PlanId> = new Set<PlanId>(['free', 'standard']);

const WELCOME_KIND_PLANS: Record<WelcomeKind, ReadonlySet<PlanId>> = {
  scan: WELCOME_PLANS,
  recipe: WELCOME_PLANS,
  chat: new Set<PlanId>(['free']),
};

/** What the app may offer: whether the scan and recipe are there, and how many chat messages are left. */
export interface WelcomeAvailability {
  scan: boolean;
  recipe: boolean;
  chat: number;
}

export interface WelcomeDeps {
  supabase?: any;
  increment?: (userId: string, featureKey: string, period: 'total') => Promise<number>;
  count?: (userId: string, featureKey: string, period: 'total') => Promise<number>;
  /** The WELCOME_ALLOWANCE_FROM value; read from the environment when absent. */
  from?: string;
}

/** The first sign-up instant that qualifies, or null when none does. */
export function welcomeStart(raw: string | undefined = process.env.WELCOME_ALLOWANCE_FROM): Date | null {
  const value = raw?.trim();
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time) : null;
}

export async function isWelcomeEligible(userId: string, planId: PlanId, deps: WelcomeDeps = {}): Promise<boolean> {
  if (!WELCOME_PLANS.has(planId)) return false;
  const start = welcomeStart('from' in deps ? deps.from : process.env.WELCOME_ALLOWANCE_FROM);
  if (!start) return false;

  const db = deps.supabase ?? defaultSupabase;
  try {
    const { data, error } = await db.auth.admin.getUserById(userId);
    const createdAt = Date.parse(data?.user?.created_at ?? '');
    if (error || !Number.isFinite(createdAt)) return false;
    return createdAt >= start.getTime();
  } catch {
    logger.warn('welcome allowance: account lookup threw');
    return false;
  }
}

/**
 * Take one of this kind for this request: which one it holds (1..limit), or
 * null when it was refused.
 */
export async function reserveWelcomeSlot(
  userId: string,
  planId: PlanId,
  kind: WelcomeKind,
  deps: WelcomeDeps = {},
): Promise<number | null> {
  if (!WELCOME_KIND_PLANS[kind].has(planId)) return null;
  if (!(await isWelcomeEligible(userId, planId, deps))) return null;

  const increment = deps.increment ?? incrementUsageServer;
  const limit = WELCOME_LIMITS[kind];
  const count = await increment(userId, WELCOME_FEATURE_KEYS[kind], 'total');
  if (count >= 1 && count <= limit) return count;
  // A refused attempt gives back its own increment, so a concurrent holder that
  // later releases returns the count to the limit less one rather than to the limit.
  if (count > limit) await releaseWelcome(userId, kind, deps);
  return null;
}

/** Take the allowance for this request. True only for a request that got one. */
export async function reserveWelcome(
  userId: string,
  planId: PlanId,
  kind: WelcomeKind,
  deps: WelcomeDeps = {},
): Promise<boolean> {
  return (await reserveWelcomeSlot(userId, planId, kind, deps)) !== null;
}

/** Give back one reservation. Never goes below zero; best-effort. */
export async function releaseWelcome(userId: string, kind: WelcomeKind, deps: WelcomeDeps = {}): Promise<void> {
  const db = deps.supabase ?? defaultSupabase;
  const featureKey = WELCOME_FEATURE_KEYS[kind];
  const periodStart = usagePeriodStart('total');
  try {
    const { data } = await db
      .from('usage_counters')
      .select('count')
      .eq('user_id', userId)
      .eq('feature_key', featureKey)
      .eq('period', 'total')
      .eq('period_start', periodStart)
      .maybeSingle();
    const count = Number(data?.count ?? 0);
    if (count <= 0) return;
    const { error } = await db
      .from('usage_counters')
      .update({ count: count - 1 })
      .eq('user_id', userId)
      .eq('feature_key', featureKey)
      .eq('period', 'total')
      .eq('period_start', periodStart)
      .eq('count', count);
    if (error) logger.warn({ code: error.code, kind }, 'welcome allowance release failed');
  } catch {
    logger.warn({ kind }, 'welcome allowance release threw');
  }
}

/** What the app may offer. Display only: the gates decide on their own. */
export async function welcomeAvailability(
  userId: string,
  planId: PlanId,
  deps: WelcomeDeps = {},
): Promise<WelcomeAvailability> {
  if (!(await isWelcomeEligible(userId, planId, deps))) return { scan: false, recipe: false, chat: 0 };
  const count = deps.count ?? getUsageCount;
  const [scan, recipe, chat] = await Promise.all([
    count(userId, WELCOME_FEATURE_KEYS.scan, 'total'),
    count(userId, WELCOME_FEATURE_KEYS.recipe, 'total'),
    WELCOME_KIND_PLANS.chat.has(planId) ? count(userId, WELCOME_FEATURE_KEYS.chat, 'total') : WELCOME_LIMITS.chat,
  ]);
  return {
    scan: scan < WELCOME_LIMITS.scan,
    recipe: recipe < WELCOME_LIMITS.recipe,
    chat: Math.max(0, WELCOME_LIMITS.chat - chat),
  };
}
