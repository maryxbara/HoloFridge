/**
 * Holo's picture in the Home header (Phase 5; art brief
 * docs/content/holo-art-brief.md, 1024×1024 transparent PNGs):
 *
 *   asleep (23:00–05:59 until a tap wakes him)  → sleeping
 *   the user's birthday, when one is known      → birthday
 *   24 December – 6 January                     → New Year (wins over the scarf)
 *   1 December – the end of February            → winter scarf
 *   otherwise                                   → Holo at his rank
 *
 * The header Holo and its bubbles show this picture; Profile,
 * the ranks list and the share stories keep the rank art. The date is the
 * phone's own clock. Rule-based, no AI.
 */

import { rankHoloForLevel } from '@/achievements/rankArt';

export type HoloOccasion = 'sleeping' | 'birthday' | 'new_year' | 'winter';

/** A calendar day without a year; month 1–12. */
export interface MonthDay {
  month: number;
  day: number;
}

/* eslint-disable @typescript-eslint/no-var-requires */
export const OCCASION_HOLO: Record<HoloOccasion, number> = {
  sleeping: require('@/assets/holo/holo_sleeping.png'),
  birthday: require('@/assets/holo/holo_birthday.png'),
  new_year: require('@/assets/holo/holo_newyear.png'),
  winter: require('@/assets/holo/holo_winter.png'),
};
/* eslint-enable @typescript-eslint/no-var-requires */

export function holoOccasion(now: Date, options: { asleep?: boolean; birthday?: MonthDay | null } = {}): HoloOccasion | null {
  if (options.asleep) return 'sleeping';
  const month = now.getMonth() + 1;
  const day = now.getDate();
  if (options.birthday && options.birthday.month === month && options.birthday.day === day) return 'birthday';
  if ((month === 12 && day >= 24) || (month === 1 && day <= 6)) return 'new_year';
  if (month === 12 || month === 1 || month === 2) return 'winter';
  return null;
}

export function headerHoloArt(level: number, now: Date, options: { asleep?: boolean; birthday?: MonthDay | null } = {}): number {
  const occasion = holoOccasion(now, options);
  return occasion ? OCCASION_HOLO[occasion] : rankHoloForLevel(level);
}
