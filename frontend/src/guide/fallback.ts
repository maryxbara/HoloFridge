/**
 * What Holo says when no card is waiting (Holo feels real, Phase 1): the
 * first that has real data wins, and the time of day is always there.
 *
 * 1. Yesterday (local calendar): a rescue, then a cooked recipe, then a
 *    dinner checked in as cooked at home.
 * 2. Today's Holo find (Phase 4).
 * 3. This month's jar, when it holds more than zero.
 * 4. Two or more days in a row.
 * 5. Morning (06–12), afternoon (12–18), evening (18–24) or night (00–06).
 *
 * Rule-based, no AI. Item and recipe names stay raw here and are shown the way
 * the rest of the app shows them.
 */

import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import type { CheckinRow } from '@/checkin/checkin';

export type FallbackTarget =
  | { kind: 'rescue' }
  | { kind: 'recipe'; recipeId: string }
  | { kind: 'find' }
  | { kind: 'jar' }
  | { kind: 'streak' }
  /** The shopping list (the header Holo's "already at home" line). */
  | { kind: 'shopping' }
  | null;

export interface FallbackLine {
  id: 'yesterday_rescue' | 'yesterday_cooked' | 'yesterday_home' | 'find' | 'jar' | 'streak' | 'morning' | 'afternoon' | 'evening' | 'night';
  key: string;
  params?: { item?: string; recipe?: string; count?: number; amount?: number; currency?: string; when?: string };
  /** Null: the line only closes the bubble. */
  target: FallbackTarget;
}

export interface FallbackInput {
  now: Date;
  /** Yesterday's rescued items, latest first; null while unknown. */
  rescued: readonly { name: string }[] | null;
  /** Yesterday's cooked recipes, latest first; null while unknown. */
  cooked: readonly { name: string; recipeId: string | null }[] | null;
  checkins: readonly CheckinRow[] | null;
  /** Today's Holo find; null without tips or a fit. */
  find?: { tipId: string } | null;
  /** This month's priced value kept, in `currency`; null while unknown. */
  jar: { amount: number; currency: string } | null;
  streak: number;
}

export const FALLBACK_ICON: Record<FallbackLine['id'], ComponentProps<typeof Ionicons>['name']> = {
  yesterday_rescue: 'leaf-outline',
  yesterday_cooked: 'restaurant-outline',
  yesterday_home: 'home-outline',
  find: 'bulb-outline',
  jar: 'wallet-outline',
  streak: 'flame-outline',
  morning: 'sunny-outline',
  afternoon: 'sparkles-outline',
  evening: 'moon-outline',
  night: 'moon-outline',
};

export function yesterdayKey(now: Date): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function holoFallback(input: FallbackInput): FallbackLine {
  return holoFallbacks(input)[0];
}

/** Every line that has data, in fallback order; the time of day is always last. */
export function holoFallbacks({ now, rescued, cooked, checkins, find, jar, streak }: FallbackInput): FallbackLine[] {
  const out: FallbackLine[] = [];
  if (rescued && rescued.length > 0) {
    const more = rescued.length - 1;
    out.push(
      more > 0
        ? { id: 'yesterday_rescue', key: 'guide.fallback.yesterday_rescue_more', params: { item: rescued[0].name, count: more }, target: { kind: 'rescue' } }
        : { id: 'yesterday_rescue', key: 'guide.fallback.yesterday_rescue', params: { item: rescued[0].name }, target: { kind: 'rescue' } },
    );
  }
  const dish = cooked?.find((c) => c.name.trim().length > 0);
  if (dish) {
    out.push({ id: 'yesterday_cooked', key: 'guide.fallback.yesterday_cooked', params: { recipe: dish.name }, target: dish.recipeId ? { kind: 'recipe', recipeId: dish.recipeId } : null });
  }
  const yesterday = yesterdayKey(now);
  if (checkins?.some((r) => r.day === yesterday && r.outcome === 'cooked')) {
    out.push({ id: 'yesterday_home', key: 'guide.fallback.yesterday_home', target: null });
  }
  if (find) out.push({ id: 'find', key: 'guide.fallback.find', target: { kind: 'find' } });
  if (jar && jar.amount > 0) out.push({ id: 'jar', key: 'guide.fallback.jar', params: { amount: jar.amount, currency: jar.currency }, target: { kind: 'jar' } });
  if (streak >= 2) out.push({ id: 'streak', key: 'guide.fallback.streak', params: { count: streak }, target: { kind: 'streak' } });
  const hour = now.getHours();
  // Before 06:00 is night: never "good morning" (or "good evening") at 3 am.
  const part = hour < 6 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  out.push({ id: part, key: `guide.fallback.${part}`, target: null });
  return out;
}
