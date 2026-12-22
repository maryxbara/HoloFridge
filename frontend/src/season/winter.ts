/**
 * Winter mood (25 Nov 2026, Mariia: "silent version — snow in the background,
 * Holo with the scarf, the velvet Winter table card"). On from 25 November to
 * 14 January on the phone's own clock. Profile → Holidays can switch the
 * mood or only the snow off; both are device settings.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';

/** 25 November – 14 January, local time (26 Nov 2026, Mariia: on now; Advent doors still open by date). */
export function winterSeason(now: Date = new Date()): boolean {
  // Preview before December: EXPO_PUBLIC_WINTER_PREVIEW=1 npx expo start -c
  if (process.env.EXPO_PUBLIC_WINTER_PREVIEW === '1') return true;
  const m = now.getMonth();
  return m === 11 || (m === 10 && now.getDate() >= 25) || (m === 0 && now.getDate() <= 14);
}

export type WinterCountdown =
  | { kind: 'christmas'; days: number }
  | { kind: 'christmas_today' }
  | { kind: 'new_year'; days: number }
  | { kind: 'new_year_today' }
  | { kind: 'winter' };

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** What the card's pill says: days to Christmas (25.12), then to New Year, then just winter. */
export function winterCountdown(now: Date = new Date()): WinterCountdown {
  const y = now.getFullYear();
  const today = dayStart(now);
  const xmas = new Date(y, 11, 25).getTime();
  const ny = new Date(y + 1, 0, 1).getTime();
  const days = (t: number) => Math.round((t - today) / 86_400_000);
  if (now.getMonth() === 11) {
    if (today < xmas) return { kind: 'christmas', days: days(xmas) };
    if (today === xmas) return { kind: 'christmas_today' };
    return { kind: 'new_year', days: days(ny) };
  }
  if (now.getMonth() === 0 && now.getDate() === 1) return { kind: 'new_year_today' };
  return { kind: 'winter' };
}

interface WinterState {
  mood: boolean;
  snow: boolean;
  setMood: (on: boolean) => void;
  setSnow: (on: boolean) => void;
}

export const useWinterStore = create<WinterState>()(
  persist(
    (set) => ({
      mood: true,
      snow: true,
      setMood: (mood) => set({ mood }),
      setSnow: (snow) => set({ snow }),
    }),
    { name: 'holo-winter', storage: zustandStorage },
  ),
);

/** The mood is shown now (season and the user's switch). */
export function useWinterOn(now?: Date): { mood: boolean; snow: boolean } {
  const mood = useWinterStore((s) => s.mood);
  const snow = useWinterStore((s) => s.snow);
  const on = winterSeason(now) && mood;
  return { mood: on, snow: on && snow };
}

/** True for a dark #rrggbb background. */
export function isDarkColor(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})/i.exec(hex.trim());
  if (!m) return true;
  const n = parseInt(m[1], 16);
  const l = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return l < 128;
}
