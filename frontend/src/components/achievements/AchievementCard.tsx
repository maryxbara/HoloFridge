/**
 * AchievementCard
 * Displays a single achievement with rarity-based glow, progress bar,
 * locked/unlocked states, and XP reward.
 */

import React from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import {
  type Rarity,
  RARITY_CONFIG,
  ACHIEVEMENT_TYPE_ICONS,
  TIER_COLORS,
  TIER_EMOJI,
} from '@/constants/achievements';
import type { AchievementProgress, TierProgress } from '@/store/useAchievementStore';

interface AchievementCardProps {
  achievement: AchievementProgress;
  compact?: boolean;
}

export const AchievementCard: React.FC<AchievementCardProps> = ({ achievement, compact }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const isLight = colors.scheme === 'light';

  const ap = achievement;
  const isHidden = ap.kind === 'secret' && ap.hidden;
  const rarity = ap.rarity ?? 'common';
  const rarityConfig = RARITY_CONFIG[rarity];
  const icon = isHidden ? '❓' : (ACHIEVEMENT_TYPE_ICONS[ap.type] ?? '🏅');

  const isUnlocked = (() => {
    if (ap.kind === 'discovery' || ap.kind === 'secret') return !!ap.unlocked;
    return ap.tiers?.some(ti => ti.unlocked) ?? false;
  })();

  const { progressPct, progressText, title, tierEmoji } = getRowData(ap, isLight, t);

  const cardBg = isHidden
    ? (isLight ? rarityConfig.badgeBgLight : rarityConfig.badgeBg)
    : isUnlocked
      ? (isLight ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.06)')
      : (isLight ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.03)');

  const borderColor = isHidden
    ? (isLight ? rarityConfig.borderColorLight : rarityConfig.borderColor)
    : isUnlocked
      ? (isLight ? rarityConfig.borderColorLight : rarityConfig.borderColor)
      : (isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)');

  const progressColor = isUnlocked
    ? (isLight ? rarityConfig.textColorLight : rarityConfig.textColor)
    : (isLight ? '#32C0B5' : '#5DD9D0');

  return (
    <View style={[
      styles.card,
      compact && styles.cardCompact,
      { backgroundColor: cardBg, borderColor },
    ]}>
      {/* Icon */}
      <View style={[
        styles.iconContainer,
        compact && styles.iconContainerCompact,
        {
          backgroundColor: isHidden
            ? (isLight ? 'rgba(139,92,246,0.1)' : 'rgba(139,92,246,0.15)')
            : isUnlocked
              ? (isLight ? rarityConfig.badgeBgLight : rarityConfig.badgeBg)
              : (isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.06)'),
          borderColor: isHidden
            ? (isLight ? 'rgba(139,92,246,0.2)' : 'rgba(139,92,246,0.3)')
            : isUnlocked
              ? (isLight ? rarityConfig.borderColorLight : rarityConfig.borderColor)
              : (isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'),
        },
      ]}>
        <Text style={{ fontSize: compact ? 18 : 22, opacity: isUnlocked || isHidden ? 1 : 0.4 }}>
          {icon}
        </Text>
      </View>

      {/* Content */}
      <View style={styles.content}>
        <View style={styles.headerRow}>
          <FitText
            style={[
              styles.title,
              compact && styles.titleCompact,
              { color: isHidden ? (isLight ? '#6B7280' : 'rgba(255,255,255,0.4)') : colors.text },
            ]}
            numberOfLines={1}
          >
            {title}
          </FitText>
          <View style={styles.badgeRow}>
            {!isHidden && !compact && (
              <View style={[
                styles.rarityBadge,
                { backgroundColor: isLight ? rarityConfig.badgeBgLight : rarityConfig.badgeBg },
              ]}>
                <Text style={[
                  styles.rarityText,
                  { color: isLight ? rarityConfig.textColorLight : rarityConfig.textColor },
                ]}>
                  {t(`achievements.rarity.${rarity}`, rarityConfig.label)}
                </Text>
              </View>
            )}
            <Text style={{ fontSize: compact ? 14 : 16 }}>{tierEmoji}</Text>
          </View>
        </View>

        {/* Progress bar */}
        {!isHidden && progressPct < 1 && (
          <View style={[
            styles.progressBarBg,
            { backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)' },
          ]}>
            <View style={[
              styles.progressBarFill,
              { width: `${Math.min(progressPct, 1) * 100}%`, backgroundColor: progressColor },
            ]} />
          </View>
        )}

        {/* Progress text / XP */}
        <View style={styles.bottomRow}>
          {isHidden ? (
            <Text style={[styles.progressText, { color: isLight ? '#6B7280' : 'rgba(255,255,255,0.35)', fontStyle: 'italic' }]}>
              {t('achievements.secretHint', 'Keep exploring to reveal')}
            </Text>
          ) : isUnlocked && progressPct >= 1 ? (
            <Text style={[styles.progressText, { color: isLight ? '#10B981' : '#34D399' }]}>
              {t('achievements.complete', 'Complete!')}
            </Text>
          ) : (
            <Text style={[styles.progressText, { color: isLight ? '#6B7280' : 'rgba(255,255,255,0.5)' }]}>
              {progressText}
            </Text>
          )}
          {!isHidden && ap.xpReward > 0 && !compact && (
            <Text style={[styles.xpLabel, { color: isLight ? '#D4AF37' : '#FFD700' }]}>
              +{ap.xpReward} XP
            </Text>
          )}
        </View>
      </View>
    </View>
  );
};

function getRowData(ap: AchievementProgress, isLight: boolean, t: any) {
  if (ap.kind === 'secret' && ap.hidden) {
    return {
      title: t('achievements.secretHidden', '???'),
      tierEmoji: '🔮',
      progressPct: 0,
      progressText: '',
    };
  }

  if (ap.kind === 'discovery' || (ap.kind === 'secret' && !ap.hidden)) {
    const unlocked = !!ap.unlocked;
    const pct = ap.threshold ? Math.min(ap.currentValue / ap.threshold, 1) : (unlocked ? 1 : 0);
    return {
      title: t(`achievements.types.${ap.type}.title`, ap.type.replace(/_/g, ' ')),
      tierEmoji: unlocked ? (ap.kind === 'secret' ? '💎' : '⭐') : '🔒',
      progressPct: pct,
      progressText: `${ap.currentValue} / ${ap.threshold ?? '—'}`,
    };
  }

  if (ap.kind === 'compound') {
    const highestUnlocked = ap.tiers ? [...ap.tiers].reverse().find(ti => ti.unlocked) : undefined;
    const nextTier = ap.tiers?.find(ti => !ti.unlocked);
    const pct = nextTier?.conditions
      ? Math.min(...nextTier.conditions.map(c => c.threshold > 0 ? c.currentValue / c.threshold : 1))
      : 1;
    return {
      title: t(`achievements.types.${ap.type}.title`, ap.type.replace(/_/g, ' ')),
      tierEmoji: highestUnlocked ? (TIER_EMOJI[highestUnlocked.tier] ?? '🏅') : '🔒',
      progressPct: Math.min(pct, 1),
      progressText: nextTier?.conditions
        ? nextTier.conditions.map(c => `${c.currentValue}/${c.threshold}`).join(' · ')
        : t('achievements.complete', 'Complete!'),
    };
  }

  // cumulative / windowed
  const highestUnlocked = ap.tiers ? [...ap.tiers].reverse().find(ti => ti.unlocked) : undefined;
  const nextTier = ap.tiers?.find(ti => !ti.unlocked);
  const pct = nextTier ? Math.min(ap.currentValue / nextTier.threshold, 1) : 1;
  return {
    title: t(`achievements.types.${ap.type}.title`, ap.type.replace(/_/g, ' ')),
    tierEmoji: highestUnlocked ? (TIER_EMOJI[highestUnlocked.tier] ?? '🏅') : '🔒',
    progressPct: pct,
    progressText: `${ap.currentValue} / ${nextTier?.threshold ?? ap.tiers?.[ap.tiers.length - 1]?.threshold ?? '—'}`,
  };
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  cardCompact: {
    padding: 10,
    borderRadius: 14,
    gap: 10,
  },
  iconContainer: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconContainerCompact: {
    width: 38,
    height: 38,
    borderRadius: 11,
  },
  content: {
    flex: 1,
    gap: 5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
  },
  titleCompact: {
    fontSize: 13,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rarityBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  rarityText: {
    fontSize: 9,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  progressBarBg: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressText: {
    fontSize: 11,
    fontWeight: '500',
  },
  xpLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
});
