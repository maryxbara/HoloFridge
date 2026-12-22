/**
 * Holo remembers (Holo feels real, Phase 3 C, mockup holo-feels-real.png 7):
 * on the first Home visit of the day the header bubble opens by itself once,
 * with one real thing from yesterday (a rescue, a cooked recipe, dinner at
 * home — the fallback order), then today's next item when one is due. Nothing
 * from yesterday: nothing is said.
 *
 * Never in the first week after signup or while a hand tour runs, never at
 * night (Holo is asleep), and only on a quiet Home. Rule-based, no AI.
 */

import type { InventoryItem } from '@/store/useInventoryStore';
import { rescueItems } from '@/rescue/mission';
import { dayPart } from '@/mood/holoMood';
import type { FallbackLine, FallbackTarget } from './fallback';

export const REMEMBER_CLOSE_MS = 6000;

export interface RememberLine {
  yesterday: FallbackLine;
  /** The own item ending soonest in the Rescue window; null when none is due. */
  next: { name: string } | null;
  /** Rescue when there is a next item, otherwise yesterday's own screen. */
  target: FallbackTarget;
}

export function rememberLine(fallbacks: readonly FallbackLine[], items: readonly InventoryItem[], now: Date): RememberLine | null {
  const yesterday = fallbacks.find((line) => line.id.startsWith('yesterday_'));
  if (!yesterday) return null;
  const soonest = rescueItems(items, now)[0];
  return { yesterday, next: soonest ? { name: soonest.name } : null, target: soonest ? { kind: 'rescue' } : yesterday.target };
}

export interface RememberGate {
  now: Date;
  /** `YYYY-MM-DD` of the last time he remembered; null before the first. */
  rememberedDay: string | null;
  today: string;
  firstWeek: boolean;
  tourActive: boolean;
  /** Nothing else is open or waiting on Home: no streak reward, bubble, sheet or glow. */
  quiet: boolean;
}

export function rememberDue({ now, rememberedDay, today, firstWeek, tourActive, quiet }: RememberGate): boolean {
  return rememberedDay !== today && !firstWeek && !tourActive && quiet && dayPart(now) !== 'night';
}
