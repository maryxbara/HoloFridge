/**
 * The Profile level card (reference `docs/mockups/profile/profile-tabs-01-progress.jpg`):
 * Holo with the level ring and the "LV 5" pill, the name, the rank in
 * turquoise capitals, the streak flame pill, "340 / 500 XP" against "160 XP to
 * Level 6" (the rank is named only when the next level starts one), the bar
 * and one quiet next step with its XP.
 *
 * 9 Oct (Mariia): people change their photo and name here. The disc shows the
 * user's photo when they have one and opens the picker on tap; the name opens
 * the name editor. Both affordances stay quiet: a small camera badge, a pencil.
 */

import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { HoloAvatar } from '@/components/achievements/HoloAvatar';
import { FlamePill } from '@/components/streak/StreakFlame';
import { useTheme } from '@/hooks/useTheme';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { borderRadius, spacing, textStyles } from '@/theme';
import { RANK_RING, type LevelProgress } from '@/achievements/catalog';

export interface LevelCardProps {
  name: string;
  progress: LevelProgress;
  /** Localised rank name ("Line Cook"). */
  rankName: string;
  /** Localised name of the next rank, used when the next level starts it. */
  nextRankName?: string | null;
  streak: number;
  /** Localised "use 2 products before they expire · +20 XP"; omitted when null. */
  hint?: string | null;
  onPress?: () => void;
  onStreakPress?: () => void;
  /** The user's photo; Holo when null. */
  avatarUri?: string | null;
  /** Opens the photo picker; the camera badge shows only when set. */
  onAvatarPress?: () => void;
  /** A photo is uploading: the badge shows a spinner and the disc does not react. */
  avatarBusy?: boolean;
  onAvatarError?: () => void;
  /** Opens the name editor; the pencil shows only when set. */
  onNamePress?: () => void;
  testID?: string;
  /** Guided-tour target id; renders a TourAnchor over the card. */
  tourAnchorId?: string;
}

export const LevelCard: React.FC<LevelCardProps> = ({ name, progress, rankName, nextRankName, streak, hint, onPress, onStreakPress, avatarUri, onAvatarPress, avatarBusy = false, onAvatarError, onNamePress, testID = 'level-card', tourAnchorId }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const ring = RANK_RING[progress.rank.accessory];
  const avatar = <HoloAvatar size={84} progress={progress.share} ringColor={ring} rank={progress.rank.key} pill={t('achievementsV2.level.pill', { level: progress.level })} imageUri={avatarUri} onImageError={onAvatarError} testID={`${testID}-avatar`} />;
  const nameText = (
    <Text style={[styles.name, { color: colors.text }]} numberOfLines={1} testID={`${testID}-name`}>
      {name}
    </Text>
  );
  const top = progress.levelSize === 0;
  const toNext = top
    ? t('achievementsV2.level.top')
    : progress.nextIsNewRank && nextRankName
    ? t('achievementsV2.level.to_rank', { xp: progress.remaining, rank: nextRankName })
    : t('achievementsV2.level.to_level', { xp: progress.remaining, level: progress.level + 1 });
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={t('achievementsV2.level.a11y', { rank: rankName, level: progress.level })}
      // H1 (17 Nov): the identity sits on the page, no card behind it — in light too (19 Nov, Mariia).
      style={[styles.card, { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: 4 }]}
      testID={testID}
    >
      <View style={styles.top}>
        {onAvatarPress ? (
          <TouchableOpacity
            onPress={onAvatarPress}
            disabled={avatarBusy}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={t('profile.changePhoto')}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            testID={`${testID}-avatar-edit`}
          >
            {avatar}
            <View style={[styles.cameraBadge, { backgroundColor: colors.surface, borderColor: ring }]} testID={`${testID}-avatar-badge`}>
              {avatarBusy ? <ActivityIndicator size="small" color={ring} /> : <Ionicons name="camera" size={12} color={ring} />}
            </View>
          </TouchableOpacity>
        ) : (
          avatar
        )}
        <View style={styles.identity}>
          {onNamePress ? (
            <TouchableOpacity
              onPress={onNamePress}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('profile.editName')}
              hitSlop={{ top: 6, bottom: 6, left: 0, right: 6 }}
              style={styles.nameRow}
              testID={`${testID}-name-edit`}
            >
              <View style={styles.nameText}>{nameText}</View>
              <Ionicons name="pencil" size={14} color={colors.textTertiary} style={styles.pencil} />
            </TouchableOpacity>
          ) : (
            nameText
          )}
          <Text style={[styles.rank, { color: light ? colors.deepTurquoise : '#D9C08A' }]} numberOfLines={1} testID={`${testID}-rank`}>
            {`${rankName} · ${t('achievementsV2.level.level_n', { level: progress.level })}`}
          </Text>
          {streak > 0 ? (
            <View style={styles.streak}>
              <FlamePill count={streak} label={t('achievementsV2.level.days', { count: streak })} onPress={onStreakPress} accessibilityLabel={t('streak.days_in_row', { count: streak })} testID={`${testID}-streak`} />
            </View>
          ) : null}
        </View>
      </View>

      <View style={styles.xpRow}>
        <Text style={[styles.xp, { color: colors.text }]} testID={`${testID}-xp`}>
          {top ? t('achievementsV2.level.total_xp', { xp: progress.totalXp }) : t('achievementsV2.level.xp', { have: progress.inLevel, need: progress.levelSize })}
        </Text>
        <Text style={[styles.toNext, { color: colors.textTertiary }]} numberOfLines={1} testID={`${testID}-next`}>
          {toNext}
        </Text>
      </View>
      <View style={[styles.bar, { backgroundColor: light ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)' }]}>
        <View style={[styles.fill, { width: `${Math.round(progress.share * 100)}%`, backgroundColor: light ? colors.deepTurquoise : '#2EC4B6' }]} />
      </View>
      {hint ? (
        <FitText style={[styles.hint, { color: colors.textTertiary }]} numberOfLines={2} testID={`${testID}-hint`}>
          {t('achievementsV2.level.hint', { hint })}
        </FitText>
      ) : null}
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base, marginBottom: spacing.xl },
  top: { flexDirection: 'row', alignItems: 'center' },
  identity: { flex: 1, minWidth: 0, marginLeft: spacing.base },
  // Over the ring's top-right, clear of the "Lv" pill at the bottom.
  cameraBadge: { position: 'absolute', top: 0, right: 0, width: 24, height: 24, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%' },
  nameText: { flexShrink: 1, minWidth: 0 },
  pencil: { marginLeft: spacing.xs },
  name: { fontSize: 24, fontWeight: '600', letterSpacing: -0.3 },
  rank: { fontSize: 13, fontWeight: '500', marginTop: 4 },
  streak: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm },
  xpRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.base },
  xp: { ...textStyles.cardTitle, fontWeight: '700' },
  toNext: { ...textStyles.caption, flexShrink: 1, marginLeft: spacing.sm },
  bar: { height: 4, borderRadius: borderRadius.round, overflow: 'hidden', marginTop: spacing.sm },
  fill: { height: '100%', borderRadius: borderRadius.round },
  hint: { ...textStyles.caption, marginTop: spacing.sm },
});
