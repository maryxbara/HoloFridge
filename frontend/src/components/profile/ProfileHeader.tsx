/**
 * S20 Profile v2 header (C8): initials avatar (or the photo when there is one),
 * name, email. Tapping the avatar opens the existing photo picker.
 *
 * 7 Oct 2026: the chef rank joins the header. A thin ring around the avatar
 * shows the way to the next rank (turquoise is allowed on rings), and a quiet
 * eyebrow under the email reads "Sous-chef · Level 3". Tapping it opens the
 * achievements (the screen decides where that goes for Free users).
 */
import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import Svg, { Circle } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { initials } from '@/screens/profile/yourPlan';
import { FlamePill } from '@/components/streak/StreakFlame';

export interface ProfileRank {
  level: number;
  /** Already localised rank name. */
  name: string;
  /** 0–1 share of the way to the next rank; 1 at the top. */
  progress: number;
}

interface Props {
  name: string;
  email?: string | null;
  avatarUrl?: string | null;
  onAvatarPress?: () => void;
  rank?: ProfileRank | null;
  onRankPress?: () => void;
  /** Days in a row; a flame badge sits on the avatar when above 0. */
  streak?: number;
}

const AVATAR = 72;
const RING_STROKE = 2;
const RING = AVATAR + 8;

export const ProfileHeader: React.FC<Props> = ({ name, email, avatarUrl, onAvatarPress, rank, onRankPress, streak = 0 }) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const r = (RING - RING_STROKE) / 2;
  const c = 2 * Math.PI * r;
  const share = rank ? Math.max(0, Math.min(1, rank.progress)) : 0;
  return (
    <View style={styles.row} testID="profile-header">
      <View style={styles.avatarWrap}>
        {rank ? (
          <Svg width={RING} height={RING} style={styles.ring} pointerEvents="none" testID="profile-header-ring">
            <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={colors.cardBorder} strokeWidth={RING_STROKE} fill="none" />
            <Circle
              cx={RING / 2}
              cy={RING / 2}
              r={r}
              stroke={colors.deepTurquoise}
              strokeWidth={RING_STROKE}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${c} ${c}`}
              strokeDashoffset={c * (1 - share)}
              rotation={-90}
              origin={`${RING / 2}, ${RING / 2}`}
            />
          </Svg>
        ) : null}
        <TouchableOpacity
          onPress={onAvatarPress}
          disabled={!onAvatarPress}
          activeOpacity={0.8}
          accessibilityRole="button"
          testID="profile-header-avatar"
          style={[styles.avatar, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
        >
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
          ) : (
            <Text style={[styles.initials, { color: colors.text }]}>{initials(name, email)}</Text>
          )}
        </TouchableOpacity>
        {streak > 0 ? (
          <View style={styles.streak} pointerEvents="none">
            <FlamePill count={streak} solid accessibilityLabel={t('streak.days_in_row', { count: streak })} testID="profile-header-streak" />
          </View>
        ) : null}
      </View>
      <View style={styles.text}>
        <Text style={[styles.name, { color: colors.text }]} numberOfLines={1} testID="profile-header-name">
          {name}
        </Text>
        {email ? (
          <Text style={[styles.email, { color: colors.textSecondary }]} numberOfLines={1}>
            {email}
          </Text>
        ) : null}
        {rank ? (
          <TouchableOpacity
            onPress={onRankPress}
            disabled={!onRankPress}
            accessibilityRole="button"
            accessibilityLabel={t('profileV2.rank.a11y', { rank: rank.name, level: rank.level })}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            testID="profile-header-rank"
          >
            <FitText style={[styles.rank, { color: colors.textSecondary }]} numberOfLines={1}>
              {t('profileV2.rank.line', { rank: rank.name, level: rank.level })}
            </FitText>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.lg },
  avatarWrap: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', top: 0, left: 0 },
  streak: { position: 'absolute', bottom: -2, right: -6 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  initials: { ...textStyles.h2, fontWeight: '700' },
  text: { flex: 1, minWidth: 0, marginLeft: spacing.base },
  name: { ...textStyles.h2, fontWeight: '700' },
  email: { ...textStyles.body, marginTop: 2 },
  rank: { ...textStyles.micro, letterSpacing: 2, textTransform: 'uppercase', marginTop: spacing.xs },
});
