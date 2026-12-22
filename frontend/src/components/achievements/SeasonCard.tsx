/**
 * The season tab (reference `docs/mockups/files/ach-05-season.jpg`): one big
 * card — the season medal with its icy (or spring, summer, autumn) rim,
 * "WINTER · UNTIL 28 FEB", the badge name, what to do and that it never comes
 * back, five segments of progress, "2 of 5 cooked" and one outlined action.
 * Below, "PAST SEASONS" with the earned ones of the two seasons before as
 * small medals; missed seasons and seasons from before the account are left out.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BadgeMedal } from '@/components/achievements/BadgeMedal';
import { GroupEyebrow } from '@/components/profile/ProfileGroup';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { SEASON_BADGES, SEASON_RIM, shownPastSeasons, type BadgeAction, type SeasonBadge } from '@/achievements/catalog';
import type { ServerSeason } from '@/achievements/progress';

export interface SeasonCardProps {
  season: ServerSeason;
  pastSeasons: readonly { key: SeasonBadge['key']; earned: boolean }[];
  accountCreatedAt?: string | null;
  onAction: (action: BadgeAction) => void;
  onPast: (badge: SeasonBadge, earned: boolean) => void;
}

export function formatUntil(iso: string, locale: string): string {
  if (!iso) return '';
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

export const SeasonCard: React.FC<SeasonCardProps> = ({ season, pastSeasons, accountCreatedAt, onAction, onPast }) => {
  const { t, i18n } = useTranslation();
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const badge = SEASON_BADGES.find((s) => s.key === season.key) ?? SEASON_BADGES[0];
  const rim = SEASON_RIM[badge.season];
  const segments = Array.from({ length: badge.target }, (_, i) => i < season.value);
  const until = formatUntil(season.until, i18n.language);
  const seasonEnd = season.until ? new Date(`${season.until}T00:00:00Z`) : new Date();
  const past = shownPastSeasons(pastSeasons, Number.isNaN(seasonEnd.getTime()) ? new Date() : seasonEnd, accountCreatedAt);

  return (
    <View testID="season-card">
      <View style={[styles.card, { backgroundColor: light ? 'rgba(255, 255, 255, 0.96)' : 'rgba(137, 211, 255, 0.05)', borderColor: light ? 'rgba(137, 211, 255, 0.5)' : 'rgba(137, 211, 255, 0.3)' }]}>
        <BadgeMedal size={96} icon={badge.icon} rim={rim} earned />
        <Text style={[styles.eyebrow, { color: rim }]} testID="season-eyebrow">
          {t(`achievementsV2.seasons.${badge.season}`)}
          {until ? ` · ${t('achievementsV2.season.until', { date: until })}` : ''}
        </Text>
        <Text style={[styles.title, { color: colors.text }]} testID="season-title">
          {t(`achievementsV2.seasons.${badge.key}.title`)}
        </Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          {t(`achievementsV2.seasons.${badge.key}.how`, { count: badge.target })} {t('achievementsV2.season.never_returns')}
        </Text>
        <View style={styles.segments}>
          {segments.map((on, i) => (
            <View key={i} style={[styles.segment, { backgroundColor: on ? rim : colors.divider }]} />
          ))}
        </View>
        <Text style={[styles.progress, { color: colors.textTertiary }]} testID="season-progress">
          {season.earned ? t('achievementsV2.season.earned') : t(`achievementsV2.progress.${badge.unit}`, { value: Math.min(season.value, badge.target), target: badge.target, count: badge.target })}
        </Text>
        <TouchableOpacity onPress={() => onAction(badge.action)} activeOpacity={0.85} accessibilityRole="button" style={[styles.button, { borderColor: light ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.2)', backgroundColor: colors.card }]} testID="season-action">
          <Text style={[styles.buttonText, { color: colors.text }]}>{t(`achievementsV2.seasons.${badge.key}.action`)}</Text>
        </TouchableOpacity>
      </View>

      {past.length > 0 ? (
        <View style={styles.past}>
          <GroupEyebrow label={t('achievementsV2.season.past')} />
          <View style={styles.pastRow}>
            {past.map((p) => {
              const b = SEASON_BADGES.find((s) => s.key === p.key);
              if (!b) return null;
              return (
                <BadgeMedal
                  key={p.key}
                  size={64}
                  icon={b.icon}
                  rim={SEASON_RIM[b.season]}
                  earned={p.earned}
                  label={`${t(`achievementsV2.seasons.${b.key}.title`)} · ${t('achievementsV2.season.earned_short')}`}
                  onPress={() => onPast(b, p.earned)}
                  style={styles.pastMedal}
                  testID={`season-past-${p.key}`}
                />
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: borderRadius.extraLarge, borderWidth: 1, padding: spacing.xl, alignItems: 'center' },
  eyebrow: { ...textStyles.micro, fontWeight: '700', letterSpacing: 3, textTransform: 'uppercase', marginTop: spacing.lg },
  title: { ...textStyles.h1, fontWeight: '700', marginTop: spacing.xs, textAlign: 'center' },
  body: { ...textStyles.body, textAlign: 'center', marginTop: spacing.sm },
  segments: { flexDirection: 'row', alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.lg },
  segment: { flex: 1, height: 6, borderRadius: borderRadius.round },
  progress: { ...textStyles.caption, marginTop: spacing.sm },
  button: { alignSelf: 'stretch', height: 50, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg },
  buttonText: { ...textStyles.action, fontSize: 15 },
  past: { marginTop: spacing.xl },
  pastRow: { flexDirection: 'row', gap: spacing.base, paddingHorizontal: spacing.xs },
  pastMedal: { width: 84 },
});
