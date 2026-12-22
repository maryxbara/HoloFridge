/**
 * ChatScrollButtons — floating scroll-to-top / scroll-to-bottom chevrons for the
 * Holo chat. Glassmorphic circular buttons that fade in/out based on the current
 * scroll position (driven entirely by the parent via `visibleUp` / `visibleDown`).
 *
 * Dumb, prop-driven and self-contained: it only renders the two buttons, handles
 * its own fade + press-glow animations, and calls back on tap. No scroll logic,
 * no layout assumptions beyond floating on the right edge above the input bar.
 */

import React from 'react';
import {
  StyleSheet,
  Platform,
  Animated as RNAnimated,
  TouchableOpacity,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';

interface ChatScrollButtonsProps {
  visibleUp: boolean;
  visibleDown: boolean;
  onUp: () => void;
  onDown: () => void;
  isLight: boolean;
  accentColor: string;
  /** Distance from the bottom of the chat area (already includes safe area). */
  bottomOffset: number;
}

const SIZE = 40;
const FADE_DURATION = 200;

interface ScrollChevronButtonProps {
  visible: boolean;
  direction: 'up' | 'down';
  onPress: () => void;
  isLight: boolean;
  accentColor: string;
}

const ScrollChevronButton: React.FC<ScrollChevronButtonProps> = ({
  visible,
  direction,
  onPress,
  isLight,
  accentColor,
}) => {
  const opacity = React.useRef(new RNAnimated.Value(visible ? 1 : 0)).current;
  const glow = React.useRef(new RNAnimated.Value(0)).current;

  React.useEffect(() => {
    RNAnimated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: FADE_DURATION,
      useNativeDriver: true,
    }).start();
  }, [visible, opacity]);

  const handlePressIn = () => {
    RNAnimated.timing(glow, {
      toValue: 1,
      duration: 120,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    RNAnimated.timing(glow, {
      toValue: 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  };

  // Match iOS glass on both platforms. Android BlurView is unreliable and
  // elevation draws a hard octagon halo, so Android uses a frosted solid that
  // reads like the iOS blur (white edge, no turquoise frame).
  const surfaceStyle = {
    backgroundColor: isLight
      ? Platform.OS === 'ios'
        ? 'rgba(255, 255, 255, 0.42)'
        : 'rgba(255, 255, 255, 0.88)'
      : Platform.OS === 'ios'
        ? 'rgba(255, 255, 255, 0.06)'
        : 'rgba(255, 255, 255, 0.10)',
    borderColor: isLight
      ? 'rgba(255, 255, 255, 0.55)'
      : 'rgba(255, 255, 255, 0.12)',
  };

  const chevron = (
    <Ionicons
      name={direction === 'up' ? 'chevron-up' : 'chevron-down'}
      size={17}
      color={isLight ? 'rgba(13, 59, 60, 0.75)' : 'rgba(255, 255, 255, 0.82)'}
    />
  );

  return (
    <RNAnimated.View
      style={[styles.buttonWrapper, { opacity }]}
      pointerEvents={visible ? 'auto' : 'none'}
    >
      {/* Turquoise glow — only visible while pressed */}
      <RNAnimated.View
        pointerEvents="none"
        style={[
          styles.glow,
          {
            backgroundColor: accentColor,
            opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0, 0.22] }),
          },
        ]}
      />
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={styles.touchable}
        accessibilityRole="button"
      >
        {Platform.OS === 'ios' ? (
          <BlurView
            intensity={isLight ? 24 : 18}
            tint={isLight ? 'light' : 'dark'}
            style={[styles.button, surfaceStyle]}
          >
            {chevron}
          </BlurView>
        ) : (
          <View style={[styles.button, surfaceStyle]}>
            {chevron}
          </View>
        )}
      </TouchableOpacity>
    </RNAnimated.View>
  );
};

export const ChatScrollButtons: React.FC<ChatScrollButtonsProps> = ({
  visibleUp,
  visibleDown,
  onUp,
  onDown,
  isLight,
  accentColor,
  bottomOffset,
}) => {
  return (
    <View style={[styles.container, { bottom: bottomOffset }]} pointerEvents="box-none">
      <ScrollChevronButton
        visible={visibleUp}
        direction="up"
        onPress={onUp}
        isLight={isLight}
        accentColor={accentColor}
      />
      <ScrollChevronButton
        visible={visibleDown}
        direction="down"
        onPress={onDown}
        isLight={isLight}
        accentColor={accentColor}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    right: 16,
    alignItems: 'center',
    gap: 12,
    zIndex: 20,
  },
  buttonWrapper: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    // Soft, diffuse resting shadow for a premium floating feel.
    // Android: no elevation — it draws a hard rectangular/octagon halo behind
    // circular views; the frosted fill + white edge matches iOS glass instead.
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.14,
        shadowRadius: 14,
      },
      android: {
        elevation: 0,
      },
    }),
  },
  touchable: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
  },
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    top: -4,
    left: -4,
    right: -4,
    bottom: -4,
    borderRadius: (SIZE + 8) / 2,
    ...Platform.select({
      ios: {
        shadowColor: '#32C0B5',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.7,
        shadowRadius: 10,
      },
      android: {
        elevation: 0,
      },
    }),
  },
});

export default ChatScrollButtons;
