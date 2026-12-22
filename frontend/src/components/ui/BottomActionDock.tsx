/**
 * BottomActionDock
 * Shared container for the sticky primary-action bar at the bottom of a screen.
 *
 * The button floats over the scrolling content. A solid or blurred background
 * draws a hard seam across the full screen width where the dock meets the
 * scroll area, so instead the dock lays down a vertical fade that starts fully
 * transparent at the top and settles into the screen background colour at the
 * bottom. Content passing behind the button mid-scroll is quieted without any
 * visible edge.
 *
 * Two things must not come back here:
 * - `overflow: 'hidden'`, which masks the fade's soft top edge, clips the
 *   button's own glow at the dock bounds and cuts off the spill below.
 * - a top hairline or a shadow on the container, which are seams by definition.
 *
 * The fade also has to run all the way to the physical bottom of the screen,
 * hence the spill block: a dock inside a bottom-inset container ends above the
 * screen edge, and the gradient's last colour would draw a seam there.
 *
 * `bottom` lifts the button without detaching the fade from the screen edge:
 * the container is always anchored at the bottom and the offset is re-applied
 * as padding, so the gradient still reaches the very bottom of the screen.
 */

import React from 'react';
import { StyleSheet, View, type ViewStyle, type StyleProp } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Reanimated, { type AnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';

/**
 * Mirrors the bottom of `ScreenBackground`'s gradient so the fade resolves into
 * the backdrop it sits on. It never reaches full opacity — the screen's soft
 * corner glows stay visible through it, which is what keeps the fade invisible.
 */
const FADE_LIGHT = ['rgba(245,247,250,0)', 'rgba(245,247,250,0.70)', 'rgba(245,247,250,0.92)'] as const;
const FADE_DARK = ['rgba(15,15,15,0)', 'rgba(15,15,15,0.70)', 'rgba(15,15,15,0.92)'] as const;
const FADE_LOCATIONS = [0, 0.55, 1] as const;

/**
 * Extra height above the button, used only by the gradient. Without it the fade
 * would have to reach full strength within the button's own band, which is both
 * abrupt and leaves content legible right where it collides with the button.
 * The runway is cancelled out by padding so the button does not move.
 */
const FADE_RUNWAY = 56;

/**
 * Bottom padding a scrollable needs so its last row clears the floating button
 * instead of ending up underneath it. `height` alone under-reports the dock:
 * the button is taller than the dock's content box and `bottom` lifts it
 * further up the screen.
 */
export const getDockScrollPadding = (height: number, bottom = 0, gap = 16) =>
  height + bottom + gap;

interface BottomActionDockProps {
  /** Height of the dock's content area, including the bottom safe-area inset. */
  height: number;
  /** Distance the button sits above the bottom of the parent. */
  bottom?: number;
  /** Extra styles; accepts Reanimated animated styles for slide-out behaviour. */
  style?: StyleProp<AnimatedStyle<ViewStyle>>;
  pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only';
  children: React.ReactNode;
}

export const BottomActionDock: React.FC<BottomActionDockProps> = ({
  height,
  bottom = 0,
  style,
  pointerEvents = 'auto',
  children,
}) => {
  const { colors } = useTheme();
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  const fade = isLight ? FADE_LIGHT : FADE_DARK;

  return (
    <Reanimated.View
      pointerEvents="box-none"
      style={[styles.container, { height: height + bottom + FADE_RUNWAY }, style]}
    >
      <LinearGradient
        colors={fade}
        locations={FADE_LOCATIONS}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {/* Mounted inside a bottom-inset container, the dock's own bottom sits
          above the screen edge and the gradient's last colour ends in a hard
          line across the safe-area strip. This carries that exact colour on to
          the edge; where the dock already reaches it, the block falls
          off-screen and changes nothing. */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: -insets.bottom,
          height: insets.bottom,
          backgroundColor: fade[fade.length - 1],
        }}
      />
      {/* The runway above stays untouchable, so the dock captures taps over the
          same band it always did and the content behind it stays reachable. */}
      <View
        pointerEvents={pointerEvents}
        style={[styles.content, { height: height + bottom, paddingBottom: bottom }]}
      >
        {children}
      </View>
    </Reanimated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  content: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
});

export default BottomActionDock;
