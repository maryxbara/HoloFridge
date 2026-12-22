/**
 * My Coach widget (L5, coach_space flag): a small calm door to the My Coach
 * page. The first exercise's photo (or Legram), today's workout or rest line,
 * and the trainer's name. Reads the shared Coach store; writes nothing.
 */

import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { useAuthStore } from '@/store/useAuthStore';
import { textStyles, spacing } from '@/theme';
import { useCoachStore } from '@/coach/useCoachStore';
import { dayState } from '@/coach/progress';
import { estimateMinutes } from '@/coach/myCoach';
import { PhotoThumb } from '@/components/coach/CoachVisuals';
import { WidgetFrame, type WidgetFrameProps } from '../WidgetFrame';
import { WIDGET_LINKS } from '../links';
import type { WidgetSize } from '../registry';

export const MyCoachWidget: React.FC<{ size: WidgetSize; holo?: WidgetFrameProps['holo'] }> = ({ size, holo }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const focused = useSafeIsFocused();
  const signedIn = useAuthStore((s) => Boolean(s.session));
  const link = useCoachStore((s) => s.link);
  const today = useCoachStore((s) => s.today);
  const fetchedAt = useCoachStore((s) => s.fetchedAt);
  const load = useCoachStore((s) => s.load);

  useEffect(() => {
    if (focused && signedIn) void load();
  }, [focused, signedIn, load]);

  const status = !fetchedAt ? 'loading' : link ? 'data' : 'empty';
  const w = today?.workout ?? null;
  const state = dayState(today);
  const minutes = estimateMinutes(w);
  const title = state === 'workout' && w ? w.title : state === 'rest' ? t('coach.rest.short') : t('coach.none.short');
  const sub =
    state === 'workout' && w
      ? w.status === 'done'
        ? t('coach.workout.done_label')
        : [t('coach.workout.exercises', { count: w.exercises.length }), minutes != null ? t('coach.my.minutes_est', { min: minutes }) : null].filter(Boolean).join(' · ')
      : link?.trainerName ?? null;

  return (
    <WidgetFrame
      widgetKey="my_coach"
      size={size}
      status={status}
      empty={{ text: t('coach.empty.not_linked'), actionLabel: t('coach.connect'), onAction: () => navigation.navigate('Trainer') }}
      holo={holo}
      onPress={() => WIDGET_LINKS.my_coach(navigation)}
      testID="widget-my-coach"
    >
      <View style={styles.body}>
        <PhotoThumb photos={w?.exercises[0]?.photos} fallback={state === 'rest' ? 'encouraging' : state === 'none' ? 'waiting' : 'happy'} size={64} testID="widget-my-coach-thumb" />
        <View>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
            {title}
          </Text>
          {sub ? (
            <Text style={[styles.sub, { color: colors.textSecondary }]} numberOfLines={2}>
              {sub}
            </Text>
          ) : null}
        </View>
      </View>
    </WidgetFrame>
  );
};

const styles = StyleSheet.create({
  body: { flex: 1, justifyContent: 'flex-end', gap: spacing.sm },
  title: { ...textStyles.cardTitle },
  sub: { ...textStyles.caption, marginTop: spacing.xs },
});
