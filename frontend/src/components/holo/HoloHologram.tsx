/**
 * Holo Hologram Avatar Component
 * Renders Holo PNG as a 3D-like holographic character with glow, breathing, and floating animations.
 * With Reduce Motion on, none of the loops start and Holo rests at their first frame.
 */

import React, { useCallback, useEffect, useRef } from 'react';
import {
  View,
  Image,
  StyleSheet,
  Animated,
  Platform,
} from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { isScrolling, subscribeScrollActivity } from '@/hooks/scrollActivity';
import { spacing } from '@/theme';

/**
 * Runs `start` while `active` and no scroll view is moving; `stop` otherwise,
 * when a scroll begins, and on cleanup (13 Oct). Each breathing frame is a
 * synchronous native update of six layers per Holo; Home shows eight Holos
 * plus the tab bar's, which was enough to make the Home scroll stutter on the
 * phone. Resting mid-breath for the length of a scroll is not visible; the
 * loops continue from where they were once the page is still.
 */
function useMotion(active: boolean, start: () => void, stop: () => void): void {
  useEffect(() => {
    if (!active) {
      stop();
      return;
    }
    const sync = (scrolling: boolean) => (scrolling ? stop() : start());
    sync(isScrolling());
    const unsubscribe = subscribeScrollActivity(sync);
    return () => {
      unsubscribe();
      stop();
    };
  }, [active, start, stop]);
}

// Import Holo image - will use placeholder if not available
let HoloImage: any;
try {
  HoloImage = require('@/assets/holo/holo.png');
} catch (error) {
  // Fallback: use a placeholder or create programmatically
  console.warn('Holo PNG not found at @/assets/holo/holo.png - using placeholder');
  HoloImage = null;
}

interface HoloHologramProps {
  /** Size of the avatar (default: 100) */
  size?: number;
  /** Glow intensity (0-1, default: 0.8) */
  intensity?: number;
  /** Enable parallax on interaction (default: true) */
  interactive?: boolean;
  /** Animation state: 'idle' | 'talking' | 'listening' | 'thinking' */
  animationState?: 'idle' | 'talking' | 'listening' | 'thinking';
  /** Custom Holo image (defaults to the standard holo.png) */
  imageSource?: any;
  /** The thin turquoise ring around the silhouette (default: true). */
  showRing?: boolean;
  /** Colour of the glow, its iOS shadow and the ring; the pale mint glow by default. */
  glowColor?: string;
  /** Draws the art greyed out (sleepy Holo); no new asset, a grey copy laid over it. */
  desaturate?: boolean;
}

export const HoloHologram: React.FC<HoloHologramProps> = React.memo(({
  size = 100,
  intensity = 0.8,
  interactive = true,
  animationState = 'idle',
  imageSource,
  showRing = true,
  glowColor,
  desaturate = false,
}) => {
  const theme = useTheme();
  const colors = theme.colors;
  
  // Stop animations when screen is blurred (tab screens stay mounted forever)
  const isFocused = useSafeIsFocused();
  const reduceMotion = useReduceMotion();
  const moving = isFocused && !reduceMotion;

  // Animation values - initialize with useRef to prevent re-creation
  // Separate values for transform (native) and opacity (JS)
  const breathingScale = useRef(new Animated.Value(1)).current;
  const breathingOpacity = useRef(new Animated.Value(0.6)).current;
  const floatingY = useRef(new Animated.Value(0)).current;
  const parallaxX = useRef(new Animated.Value(0)).current;
  const parallaxY = useRef(new Animated.Value(0)).current;
  const glowX = useRef(new Animated.Value(0)).current;
  const glowY = useRef(new Animated.Value(0)).current;

  // Refs to track running animations for cleanup
  const scaleAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const opacityAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const floatingAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const parallaxAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const breathingStartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Breathing/talking animation based on state
  const stopBreathing = useCallback(() => {
    if (breathingStartTimer.current) {
      clearTimeout(breathingStartTimer.current);
      breathingStartTimer.current = null;
    }
    // Only stop composite animations, not the underlying values
    // This prevents native driver conflicts
    if (scaleAnimRef.current) {
      scaleAnimRef.current.stop();
      scaleAnimRef.current = null;
    }
    if (opacityAnimRef.current) {
      opacityAnimRef.current.stop();
      opacityAnimRef.current = null;
    }
    // Don't call stopAnimation on values - let them remain in their current state
  }, []);

  const startBreathing = useCallback(() => {
    try {
    // Stop any existing animations first
    stopBreathing();

    // Don't call stopAnimation on values directly - let composite animations handle cleanup
    // This avoids conflicts when switching between native and JS drivers

    let scaleAnim: Animated.CompositeAnimation;
    let opacityAnim: Animated.CompositeAnimation;

    // On web, use JS driver for all animations to avoid native driver conflicts
    // On native, use native driver for transforms (better performance)
    const useNativeDriverForScale = Platform.OS !== 'web';
    
    if (animationState === 'talking' || animationState === 'thinking') {
      // Faster breathing when talking or thinking
      scaleAnim = Animated.loop(
        Animated.sequence([
          Animated.timing(breathingScale, {
            toValue: 1.06,
            duration: 400,
            useNativeDriver: useNativeDriverForScale,
          }),
          Animated.timing(breathingScale, {
            toValue: 1,
            duration: 400,
            useNativeDriver: useNativeDriverForScale,
          }),
        ])
      );
      
      opacityAnim = Animated.loop(
        Animated.sequence([
          Animated.timing(breathingOpacity, {
            toValue: 1,
            duration: 400,
            useNativeDriver: useNativeDriverForScale,
          }),
          Animated.timing(breathingOpacity, {
            toValue: 0.6,
            duration: 400,
            useNativeDriver: useNativeDriverForScale,
          }),
        ])
      );
    } else {
      // Normal breathing animation (2800-3300ms loop)
      scaleAnim = Animated.loop(
        Animated.sequence([
          Animated.timing(breathingScale, {
            toValue: 1.04,
            duration: 1500,
            useNativeDriver: useNativeDriverForScale,
          }),
          Animated.timing(breathingScale, {
            toValue: 1,
            duration: 1500,
            useNativeDriver: useNativeDriverForScale,
          }),
        ])
      );
      
      opacityAnim = Animated.loop(
        Animated.sequence([
          Animated.timing(breathingOpacity, {
            toValue: 1,
            duration: 1500,
            useNativeDriver: useNativeDriverForScale,
          }),
          Animated.timing(breathingOpacity, {
            toValue: 0.6,
            duration: 1500,
            useNativeDriver: useNativeDriverForScale,
          }),
        ])
      );
    }

    // Store refs and start animations separately
    scaleAnimRef.current = scaleAnim;
    opacityAnimRef.current = opacityAnim;
    
    // Start animations with a small delay to ensure previous animations are fully stopped
    // Use setTimeout to defer to next event loop tick
    breathingStartTimer.current = setTimeout(() => {
      breathingStartTimer.current = null;
      try {
        scaleAnim.start();
        opacityAnim.start();
      } catch (startError) {
        console.error('Error starting animations:', startError);
      }
    }, 16); // ~1 frame delay to ensure cleanup is complete
    } catch (error) {
      console.error('Animation setup error:', error);
      // Continue without animations if setup fails
    }
  }, [animationState, stopBreathing, breathingScale, breathingOpacity]);

  useMotion(moving, startBreathing, stopBreathing);

  // Floating animation (4s loop)
  const stopFloating = useCallback(() => {
    if (floatingAnimRef.current) {
      floatingAnimRef.current.stop();
      floatingAnimRef.current = null;
    }
    // Don't call stopAnimation on values
  }, []);

  const startFloating = useCallback(() => {
    // Stop any existing animation
    stopFloating();

    // On web, use JS driver to avoid conflicts
    const useNativeDriverForFloating = Platform.OS !== 'web';

    const floatingAnim = Animated.loop(
      Animated.sequence([
        Animated.timing(floatingY, {
          toValue: 2,
          duration: 2000,
          useNativeDriver: useNativeDriverForFloating,
        }),
        Animated.timing(floatingY, {
          toValue: -1,
          duration: 2000,
          useNativeDriver: useNativeDriverForFloating,
        }),
      ])
    );

    floatingAnimRef.current = floatingAnim;
    floatingAnim.start();
  }, [stopFloating, floatingY]);

  useMotion(moving, startFloating, stopFloating);

  // Parallax effect on interaction - skip for small sizes (< 60) to save CPU
  const isSmallSize = size < 60;
  const stopParallax = useCallback(() => {
    if (parallaxAnimRef.current) {
      parallaxAnimRef.current.stop();
      parallaxAnimRef.current = null;
    }
    // Don't call stopAnimation on values
  }, []);

  const startParallax = useCallback(() => {
    // Stop any existing animation
    stopParallax();

    // On web, use JS driver to avoid conflicts
    const useNativeDriverForParallax = Platform.OS !== 'web';

    // Simulate subtle parallax movement - reduced radius for better visibility
    const parallaxAnim = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(parallaxX, {
            toValue: 1,
            duration: 3000,
            useNativeDriver: useNativeDriverForParallax,
          }),
          Animated.timing(parallaxY, {
            toValue: 0.5,
            duration: 3000,
            useNativeDriver: useNativeDriverForParallax,
          }),
          // Glow layers move slower (0.5x speed)
          Animated.timing(glowX, {
            toValue: 0.5,
            duration: 3000,
            useNativeDriver: useNativeDriverForParallax,
          }),
          Animated.timing(glowY, {
            toValue: 0.25,
            duration: 3000,
            useNativeDriver: useNativeDriverForParallax,
          }),
        ]),
        Animated.parallel([
          Animated.timing(parallaxX, {
            toValue: -1,
            duration: 3000,
            useNativeDriver: useNativeDriverForParallax,
          }),
          Animated.timing(parallaxY, {
            toValue: -0.5,
            duration: 3000,
            useNativeDriver: useNativeDriverForParallax,
          }),
          Animated.timing(glowX, {
            toValue: -0.5,
            duration: 3000,
            useNativeDriver: useNativeDriverForParallax,
          }),
          Animated.timing(glowY, {
            toValue: -0.25,
            duration: 3000,
            useNativeDriver: useNativeDriverForParallax,
          }),
        ]),
      ])
    );

    parallaxAnimRef.current = parallaxAnim;
    parallaxAnim.start();
  }, [stopParallax, parallaxX, parallaxY, glowX, glowY]);

  // Don't run when blurred, non-interactive, or small
  useMotion(moving && interactive && !isSmallSize, startParallax, stopParallax);

  // Reduce Motion turned on mid-breath: back to the first frame rather than frozen part-way.
  useEffect(() => {
    if (!reduceMotion) return;
    breathingScale.setValue(1);
    breathingOpacity.setValue(0.6);
    floatingY.setValue(0);
    for (const v of [parallaxX, parallaxY, glowX, glowY]) v.setValue(0);
  }, [reduceMotion, breathingScale, breathingOpacity, floatingY, parallaxX, parallaxY, glowX, glowY]);

  // Glow colors
  const brightGlow = '#A6F5E8';
  const deepAccent = '#32C0B5';
  const glow = glowColor ?? brightGlow;
  // Without a colour the static iOS shadows below stay exactly as they are.
  const glowShadow = glowColor && Platform.OS === 'ios' ? { shadowColor: glowColor } : null;

  // Calculate glow sizes - optimized for performance
  const glowSize = size * 1.25; // Reduced from 1.3
  const ringSize = size * 1.15; // Reduced from 1.2

  // The derived animated nodes (interpolations, sums) are built once per
  // instance. Written inline in the JSX they were rebuilt — and re-attached to
  // the native animated module — on every render, and every one of the eight
  // Home holograms plus the tab bar's re-renders on each tab switch (the focus
  // hook above flips). Same curves, same pixels; only the churn is gone.
  const derived = React.useMemo(() => ({
    glowScale: breathingScale.interpolate({
      inputRange: [1, 1.04, 1.06],
      outputRange: [1.08, 1.12, 1.15],
      extrapolate: 'clamp',
    }),
    glowTranslateY: Animated.add(glowY, floatingY),
    imageTranslateY: Animated.add(parallaxY, floatingY),
    shineOpacity: breathingOpacity.interpolate({
      inputRange: [0.6, 1],
      outputRange: [0.1, 0.2],
    }),
    ringTranslateX: parallaxX.interpolate({
      inputRange: [-1, 1],
      outputRange: [-0.4, 0.4],
    }),
    ringTranslateY: Animated.add(
      parallaxY.interpolate({
        inputRange: [-0.5, 0.5],
        outputRange: [-0.2, 0.2],
      }),
      floatingY,
    ),
    ringScale: breathingScale.interpolate({
      inputRange: [1, 1.04, 1.06],
      outputRange: [1.02, 1.06, 1.08],
      extrapolate: 'clamp',
    }),
  }), [breathingScale, breathingOpacity, floatingY, parallaxX, parallaxY, glowY]);

  // These two depend on `intensity`, so they are rebuilt only when it changes.
  const glowOpacity = React.useMemo(() => breathingOpacity.interpolate({
    inputRange: [0.6, 1],
    outputRange: [0.35 * intensity, 0.55 * intensity],
  }), [breathingOpacity, intensity]);
  const ringOpacity = React.useMemo(() => breathingOpacity.interpolate({
    inputRange: [0.6, 1],
    outputRange: [0.3 * intensity, 0.5 * intensity],
  }), [breathingOpacity, intensity]);

  const resolvedImage = imageSource ?? HoloImage;

  // If no image, create a placeholder
  if (!resolvedImage) {
    return (
      <View style={[styles.container, { width: size, height: size }]}>
        <View
          style={[
            styles.placeholder,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: brightGlow + '40',
            },
          ]}
        >
          {/* Placeholder - user should add holo.png */}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      {/* Outer glow layer */}
      <Animated.View
        style={[
          Platform.OS === 'android' ? styles.glowLayerAndroid : styles.glowLayer,
          {
            width: glowSize,
            height: glowSize,
            borderRadius: glowSize / 2,
            transform: [
              { translateX: glowX },
              { translateY: derived.glowTranslateY },
              { scale: derived.glowScale },
            ],
            ...Platform.select({
              web: {
                // @ts-ignore
                willChange: 'transform' as any,
              },
            }),
          },
          glowShadow,
        ]}
      >
        <Animated.View
          style={[
            {
              width: '100%',
              height: '100%',
              borderRadius: glowSize / 2,
              backgroundColor: glow,
              opacity: glowOpacity,
            },
          ]}
        />
      </Animated.View>

      {/* Base image layer */}
      <Animated.View
        style={[
          styles.imageContainer,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            transform: [
              { translateX: parallaxX },
              { translateY: derived.imageTranslateY },
              { scale: breathingScale },
            ],
          },
          glowShadow,
        ]}
      >
        <Image
          source={resolvedImage}
          style={[
            styles.image,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
            },
            // Web-specific quality improvements
            Platform.OS === 'web' && {
              // @ts-ignore - web-specific CSS properties
              imageRendering: '-webkit-optimize-contrast' as any,
              willChange: 'transform' as any,
            },
          ]}
          resizeMode="contain"
        />
        {desaturate ? (
          <Image
            source={resolvedImage}
            style={[styles.image, styles.desaturateLayer, { width: size, height: size, borderRadius: size / 2, tintColor: DESATURATE_GREY }]}
            resizeMode="contain"
            testID="holo-hologram-desaturate"
          />
        ) : null}

        {/* Inner shine overlay */}
        <Animated.View
          style={[
            styles.shineOverlay,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              opacity: derived.shineOpacity,
            },
          ]}
        />
      </Animated.View>

      {/* Soft turquoise ring around silhouette. One layer carries the border, the
          opacity and the transform: the wrapper it used to sit in had no content of
          its own, so the pixels are the same and there is one view less to update
          on every animation frame. */}
      {showRing && (
      <Animated.View
        style={[
          styles.ring,
          {
            width: ringSize,
            height: ringSize,
            borderRadius: ringSize / 2,
            borderWidth: 2,
            borderColor: glow,
            // Same ring, drawn by Core Animation: a clipped view takes Fabric's native
            // border path. Unclipped, every opacity frame re-rasterised this border as an
            // image in CoreGraphics on the main thread (13 Oct). No children, nothing to clip.
            overflow: 'hidden',
            opacity: ringOpacity,
            transform: [
              { translateX: derived.ringTranslateX },
              { translateY: derived.ringTranslateY },
              { scale: derived.ringScale },
            ],
          },
        ]}
      />
      )}
    </View>
  );
}, (prevProps, nextProps) => {
  // Custom comparison for better performance
  return (
    prevProps.size === nextProps.size &&
    prevProps.intensity === nextProps.intensity &&
    prevProps.interactive === nextProps.interactive &&
    prevProps.animationState === nextProps.animationState &&
    prevProps.imageSource === nextProps.imageSource &&
    prevProps.showRing === nextProps.showRing &&
    prevProps.glowColor === nextProps.glowColor &&
    prevProps.desaturate === nextProps.desaturate
  );
});

/** The grey laid over the art for sleepy Holo; at the opacity below it takes most of the colour out. */
const DESATURATE_GREY = '#8E9497';

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  glowLayer: {
    position: 'absolute',
    ...Platform.select({
      web: {
        filter: 'blur(24px)',
        // @ts-ignore - web-specific CSS properties for better quality
        imageRendering: '-webkit-optimize-contrast' as any,
        willChange: 'transform' as any,
      },
      ios: {
        // iOS supports shadow for glow effect
        shadowColor: '#A6F5E8',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.8,
        shadowRadius: 20,
      },
      default: {},
    }),
  },
  glowLayerAndroid: {
    position: 'absolute',
    // Android: no filter/blur, just use backgroundColor with opacity (handled by animated opacity)
  },
  imageContainer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    ...Platform.select({
      ios: {
        shadowColor: '#A6F5E8',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 12,
      },
      android: {
        // Android: elevation doesn't support colored shadows, skip it
        elevation: 0,
      },
      default: {},
    }),
  },
  image: {
    opacity: 0.95,
  },
  desaturateLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    opacity: 0.6,
  },
  shineOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    ...Platform.select({
      web: {
        background: 'linear-gradient(135deg, rgba(166, 245, 232, 0.3) 0%, transparent 50%)',
      },
      default: {
        backgroundColor: 'rgba(166, 245, 232, 0.15)',
      },
    }),
  },
  ring: {
    position: 'absolute',
    zIndex: 5,
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default HoloHologram;

