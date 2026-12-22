/**
 * Activity cards are built on the device (S14, Part C3). Health values never
 * leave the phone, so the server cannot rank them: this file reads the local
 * activity cache and produces the same `Card` shape the server uses.
 *
 * The cards carry no health numbers in `params` — the body copy says "an
 * active day", not the kcal — so a dismissal (card_type only) or a crash
 * report can never carry a health value off the device.
 */

import type { ActivitySummary } from '@/health/types';
import { dismissedWithin, type Card, type GuidePage, type Tier } from './rules';

export const ACTIVE_DAY_KCAL = 400;
export const ACTIVE_DAY_FROM_HOUR = 15;
const TIER_RANK: Record<Tier, number> = { free: 0, standard: 1, premium: 2 };

export interface ActivityInput {
  tier: Tier;
  /** Health consent accepted on the server (only the boolean ever travels). */
  accepted: boolean;
  /** Health connected on this device. */
  connected: boolean;
  today: ActivitySummary | null;
  hour: number;
  dismissals: Record<string, string>;
  nowIso: string;
}

/** Device-side candidates for the activity widget on a page. */
export function activityCards(page: GuidePage, input: ActivityInput): Card[] {
  const rank = TIER_RANK[input.tier] ?? 0;
  if (rank < TIER_RANK.premium) return [];
  if (page !== 'home' && page !== 'profile') return [];

  const out: Card[] = [];
  if (!input.connected) {
    out.push({ type: 'connect_health', prio: 4, page, params: {}, widget: 'activity', destination: 'health' });
  } else if (page === 'home') {
    const kcal = input.today?.activeKcal;
    if (kcal != null && kcal >= ACTIVE_DAY_KCAL && input.hour >= ACTIVE_DAY_FROM_HOUR) {
      out.push({ type: 'active_day_bigger_dinner', prio: 3, page, params: {}, widget: 'activity', destination: 'recipes' });
    }
  }
  return out.filter((c) => !dismissedWithin(c.type, input.dismissals, input.nowIso));
}

/** Server cards plus device cards, re-ranked the same way the server ranks (prio, then push order). */
export function mergeCards(server: readonly Card[], device: readonly Card[], max = 6): Card[] {
  const seen = new Set(server.map((c) => c.type));
  const all = [...server, ...device.filter((c) => !seen.has(c.type))];
  return all
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.prio - b.c.prio || a.i - b.i)
    .map(({ c }) => c)
    .slice(0, max);
}
