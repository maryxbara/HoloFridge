/**
 * Reduce Motion
 *
 * Reanimated's own `useReducedMotion` snapshots the setting at app start and
 * never updates, so a user who turns Reduce Motion on from Control Center keeps
 * getting full animations until they relaunch. This reads the same value for
 * the first render, then follows the OS setting live.
 */

import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion as useReanimatedReducedMotion } from 'react-native-reanimated';

export function useReduceMotion(): boolean {
  const initial = useReanimatedReducedMotion();
  const [reduceMotion, setReduceMotion] = useState(initial);

  useEffect(() => {
    let cancelled = false;

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (!cancelled) setReduceMotion(enabled);
      })
      .catch(() => {
        // Platform can't report it — keep the launch-time value.
      });

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled) => setReduceMotion(enabled),
    );

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, []);

  return reduceMotion;
}
