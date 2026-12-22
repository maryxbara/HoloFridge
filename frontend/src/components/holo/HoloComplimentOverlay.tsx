/**
 * Holo Compliment Overlay
 * Animated celebration overlay when a user unlocks an achievement.
 * Shows Holo hologram, confetti burst, tier badge, rarity glow,
 * and a personalized compliment bubble.
 * Supports all achievement kinds and rarity levels.
 */

import React, { useEffect, useRef, useCallback } from 'react';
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
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/hooks/useTheme';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useAchievementStore, type Achievement } from '@/store/useAchievementStore';
import {
  RARITY_CONFIG,
  ACHIEVEMENT_TYPE_ICONS,
  TIER_COLORS,
  TIER_EMOJI,
  type Rarity,
} from '@/constants/achievements';

const { width: SW, height: SH } = Dimensions.get('window');
const AUTO_DISMISS_MS = 6000;

const CONFETTI_COUNT = 18;

const ConfettiParticle: React.FC<{ index: number; visible: boolean; colors?: string[] }> = ({ index, visible, colors }) => {
  const translateY = useRef(new Animated.Value(-20)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    const startX = (Math.random() - 0.5) * SW * 0.8;
    const endX = startX + (Math.random() - 0.5) * 80;
    translateX.setValue(startX);

    const delay = index * 60 + Math.random() * 200;
    const duration = 1800 + Math.random() * 1200;

    Animated.parallel([
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 200, delay, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: duration - 400, delay: 400, useNativeDriver: true }),
      ]),
      Animated.timing(translateY, { toValue: SH * 0.5, duration, delay, useNativeDriver: true }),
      Animated.timing(translateX, { toValue: endX, duration, delay, useNativeDriver: true }),
      Animated.timing(rotate, { toValue: Math.random() * 4 - 2, duration, delay, useNativeDriver: true }),
    ]).start();
  }, [visible]);

  const rotateStr = rotate.interpolate({ inputRange: [-2, 2], outputRange: ['-180deg', '180deg'] });
  const palette = colors ?? RARITY_CONFIG.common.confettiColors;
  const color = palette[index % palette.length];
  const size = 6 + Math.random() * 6;

  return (
    <Animated.View
      style={{
        position: 'absolute',
        width: size,
        height: size * 1.6,
        borderRadius: size / 3,
        backgroundColor: color,
        opacity,
        transform: [{ translateX }, { translateY }, { rotate: rotateStr }],
      }}
    />
  );
};

export const HoloComplimentOverlay: React.FC = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  const popCompliment = useAchievementStore((s) => s.popCompliment);
  const markSeen = useAchievementStore((s) => s.markSeen);
  const setComplimentVisible = useAchievementStore((s) => s.setComplimentVisible);
  const pendingCount = useAchievementStore((s) => s.pendingCompliments.length);

  const [current, setCurrent] = React.useState<Achievement | null>(null);
  const slideAnim = useRef(new Animated.Value(SH)).current;
  const bgOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.8)).current;
  const badgeScale = useRef(new Animated.Value(0.3)).current;
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((achievement: Achievement) => {
    setCurrent(achievement);
    setComplimentVisible(true);
    slideAnim.setValue(60);
    cardScale.setValue(0.8);
    bgOpacity.setValue(0);
    badgeScale.setValue(0.3);

    Animated.parallel([
      Animated.spring(slideAnim, { toValue: 0, useNativeDriver: true, tension: 60, friction: 9 }),
      Animated.spring(cardScale, { toValue: 1, useNativeDriver: true, tension: 60, friction: 8 }),
      Animated.timing(bgOpacity, { toValue: 1, duration: 300, useNativeDriver: true }),
    ]).start(() => {
      Animated.spring(badgeScale, { toValue: 1, useNativeDriver: true, tension: 100, friction: 6 }).start();
    });

    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }

    dismissTimer.current = setTimeout(() => dismiss(), AUTO_DISMISS_MS);
  }, []);

  const dismiss = useCallback(() => {
    if (dismissTimer.current) clearTimeout(dismissTimer.current);

    Animated.parallel([
      Animated.timing(slideAnim, { toValue: 80, duration: 250, useNativeDriver: true }),
      Animated.timing(bgOpacity, { toValue: 0, duration: 250, useNativeDriver: true }),
      Animated.timing(cardScale, { toValue: 0.9, duration: 250, useNativeDriver: true }),
    ]).start(() => {
      if (current) markSeen(current.id);
      setCurrent(null);
      setComplimentVisible(false);
    });
  }, [current, markSeen, setComplimentVisible]);

  useEffect(() => {
    if (current || pendingCount === 0) return;
    // Wait for the previous native modal to fully tear down before presenting
    // the next one. Presenting a new Modal while another is still dismissing
    // leaves an invisible modal capturing touches and freezes the screen on iOS.
    const timer = setTimeout(() => {
      const next = popCompliment();
      if (next) show(next);
    }, 450);
    return () => clearTimeout(timer);
  }, [pendingCount, current]);

  useEffect(() => () => { if (dismissTimer.current) clearTimeout(dismissTimer.current); }, []);

  if (!current) return null;

  const kind = (current.metadata?.kind as string) ?? 'cumulative';
  const isSecret = kind === 'secret';
  const isDiscovery = kind === 'discovery';
  const xpGained = (current.metadata?.xp as number) ?? 0;
  const rarity: Rarity = (current.metadata?.rarity as Rarity) ?? 'common';
  const rarityConfig = RARITY_CONFIG[rarity];

  const baseTier = current.tier.replace(/_\d+$/, '');
  const tierColor = TIER_COLORS[baseTier] ?? '#FFD700';
  const tierEmoji = isSecret ? '💎' : isDiscovery ? '⭐' : (TIER_EMOJI[baseTier] ?? '🏅');
  const tierLabel = isSecret
    ? t('achievements.tiers.secret', 'Secret')
    : isDiscovery
      ? t('achievements.tiers.discovery', 'Discovered')
      : t(`achievements.tiers.${baseTier}`, baseTier);

  const achievementTitle = isSecret
    ? t(`achievements.types.${current.achievement_type}.title`, t('achievements.secretRevealed', 'Secret Unlocked!'))
    : t(`achievements.types.${current.achievement_type}.title`, current.achievement_type);
  const compliment = t(`achievements.types.${current.achievement_type}.compliment`, 'Amazing work!');
  const icon = ACHIEVEMENT_TYPE_ICONS[current.achievement_type] ?? '🏅';

  const confettiPalette = rarityConfig.confettiColors;
  const confettiCount = isSecret ? 24 : rarity === 'legendary' ? 22 : CONFETTI_COUNT;

  const gradientColors: [string, string] = isSecret
    ? (isLight ? ['rgba(123,97,255,0.2)', 'rgba(185,242,255,0.35)'] : ['rgba(123,97,255,0.3)', 'rgba(185,242,255,0.2)'])
    : (isLight ? ['rgba(0,0,0,0.25)', 'rgba(0,0,0,0.45)'] : ['rgba(0,0,0,0.4)', 'rgba(0,0,0,0.65)']);

  const glowBorderColor = isLight ? rarityConfig.borderColorLight : rarityConfig.borderColor;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent>
      <Animated.View style={[styles.backdrop, { opacity: bgOpacity }]}>
        <LinearGradient
          colors={gradientColors}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <View style={styles.confettiContainer} pointerEvents="none">
        {Array.from({ length: confettiCount }).map((_, i) => (
          <ConfettiParticle key={i} index={i} visible colors={confettiPalette} />
        ))}
      </View>

      <TouchableOpacity style={styles.touchArea} activeOpacity={1} onPress={dismiss}>
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: isLight ? 'rgba(255,255,255,0.95)' : 'rgba(26,26,26,0.95)',
              borderColor: glowBorderColor,
              transform: [{ translateY: slideAnim }, { scale: cardScale }],
            },
          ]}
        >
          {/* Holo avatar */}
          <View style={styles.holoWrapper}>
            <HoloHologram size={90} intensity={1} animationState="talking" />
          </View>

          {/* Achievement icon with badge animation */}
          <Animated.View style={[styles.iconBadge, {
            backgroundColor: isLight ? rarityConfig.badgeBgLight : rarityConfig.badgeBg,
            borderColor: glowBorderColor,
            transform: [{ scale: badgeScale }],
          }]}>
            <Text style={styles.iconEmoji}>{icon}</Text>
          </Animated.View>

          {/* Secret badge */}
          {isSecret && (
            <View style={[styles.kindBadge, { backgroundColor: '#7B61FF20', borderColor: '#7B61FF50' }]}>
              <Text style={styles.kindBadgeIcon}>🔮</Text>
              <Text style={[styles.kindBadgeText, { color: '#7B61FF' }]}>{t('achievements.secretUnlockedBadge')}</Text>
            </View>
          )}

          {/* Rarity + Tier badges */}
          <View style={styles.badgeRow}>
            <View style={[styles.rarityPill, { backgroundColor: isLight ? rarityConfig.badgeBgLight : rarityConfig.badgeBg }]}>
              <Text style={[styles.rarityPillText, { color: isLight ? rarityConfig.textColorLight : rarityConfig.textColor }]}>
                {t(`achievements.rarity.${rarity}`, rarityConfig.label)}
              </Text>
            </View>
            <View style={[styles.tierBadge, { backgroundColor: tierColor + '20', borderColor: tierColor + '50' }]}>
              <Text style={styles.tierIcon}>{tierEmoji}</Text>
              <Text style={[styles.tierText, { color: tierColor }]}>{tierLabel}</Text>
            </View>
          </View>

          <Text style={[styles.title, { color: isLight ? '#1A2634' : '#FFFFFF' }]}>{achievementTitle}</Text>

          <View style={[styles.complimentBubble, { backgroundColor: isLight ? '#F0F8F7' : 'rgba(50,192,181,0.12)' }]}>
            <Text style={[styles.complimentText, { color: isLight ? '#32C0B5' : '#A6F5E8' }]}>
              "{compliment}"
            </Text>
          </View>

          {xpGained > 0 && (
            <View style={[styles.xpBadge, { backgroundColor: isLight ? '#FFF8E1' : 'rgba(255,215,0,0.12)' }]}>
              <Text style={[styles.xpText, { color: isLight ? '#F59E0B' : '#FFD700' }]}>+{xpGained} XP</Text>
            </View>
          )}

          <Text style={[styles.tapHint, { color: isLight ? '#999' : '#666' }]}>
            {t('achievements.tapToDismiss', 'Tap to continue')}
          </Text>
        </Animated.View>
      </TouchableOpacity>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  confettiContainer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  touchArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 28,
    borderWidth: 1.5,
    alignItems: 'center',
    paddingTop: 16,
    paddingBottom: 20,
    paddingHorizontal: 24,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.15, shadowRadius: 24 },
      android: { elevation: 12 },
    }),
  },
  holoWrapper: {
    width: 90,
    height: 90,
    marginBottom: 8,
  },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    marginTop: -16,
  },
  iconEmoji: {
    fontSize: 26,
  },
  kindBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    gap: 4,
  },
  kindBadgeIcon: {
    fontSize: 12,
  },
  kindBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 1.5,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 10,
  },
  rarityPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  rarityPillText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  tierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
  },
  tierIcon: {
    fontSize: 14,
  },
  tierText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 10,
  },
  complimentBubble: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 14,
    marginBottom: 10,
  },
  complimentText: {
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    fontStyle: 'italic',
  },
  xpBadge: {
    paddingHorizontal: 16,
    paddingVertical: 5,
    borderRadius: 12,
    marginBottom: 10,
  },
  xpText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  tapHint: {
    fontSize: 12,
    fontWeight: '400',
  },
});
