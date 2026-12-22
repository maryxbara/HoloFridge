/**
 * ChefRankBadge
 * Displays the current chef rank with Holo hologram, glow effects,
 * and glassmorphism styling. Adapts visually based on rank tier.
 */

import React from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { HoloHologram } from '@/components/holo/HoloHologram';
import {
  type RankTier,
  RANK_TIER_CONFIG,
} from '@/constants/achievements';

interface ChefRankBadgeProps {
  rankName: string;
  level: number;
  rankTier: RankTier;
  size?: 'small' | 'medium' | 'large';
}

export const ChefRankBadge: React.FC<ChefRankBadgeProps> = ({
  rankName,
  level,
  rankTier,
  size = 'medium',
}) => {
  const { colors } = useTheme();
  const isLight = colors.scheme === 'light';
  const config = RANK_TIER_CONFIG[rankTier] ?? RANK_TIER_CONFIG.early;

  const holoSize = size === 'small' ? 44 : size === 'large' ? 100 : 68;
  const outerSize = holoSize + 16;
  const nameSize = size === 'small' ? 12 : size === 'large' ? 18 : 15;
  const levelSize = size === 'small' ? 10 : size === 'large' ? 13 : 11;
  const tierEmojiSize = size === 'small' ? 12 : size === 'large' ? 20 : 16;

  const accentColor = isLight ? config.accentColorLight : config.accentColor;

  return (
    <View style={styles.container}>
      {/* Holo avatar with glow ring */}
      <View style={[
        styles.badgeOuter,
        {
          width: outerSize,
          height: outerSize,
          borderRadius: outerSize / 2,
          backgroundColor: isLight ? config.glowColorLight : config.glowColor,
          borderColor: config.borderColor,
        },
      ]}>
        <HoloHologram
          size={holoSize}
          intensity={0.9}
          animationState="idle"
          interactive={false}
        />
      </View>

      <Text style={[
        styles.rankName,
        { fontSize: nameSize, color: accentColor },
      ]}>
        {rankName}
      </Text>

      <Text style={[
        styles.levelLabel,
        { fontSize: levelSize, color: isLight ? '#6B7280' : 'rgba(255,255,255,0.5)' },
      ]}>
        Level {level}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 4,
  },
  badgeOuter: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    ...Platform.select({
      ios: { shadowColor: '#32C0B5', shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.3, shadowRadius: 12 },
      android: { elevation: 6 },
    }),
  },
  tierBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  rankName: {
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: 0.3,
    marginTop: 4,
  },
  levelLabel: {
    fontWeight: '500',
    textAlign: 'center',
  },
});
