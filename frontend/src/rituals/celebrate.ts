/**
 * Which ritual just turned done (Holo feels real, Phase 2 B/C). Only what the
 * user did counts: Rescue done because nothing ends soon stays silent. The
 * first look of the day, or after the app opens, only notes what is already
 * done, so nothing old is celebrated.
 */

import type { Rituals } from './rituals';

export type RitualKey = 'look' | 'rescue' | 'checkin';

export interface SeenRituals {
  day: string;
  keys: readonly RitualKey[];
}

export function userDone(r: Rituals): RitualKey[] {
  const out: RitualKey[] = [];
  if (r.look) out.push('look');
  if (r.rescue === 'rescued') out.push('rescue');
  if (r.checkin) out.push('checkin');
  return out;
}

/** The rituals done since `seen`; `seen` from another day (or none) only records today's. */
export function newlyDone(seen: SeenRituals | null, r: Rituals, day: string): { seen: SeenRituals; fresh: RitualKey[] } {
  const keys = userDone(r);
  if (!seen || seen.day !== day) return { seen: { day, keys }, fresh: [] };
  return { seen: { day, keys }, fresh: keys.filter((k) => !seen.keys.includes(k)) };
}

export interface GlowLine {
  key: string;
  params?: { item: string };
}

/** The three-of-three line: what still ends today first, then how the day went. */
export function glowLine(r: Rituals): GlowLine {
  if (r.endsToday) return { key: 'home.rituals.glow.line.watch', params: { item: r.endsToday.name } };
  if (r.rescue === 'rescued') return { key: 'home.rituals.glow.line.rescued' };
  return { key: 'home.rituals.glow.line.calm' };
}
