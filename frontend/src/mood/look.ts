/**
 * How each mood looks on the header Holo
 * (mockup 6). Calm, and no mood at all, are the header Holo exactly as before.
 * Asleep has a quiet cool glow and is not greyed, since the sleeping art is
 * shown then; sleepy, on the normal art, is grey. In the morning he glows brighter.
 */

import type { DayPart, HomeMood } from './holoMood';

export interface MoodLook {
  /** Undefined keeps the hologram's own pale mint glow. */
  glowColor?: string;
  glowIntensity: number;
  desaturate: boolean;
}

/** The hologram's glow strength today (HoloTrigger's default). */
export const DEFAULT_GLOW_INTENSITY = 0.8;

export function moodLook(mood: HomeMood | null, colors: { warning: string; info: string }, part: DayPart = 'day'): MoodLook {
  const look = dayLook(mood, colors);
  return part === 'morning' && mood !== 'sleepy' && mood !== 'asleep' ? { ...look, glowIntensity: 1 } : look;
}

function dayLook(mood: HomeMood | null, colors: { warning: string; info: string }): MoodLook {
  switch (mood) {
    case 'glowing':
      return { glowIntensity: 1, desaturate: false };
    case 'watchful':
      return { glowColor: colors.warning, glowIntensity: DEFAULT_GLOW_INTENSITY, desaturate: false };
    case 'sleepy':
      return { glowIntensity: 0.3, desaturate: true };
    case 'asleep':
      return { glowColor: colors.info, glowIntensity: 0.3, desaturate: false };
    default:
      return { glowIntensity: DEFAULT_GLOW_INTENSITY, desaturate: false };
  }
}
