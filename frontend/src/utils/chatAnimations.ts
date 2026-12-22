/**
 * Chat Animation Utilities
 * Reusable animation helpers for chat UI components
 */

import { useSharedValue, useAnimatedStyle, withSpring, withTiming, withDelay, withSequence, Easing } from 'react-native-reanimated';
import { useEffect } from 'react';
import { Platform } from 'react-native';

export interface AnimationConfig {
  delay?: number;
  duration?: number;
  damping?: number;
  stiffness?: number;
  mass?: number;
}

const DEFAULT_SPRING_CONFIG = {
  damping: 15,
  stiffness: 150,
  mass: 0.8,
};

// Android: Ultra-soft spring for luxurious Apple-style 2026 feel
// Higher damping = smoother deceleration, no bounce
// Lower stiffness = gentler, more elegant motion
const ANDROID_SPRING_CONFIG = {
  damping: 28,
  stiffness: 80,
  mass: 1.0,
};

// Get platform-specific spring config
const getPlatformSpringConfig = () => {
  return Platform.OS === 'android' ? ANDROID_SPRING_CONFIG : DEFAULT_SPRING_CONFIG;
};

/**
 * Hook for message bubble entrance animation
 */
export function useMessageBubbleAnimation(
  index: number = 0,
  isUser: boolean = false,
  config?: AnimationConfig
) {
  const fadeAnim = useSharedValue(0);
  // Android: Smaller slide distance for subtler entrance
  const initialSlide = Platform.OS === 'android' 
    ? (isUser ? 12 : -12) 
    : (isUser ? 20 : -20);
  const slideAnim = useSharedValue(initialSlide);
  // Android: Start closer to final scale
  const initialScale = Platform.OS === 'android' ? 0.98 : 0.95;
  const scaleAnim = useSharedValue(initialScale);
  const opacityAnim = useSharedValue(0);

  useEffect(() => {
    const delay = (config?.delay || 0) + (index * 50);
    
    const platformConfig = getPlatformSpringConfig();
    const springConfig = {
      damping: config?.damping || platformConfig.damping,
      stiffness: config?.stiffness || platformConfig.stiffness,
      mass: config?.mass || platformConfig.mass,
    };

    fadeAnim.value = withDelay(
      delay,
      withSpring(1, springConfig)
    );
    
    slideAnim.value = withDelay(
      delay,
      withSpring(0, springConfig)
    );
    
    scaleAnim.value = withDelay(
      delay,
      withSpring(1, springConfig)
    );
    
    // Android: Longer, smoother fade with cubic easing
    const fadeDuration = Platform.OS === 'android' ? 350 : 300;
    opacityAnim.value = withDelay(
      delay,
      withTiming(1, { 
        duration: fadeDuration,
        easing: Platform.OS === 'android' ? Easing.out(Easing.cubic) : Easing.linear,
      })
    );
  }, [index, isUser]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      opacity: fadeAnim.value,
      transform: [
        { translateX: slideAnim.value },
        { scale: scaleAnim.value },
      ],
    };
  });

  return { animatedStyle, opacityAnim };
}

/**
 * Hook for card entrance animation
 */
export function useCardAnimation(
  index: number = 0,
  config?: AnimationConfig
) {
  const fadeAnim = useSharedValue(0);
  const slideAnim = useSharedValue(20);
  const scaleAnim = useSharedValue(0.96);

  useEffect(() => {
    const delay = (config?.delay || 0) + (index * 80);
    
    const platformConfig = getPlatformSpringConfig();
    const springConfig = {
      damping: config?.damping || platformConfig.damping,
      stiffness: config?.stiffness || platformConfig.stiffness,
      mass: config?.mass || platformConfig.mass,
    };

    fadeAnim.value = withDelay(
      delay,
      withSpring(1, springConfig)
    );
    
    slideAnim.value = withDelay(
      delay,
      withSpring(0, springConfig)
    );
    
    scaleAnim.value = withDelay(
      delay,
      withSpring(1, springConfig)
    );
  }, [index]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      opacity: fadeAnim.value,
      transform: [
        { translateY: slideAnim.value },
        { scale: scaleAnim.value },
      ],
    };
  });

  return animatedStyle;
}

/**
 * Hook for card item animation (staggered)
 */
export function useCardItemAnimation(
  itemIndex: number,
  config?: AnimationConfig
) {
  const fadeAnim = useSharedValue(0);
  // Android: Smaller slide for subtler motion
  const initialSlide = Platform.OS === 'android' ? 6 : 10;
  const slideAnim = useSharedValue(initialSlide);

  useEffect(() => {
    const delay = (config?.delay || 0) + (itemIndex * 30);
    
    // Android: Smoother fade with cubic easing
    const fadeDuration = Platform.OS === 'android' ? 320 : 300;
    fadeAnim.value = withDelay(
      delay,
      withTiming(1, { 
        duration: fadeDuration,
        easing: Platform.OS === 'android' ? Easing.out(Easing.cubic) : Easing.linear,
      })
    );
    
    // Android: Ultra-soft spring for item animations
    const itemSpringConfig = Platform.OS === 'android' 
      ? { damping: 26, stiffness: 100, mass: 0.8 }
      : { damping: 20, stiffness: 200, mass: 0.5 };
    
    slideAnim.value = withDelay(
      delay,
      withSpring(0, itemSpringConfig)
    );
  }, [itemIndex]);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      opacity: fadeAnim.value,
      transform: [{ translateY: slideAnim.value }],
    };
  });

  return animatedStyle;
}

/**
 * Hook for button press animation
 */
export function useButtonPressAnimation() {
  const scaleAnim = useSharedValue(1);

  const buttonAnimatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: scaleAnim.value }],
    };
  });

  // Android: Softer spring for press feedback
  const pressConfig = Platform.OS === 'android'
    ? { damping: 18, stiffness: 220 }
    : { damping: 15, stiffness: 300 };

  const handlePressIn = () => {
    scaleAnim.value = withSpring(0.98, pressConfig);
  };

  const handlePressOut = () => {
    scaleAnim.value = withSpring(1, pressConfig);
  };

  return { buttonAnimatedStyle, handlePressIn, handlePressOut };
}
