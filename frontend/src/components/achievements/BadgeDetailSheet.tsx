/**
 * The badge sheet (proposal §5; same language as the rank sheet in
 * `docs/mockups/files/ach-06-rank-detail.jpg`): the medal, "RARE · +50 XP" in
 * the rim colour, the name, how to earn it, progress ("5 of 7 days", "€50 to
 * go") and one action that moves the user forward. A secret badge not yet
 * earned shows only that it is secret.
 */

import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BadgeMedal } from '@/components/achievements/BadgeMedal';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { RARITY_RIM, SEASON_RIM, type Badge, type BadgeAction, type BadgeUnit, type SeasonBadge } from '@/achievements/catalog';
import { badgeCopy, formatThreshold } from '@/achievements/copy';

export interface BadgeSheetItem {
  /** Catalogue badge, or a season badge (then `season` is set). */
  badge?: Badge;
  season?: SeasonBadge;
  value: number;
  target: number;
  earned: boolean;
  hidden?: boolean;
  /** For a season: the window's last day, already formatted. */
  until?: string;
}

export interface BadgeDetailSheetProps {
  item: BadgeSheetItem | null;
  /** ISO 4217 code the savings badges are measured in. */
  currency: string;
  onAction: (action: BadgeAction) => void;
  onClose: () => void;
}

export function progressCopy(t: (k: string, o?: Record<string, unknown>) => string, unit: BadgeUnit, value: number, target: number, currency = 'USD', language?: string): string {
  if (unit === 'money') return t('achievementsV2.progress.money', { amount: formatThreshold(Math.max(0, Math.ceil(target - value)), currency, language) });
  return t(`achievementsV2.progress.${unit}`, { value: Math.min(value, target), target, count: target });
}

export const BadgeDetailSheet: React.FC<BadgeDetailSheetProps> = ({ item, currency, onAction, onClose }) => {
  const { t, i18n } = useTranslation();
  const colors = useTheme().colors;
  if (!item) return null;
  const key = item.badge?.key ?? item.season!.key;
  const icon = item.badge?.icon ?? item.season!.icon;
  const unit = item.badge?.unit ?? item.season!.unit;
  const action = item.badge?.action ?? item.season!.action;
  const xp = item.badge?.xp ?? item.season!.xp;
  const rim = item.badge ? RARITY_RIM[item.badge.rarity] : SEASON_RIM[item.season!.season];
  const accent = item.badge?.rarity === 'common' ? colors.deepTurquoise : rim;
  // Badge copy carries the user's currency for the Savings badges; season "how" carries the target.
  const copy = (part: 'title' | 'how' | 'earned') =>
    item.badge ? badgeCopy(t, item.badge, currency, part, i18n?.language) : t(`achievementsV2.seasons.${key}.${part}`, { count: item.target });
  const eyebrow = item.hidden
    ? t('achievementsV2.rarity.secret')
    : item.badge
    ? `${t(`achievementsV2.rarity.${item.badge.rarity}`)} · +${xp} XP`
    : item.until
    ? `${t(`achievementsV2.seasons.${item.season!.season}`)} · ${t('achievementsV2.season.until', { date: item.until })}`
    : t(`achievementsV2.seasons.${item.season!.season}`);
  const share = Math.max(0, Math.min(1, item.target > 0 ? item.value / item.target : 0));

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} accessibilityLabel={t('common.close')} />
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]} testID="badge-sheet">
          <View style={[styles.handle, { backgroundColor: colors.textTertiary }]} />
          <BadgeMedal size={88} icon={icon} rim={rim} earned={item.earned} hidden={item.hidden} />
          <Text style={[styles.eyebrow, { color: accent }]} testID="badge-sheet-eyebrow">
            {eyebrow}
          </Text>
          <Text style={[styles.title, { color: colors.text }]} testID="badge-sheet-title">
            {item.hidden ? t('achievementsV2.secret.title') : copy('title')}
          </Text>
          <Text style={[styles.body, { color: colors.textTertiary }]} testID="badge-sheet-body">
            {item.hidden ? t('achievementsV2.secret.body') : item.earned ? copy('earned') : copy('how')}
          </Text>

          {!item.hidden && !item.earned ? (
            <>
              <View style={[styles.bar, { backgroundColor: colors.divider }]}>
                <View style={[styles.fill, { width: `${Math.round(share * 100)}%`, backgroundColor: accent }]} />
              </View>
              <Text style={[styles.progress, { color: colors.textTertiary }]} testID="badge-sheet-progress">
                {progressCopy(t, unit, item.value, item.target, currency, i18n?.language)}
              </Text>
            </>
          ) : null}

          {!item.hidden ? (
            <TouchableOpacity
              onPress={() => onAction(action)}
              activeOpacity={0.85}
              accessibilityRole="button"
              style={[styles.button, item.earned ? { borderColor: colors.cardBorder, backgroundColor: colors.card } : { backgroundColor: colors.deepTurquoise, borderColor: colors.deepTurquoise }]}
              testID="badge-sheet-action"
            >
              <Text style={[styles.buttonText, { color: item.earned ? colors.text : colors.luxuryBlack }]}>{t(`achievementsV2.actions.${action}`)}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  sheet: { borderTopLeftRadius: borderRadius.large, borderTopRightRadius: borderRadius.large, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing['2xl'], alignItems: 'center' },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: borderRadius.round, opacity: 0.4, marginBottom: spacing.lg },
  eyebrow: { ...textStyles.micro, fontWeight: '700', letterSpacing: 3, textTransform: 'uppercase', marginTop: spacing.lg },
  title: { ...textStyles.h1, fontWeight: '700', marginTop: spacing.xs, textAlign: 'center' },
  body: { ...textStyles.body, textAlign: 'center', marginTop: spacing.sm },
  bar: { alignSelf: 'stretch', height: 4, borderRadius: borderRadius.round, overflow: 'hidden', marginTop: spacing.lg },
  fill: { height: '100%', borderRadius: borderRadius.round },
  progress: { ...textStyles.caption, marginTop: spacing.sm },
  button: { alignSelf: 'stretch', height: 50, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg },
  buttonText: { ...textStyles.action, fontSize: 15 },
});
