/**
 * LiquidGlassTabBar - Apple 2026 "Liquid Glass" Style Tab Bar
 *
 * A premium floating tab bar with frosted glass effect, smooth spring animations,
 * and haptic feedback. Designed to feel like Apple's 2026 design language.
 *
 * CUSTOMIZATION GUIDE:
 * - BLUR_INTENSITY: Controls frosted glass blur (iOS). Range: 20-60. Default: 45
 * - CONTAINER_RADIUS: Outer pill radius. Range: 24-36. Default: 32
 * - CAPSULE_RADIUS: Active indicator radius. Range: 16-24. Default: 22
 * - SPRING_CONFIG: Animation feel. Adjust damping (10-20) and stiffness (80-200)
 * - TAB_BAR_HEIGHT: Total height excluding safe area. Range: 56-72. Default: 68
 * - HORIZONTAL_MARGIN: Side margins. Range: 8-20. Default: 16
 *
 * FEATURE FLAGS:
 * - ENABLE_AUTOHIDE_TABBAR: Set to true to enable scroll-based hide/show (default: false)
 */

import React, { useCallback, useEffect, useMemo } from 'react';
import { View, Text, Image, StyleSheet, Platform, Pressable, useWindowDimensions, Keyboard, AccessibilityInfo } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withSequence,
  withDelay,
  interpolate,
  interpolateColor,
  Extrapolation,
  runOnJS,
  useDerivedValue,
  SharedValue,
  ReduceMotion,
  Easing,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useTheme } from '@/hooks/useTheme';
import { LineIcon, type LineIconName } from '@/components/lux/LineIcon';
import { LUX } from '@/components/lux/tokens';
import { useLux } from '@/components/lux/kit';
import { useWinterOn } from '@/season/winter';

// ============================================================================
// CONFIGURATION - Apple 2026 Liquid Glass Design System
// ============================================================================

/** Blur intensity for iOS frosted glass effect - deeper blur for premium feel */
const BLUR_INTENSITY = 40;

/** Outer container border radius - softer, more organic */
const CONTAINER_RADIUS = 34;

/** Tab bar height (excluding safe area inset) - slightly taller for touch comfort */
const TAB_BAR_HEIGHT = 68;

/** Horizontal margin from screen edges */
const HORIZONTAL_MARGIN = 16;

/** Bottom margin above safe area */
const BOTTOM_MARGIN = -7;

/** Premium spring - buttery smooth with subtle overshoot */
const SPRING_CONFIG = {
  damping: 20,
  stiffness: 160,
  mass: 0.9,
  overshootClamping: false,
  restDisplacementThreshold: 0.001,
  restSpeedThreshold: 0.001,
};

/** Icon spring - responsive with elegant settle */
const ICON_SPRING_CONFIG = {
  damping: 14,
  stiffness: 320,
  mass: 0.4,
  overshootClamping: false,
};

/** Tap feedback spring - instant response */
const TAP_SPRING_CONFIG = {
  damping: 16,
  stiffness: 500,
  mass: 0.3,
  overshootClamping: false,
};

/** Glow pulse spring - ethereal breathing effect */
const GLOW_SPRING_CONFIG = {
  damping: 25,
  stiffness: 100,
  mass: 1,
  overshootClamping: false,
};

/** Reduced motion spring config - faster, no bounce */
const REDUCED_MOTION_SPRING = {
  damping: 20,
  stiffness: 300,
  mass: 1,
  overshootClamping: true,
};

/** Feature flag: Enable auto-hide on scroll (requires screen integration) */
export const ENABLE_AUTOHIDE_TABBAR = false;

/** Shared value for tab bar visibility (for scroll-based hiding) */
export const tabBarVisibility = { value: 1 };

// ============================================================================
// TYPES
// ============================================================================

interface TabItemProps {
  route: any;
  index: number;
  isFocused: boolean;
  /** Stable across renders (the route and index are passed back), so the memo on TabItem holds. */
  onPress: (route: any, index: number, isFocused: boolean) => void;
  onLongPress: (route: any) => void;
  label: string;
  tabWidth: number;
  activeIndex: SharedValue<number>;
  reduceMotion: boolean;
  isHoloTab?: boolean;
}

// ============================================================================
// TAB ITEM COMPONENT
// ============================================================================

const ICONS: Record<string, LineIconName> = { Home: 'home', Recipes: 'recipes', ShoppingList: 'shop', Profile: 'profile' };
const HOLO_FACE = require('@/assets/holo/poses/holo_proud.png');
/** 25 Nov 2026: Holo in his scarf while the winter mood is on. */
const HOLO_WINTER = require('@/assets/holo/holo_winter.png');

/**
 * One tab, as in the polish mockups (17 Nov 2026): a thin line icon, the label,
 * a turquoise icon and a small dot when active. Holo sits in the centre in his
 * own glass circle, glowing when you are with him. Calm, no bounce.
 */
const TabItem: React.FC<TabItemProps> = React.memo(({ route, index, isFocused, onPress, onLongPress, label, tabWidth, reduceMotion, isHoloTab }) => {
  const winterMood = useWinterOn().mood;
  const focus = useSharedValue(isFocused ? 1 : 0);
  const press = useSharedValue(1);
  useEffect(() => {
    focus.value = withTiming(isFocused ? 1 : 0, { duration: reduceMotion ? 0 : 220 });
  }, [isFocused, reduceMotion]);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));
  const dotStyle = useAnimatedStyle(() => ({ opacity: focus.value, transform: [{ scale: 0.6 + 0.4 * focus.value }] }));
  const handlePress = useCallback(() => onPress(route, index, isFocused), [onPress, route, index, isFocused]);
  const handleLongPress = useCallback(() => onLongPress(route), [onLongPress, route]);
  const pressIn = useCallback(() => {
    press.value = withTiming(0.94, { duration: 90 });
  }, []);
  const pressOut = useCallback(() => {
    press.value = withTiming(1, { duration: 140 });
  }, []);
  // Theme-aware (18 Nov 2026): LUX is the dark palette, so in light the active label was ivory on ivory.
  const p = useLux();
  const color = isFocused ? p.ink : p.dark ? p.faint : p.muted;

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={handleLongPress}
      onPressIn={pressIn}
      onPressOut={pressOut}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={label}
      hitSlop={{ top: 12, bottom: 12, left: 6, right: 6 }}
      style={[styles.tabItem, { width: tabWidth }]}
      testID={`tab-${route.name}`}
    >
      <Animated.View style={[styles.inner, pressStyle]}>
        {isHoloTab ? (
          <View style={[styles.holo, !p.dark && styles.holoLight, isFocused && styles.holoOn]}>
            <Image source={winterMood ? HOLO_WINTER : HOLO_FACE} style={styles.holoImg} resizeMode="contain" />
          </View>
        ) : (
          <>
            <LineIcon name={ICONS[route.name] ?? 'home'} size={22} color={isFocused ? p.teal : p.dark ? p.faint : p.muted} />
            <Text style={[styles.label, { color, fontWeight: isFocused ? '600' : '500' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {label}
            </Text>
            <Animated.View style={[styles.dot, dotStyle]} />
          </>
        )}
      </Animated.View>
    </Pressable>
  );
});

// ============================================================================
// MAIN TAB BAR COMPONENT
// ============================================================================

export const LiquidGlassTabBar: React.FC<BottomTabBarProps> = ({ state, descriptors, navigation }) => {
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  // On Android ensure bottom inset so tab bar and labels are fully visible (match iOS)
  const bottomInset = Platform.OS === 'android' ? Math.max(insets.bottom, 24) : insets.bottom;

  // Reduce motion preference
  const [reduceMotion, setReduceMotion] = React.useState(false);

  useEffect(() => {
    const checkReduceMotion = async () => {
      const isReduceMotionEnabled = await AccessibilityInfo.isReduceMotionEnabled();
      setReduceMotion(isReduceMotionEnabled);
    };
    checkReduceMotion();

    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);

    return () => {
      subscription.remove();
    };
  }, []);

  // Keyboard visibility state
  const [isKeyboardVisible, setKeyboardVisible] = React.useState(false);

  useEffect(() => {
    const keyboardWillShow = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardVisible(true));
    const keyboardWillHide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardVisible(false));

    return () => {
      keyboardWillShow.remove();
      keyboardWillHide.remove();
    };
  }, []);

  // Active tab index shared value for animations
  const activeIndex = useSharedValue(state.index);

  // Update active index when tab changes with premium spring
  useEffect(() => {
    if (reduceMotion) {
      activeIndex.value = withTiming(state.index, { duration: 150 });
    } else {
      activeIndex.value = withSpring(state.index, SPRING_CONFIG);
    }
  }, [state.index, reduceMotion]);

  // Calculate tab dimensions
  const containerWidth = screenWidth - HORIZONTAL_MARGIN * 2;
  const tabWidth = containerWidth / state.routes.length;

  // Tab bar visibility animation for keyboard
  const tabBarTranslateY = useSharedValue(0);

  useEffect(() => {
    const targetY = isKeyboardVisible ? TAB_BAR_HEIGHT + bottomInset + 20 : 0;
    if (reduceMotion) {
      tabBarTranslateY.value = withTiming(targetY, { duration: 200 });
    } else {
      tabBarTranslateY.value = withSpring(targetY, SPRING_CONFIG);
    }
  }, [isKeyboardVisible, reduceMotion, bottomInset]);

  // Animated container style
  const containerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: tabBarTranslateY.value }],
  }));

  // Trigger haptic feedback
  const triggerHaptic = useCallback(() => {
    if (Platform.OS === 'ios') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else {
      Haptics.selectionAsync();
    }
  }, []);

  // Handle tab press
  const handleTabPress = useCallback(
    (route: any, index: number, isFocused: boolean) => {
      const event = navigation.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });

      if (!isFocused && !event.defaultPrevented) {
        triggerHaptic();
        navigation.navigate(route.name, route.params);
      }
    },
    [navigation, triggerHaptic],
  );

  // Handle tab long press
  const handleTabLongPress = useCallback(
    (route: any) => {
      navigation.emit({
        type: 'tabLongPress',
        target: route.key,
      });
    },
    [navigation],
  );

  // Don't render if keyboard is visible (optional behavior)
  if (isKeyboardVisible && Platform.OS === 'android') {
    return null;
  }

  // A screen hides the bar the standard way: options.tabBarStyle = { display: 'none' }.
  const focusedTabBarStyle = StyleSheet.flatten(descriptors[state.routes[state.index]?.key]?.options.tabBarStyle) as { display?: string } | undefined;
  if (focusedTabBarStyle?.display === 'none') {
    return null;
  }

  return (
    <Animated.View
      style={[
        styles.container,
        containerAnimatedStyle,
        {
          bottom: BOTTOM_MARGIN + bottomInset,
          left: HORIZONTAL_MARGIN,
          right: HORIZONTAL_MARGIN,
        },
      ]}
    >
      {/* Premium frosted glass background */}
      {Platform.OS === 'ios' ? (
        <>
          <BlurView intensity={BLUR_INTENSITY} tint={isLight ? 'light' : 'dark'} style={[styles.blurBackground, { borderRadius: CONTAINER_RADIUS }]} />
          {/* Light (18 Nov 2026, Mariia): an ivory veil over the blur, so photos under the bar never turn it muddy. */}
          <View pointerEvents="none" style={[styles.blurBackground, { borderRadius: CONTAINER_RADIUS, backgroundColor: isLight ? 'rgba(248,251,252,0.82)' : 'rgba(18,20,20,0.62)' }]} />
        </>
      ) : (
        // Android glasmorphism - subtle glass effect
        <View
          style={[
            styles.androidBackground,
            {
              borderRadius: CONTAINER_RADIUS,
              backgroundColor: isLight ? 'rgba(248, 251, 252, 0.94)' : 'rgba(20, 20, 22, 0.88)',
            },
          ]}
        />
      )}

      {/* Subtle glass overlay */}
      <LinearGradient
        colors={
          isLight ? ['rgba(255, 255, 255, 0.3)', 'rgba(255, 255, 255, 0.15)', 'rgba(255, 255, 255, 0.2)'] : ['rgba(255, 255, 255, 0.04)', 'rgba(255, 255, 255, 0.02)', 'rgba(255, 255, 255, 0.03)']
        }
        locations={[0, 0.5, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[styles.glassOverlay, { borderRadius: CONTAINER_RADIUS }]}
        pointerEvents="none"
      />

      {/* Top edge highlight - removed to eliminate line above nav */}

      {/* Hairline border for glass edge effect */}
      <View
        pointerEvents="none"
        style={[
          styles.borderOverlay,
          {
            borderRadius: CONTAINER_RADIUS,
            borderColor: isLight ? 'rgba(20, 22, 21, 0.07)' : 'rgba(255, 255, 255, 0.09)',
          },
        ]}
      />

      {/* Inner shadow for depth */}
      <View
        style={[
          styles.innerShadow,
          {
            borderRadius: CONTAINER_RADIUS,
            shadowColor: isLight ? '#000' : '#000',
          },
        ]}
        pointerEvents="none"
      />

      {/* Tab items */}
      <View style={styles.tabsContainer}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label = options.tabBarLabel !== undefined ? String(options.tabBarLabel) : options.title !== undefined ? options.title : route.name;

          const isFocused = state.index === index;
          const isHoloTab = route.name === 'Holo';

          return (
            <TabItem
              key={route.key}
              route={route}
              index={index}
              isFocused={isFocused}
              onPress={handleTabPress}
              onLongPress={handleTabLongPress}
              label={label}
              tabWidth={tabWidth}
              activeIndex={activeIndex}
              reduceMotion={reduceMotion}
              isHoloTab={isHoloTab}
            />
          );
        })}
      </View>
    </Animated.View>
  );
};

// ============================================================================
// STYLES
// ============================================================================

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    height: TAB_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    // Floating shadow
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 12,
    },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 14,
  },
  blurBackground: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  androidBackground: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  glassOverlay: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  borderOverlay: {
    ...StyleSheet.absoluteFill,
    borderWidth: 0.5,
    overflow: 'hidden',
  },
  innerShadow: {
    ...StyleSheet.absoluteFill,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    overflow: 'hidden',
  },
  tabsContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    height: '100%',
    zIndex: 10,
  },
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
  },
  inner: { alignItems: 'center', justifyContent: 'center', gap: 4 },
  label: { fontSize: 10, letterSpacing: 0.2, textAlign: 'center' },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: LUX.teal },
  holo: { width: 40, height: 40, borderRadius: 20, backgroundColor: LUX.holoBg, borderWidth: 1, borderColor: LUX.holoRing, alignItems: 'center', justifyContent: 'center' },
  // Light (19 Nov, Mariia: "not a black round"): a porcelain disc with a turquoise hairline.
  holoLight: { backgroundColor: '#FFFFFF', borderColor: 'rgba(46,196,182,0.45)', shadowColor: '#2EC4B6', shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  holoOn: { borderColor: 'rgba(46,196,182,0.55)', shadowColor: LUX.teal, shadowOpacity: 0.45, shadowRadius: 11, shadowOffset: { width: 0, height: 0 } },
  holoImg: { width: 28, height: 28 },
});

export default LiquidGlassTabBar;
