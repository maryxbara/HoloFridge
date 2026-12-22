/**
 * Home's "Day X of 7": opens the First week page. Shown only in the seven
 * days after signup, until all seven are done or the user hides it, and only
 * once this account's progress has loaded, so it never flashes. With the
 * Academy open it retires: days 1–7 of the path are First Week (spec 25.2).
 */

import { HOME_GAP } from '@/theme/spacing';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { HoloTrigger } from '@/components/holo/HoloTrigger';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { spacing, textStyles } from '@/theme';
import { FIRST_WEEK_DAYS, QUEST, homeCardVisible } from '@/firstweek/quest';
import { hideFirstWeekCard, useFirstWeek, useFirstWeekRefresh } from '@/firstweek/progress';
import { useAcademyStore } from '@/academy/useAcademyStore';

export const FirstWeekCard: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const isFocused = useSafeIsFocused();
  const { createdAt, ready, seen, day } = useFirstWeek();
  const academy = useAcademyStore((s) => s.access?.academy === true);
  const visible = !academy && ready && homeCardVisible(createdAt, seen);
  useFirstWeekRefresh(isFocused && visible);
  if (!visible || day === null) return null;

  const next = QUEST.find((d) => d.day === day)!;
  const open = () => navigation.navigate('FirstWeek');

  return (
    <TouchableOpacity onPress={open} activeOpacity={0.85} accessibilityRole="button" testID="home-first-week" style={styles.wrap}>
      <Card padding={spacing.base}>
        <View style={styles.row}>
          <HoloTrigger size={40} onPress={open} accessibilityLabel={t('firstweek.eyebrow')} style={styles.holo} testID="home-first-week-holo" />
          <View style={styles.copy}>
            <Text style={[styles.title, { color: colors.text }]}>{t('firstweek.title', { day, total: FIRST_WEEK_DAYS })}</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]} numberOfLines={2}>
              {t('firstweek.card.next', { task: t(`firstweek.days.${next.key}.title`) })}
            </Text>
          </View>
          <TouchableOpacity
            onPress={hideFirstWeekCard}
            accessibilityRole="button"
            accessibilityLabel={t('firstweek.card.hide')}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            testID="home-first-week-hide"
          >
            <Ionicons name="close" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        </View>
      </Card>
      <TourAnchor id="home.firstWeekCard" />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  wrap: { marginBottom: HOME_GAP },
  row: { flexDirection: 'row', alignItems: 'center' },
  holo: { marginRight: spacing.md },
  copy: { flex: 1, gap: 2, marginRight: spacing.sm },
  title: { ...textStyles.cardTitle },
  body: { ...textStyles.caption },
});
