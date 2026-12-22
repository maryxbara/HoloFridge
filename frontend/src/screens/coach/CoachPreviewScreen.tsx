/**
 * Preview Coach (dev builds, same gate as Preview v2): every Coach state with
 * seeded data, without a trainer or the coach_space flag. Nothing is saved or
 * sent from here.
 */

import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { GroupCard, GroupRow } from '@/components/profile/ProfileGroup';
import { CoachHomeCardView } from '@/components/coach/CoachHomeCard';
import { CoachMealsWidget, CoachProgressWidget, CoachWorkoutWidget } from '@/widgets/widgets/CoachWidgets';
import { useTheme } from '@/hooks/useTheme';
import { layout, spacing, textStyles } from '@/theme';
import { localDate } from '@/kcal/helpers';
import { PREVIEW_DAY_ID, previewCoach } from '@/coach/preview';
import type { CoachTab } from '@/coach/types';

const TABS: CoachTab[] = ['today', 'plan', 'progress', 'messages'];

export const CoachPreviewScreen: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const today = localDate();
  const full = useMemo(() => previewCoach(t, today), [t, today]);
  const empty = useMemo(() => previewCoach(t, today, { empty: true }), [t, today]);
  const rest = useMemo(() => previewCoach(t, today, { rest: true }), [t, today]);
  const nothing = () => undefined;

  const rows: { id: string; icon: keyof typeof Ionicons.glyphMap; open: () => void }[] = [
    ...TABS.map((tab) => ({ id: `tab_${tab}`, icon: 'albums-outline' as const, open: () => navigation.navigate('CoachSpace', { tab, preview: true }) })),
    { id: 'today_rest', icon: 'albums-outline', open: () => navigation.navigate('CoachSpace', { tab: 'today', preview: true, previewState: 'rest' }) },
    { id: 'today_empty', icon: 'albums-outline', open: () => navigation.navigate('CoachSpace', { tab: 'today', preview: true, previewState: 'empty' }) },
    { id: 'workout', icon: 'barbell-outline', open: () => navigation.navigate('CoachWorkout', { dayId: PREVIEW_DAY_ID, preview: true }) },
  ];

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scroll} testID="coach-preview">
          <View style={styles.top}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={[styles.back, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              testID="coach-preview-back"
            >
              <Ionicons name="chevron-back" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {t('coach.preview.title')}
          </Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('coach.preview.sub')}</Text>
          <GroupCard style={styles.card}>
            {rows.map((r, i) => (
              <GroupRow key={r.id} first={i === 0} label={t(`coach.preview.item.${r.id}`)} icon={r.icon} onPress={r.open} testID={`coach-preview-${r.id}`} />
            ))}
          </GroupCard>

          <Text style={[styles.section, { color: colors.text }]} accessibilityRole="header">
            {t('coach.preview.home')}
          </Text>
          <View testID="coach-preview-home">
            <CoachHomeCardView d={{ link: full.link, today: full.today, unread: full.unread }} onOpen={nothing} onStart={nothing} />
            <CoachHomeCardView d={{ link: rest.link, today: rest.today, unread: 0 }} onOpen={nothing} onStart={nothing} />
            <CoachHomeCardView d={{ link: empty.link, today: empty.today, unread: 0 }} onOpen={nothing} onStart={nothing} />
          </View>

          <Text style={[styles.section, { color: colors.text }]} accessibilityRole="header">
            {t('coach.preview.widgets')}
          </Text>
          <View style={styles.widgets} testID="coach-preview-widgets">
            <View style={styles.widgetRow}>
              <View style={styles.widget}>
                <CoachWorkoutWidget size="small" data={{ today: full.today, progress: full.progress }} />
              </View>
              <View style={styles.widget}>
                <CoachProgressWidget size="small" data={{ today: full.today, progress: full.progress, week: full.week, weighIns: full.weighIns }} />
              </View>
              <View style={styles.widget}>
                <CoachMealsWidget size="small" data={{ today: full.today, progress: full.progress }} />
              </View>
            </View>
            <View style={styles.widgetRow} testID="coach-preview-widgets-states">
              <View style={styles.widget}>
                <CoachWorkoutWidget size="small" data={{ today: rest.today, progress: rest.progress }} />
              </View>
              <View style={styles.widget}>
                <CoachWorkoutWidget size="small" data={{ today: empty.today, progress: empty.progress }} />
              </View>
              <View style={styles.widget}>
                <CoachMealsWidget size="small" data={{ today: empty.today, progress: empty.progress }} />
              </View>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.md, paddingBottom: spacing.xl },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg },
  back: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { ...textStyles.h1 },
  sub: { ...textStyles.body, marginTop: spacing.xs },
  card: { marginTop: spacing.lg },
  section: { ...textStyles.cardTitle, marginTop: spacing.xl, marginBottom: spacing.md },
  widgets: { gap: spacing.base },
  widgetRow: { flexDirection: 'row', gap: spacing.sm },
  widget: { flex: 1 },
});
