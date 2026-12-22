/**
 * The level-up moment (reference `docs/mockups/files/profile-06-level-up.jpg`):
 * one calm full-screen card over a dimmed page — Holo with the ring and a
 * "LEVEL 6" pill, "Still a Line Cook." or the new rank's name, one sentence
 * about it, the XP line to the next level and "Lovely". No confetti; shown
 * once per level.
 *
 * A new rank (`docs/mockups/holo-reactions.png`, moment 4): the old rank's
 * Holo spins once and fades (0.5 s), the new one fades in under a soft
 * shimmer, then the words; "Open recipe" when the rank keeps one. Reduce
 * motion shows the end state.
 */

import React, { useEffect } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { HoloAvatar } from '@/components/achievements/HoloAvatar';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { borderRadius, spacing, textStyles } from '@/theme';
import { levelProgress, nextRank, RANK_RING, rankForLevel, xpForLevel } from '@/achievements/catalog';

export interface LevelUpCardProps {
  level: number;
  /** The level last shown; the card turns from its rank. Defaults to the level before. */
  from?: number | null;
  /** The recipe the new rank opens; null keeps "Lovely". */
  recipeId?: string | null;
  onOpenRecipe?: (recipeId: string) => void;
  onDismiss: () => void;
}

const AVATAR = 128;
/** HoloAvatar's disc inside its ring (stroke 3 on each side plus 6). */
const DISC = AVATAR - 12;
const SPIN_MS = 500;
const SHIMMER_MS = 600;
const WORDS_MS = 400;

export const LevelUpCard: React.FC<LevelUpCardProps> = ({ level, from = null, recipeId = null, onOpenRecipe, onDismiss }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const reduce = useReduceMotion();
  const rank = rankForLevel(level);
  const oldRank = rankForLevel(Math.max(1, Math.min(level - 1, from ?? level - 1)));
  const newRank = level > 1 && oldRank.key !== rank.key;
  const play = newRank && !reduce;
  const openRecipe = newRank && recipeId && onOpenRecipe ? () => onOpenRecipe(recipeId) : null;

  const spin = useSharedValue(play ? 0 : 1);
  const reveal = useSharedValue(play ? 0 : 1);
  const sweep = useSharedValue(play ? 0 : 1);
  const words = useSharedValue(play ? 0 : 1);
  useEffect(() => {
    if (!play) return;
    spin.value = withTiming(1, { duration: SPIN_MS, easing: Easing.inOut(Easing.cubic) });
    reveal.value = withDelay(SPIN_MS * 0.6, withTiming(1, { duration: WORDS_MS, easing: Easing.out(Easing.quad) }));
    sweep.value = withDelay(SPIN_MS, withTiming(1, { duration: SHIMMER_MS, easing: Easing.inOut(Easing.quad) }));
    words.value = withDelay(SPIN_MS + 300, withTiming(1, { duration: WORDS_MS, easing: Easing.out(Easing.quad) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);
  const oldStyle = useAnimatedStyle(() => ({ opacity: 1 - spin.value, transform: [{ rotate: `${spin.value * 360}deg` }] }));
  const newStyle = useAnimatedStyle(() => ({ opacity: reveal.value, transform: [{ scale: 0.94 + reveal.value * 0.06 }] }));
  const sweepStyle = useAnimatedStyle(() => ({ opacity: sweep.value > 0 && sweep.value < 1 ? 1 : 0, transform: [{ translateX: -DISC + sweep.value * DISC * 2 }, { rotate: '20deg' }] }));
  const wordsStyle = useAnimatedStyle(() => ({ opacity: words.value }));
  const p = levelProgress(xpForLevel(level));
  const next = nextRank(level);
  const rankName = t(`achievementsV2.ranks.${rank.key}.name`);
  const title = newRank ? t('achievementsV2.level_up.new_rank', { rank: rankName }) : t('achievementsV2.level_up.same_rank', { rank: rankName });
  const body = newRank
    ? t(`achievementsV2.ranks.${rank.key}.sentence`)
    : next
    ? `${t(`achievementsV2.ranks.${rank.key}.sentence`)} ${t('achievementsV2.level_up.levels_away', { rank: t(`achievementsV2.ranks.${next.key}.name`), count: next.from - level })}`
    : t(`achievementsV2.ranks.${rank.key}.sentence`);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={[styles.backdrop, { backgroundColor: light ? 'rgba(245, 247, 250, 0.92)' : 'rgba(10, 10, 10, 0.88)' }]}>
        <View
          style={[styles.card, { backgroundColor: light ? '#FFFFFF' : '#121816', borderColor: light ? 'rgba(50, 192, 181, 0.45)' : 'rgba(50, 192, 181, 0.5)', shadowColor: colors.deepTurquoise }]}
          testID="level-up-card"
        >
          <View>
            <Animated.View style={newStyle}>
              <HoloAvatar size={AVATAR} ringColor={RANK_RING[rank.accessory]} rank={rank.key} pill={t('achievementsV2.level_up.pill', { level })} glow testID="level-up-avatar" />
            </Animated.View>
            {play ? (
              <>
                <Animated.View style={[styles.layer, oldStyle]} pointerEvents="none">
                  <HoloAvatar size={AVATAR} ringColor={RANK_RING[oldRank.accessory]} rank={oldRank.key} testID="level-up-old-avatar" />
                </Animated.View>
                <View style={styles.shimmer} pointerEvents="none">
                  <Animated.View style={[styles.band, sweepStyle]}>
                    <LinearGradient colors={[`${colors.glowTurquoise}00`, `${colors.glowTurquoise}73`, `${colors.glowTurquoise}00`]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
                  </Animated.View>
                </View>
              </>
            ) : null}
          </View>
          <Animated.View style={[styles.words, wordsStyle]}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]} testID="level-up-eyebrow">
              {newRank ? t('achievementsV2.level_up.eyebrow_new_rank', { level }) : t('achievementsV2.level_up.eyebrow', { level })}
            </Text>
            <Text style={[styles.title, { color: colors.text }]} testID="level-up-title">
              {title}
            </Text>
            <Text style={[styles.body, { color: colors.textTertiary }]} testID="level-up-body">
              {body}
            </Text>
            <View style={[styles.divider, { backgroundColor: colors.divider }]} />
            <Text style={[styles.xp, { color: colors.textTertiary }]} testID="level-up-xp">
              {p.levelSize > 0 ? t('achievementsV2.level_up.to_next', { have: p.inLevel, need: p.levelSize, level: level + 1 }) : t('achievementsV2.level.top')}
            </Text>
            <TouchableOpacity
              onPress={openRecipe ?? onDismiss}
              activeOpacity={0.85}
              accessibilityRole="button"
              style={[styles.button, { backgroundColor: colors.deepTurquoise }]}
              testID={openRecipe ? 'level-up-open-recipe' : 'level-up-dismiss'}
            >
              <Text style={[styles.buttonText, { color: colors.luxuryBlack }]}>{openRecipe ? t('achievementsV2.level_up.open_recipe') : t('achievementsV2.level_up.lovely')}</Text>
            </TouchableOpacity>
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  card: { width: '100%', borderRadius: borderRadius.extraLarge, borderWidth: 1, padding: spacing.xl, alignItems: 'center', shadowOpacity: 0.35, shadowRadius: 30, shadowOffset: { width: 0, height: 0 } },
  layer: { position: 'absolute', top: 0, left: 0 },
  shimmer: { position: 'absolute', top: (AVATAR - DISC) / 2, left: (AVATAR - DISC) / 2, width: DISC, height: DISC, borderRadius: borderRadius.round, overflow: 'hidden' },
  band: { position: 'absolute', top: -DISC * 0.2, left: DISC / 2 - 18, width: 36, height: DISC * 1.4 },
  words: { alignSelf: 'stretch', alignItems: 'center' },
  eyebrow: { ...textStyles.micro, fontWeight: '700', letterSpacing: 3, textTransform: 'uppercase', marginTop: spacing.lg },
  title: { ...textStyles.h1, fontWeight: '700', textAlign: 'center', marginTop: spacing.xs },
  body: { ...textStyles.body, textAlign: 'center', marginTop: spacing.sm },
  divider: { alignSelf: 'stretch', height: StyleSheet.hairlineWidth, marginTop: spacing.lg },
  xp: { ...textStyles.caption, marginTop: spacing.md },
  button: { alignSelf: 'stretch', height: 52, borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg },
  buttonText: { ...textStyles.action, fontSize: 16 },
});
