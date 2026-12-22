/**
 * Pressable Scale
 *
 * The standard press feel for the app: the surface sinks slightly and dims,
 * quickly on the way in and slower on the way out so a release feels like the
 * button is settling rather than snapping back. No colour change — a tint flash
 * is what makes a press read as cheap.
 *
 * The animated style is applied to the Pressable itself rather than to a
 * wrapper view, so dropping this in place of a TouchableOpacity leaves the
 * layout tree unchanged.
 */

import React, { useCallback } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import {
  PRESSED_OPACITY,
  PRESSED_SCALE,
  PRESS_IN_TIMING,
  PRESS_OUT_TIMING,
  REDUCED_TIMING,
} from '@/theme/motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  /** Accepted so this can stand in for a TouchableOpacity; the press animation replaces it. */
  activeOpacity?: number;
  children?: React.ReactNode;
}

export const PressableScale = React.memo(
  React.forwardRef<React.ComponentRef<typeof Pressable>, PressableScaleProps>(
    ({ style, activeOpacity: _activeOpacity, onPressIn, onPressOut, disabled, children, ...rest }, ref) => {
      const reduceMotion = useReduceMotion();
      const pressed = useSharedValue(0);

      const handlePressIn = useCallback(
        (event: Parameters<NonNullable<PressableProps['onPressIn']>>[0]) => {
          pressed.value = withTiming(1, reduceMotion ? REDUCED_TIMING : PRESS_IN_TIMING);
          onPressIn?.(event);
        },
        [onPressIn, reduceMotion],
      );

      const handlePressOut = useCallback(
        (event: Parameters<NonNullable<PressableProps['onPressOut']>>[0]) => {
          pressed.value = withTiming(0, reduceMotion ? REDUCED_TIMING : PRESS_OUT_TIMING);
          onPressOut?.(event);
        },
        [onPressOut, reduceMotion],
      );

      const animatedStyle = useAnimatedStyle(() => {
        const progress = pressed.value;
        return {
          opacity: 1 - progress * (1 - PRESSED_OPACITY),
          transform: [{ scale: reduceMotion ? 1 : 1 - progress * (1 - PRESSED_SCALE) }],
        };
      }, [reduceMotion]);

      return (
        <AnimatedPressable
          ref={ref}
          style={[style, animatedStyle]}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          disabled={disabled}
          {...rest}
        >
          {children}
        </AnimatedPressable>
      );
    },
  ),
);

PressableScale.displayName = 'PressableScale';
