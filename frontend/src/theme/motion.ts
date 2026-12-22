/**
 * Motion Tokens
 *
 * One source of truth for every entrance, sheet and press animation so the app
 * moves with a single, consistent weight instead of each screen inventing its
 * own timing.
 *
 * Only transform/opacity values live here — they are the properties the native
 * animation driver can handle off the JS thread. Never drive width/height/top
 * from these tokens.
 */

import { Easing } from 'react-native-reanimated';
import type { WithSpringConfig, WithTimingConfig } from 'react-native-reanimated';

/** Ease-out-quint feel: quick start, long soft landing. */
export const EASE_OUT_QUINT = Easing.bezier(0.22, 1, 0.36, 1);
/** The same curve mirrored, for departures: soft start, quick exit. */
export const EASE_IN_QUINT = Easing.bezier(0.64, 0, 0.78, 0);

export const MOTION_DURATION = {
  screenIn: 300,
  /**
   * Departures run shorter than arrivals — waiting for something to leave reads
   * as lag — and 250 is also what iOS gives the keyboard, so a sheet dismissed
   * along with the keyboard lands at the same moment it does.
   */
  screenOut: 250,
  pressIn: 120,
  pressOut: 180,
  /** Reduced-motion replacement for every animation above. */
  reduced: 150,
} as const;

/** Distance a screen or card rises through as it fades in. */
export const SCREEN_RISE_DISTANCE = 14;
export const CARD_RISE_DISTANCE = 12;
/** Sheets travel further than a page so the arrival still reads as "presented". */
export const SHEET_RISE_DISTANCE = 24;

export const SCREEN_IN_TIMING: WithTimingConfig = {
  duration: MOTION_DURATION.screenIn,
  easing: EASE_OUT_QUINT,
};

export const SCREEN_OUT_TIMING: WithTimingConfig = {
  duration: MOTION_DURATION.screenOut,
  easing: EASE_IN_QUINT,
};

export const PRESS_IN_TIMING: WithTimingConfig = {
  duration: MOTION_DURATION.pressIn,
  easing: EASE_OUT_QUINT,
};

export const PRESS_OUT_TIMING: WithTimingConfig = {
  duration: MOTION_DURATION.pressOut,
  easing: EASE_OUT_QUINT,
};

/** The single animation reduced motion is allowed to use. */
export const REDUCED_TIMING: WithTimingConfig = {
  duration: MOTION_DURATION.reduced,
  easing: Easing.linear,
};

/**
 * Bottom-sheet spring.
 *
 * mass 0.9 rather than 1 is what keeps the overshoot inside its 2% budget:
 * the damping ratio is damping / (2 * sqrt(stiffness * mass)) = 0.785, which
 * peaks ~1.9% past the resting position. At mass 1 the same damping lands at
 * 0.71 and bounces ~4%, which reads as cheap.
 */
export const SHEET_SPRING: WithSpringConfig = {
  damping: 20,
  stiffness: 180,
  mass: 0.9,
};

export const PRESSED_SCALE = 0.97;
export const PRESSED_OPACITY = 0.9;

const STAGGER_STEP = 40;
/** Rows past this index appear instantly — a long list must never feel gated. */
const STAGGER_MAX_ITEMS = 8;

export const getStaggerDelay = (index: number): number =>
  index < STAGGER_MAX_ITEMS ? index * STAGGER_STEP : 0;

export const isStaggered = (index: number): boolean => index < STAGGER_MAX_ITEMS;
