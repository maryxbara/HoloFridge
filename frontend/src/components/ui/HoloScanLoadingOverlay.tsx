/**
 * Holo Scan Loading Overlay
 * Full-page loading screen with animated Holo hologram and progress bar.
 * Supports cuisine-themed visuals with floating emoji icons and accent gradients.
 * MakeRecipe context: celebratory loading with confetti, chef Holo, and multilingual praise.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Animated,
  Dimensions,
  Easing,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { getCuisineTheme, type CuisineTheme } from '@/constants/cuisineThemes';

const HOLO_CHEF_IMAGE = require('@/assets/holo/holo_chef.png');

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const PROGRESS_BAR_WIDTH = SCREEN_WIDTH - 64;
const EMOJI_COUNT = 5;
const CONFETTI_COUNT = 30;

const PROGRESS_STAGES = [
  { target: 20, labelKey: 'scan.loading.stages.uploading', fallback: 'Uploading...' },
  { target: 55, labelKey: 'scan.loading.stages.reading', fallback: 'Reading text...' },
  { target: 90, labelKey: 'scan.loading.stages.recognizing', fallback: 'Holo recognition...' },
  { target: 100, labelKey: 'scan.loading.stages.finalizing', fallback: 'Finalizing...' },
];

const RECIPE_PROGRESS_STAGES = [
  { target: 25, labelKey: 'recipe.loading.stages.preparing', fallback: 'Preparing...' },
  { target: 60, labelKey: 'recipe.loading.stages.generating', fallback: 'Generating recipe...' },
  { target: 85, labelKey: 'recipe.loading.stages.finishing', fallback: 'Adding finishing touches...' },
  { target: 100, labelKey: 'recipe.loading.stages.ready', fallback: 'Almost ready...' },
];

const CONFETTI_COLORS = [
  '#FF6B6B', '#FFD93D', '#6BCB77', '#4D96FF',
  '#FF8FFB', '#FFA36C', '#A6F5E8', '#32C0B5',
  '#F5A623', '#BD10E0', '#7ED321', '#50E3C2',
];

interface ConfettiPiece {
  x: number;
  delay: number;
  duration: number;
  color: string;
  size: number;
  rotation: number;
  swayAmplitude: number;
}

function buildConfetti(): ConfettiPiece[] {
  return Array.from({ length: CONFETTI_COUNT }, () => ({
    x: Math.random() * SCREEN_WIDTH,
    delay: Math.random() * 2000,
    duration: 2500 + Math.random() * 2000,
    color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
    size: 6 + Math.random() * 8,
    rotation: Math.random() * 360,
    swayAmplitude: 20 + Math.random() * 40,
  }));
}

/** `still`: Reduce Motion, the piece rests above the top edge. */
const ConfettiParticle: React.FC<{ piece: ConfettiPiece; visible: boolean; still: boolean }> = ({ piece, visible, still }) => {
  const fall = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible || still) {
      fall.setValue(0);
      return;
    }

    const animation = Animated.loop(
      Animated.timing(fall, {
        toValue: 1,
        duration: piece.duration,
        delay: piece.delay,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [visible, still]);

  const translateY = fall.interpolate({
    inputRange: [0, 1],
    outputRange: [-20, SCREEN_HEIGHT + 20],
  });

  const translateX = fall.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, piece.swayAmplitude, 0, -piece.swayAmplitude, 0],
  });

  const rotate = fall.interpolate({
    inputRange: [0, 1],
    outputRange: [`${piece.rotation}deg`, `${piece.rotation + 720}deg`],
  });

  const isRound = piece.size < 10;

  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: piece.x,
        top: 0,
        width: piece.size,
        height: isRound ? piece.size : piece.size * 0.6,
        borderRadius: isRound ? piece.size / 2 : 2,
        backgroundColor: piece.color,
        transform: [{ translateY }, { translateX }, { rotate }],
      }}
    />
  );
};

interface HoloScanLoadingOverlayProps {
  visible: boolean;
  progress?: number;
  mainText?: string;
  hintText?: string;
  context?: 'scan' | 'recipe' | 'makeRecipe';
  cuisine?: string;
  /** Optional custom Holo image for the hologram (e.g. holo_chef.png on recipe pages). */
  imageSource?: any;
}

/* ---------- floating emoji helpers ---------- */

interface EmojiOrbit {
  emoji: string;
  angleDeg: number;
  radius: number;
  size: number;
  driftDuration: number;
  delay: number;
}

function buildEmojiOrbits(theme: CuisineTheme): EmojiOrbit[] {
  return theme.emojis.slice(0, EMOJI_COUNT).map((emoji, i) => ({
    emoji,
    angleDeg: (360 / EMOJI_COUNT) * i + Math.random() * 20 - 10,
    radius: 110 + Math.random() * 40,
    size: 26 + Math.random() * 10,
    driftDuration: 3000 + Math.random() * 2000,
    delay: i * 200,
  }));
}

/** `still`: Reduce Motion, the emoji fades in and does not drift. */
const FloatingEmoji: React.FC<{ orbit: EmojiOrbit; visible: boolean; still: boolean }> = ({ orbit, visible, still }) => {
  const opacity = useRef(new Animated.Value(0)).current;
  const drift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      opacity.setValue(0);
      drift.setValue(0);
      return;
    }

    const fadeIn = Animated.timing(opacity, {
      toValue: 1,
      duration: 600,
      delay: orbit.delay,
      useNativeDriver: true,
    });

    const loop = still
      ? null
      : Animated.loop(
          Animated.sequence([
            Animated.timing(drift, { toValue: 1, duration: orbit.driftDuration, useNativeDriver: true }),
            Animated.timing(drift, { toValue: 0, duration: orbit.driftDuration, useNativeDriver: true }),
          ]),
        );

    fadeIn.start();
    loop?.start();

    return () => {
      fadeIn.stop();
      loop?.stop();
    };
  }, [visible, still]);

  useEffect(() => {
    if (still) drift.setValue(0);
  }, [still, drift]);

  const rad = (orbit.angleDeg * Math.PI) / 180;
  const cx = Math.cos(rad) * orbit.radius;
  const cy = Math.sin(rad) * orbit.radius;

  const translateY = drift.interpolate({ inputRange: [0, 1], outputRange: [-6, 6] });
  const rotate = drift.interpolate({ inputRange: [0, 1], outputRange: ['-8deg', '8deg'] });

  return (
    <Animated.Text
      style={{
        position: 'absolute',
        fontSize: orbit.size,
        opacity,
        transform: [{ translateX: cx }, { translateY: Animated.add(cy, translateY) }, { rotate }],
      }}
    >
      {orbit.emoji}
    </Animated.Text>
  );
};

/* ---------- main component ---------- */

export const HoloScanLoadingOverlay: React.FC<HoloScanLoadingOverlayProps> = ({
  visible,
  mainText: customMainText,
  hintText: customHintText,
  context = 'scan',
  cuisine,
  imageSource,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const isMakeRecipe = context === 'makeRecipe';

  const progressAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const [currentStage, setCurrentStage] = useState(0);
  const reduceMotion = useReduceMotion();

  const confettiPieces = useMemo(() => (isMakeRecipe ? buildConfetti() : []), [isMakeRecipe]);

  const cuisineTheme = useMemo(() => (context === 'recipe' ? getCuisineTheme(cuisine) : null), [cuisine, context]);
  const emojiOrbits = useMemo(() => (cuisineTheme ? buildEmojiOrbits(cuisineTheme) : []), [cuisineTheme]);

  const stages = context === 'recipe' ? RECIPE_PROGRESS_STAGES : PROGRESS_STAGES;

  useEffect(() => {
    if (visible) {
      progressAnim.setValue(0);
      setCurrentStage(0);

      const animateProgress = Animated.sequence([
        Animated.timing(progressAnim, { toValue: 0.25, duration: 800, useNativeDriver: true }),
        Animated.timing(progressAnim, { toValue: 0.50, duration: 1500, useNativeDriver: true }),
        Animated.timing(progressAnim, { toValue: 0.70, duration: 2500, useNativeDriver: true }),
        Animated.timing(progressAnim, { toValue: 0.85, duration: 4000, useNativeDriver: true }),
        Animated.timing(progressAnim, { toValue: 0.95, duration: 6000, useNativeDriver: true }),
      ]);
      animateProgress.start();

      const stageTimers = [
        setTimeout(() => setCurrentStage(1), 800),
        setTimeout(() => setCurrentStage(2), 2300),
        setTimeout(() => setCurrentStage(3), 4800),
      ];

      return () => {
        animateProgress.stop();
        stageTimers.forEach(clearTimeout);
      };
    }
  }, [visible]);

  // Pulse while visible; under Reduce Motion it rests at 1.
  useEffect(() => {
    if (!visible || reduceMotion) return;
    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.1, duration: 1000, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
      ]),
    );
    pulseAnimation.start();
    return () => pulseAnimation.stop();
  }, [visible, reduceMotion, pulseAnim]);

  useEffect(() => {
    if (reduceMotion) pulseAnim.setValue(1);
  }, [reduceMotion, pulseAnim]);

  if (!visible) return null;

  const currentStageInfo = stages[currentStage];
  const stageLabel = cuisineTheme
    ? t(cuisineTheme.loadingKey, t(currentStageInfo.labelKey, currentStageInfo.fallback))
    : t(currentStageInfo.labelKey, currentStageInfo.fallback);

  const displayMainText =
    customMainText ||
    (context === 'recipe'
      ? t('recipe.loading.creating', 'Holo creating your recipe')
      : t('scan.loading.analyzing', 'Holo analyzing your products'));

  const displayHintText = customHintText || t('scan.loading.hint', 'This may take a few seconds');

  const barFullWidth = PROGRESS_BAR_WIDTH - 8;
  const halfBar = barFullWidth / 2;
  const progressScaleX = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.001, 1],
    extrapolate: 'clamp',
  });

  const defaultGradientLight: [string, string, string] = ['#F0F8F7', '#E8F4F2', '#F5FAFA'];
  const defaultGradientDark: [string, string, string] = ['#1A2634', '#152028', '#1E3040'];
  const makeRecipeGradientLight: [string, string, string] = ['#FFF8E7', '#FFF3D6', '#FFFAF0'];
  const makeRecipeGradientDark: [string, string, string] = ['#1A2020', '#1C2828', '#1E2E2E'];

  const gradientColors = isMakeRecipe
    ? (isLight ? makeRecipeGradientLight : makeRecipeGradientDark)
    : cuisineTheme
      ? (isLight ? cuisineTheme.gradient.light : cuisineTheme.gradient.dark)
      : (isLight ? defaultGradientLight : defaultGradientDark);

  const accentColor = isMakeRecipe ? '#FFD93D' : (cuisineTheme?.accent ?? '#32C0B5');
  const bgColor = gradientColors[0];
  const textColor = isLight ? '#1A2634' : '#FFFFFF';
  const secondaryTextColor = isLight ? '#5A6B7A' : '#A6F5E8';

  const progressBarColors: [string, string, string] = isMakeRecipe
    ? ['#FFD93D', '#FFA36C', '#FF6B6B']
    : cuisineTheme
      ? [accentColor + 'CC', accentColor, accentColor + 'DD']
      : ['#28A89F', '#32C0B5', '#3DD9CE'];

  if (isMakeRecipe) {
    return (
      <Modal visible={visible} transparent={false} animationType="none" statusBarTranslucent>
        <View style={[styles.container, { backgroundColor: bgColor }]}>
          <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />

          {/* Confetti */}
          {confettiPieces.map((piece, i) => (
            <ConfettiParticle key={i} piece={piece} visible={visible} still={reduceMotion} />
          ))}

          {/* Glow */}
          <Animated.View
            style={[
              styles.glowCircle,
              {
                backgroundColor: isLight ? 'rgba(255, 217, 61, 0.35)' : 'rgba(255, 217, 61, 0.2)',
                transform: [{ scale: pulseAnim }],
              },
            ]}
          />

          <View style={styles.content}>
            <View style={styles.chefHoloWrapper}>
              <View style={styles.hologramWrapper}>
                <HoloHologram size={140} intensity={0.9} animationState="talking" imageSource={imageSource ?? HOLO_CHEF_IMAGE} />
              </View>

              {/* Headlights / sparkles */}
              <Text style={styles.chefSparkle1}>✨</Text>
              <Text style={styles.chefSparkle2}>💡</Text>
              <Text style={styles.chefSparkle3}>✨</Text>
              <Text style={styles.chefSparkle4}>💫</Text>
            </View>

            <View>
              <Text style={[styles.proudText, { color: textColor }]}>
                {t('recipe.loading.proud', 'Holo proud of you!')}
              </Text>
              <Text style={[styles.chefText, { color: secondaryTextColor }]}>
                {t('recipe.loading.chefPraise', 'You are a chef! You made a masterpiece!')}
              </Text>
            </View>

            <View style={[styles.progressContainer, { borderColor: '#FFD93D40' }]}>
              <Animated.View style={[styles.progressBar, { width: barFullWidth, transform: [{ translateX: -halfBar }, { scaleX: progressScaleX }, { translateX: halfBar }] }]}>
                <LinearGradient
                  colors={progressBarColors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.progressGradient}
                />
              </Animated.View>
            </View>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    // Transparent: a non-transparent Modal fades in from black (the black flash, 18 Nov 2026).
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={[styles.container, { backgroundColor: bgColor }]}>
        <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />

        {/* Glow */}
        <Animated.View
          style={[
            styles.glowCircle,
            {
              backgroundColor: isLight
                ? (cuisineTheme ? accentColor + '30' : 'rgba(166, 245, 232, 0.4)')
                : (cuisineTheme ? accentColor + '25' : 'rgba(50, 192, 181, 0.3)'),
              transform: [{ scale: pulseAnim }],
            },
          ]}
        />

        {/* Floating cuisine emojis */}
        {emojiOrbits.length > 0 && (
          <View style={styles.emojiContainer}>
            {emojiOrbits.map((orbit, i) => (
              <FloatingEmoji key={i} orbit={orbit} visible={visible} still={reduceMotion} />
            ))}
          </View>
        )}

        <View style={styles.content}>
          <View style={styles.hologramWrapper}>
            {/* Anything recipe-related is Holo cooking, so the chef stands in
                unless a caller asked for a different Holo. Scanning keeps the
                plain one — there is no cooking happening yet. */}
            <HoloHologram
              size={140}
              intensity={0.9}
              animationState="thinking"
              imageSource={imageSource ?? (context === 'recipe' ? HOLO_CHEF_IMAGE : undefined)}
            />
          </View>

          <Text style={[styles.mainText, { color: textColor }]}>{displayMainText}</Text>

          <View style={[styles.progressContainer, { borderColor: accentColor + '40' }]}>
            <Animated.View style={[styles.progressBar, { width: barFullWidth, transform: [{ translateX: -halfBar }, { scaleX: progressScaleX }, { translateX: halfBar }] }]}>
              <LinearGradient
                colors={progressBarColors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.progressGradient}
              />
            </Animated.View>
          </View>

          <Text style={[styles.stageText, { color: secondaryTextColor }]}>{stageLabel}</Text>

          <Text style={[styles.hintText, { color: secondaryTextColor, opacity: 0.7 }]}>{displayHintText}</Text>

          {cuisineTheme && cuisine && (
            <Text style={[styles.cuisineLabel, { color: accentColor }]}>
              {t(`recipes.filters.cuisineOptions.${cuisine}`, cuisine)}
            </Text>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  glowCircle: {
    position: 'absolute',
    width: 280,
    height: 280,
    borderRadius: 140,
    top: SCREEN_HEIGHT * 0.25,
  },
  emojiContainer: {
    position: 'absolute',
    top: SCREEN_HEIGHT * 0.25 + 140,
    alignItems: 'center',
    justifyContent: 'center',
    width: 0,
    height: 0,
    alignSelf: 'center',
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  hologramWrapper: {
    marginBottom: 32,
    width: 140,
    height: 140,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mainText: {
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 24,
  },
  progressContainer: {
    width: PROGRESS_BAR_WIDTH,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    backgroundColor: 'rgba(166, 245, 232, 0.15)',
    overflow: 'hidden',
    padding: 3,
  },
  progressBar: {
    height: '100%',
    borderRadius: 9,
    overflow: 'hidden',
  },
  progressGradient: {
    flex: 1,
    borderRadius: 9,
  },
  stageText: {
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 16,
  },
  hintText: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 24,
  },
  cuisineLabel: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 16,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    opacity: 0.8,
  },
  chefHoloWrapper: {
    marginBottom: 28,
    width: 200,
    height: 200,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  chefSparkle1: {
    position: 'absolute',
    left: 6,
    top: 50,
    fontSize: 20,
    zIndex: 20,
  },
  chefSparkle2: {
    position: 'absolute',
    right: 12,
    top: 40,
    fontSize: 18,
    zIndex: 20,
  },
  chefSparkle3: {
    position: 'absolute',
    left: 18,
    bottom: 30,
    fontSize: 16,
    zIndex: 20,
  },
  chefSparkle4: {
    position: 'absolute',
    right: 20,
    bottom: 25,
    fontSize: 18,
    zIndex: 20,
  },
  proudText: {
    fontSize: 24,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  chefText: {
    fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
    marginBottom: 28,
    paddingHorizontal: 8,
  },
});
