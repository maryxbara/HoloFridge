/**
 * Holo's report chat (12 Oct; every plan; mockup `analytics/ai-04-chat-interactive.jpg`):
 * three questions — which period, what matters most (one or more, or Skip),
 * compare with the period before or not. Each answer shows once as the
 * user's bubble with a small "change"; "Same as last time" (kept on the
 * device) jumps straight to the report. The last answer opens the report.
 *
 * `scope: 'activity'` (13 Oct, the Activity page's "Ask Holo"): the week is
 * fixed, so two questions — Move more / Train / Weight goal, and compare with
 * last week — and the last answer opens the activity report, computed on this
 * phone.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { RootStackParamList } from '@/navigation/types';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Card } from '@/components/ui/Card';
import { SettingsPageHeader } from '@/components/profile/SettingsSheet';
import { HoloAnswerBubble } from '@/components/holo/chatV2/ScopedChatParts';
import { HOLO_ANALYTICS } from '@/analytics/AnalyticsParts';
import { useChatV2Palette } from '@/components/holo/chatV2/AnswerPrimitives';
import { useTheme } from '@/hooks/useTheme';
import { useAnalyticsPrefs, REPORT_GOALS, type ReportAnswers, type ReportGoal } from '@/analytics/useAnalyticsPrefs';
import { ANALYTICS_PERIODS, type AnalyticsPeriod } from '@/analytics/summary';
import { ACTIVITY_GOALS, type ActivityGoal, type ActivityReportAnswers } from '@/health/report';
import { topicHoloImage } from '@/holo/topics';
import { borderRadius, spacing, textStyles } from '@/theme';

type QuestionId = 'period' | 'goals' | 'compare';
export const QUESTIONS: readonly QuestionId[] = ['period', 'goals', 'compare'];
export const ACTIVITY_QUESTIONS: readonly QuestionId[] = ['goals', 'compare'];
const HOLO_ACTIVITY = topicHoloImage('activity');

interface Draft {
  period?: AnalyticsPeriod;
  goals?: string[];
  compare?: boolean;
}

type T = (key: string, opts?: Record<string, unknown>) => string;

/** "Week · Eat balanced · Compare" — the shortcut's summary line. */
export function answersSummary(a: ReportAnswers, t: T): string {
  const goals = a.goals.length ? a.goals.map((g) => t(`analytics.chat.goals.${g}`)).join(', ') : t('analytics.chat.goals.none');
  return [t(`analytics.periods.${a.period}`), goals, t(a.compare ? 'analytics.chat.compareShort.yes' : 'analytics.chat.compareShort.no')].join(' · ');
}

/** "Move more · Compare" — the activity shortcut's summary line. */
export function activityAnswersSummary(a: ActivityReportAnswers, t: T): string {
  const goals = a.goals.length ? a.goals.map((g) => t(`activity.chat.goals.${g}`)).join(', ') : t('analytics.chat.goals.none');
  return [goals, t(a.compare ? 'analytics.chat.compareShort.yes' : 'analytics.chat.compareShort.no')].join(' · ');
}

const Chip: React.FC<{ label: string; on: boolean; onPress: () => void; testID?: string }> = ({ label, on, onPress, testID }) => {
  const colors = useTheme().colors;
  const p = useChatV2Palette();
  const light = colors.scheme === 'light';
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[styles.chip, on ? { backgroundColor: light ? 'rgba(50, 192, 181, 0.14)' : 'rgba(50, 192, 181, 0.16)', borderColor: colors.deepTurquoise } : { backgroundColor: p.rowSurface, borderColor: colors.cardBorder }]}
      testID={testID}
    >
      <Text style={[styles.chipText, { color: on ? colors.deepTurquoise : colors.text }]}>{label}</Text>
    </TouchableOpacity>
  );
};

const UserAnswer: React.FC<{ text: string; onChange: () => void; testID?: string }> = ({ text, onChange, testID }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  return (
    <View style={styles.userRow} testID={testID}>
      <TouchableOpacity onPress={onChange} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={styles.change} testID={testID ? `${testID}-change` : undefined}>
        <Ionicons name="pencil-outline" size={12} color={p.muted} />
        <Text style={[styles.changeText, { color: p.muted }]}>{t('analytics.chat.change')}</Text>
      </TouchableOpacity>
      <View style={[styles.userBubble, { backgroundColor: p.userBubble }]}>
        <Text style={[styles.userText, { color: p.userText }]}>{text}</Text>
      </View>
    </View>
  );
};

export const AnalyticsChatScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const scope = useRoute<RouteProp<RootStackParamList, 'AnalyticsChat'>>().params?.scope;
  const activity = scope === 'activity';
  const colors = useTheme().colors;
  const p = useChatV2Palette();
  const lastAnalytics = useAnalyticsPrefs((s) => s.lastAnswers);
  const lastActivity = useAnalyticsPrefs((s) => s.lastActivityAnswers);
  const setLastAnswers = useAnalyticsPrefs((s) => s.setLastAnswers);
  const setLastActivityAnswers = useAnalyticsPrefs((s) => s.setLastActivityAnswers);
  const [draft, setDraft] = useState<Draft>({});
  const [picked, setPicked] = useState<string[]>([]);
  const scrollRef = useRef<ScrollView>(null);

  const questions = activity ? ACTIVITY_QUESTIONS : QUESTIONS;
  const goalKeys: readonly string[] = activity ? ACTIVITY_GOALS : REPORT_GOALS;
  const goalLabel = (g: string) => t(activity ? `activity.chat.goals.${g}` : `analytics.chat.goals.${g}`);
  const holoImage = activity ? HOLO_ACTIVITY : HOLO_ANALYTICS;
  const last = activity ? lastActivity : lastAnalytics;
  const lastSummary = activity ? (lastActivity ? activityAnswersSummary(lastActivity, t) : '') : lastAnalytics ? answersSummary(lastAnalytics, t) : '';

  const step = activity ? (draft.goals == null ? 0 : 1) : draft.period == null ? 0 : draft.goals == null ? 1 : 2;
  const goalsStep = activity ? 0 : 1;
  const compareStep = activity ? 1 : 2;

  useEffect(() => {
    const id = setTimeout(() => scrollRef.current?.scrollToEnd?.({ animated: false }), 50);
    return () => clearTimeout(id);
  }, [step]);

  const finish = (answers: ReportAnswers) => {
    setLastAnswers(answers);
    if (typeof navigation.replace === 'function') navigation.replace('AnalyticsReport', { answers });
    else navigation.navigate('AnalyticsReport', { answers });
  };
  const finishActivity = (answers: ActivityReportAnswers) => {
    setLastActivityAnswers(answers);
    if (typeof navigation.replace === 'function') navigation.replace('ActivityReport', { answers });
    else navigation.navigate('ActivityReport', { answers });
  };
  const done = (compare: boolean) => {
    if (activity) finishActivity({ goals: (draft.goals ?? []) as ActivityGoal[], compare });
    else finish({ period: draft.period!, goals: (draft.goals ?? []) as ReportGoal[], compare });
  };
  const useLast = () => {
    if (activity) {
      if (lastActivity) finishActivity(lastActivity);
    } else if (lastAnalytics) finish(lastAnalytics);
  };

  const changeFrom = (q: QuestionId) => {
    if (q === 'period') setDraft({});
    else if (q === 'goals') {
      setPicked(draft.goals ?? []);
      setDraft({ period: draft.period });
    }
  };

  const question = (q: QuestionId) => (
    <HoloAnswerBubble style={styles.turn} holoImage={holoImage} testID={`analytics-chat-q-${q}`}>
      <Text style={[styles.holoText, { color: p.text }]}>{t(activity ? `activity.chat.q.${q}` : `analytics.chat.q.${q}`)}</Text>
    </HoloAnswerBubble>
  );

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.header}>
          <SettingsPageHeader
            title={t(activity ? 'activity.chat.title' : 'analytics.chat.title')}
            onBack={() => navigation.goBack()}
            backLabel={t('common.back')}
            right={<Text style={[styles.progressText, { color: colors.textTertiary }]}>{t('analytics.chat.progress', { n: step + 1, total: questions.length })}</Text>}
            testID="analytics-chat"
          />
          <View style={styles.progress} testID="analytics-chat-progress">
            {questions.map((q, i) => (
              <View key={q} style={[styles.progressSeg, { backgroundColor: i <= step ? colors.deepTurquoise : colors.divider }]} />
            ))}
          </View>
        </View>
        <ScrollView ref={scrollRef} style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {last ? (
            <Card padding={spacing.md} style={styles.same}>
              <View style={styles.sameRow}>
                <Ionicons name="refresh-outline" size={18} color={colors.deepTurquoise} />
                <View style={styles.sameText}>
                  <Text style={[styles.sameTitle, { color: colors.text }]}>{t('analytics.chat.same')}</Text>
                  <Text style={[styles.sameSub, { color: colors.textTertiary }]} numberOfLines={1}>
                    {lastSummary}
                  </Text>
                </View>
                <TouchableOpacity onPress={useLast} accessibilityRole="button" style={[styles.use, { backgroundColor: p.primary }]} testID="analytics-chat-same">
                  <Text style={[styles.useText, { color: p.onPrimary }]}>{t('analytics.chat.use')}</Text>
                </TouchableOpacity>
              </View>
            </Card>
          ) : null}

          {activity ? null : question('period')}
          {activity ? null : draft.period == null ? (
            <View style={styles.chips}>
              {ANALYTICS_PERIODS.map((period) => (
                <Chip key={period} label={t(`analytics.periods.this.${period}`)} on={false} onPress={() => setDraft({ period })} testID={`analytics-chat-period-${period}`} />
              ))}
            </View>
          ) : (
            <UserAnswer text={t(`analytics.periods.this.${draft.period}`)} onChange={() => changeFrom('period')} testID="analytics-chat-a-period" />
          )}

          {step >= goalsStep ? question('goals') : null}
          {step === goalsStep ? (
            <>
              <View style={styles.chips}>
                {goalKeys.map((g) => {
                  const on = picked.includes(g);
                  return <Chip key={g} label={goalLabel(g)} on={on} onPress={() => setPicked((cur) => (on ? cur.filter((x) => x !== g) : [...cur, g]))} testID={`analytics-chat-goal-${g}`} />;
                })}
              </View>
              <View style={styles.pickRow}>
                <Text style={[styles.pickHint, { color: p.muted }]}>{t('analytics.chat.pickHint')} · </Text>
                <TouchableOpacity onPress={() => setDraft({ ...draft, goals: [] })} accessibilityRole="button" testID="analytics-chat-skip">
                  <Text style={[styles.pickHint, { color: p.primary }]}>{t('analytics.chat.skip')}</Text>
                </TouchableOpacity>
              </View>
              <TouchableOpacity
                onPress={() => setDraft({ ...draft, goals: picked })}
                disabled={!picked.length}
                accessibilityRole="button"
                accessibilityState={{ disabled: !picked.length }}
                style={[styles.next, { backgroundColor: p.primary, opacity: picked.length ? 1 : 0.5 }]}
                testID="analytics-chat-next"
              >
                <Text style={[styles.useText, { color: p.onPrimary }]}>{t('analytics.chat.next')}</Text>
              </TouchableOpacity>
            </>
          ) : null}
          {step >= compareStep && draft.goals ? (
            <UserAnswer
              text={draft.goals.length ? draft.goals.map(goalLabel).join(', ') : t('analytics.chat.goals.none')}
              onChange={() => changeFrom('goals')}
              testID="analytics-chat-a-goals"
            />
          ) : null}

          {step >= compareStep ? question('compare') : null}
          {step === compareStep ? (
            <View style={styles.chips}>
              <Chip label={t('analytics.chat.compare.yes')} on={false} onPress={() => done(true)} testID="analytics-chat-compare-yes" />
              <Chip label={t('analytics.chat.compare.no')} on={false} onPress={() => done(false)} testID="analytics-chat-compare-no" />
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  progressText: { ...textStyles.caption },
  progress: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.md },
  progressSeg: { flex: 1, height: 4, borderRadius: 2 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.base, paddingBottom: spacing['4xl'] + 50 },
  same: { marginBottom: spacing.base },
  sameRow: { flexDirection: 'row', alignItems: 'center' },
  sameText: { flex: 1, marginHorizontal: spacing.md },
  sameTitle: { ...textStyles.body, fontWeight: '600' },
  sameSub: { ...textStyles.caption },
  use: { borderRadius: borderRadius.round, paddingHorizontal: spacing.base, paddingVertical: spacing.sm },
  useText: { ...textStyles.action },
  turn: { marginTop: spacing.sm },
  holoText: { fontSize: 16, lineHeight: 23 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm, marginLeft: 40 },
  chip: { borderWidth: 1, borderRadius: borderRadius.round, paddingVertical: spacing.sm, paddingHorizontal: spacing.base },
  chipText: { ...textStyles.body },
  pickRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, marginLeft: 40 },
  pickHint: { ...textStyles.caption },
  next: { alignSelf: 'flex-start', borderRadius: borderRadius.round, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, marginTop: spacing.md, marginLeft: 40 },
  userRow: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginTop: spacing.md },
  change: { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: spacing.sm },
  changeText: { ...textStyles.caption },
  userBubble: { maxWidth: '82%', paddingHorizontal: spacing.base, paddingVertical: spacing.md, borderRadius: borderRadius.large - 4, borderBottomRightRadius: 6 },
  userText: { fontSize: 16, lineHeight: 22 },
});
