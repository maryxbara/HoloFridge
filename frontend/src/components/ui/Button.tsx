/**
 * Button Component
 * Primary, Secondary, and Ghost button variants
 */

import React from 'react';
import {
  TouchableOpacity,
  View,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
  StyleProp,
  Platform,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@/hooks/useTheme';
import { shadows } from '@/theme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import {
  PRESSED_OPACITY,
  PRESSED_SCALE,
  PRESS_IN_TIMING,
  PRESS_OUT_TIMING,
  REDUCED_TIMING,
} from '@/theme/motion';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'small' | 'medium' | 'large';
export type ButtonIcon = React.ComponentProps<typeof Ionicons>['name'];

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  /** Optional leading Ionicons glyph, tinted to match the label. */
  icon?: ButtonIcon;
  /** Optional leading element before the label (Analytics: the Holo hologram); wins over `icon`. */
  leading?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  textStyle?: TextStyle;
  /** When set, renders a TourAnchor with this id over the button. */
  tourAnchorId?: string;
}

export const Button: React.FC<ButtonProps> = React.memo(({
  title,
  onPress,
  variant = 'primary',
  size = 'medium',
  disabled = false,
  loading = false,
  icon,
  leading,
  style,
  textStyle,
  tourAnchorId,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  const reduceMotion = useReduceMotion();
  const pressed = useSharedValue(0);

  const handlePressIn = () => {
    pressed.value = withTiming(1, reduceMotion ? REDUCED_TIMING : PRESS_IN_TIMING);
  };

  const handlePressOut = () => {
    pressed.value = withTiming(0, reduceMotion ? REDUCED_TIMING : PRESS_OUT_TIMING);
  };

  const pressAnimatedStyle = useAnimatedStyle(() => {
    const progress = pressed.value;
    return {
      opacity: 1 - progress * (1 - PRESSED_OPACITY),
      transform: [{ scale: reduceMotion ? 1 : 1 - progress * (1 - PRESSED_SCALE) }],
    };
  }, [reduceMotion]);

  const getButtonStyle = (): ViewStyle => {
    // The polish pass (17 Nov): every button is a pill.
    const baseStyle: ViewStyle = {
      borderRadius: 999,
      paddingVertical: size === 'small' ? 12 : size === 'large' ? 20 : 16,
      paddingHorizontal: size === 'small' ? 20 : size === 'large' ? 32 : 24,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 48,
    };

    const isDark = colors.scheme === 'dark';

    if (variant === 'primary') {
      return {
        ...baseStyle,
        // Dark: the boards' turquoise #2EC4B6 with ink-dark text, a soft glow.
        backgroundColor: isDark ? '#2EC4B6' : colors.deepTurquoise,
        ...(isDark ? theme.shadows.glowTurquoise : shadows.light.glowTurquoise),
      };
    }

    if (variant === 'secondary') {
      const isAndroid = Platform.OS === 'android';
      if (!isDark) {
        // Light: outlined turquoise so a secondary action under a primary CTA
        // reads as "second", not as a twin of the solid primary fill. Matches
        // the outline pattern already used for swap actions in Recipe Detail.
        return {
          ...baseStyle,
          backgroundColor: 'transparent',
          borderWidth: 1.4,
          borderColor: colors.deepTurquoise,
        };
      }
      void isAndroid;
      return {
        ...baseStyle,
        // Dark (polish pass, 17 Nov): quiet glass with a hairline, as on every board.
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.12)',
      };
    }

    // Ghost
    return {
      ...baseStyle,
      backgroundColor: 'transparent',
    };
  };

  const getTextStyle = (): TextStyle => {
    const baseStyle: TextStyle = {
      fontSize: size === 'small' ? 14 : size === 'large' ? 18 : 16,
      fontWeight: '600',
      // Android-specific: remove extra font padding for consistent text rendering
      ...(Platform.OS === 'android' && {
        includeFontPadding: false,
        textAlignVertical: 'center',
      }),
    };

    const isDark = colors.scheme === 'dark';

    if (variant === 'primary') {
      return { ...baseStyle, color: isDark ? '#062523' : colors.whiteGlacier };
    }

    if (variant === 'secondary') {
      return {
        ...baseStyle,
        color: isDark ? '#F4F2EC' : colors.deepTurquoise,
      };
    }

    return { ...baseStyle, color: isDark ? '#5ED6CB' : colors.deepTurquoise };
  };

  const buttonStyle = disabled || loading 
    ? [getButtonStyle(), style, { opacity: 0.5 }]
    : [getButtonStyle(), style];

  const resolvedTextStyle: TextStyle = { ...getTextStyle(), ...textStyle };
  const iconSize = size === 'small' ? 16 : size === 'large' ? 20 : 18;

  return (
    <Animated.View style={pressAnimatedStyle}>
      <TouchableOpacity
        style={buttonStyle}
        onPress={onPress}
        disabled={disabled || loading}
        activeOpacity={1}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
      >
        {loading ? (
          <ActivityIndicator
            color={variant === 'primary' ? (colors.scheme === 'dark' ? '#062523' : colors.whiteGlacier) : variant === 'secondary' && colors.scheme === 'dark' ? '#F4F2EC' : colors.deepTurquoise}
          />
        ) : leading ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {leading}
            {/* A label that wraps (German "Ask Holo for my activity report") is
                centred in its own box, not ragged-left beside the hologram. */}
            <FitText style={[resolvedTextStyle, { flexShrink: 1, textAlign: 'center' }]}>{title}</FitText>
          </View>
        ) : icon ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name={icon} size={iconSize} color={resolvedTextStyle.color as string} />
            <FitText style={resolvedTextStyle}>{title}</FitText>
          </View>
        ) : (
          <FitText style={resolvedTextStyle}>{title}</FitText>
        )}
        {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
      </TouchableOpacity>
    </Animated.View>
  );
});

Button.displayName = 'Button';

