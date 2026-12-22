/**
 * RankUpOverlay
 * Full-screen premium celebration shown when the user reaches a new chef rank.
 * Inspired by Call of Duty rank-up screens, adapted to Holo Fridge brand:
 * glassmorphism, turquoise/mint glow, dark premium background, Holo mascot.
 */

import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Animated,
  Dimensions,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useAchievementStore, type PendingLevelUp } from '@/store/useAchievementStore';
import {
  RANK_TIER_CONFIG,
  RANK_UP_MESSAGES,
  getRankTier,
  getPreviousRank,
  getNextRank,
} from '@/constants/achievements';

const { width: SW, height: SH } = Dimensions.get('window');
const CONFETTI_COUNT = 28;

const CONFETTI_COLORS_BY_TIER = {
  early: ['#E5E4E2', '#C0C0C0', '#A6F5E8', '#32C0B5'],
  medium: ['#32C0B5', '#A6F5E8', '#FFD700', '#5DD9D0', '#7EB7BF'],
  hard: ['#32C0B5', '#A6F5E8', '#FFD700', '#7B61FF', '#5DD9D0'],
  elite: ['#7B61FF', '#A6F5E8', '#B9F2FF', '#32C0B5', '#C4B5FD', '#FFD700'],
  legendary: ['#FFD700', '#FFE55C', '#A6F5E8', '#32C0B5', '#FF9F43', '#7B61FF'],
};

const ConfettiParticle: React.FC<{ index: number; visible: boolean; palette: string[] }> = ({
  index, visible, palette,
}) => {
  const translateY = useRef(new Animated.Value(-40)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    const startX = (Math.random() - 0.5) * SW * 0.95;
    const endX = startX + (Math.random() - 0.5) * 140;
    translateX.setValue(startX);

    const delay = index * 40 + Math.random() * 350;
    const duration = 2400 + Math.random() * 2000;

    const fall = Animated.parallel([
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 250, delay, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: duration - 500, delay: 1000, useNativeDriver: true }),
      ]),
      Animated.timing(translateY, { toValue: SH * 0.75, duration, delay, useNativeDriver: true }),
      Animated.timing(translateX, { toValue: endX, duration, delay, useNativeDriver: true }),
      Animated.timing(rotate, { toValue: Math.random() * 6 - 3, duration, delay, useNativeDriver: true }),
    ]);
    fall.start();
    return () => fall.stop();
  }, [visible]);

  const rotateStr = rotate.interpolate({ inputRange: [-3, 3], outputRange: ['-270deg', '270deg'] });
  const color = palette[index % palette.length];
  const size = 5 + Math.random() * 9;
  const isRect = index % 3 !== 0;

  return (
    <Animated.View
      style={{
        position: 'absolute',
        width: size,
        height: isRect ? size * 2 : size,
        borderRadius: isRect ? size / 4 : size / 2,
        backgroundColor: color,
        opacity,
        transform: [{ translateX }, { translateY }, { rotate: rotateStr }],
      }}
    />
  );
};

export const RankUpOverlay: React.FC = () => {
  const { t } = useTranslation();
  const pendingLevelUp = useAchievementStore(s => s.pendingLevelUp);
  const dismissLevelUp = useAchievementStore(s => s.dismissLevelUp);
  // Avoid presenting two native modals at once (iOS freezes the screen):
  // wait until any achievement compliment overlay is fully dismissed.
  const complimentBusy = useAchievementStore(
    s => s.complimentVisible || s.pendingCompliments.length > 0,
  );
  const eligible = !!pendingLevelUp && !complimentBusy;

  // Defer mounting the native modal slightly after it becomes eligible so the
  // compliment overlay's modal has fully dismissed first. Presenting a new
  // native Modal while another is still tearing down freezes the screen on iOS.
  const [canShow, setCanShow] = React.useState(false);
  useEffect(() => {
    if (!eligible) {
      setCanShow(false);
      return;
    }
    const timer = setTimeout(() => setCanShow(true), 450);
    return () => clearTimeout(timer);
  }, [eligible]);

  const contentOpacity = useRef(new Animated.Value(0)).current;
  const contentScale = useRef(new Animated.Value(0.7)).current;
  const badgeScale = useRef(new Animated.Value(0.3)).current;
  const badgeRotate = useRef(new Animated.Value(-0.1)).current;
  const xpBarWidth = useRef(new Animated.Value(0)).current;
  const glowPulse = useRef(new Animated.Value(0.4)).current;
  const textSlide = useRef(new Animated.Value(30)).current;
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    if (!canShow) return;

    contentOpacity.setValue(0);
    contentScale.setValue(0.7);
    badgeScale.setValue(0.3);
    badgeRotate.setValue(-0.1);
    xpBarWidth.setValue(0);
    glowPulse.setValue(0.4);
    textSlide.setValue(30);

    // Sequence: fade in -> badge pop -> XP bar fill -> text slide
    const intro = Animated.sequence([
      Animated.parallel([
        Animated.timing(contentOpacity, { toValue: 1, duration: 400, useNativeDriver: true }),
        Animated.spring(contentScale, { toValue: 1, tension: 40, friction: 7, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.spring(badgeScale, { toValue: 1, tension: 80, friction: 6, useNativeDriver: true }),
        Animated.spring(badgeRotate, { toValue: 0, tension: 40, friction: 5, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(xpBarWidth, { toValue: 1, duration: 1200, useNativeDriver: false }),
        Animated.timing(textSlide, { toValue: 0, duration: 400, useNativeDriver: true }),
      ]),
    ]);
    intro.start();

    let hapticTimer: ReturnType<typeof setTimeout> | null = null;
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      hapticTimer = setTimeout(() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      }, 400);
    }

    // This overlay lives for the whole app session, so an unstopped loop would
    // keep driving frames long after the rank-up was dismissed.
    return () => {
      intro.stop();
      if (hapticTimer) clearTimeout(hapticTimer);
    };
  }, [canShow]);

  // Glow pulse loop; under Reduce Motion the glow rests at its first value.
  useEffect(() => {
    if (!canShow || reduceMotion) return;
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowPulse, { toValue: 0.8, duration: 1500, useNativeDriver: true }),
        Animated.timing(glowPulse, { toValue: 0.4, duration: 1500, useNativeDriver: true }),
      ])
    );
    glowLoop.start();
    return () => glowLoop.stop();
  }, [canShow, reduceMotion, glowPulse]);

  useEffect(() => {
    if (reduceMotion) glowPulse.setValue(0.4);
  }, [reduceMotion, glowPulse]);

  if (!canShow || !pendingLevelUp) return null;

  const { oldRank, newRank, xpGained, totalXp } = pendingLevelUp;
  const tier = getRankTier(newRank.level);
  const tierConfig = RANK_TIER_CONFIG[tier] ?? RANK_TIER_CONFIG.early;
  const confettiPalette = CONFETTI_COLORS_BY_TIER[tier] ?? CONFETTI_COLORS_BY_TIER.early;
  const prevRank = getPreviousRank(newRank.level);
  const nextRank = getNextRank(newRank.level);
  const messageIdx = Math.floor(Math.random() * RANK_UP_MESSAGES.length);
  const message = t(`achievements.rankUpMessages.${messageIdx}`, RANK_UP_MESSAGES[messageIdx]);

  const badgeRotateStr = badgeRotate.interpolate({
    inputRange: [-0.1, 0],
    outputRange: ['-10deg', '0deg'],
  });

  const xpProgress = xpBarWidth.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <View style={styles.container}>
        <LinearGradient
          colors={['#0A1A1F', '#0D2B2E', '#0A1A1F'] as const}
          style={StyleSheet.absoluteFill}
        />

        {/* Confetti */}
        <View style={styles.confettiLayer} pointerEvents="none">
          {Array.from({ length: CONFETTI_COUNT }).map((_, i) => (
            <ConfettiParticle key={i} index={i} visible palette={confettiPalette} />
          ))}
        </View>

        <Animated.View style={[
          styles.content,
          { opacity: contentOpacity, transform: [{ scale: contentScale }] },
        ]}>
          {/* Holo Hologram */}
          <View style={styles.holoContainer}>
            <Animated.View style={[styles.glowRing, { opacity: glowPulse }]}>
              <View style={[styles.glowOuter, { borderColor: tierConfig.accentColor + '30' }]} />
            </Animated.View>
            <HoloHologram size={120} intensity={1} animationState="talking" />
          </View>

          {/* Rank progression: old -> new -> next */}
          <View style={styles.rankRow}>
            {prevRank && (
              <View style={styles.sideRank}>
                <Text style={styles.sideRankEmoji}>
                  {(RANK_TIER_CONFIG[getRankTier(prevRank.level)] ?? RANK_TIER_CONFIG.early).badgeEmoji}
                </Text>
                <FitText style={styles.sideRankName} numberOfLines={1}>{t(`achievements.ranks.${prevRank.level}`, prevRank.name)}</FitText>
              </View>
            )}

            <Animated.View style={[
              styles.mainBadge,
              {
                borderColor: tierConfig.accentColor + '50',
                transform: [{ scale: badgeScale }, { rotate: badgeRotateStr }],
              },
            ]}>
              <Animated.View style={[styles.mainBadgeGlow, {
                backgroundColor: tierConfig.accentColor + '15',
                opacity: glowPulse,
              }]} />
              <Text style={styles.mainBadgeEmoji}>{tierConfig.badgeEmoji}</Text>
            </Animated.View>

            {nextRank && (
              <View style={[styles.sideRank, { opacity: 0.35 }]}>
                <Text style={styles.sideRankEmoji}>
                  {(RANK_TIER_CONFIG[getRankTier(nextRank.level)] ?? RANK_TIER_CONFIG.early).badgeEmoji}
                </Text>
                <FitText style={styles.sideRankName} numberOfLines={1}>{t(`achievements.ranks.${nextRank.level}`, nextRank.name)}</FitText>
                <Text style={[styles.lockIcon]}>🔒</Text>
              </View>
            )}
          </View>

          {/* Title */}
          <Animated.View style={{ transform: [{ translateY: textSlide }] }}>
            <Text style={styles.welcomeText}>
              {t('achievements.rankUp.welcome', 'Welcome to')}
            </Text>
            <Text style={[styles.rankNameText, { color: tierConfig.accentColor }]}>
              {t(`achievements.ranks.${newRank.level}`, newRank.name)}!
            </Text>
          </Animated.View>

          {/* Subtitle message */}
          <Animated.View style={[styles.messageBubble, { transform: [{ translateY: textSlide }] }]}>
            <Text style={styles.messageText}>"{message}"</Text>
          </Animated.View>

          {/* XP gained */}
          {xpGained > 0 && (
            <View style={styles.xpBadge}>
              <Text style={styles.xpText}>+{xpGained} XP</Text>
            </View>
          )}

          {/* XP Progress bar */}
          <View style={styles.progressContainer}>
            <View style={styles.progressTrack}>
              <Animated.View style={[styles.progressFill, { width: xpProgress }]}>
                <LinearGradient
                  colors={['#32C0B5', tierConfig.accentColor] as const}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.progressGradient}
                />
              </Animated.View>
            </View>
            <Text style={styles.progressLabel}>
              {totalXp.toLocaleString()} XP
            </Text>
          </View>

          {/* Continue button */}
          <TouchableOpacity
            style={[styles.continueBtn, { borderColor: tierConfig.accentColor + '40' }]}
            activeOpacity={0.8}
            onPress={dismissLevelUp}
          >
            <Text style={[styles.continueBtnText, { color: tierConfig.accentColor }]}>
              {t('common.continue', 'Continue')}
            </Text>
          </TouchableOpacity>
        </Animated.View>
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
  confettiLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: 32,
    width: '100%',
  },
  holoContainer: {
    width: 160,
    height: 160,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  glowRing: {
    position: 'absolute',
    width: 160,
    height: 160,
    justifyContent: 'center',
    alignItems: 'center',
  },
  glowOuter: {
    width: 160,
    height: 160,
    borderRadius: 80,
    borderWidth: 2,
    backgroundColor: 'rgba(50, 192, 181, 0.06)',
  },
  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    marginBottom: 24,
  },
  sideRank: {
    alignItems: 'center',
    width: 60,
  },
  sideRankEmoji: {
    fontSize: 24,
    marginBottom: 4,
  },
  sideRankName: {
    fontSize: 9,
    color: 'rgba(255,255,255,0.5)',
    fontWeight: '500',
    textAlign: 'center',
  },
  lockIcon: {
    fontSize: 10,
    marginTop: 2,
  },
  mainBadge: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    overflow: 'hidden',
  },
  mainBadgeGlow: {
    ...StyleSheet.absoluteFill,
    borderRadius: 40,
  },
  mainBadgeEmoji: {
    fontSize: 36,
  },
  welcomeText: {
    fontSize: 16,
    color: 'rgba(255,255,255,0.7)',
    fontWeight: '500',
    textAlign: 'center',
    marginBottom: 4,
  },
  rankNameText: {
    fontSize: 28,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 0.5,
    marginBottom: 16,
  },
  messageBubble: {
    backgroundColor: 'rgba(50, 192, 181, 0.1)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(50, 192, 181, 0.15)',
  },
  messageText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#A6F5E8',
    textAlign: 'center',
    fontStyle: 'italic',
  },
  xpBadge: {
    backgroundColor: 'rgba(255, 215, 0, 0.12)',
    paddingHorizontal: 18,
    paddingVertical: 6,
    borderRadius: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 215, 0, 0.2)',
  },
  xpText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFD700',
    letterSpacing: 0.5,
  },
  progressContainer: {
    width: '100%',
    paddingHorizontal: 16,
    marginBottom: 24,
    gap: 6,
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressGradient: {
    flex: 1,
    borderRadius: 4,
  },
  progressLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.5)',
    textAlign: 'center',
  },
  continueBtn: {
    paddingHorizontal: 40,
    paddingVertical: 14,
    borderRadius: 20,
    borderWidth: 1.5,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  continueBtnText: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
});
