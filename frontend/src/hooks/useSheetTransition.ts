/**
 * Sheet Transition
 *
 * `useSheetEntrance` with a departure attached, for sheets the user types into.
 *
 * Two things make those different from a sheet that is only read. First, a
 * react-native Modal plays its own exit only while it stays mounted, and these
 * sheets are mounted conditionally (`{editing && <Sheet />}`), so their exit
 * never ran at all and they blinked out of existence. This hook runs the
 * departure itself and tells the caller when the sheet is off screen and safe to
 * unmount, which is the point at which the conditional may go false.
 *
 * Second, a sheet that autofocuses a field is anchored to the top of the
 * keyboard, so the keyboard is half of its motion. Starting the dismissal at the
 * same instant as the exit is what makes the card and the keyboard read as one
 * movement instead of the card waiting for the keyboard to get out of the way.
 * Both take about a quarter of a second.
 *
 * Returns styles rather than a wrapper component, for the same reason
 * `useSheetEntrance` does: they go on the nodes that already exist, so nothing
 * about the sheet's layout changes.
 */

import { useCallback, useEffect, useRef } from 'react';
import { KeyboardController } from 'react-native-keyboard-controller';
import {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import {
  MOTION_DURATION,
  REDUCED_TIMING,
  SCREEN_IN_TIMING,
  SCREEN_OUT_TIMING,
  SHEET_RISE_DISTANCE,
  SHEET_SPRING,
} from '@/theme/motion';

/** How long after the animation should have ended we stop waiting for it. */
const SETTLE_GRACE = 120;

export function useSheetTransition() {
  const reduceMotion = useReduceMotion();
  const opacity = useSharedValue(0);
  const travel = useSharedValue(1);

  // A sheet stuck half-closed is a frozen app, so the exit is guarded three
  // ways: `closing` makes a second Done tap a no-op, `settled` makes the handover
  // to the caller happen exactly once, and the timer below covers an animation
  // callback that never arrives.
  const closing = useRef(false);
  const settled = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // Reduce Motion can flip mid-exit; the departure owns the values from the
    // moment it starts.
    if (closing.current) return;
    opacity.value = withTiming(1, reduceMotion ? REDUCED_TIMING : SCREEN_IN_TIMING);
    travel.value = reduceMotion ? 0 : withSpring(0, SHEET_SPRING);
  }, [reduceMotion]);

  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [],
  );

  /** Play the departure, then hand back to `onClosed` — where the sheet unmounts. */
  const close = useCallback(
    (onClosed: () => void) => {
      if (closing.current) return;
      closing.current = true;

      const settle = () => {
        if (settled.current) return;
        settled.current = true;
        if (settleTimer.current) clearTimeout(settleTimer.current);
        onClosed();
      };

      // Now, not once the card has left: the keyboard is the larger half of the
      // movement, and the two have to travel together.
      KeyboardController.dismiss().catch(() => {
        // Nothing focused, or the platform refused — the card still leaves.
      });

      const duration = reduceMotion ? MOTION_DURATION.reduced : MOTION_DURATION.screenOut;
      const timing = reduceMotion ? REDUCED_TIMING : SCREEN_OUT_TIMING;
      opacity.value = withTiming(0, timing);
      travel.value = withTiming(1, timing, (finished) => {
        if (finished) runOnJS(settle)();
      });

      settleTimer.current = setTimeout(settle, duration + SETTLE_GRACE);
    },
    [reduceMotion],
  );

  /** For the dimmed layer behind the sheet, so the screen settles rather than wipes. */
  const dimStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  /**
   * For the sheet itself. Translate only — a bottom sheet scaled from its centre
   * lifts its own bottom edge off the screen and shows a gap underneath.
   */
  const sheetStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: travel.value * SHEET_RISE_DISTANCE }],
  }));

  return { dimStyle, sheetStyle, close };
}
