/**
 * Guided Tour — plan-upgrade celebration moment
 *
 * Shown once when a "What's new" mini-tour begins (same trigger and
 * persistence as the old inline intro line): a full-screen beat with the
 * Holo hologram appearing, the localized "Your plan grew…" line, and a
 * brief, restrained confetti burst in brand turquoise/ivory tones.
 * Auto-dismisses after ~2 s; a tap anywhere skips it immediately.
 */

import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Pressable,
  StyleSheet,
  Text,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { spacing } from '@/theme/spacing';

const AUTO_DISMISS_MS = 2000;
const FADE_OUT_MS = 260;
const CONFETTI_COUNT = 16;
/** Sparse brand palette — turquoise/ivory only, nothing rainbow. */
const CONFETTI_COLORS = ['#32C0B5', '#A6F5E8', '#FFFDF8', '#7FE3D6'];

const ConfettiParticle: React.FC<{ index: number }> = ({ index }) => {
  const translateY = useRef(new Animated.Value(-30)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const { width, height } = Dimensions.get('window');
    const startX = (Math.random() - 0.5) * width * 0.85;
    const endX = startX + (Math.random() - 0.5) * 90;
    translateX.setValue(startX);

    const delay = index * 30 + Math.random() * 200;
    const duration = 1300 + Math.random() * 500;

    Animated.parallel([
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 180,
          delay,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: duration - 500,
          delay: 320,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(translateY, {
        toValue: height * 0.55,
        duration,
        delay,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: endX,
        duration,
        delay,
        useNativeDriver: true,
      }),
      Animated.timing(rotate, {
        toValue: Math.random() * 2 - 1,
        duration,
        delay,
        useNativeDriver: true,
      }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const size = 4 + Math.random() * 5;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        width: size,
        height: size * (Math.random() > 0.5 ? 1 : 2.2),
        borderRadius: 2,
        backgroundColor: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
        opacity,
        transform: [
          { translateX },
          { translateY },
          {
            rotate: rotate.interpolate({
              inputRange: [-1, 1],
              outputRange: ['-200deg', '200deg'],
            }),
          },
        ],
      }}
    />
  );
};

interface TourUpgradeIntroProps {
  onDone: () => void;
}

export const TourUpgradeIntro: React.FC<TourUpgradeIntroProps> = ({ onDone }) => {
  const { t } = useTranslation();
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const holoScale = useRef(new Animated.Value(0.7)).current;
  const holoOpacity = useRef(new Animated.Value(0)).current;
  const textOpacity = useRef(new Animated.Value(0)).current;
  const dismissed = useRef(false);

  const dismiss = useCallback(() => {
    if (dismissed.current) return;
    dismissed.current = true;
    Animated.timing(overlayOpacity, {
      toValue: 0,
      duration: FADE_OUT_MS,
      useNativeDriver: true,
    }).start(() => onDone());
  }, [overlayOpacity, onDone]);

  useEffect(() => {
    // Holo's appear beat: overlay fade → hologram scales in → text follows.
    Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
      Animated.spring(holoScale, {
        toValue: 1,
        friction: 6,
        tension: 60,
        useNativeDriver: true,
      }),
      Animated.timing(holoOpacity, {
        toValue: 1,
        duration: 320,
        useNativeDriver: true,
      }),
      Animated.timing(textOpacity, {
        toValue: 1,
        duration: 360,
        delay: 220,
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(dismiss, AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [overlayOpacity, holoScale, holoOpacity, textOpacity, dismiss]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: overlayOpacity }]}>
      <Pressable style={styles.backdrop} onPress={dismiss} accessibilityRole="button">
        {/* Restrained confetti burst behind Holo. */}
        <Animated.View style={styles.confettiLayer} pointerEvents="none">
          {Array.from({ length: CONFETTI_COUNT }).map((_, i) => (
            <ConfettiParticle key={i} index={i} />
          ))}
        </Animated.View>

        <Animated.View
          style={[
            styles.holoWrapper,
            { opacity: holoOpacity, transform: [{ scale: holoScale }] },
          ]}
        >
          <HoloHologram size={120} intensity={1} interactive={false} animationState="talking" />
        </Animated.View>

        {/* Intro line — wraps freely and never clips, in every locale. */}
        <Animated.View style={[styles.textWrapper, { opacity: textOpacity }]}>
          <Text style={styles.introText} maxFontSizeMultiplier={1.4}>
            {t('tour.miniIntro')}
          </Text>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8, 18, 22, 0.78)',
    paddingHorizontal: spacing.xl,
  },
  confettiLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    overflow: 'hidden',
  },
  holoWrapper: {
    width: 150,
    height: 150,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  textWrapper: {
    maxWidth: 420,
    alignSelf: 'center',
  },
  introText: {
    color: '#FFFDF8',
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '600',
    letterSpacing: 0.2,
    textAlign: 'center',
  },
});
