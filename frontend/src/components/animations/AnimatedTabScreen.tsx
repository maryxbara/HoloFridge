/**
 * Animated Tab Screen Wrapper
 * Fade + rise when a tab gains focus, matching the screen-open motion used by
 * pushed stack screens so switching tabs and pushing a screen feel the same.
 * A screen that is merely covered by a stack push is left untouched — the stack
 * card animates over it, and it must stay visible underneath.
 */

import React from 'react';
import { StyleSheet, ViewStyle } from 'react-native';
import { useNavigationState, useRoute } from '@react-navigation/native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { REDUCED_TIMING, SCREEN_IN_TIMING, SCREEN_RISE_DISTANCE } from '@/theme/motion';

interface AnimatedTabScreenProps {
  children: React.ReactNode;
  style?: ViewStyle;
}

/** Longest the enter fade may take before the page is simply shown. */
export const SETTLE_MS = 700;

/** Visible on first paint when this instance is already the active tab.
 *  Starting at 0 after a stack remount left a blank page until another tab switch. */
export function initialTabProgress(isActiveRoute: boolean): number {
  return isActiveRoute ? 1 : 0;
}

/** Play the fade only when this instance switches from inactive → active. */
export function shouldPlayTabEnter(wasActive: boolean, isActiveRoute: boolean): boolean {
  return isActiveRoute && !wasActive;
}

export const AnimatedTabScreen: React.FC<AnimatedTabScreenProps> = React.memo(({
  children,
  style,
}) => {
  const reduceMotion = useReduceMotion();
  const route = useRoute();

  // Focused within the screen's *own* navigator only. useIsFocused also turns
  // false when an ancestor moves away — the root stack pushing a screen over the
  // tabs — and that is not a tab switch: the tab stays underneath the incoming
  // card for the whole transition. Resetting to 0 there blanked it, so the push
  // showed the bare stack background and tab bar until the new card had faded in.
  //
  // Keyed on navigation *state* rather than on catching a focus event, so a
  // screen that never saw the event — anything that suspends a subtree destroys
  // the listeners inside it — still fades in the moment it renders again.
  const isActiveRoute = useNavigationState(
    (state) => state.routes[state.index]?.key === route.key,
  );

  const progress = useSharedValue(initialTabProgress(isActiveRoute));
  const wasActive = React.useRef(isActiveRoute);

  // Nothing happens on blur: an inactive tab is hidden by the tab navigator, and
  // a screen covered by a push must keep rendering at full opacity. The fade
  // from 0 plays only on a real tab switch (inactive → active). A remount that
  // is already the active route (popping a stack screen that had detached Main)
  // stays at 1 — otherwise the page stays blank until the user changes tabs.
  React.useEffect(() => {
    const playEnter = shouldPlayTabEnter(wasActive.current, isActiveRoute);
    wasActive.current = isActiveRoute;
    if (!isActiveRoute) return;
    if (playEnter) {
      progress.value = 0;
      progress.value = withTiming(1, reduceMotion ? REDUCED_TIMING : SCREEN_IN_TIMING);
      // 18 Dec 2026: a fade cut short (a heavy first render, a jump into the tab
      // from another screen) once left the page at 0 opacity — a blank Recipes.
      // Whatever happens to the animation, the active tab ends fully visible.
      const settle = setTimeout(() => { progress.value = 1; }, SETTLE_MS);
      return () => clearTimeout(settle);
    }
    progress.value = 1;
    return undefined;
  }, [isActiveRoute, reduceMotion, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      { translateY: reduceMotion ? 0 : (1 - progress.value) * SCREEN_RISE_DISTANCE },
    ],
  }), [reduceMotion]);

  return (
    <Animated.View style={[styles.container, style, animatedStyle]}>
      {children}
    </Animated.View>
  );
});

AnimatedTabScreen.displayName = 'AnimatedTabScreen';

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
