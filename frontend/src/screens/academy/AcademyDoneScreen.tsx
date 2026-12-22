/**
 * Node complete (Academy 1.3, boards T4 and A3). Holo in his ring, what was
 * done, then by kind:
 * - a task or cook day: the server's XP counting up with lines that add up
 *   to it, and the rank bar;
 * - a lesson or test: XP (10 base + bonus), first-try accuracy with the best
 *   run, and the track's skill bar with the rank.
 * Holo's last line says what really comes next. Offline the XP shown is the
 * spec formula and the screen says it syncs. One success haptic when it
 * opens; no motion under Reduce Motion.
 *
 * With academy_v2 on, a lesson says how far its unit is from the certificate,
 * and on days 1–6 the teacher is proud in the ring and happy beside the line.
 */

import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import Animated, { FadeInDown, runOnJS, useAnimatedReaction, useSharedValue, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { formatPrice } from '@/utils/currencyConversion';
import { intlLocale } from '@/i18n/intlLocale';
import type { RootStackParamList } from '@/navigation/types';
import { nodeById } from '@/academy/path';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { doneTitle } from '@/academy/doneTitle';
import { briefFor, briefGoal } from '@/academy/guide';
import { holoOutfitForDay } from '@/academy/outfit';
import { trackRows } from '@/academy/skills';
import { lessonSplit, nextLine, nextUp, taskXpLines } from '@/academy/doneSummary';
import { levelProgress } from '@/achievements/catalog';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';
import { AMBER_BORDER, AMBER_TINT, HoloLine, TURQUOISE_BORDER } from '@/components/academy/lesson/LessonParts';
import { AnswerBurst } from '@/components/academy/lesson/AnswerBurst';
import { RingGlow } from '@/components/academy/RingGlow';
import { HoloCoach } from '@/components/academy/lesson/HoloCoach';
import { poseArt, posesOn, teacherFor } from '@/academy/poses';
import { unitExamOf } from '@/academy/exam';
import { unitProgress } from '@/academy/homeWidgets';
import { useAcademyV2 } from '@/academy/v2';

type Route = RouteProp<RootStackParamList, 'AcademyDone'>;

const COUNT_MS = 900;

export { unitProgress };

/** The XP number counting up to the server's value; simply the value under Reduce Motion. */
function useCountUp(value: number, reduceMotion: boolean): number {
  const v = useSharedValue(reduceMotion ? value : 0);
  const [shown, setShown] = useState(reduceMotion ? value : 0);
  useEffect(() => {
    if (reduceMotion) {
      v.value = value;
      setShown(value);
      return;
    }
    v.value = withTiming(value, { duration: COUNT_MS }, (finished) => {
      if (finished) runOnJS(setShown)(value);
    });
  }, [value, reduceMotion, v]);
  useAnimatedReaction(
    () => Math.round(v.value),
    (now, before) => {
      if (now !== before) runOnJS(setShown)(now);
    },
  );
  return shown;
}

export const AcademyDoneScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { params } = useRoute<Route>();
  const reduceMotion = useReduceMotion();
  const completions = useAcademyStore((s) => s.state?.completions);
  const pending = useAcademyStore((s) => s.pending);
  const achievements = useAchievementsV2((s) => s.data);
  const fetchedAt = useAchievementsV2((s) => s.fetchedAt);
  const [openedAt] = useState(() => Date.now());
  const v2 = useAcademyV2();

  const node = nodeById(params.nodeId);
  const kind = node?.kind === 'cook' ? 'cook' : node?.kind === 'test' ? 'test' : 'lesson';
  const task = kind === 'cook' || Boolean(node && briefFor(node.id)?.guide);
  const rescued = params.rescued ?? 0;
  const xp = useCountUp(params.xp, reduceMotion);

  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    void useAchievementsV2.getState().fetch(true);
  }, []);

  const doneList = [...(completions ?? []), ...pending].map((c) => ({ node_id: c.node_id })).concat({ node_id: params.nodeId });
  const doneIds = new Set(doneList.map((c) => c.node_id));

  const title = doneTitle({ node, rescued, dish: params.dish }, t, (k) => i18n.exists(k));
  const guided = node ? briefFor(node.id)?.guide : null;
  const sub = guided
    ? guided === 'fill' && node ? t('academy.done.sub_task.fill', { count: briefGoal(node) }) : t(`academy.done.sub_task.${guided}`)
    : kind === 'cook'
      ? rescued > 0
        ? t('academy.done.sub_rescued')
        : t('academy.done.sub_cook')
      : params.total
        ? t('academy.done.sub_lesson', { correct: params.correct ?? 0, total: params.total })
        : null;

  // The server's total once it has been read since this screen opened; before that, the last one plus this XP.
  const totalXp = achievements ? achievements.summary.totalXp + (fetchedAt >= openedAt ? 0 : params.xp) : null;
  const num = new Intl.NumberFormat(intlLocale(i18n.language));
  const rank = totalXp === null ? null : levelProgress(totalXp);
  const rankName = rank ? t(`achievementsV2.ranks.${rank.rank.key}.name`) : null;
  const rankTo =
    rank && rank.nextRank && rank.nextRankAt
      ? t('academy.done.rank_to', { have: num.format(totalXp ?? 0), need: num.format(rank.nextRankAt), rank: t(`achievementsV2.ranks.${rank.nextRank.key}.name`) })
      : null;
  const rankShare = rank && rank.nextRankAt ? Math.min(1, (totalXp ?? 0) / rank.nextRankAt) : 1;

  const skill = node ? trackRows(doneList).find((r) => r.track === node.track) ?? null : null;
  const lines = node && task ? taskXpLines(node, params.xp, rescued) : [];
  const split = lessonSplit(node?.kind ?? kind, params.xp);
  const accuracy = params.total ? Math.round(((params.correct ?? 0) / params.total) * 100) : null;
  const next = nextLine(node ? nextUp(node.id, doneIds) : null);
  const holo = [params.tricked ? t('academy.done.tricked', { product: params.tricked }) : null, t(next.key, next.opts)].filter(Boolean).join(' ');

  const posed = !task && kind === 'lesson' && posesOn(v2, node?.day);
  const teacher = teacherFor(node?.track ?? '');
  const unitExam = v2 && node && !task && kind === 'lesson' ? unitExamOf(node.id) : null;
  const toCert = unitExam && node ? unitProgress(node.day, doneIds) : null;
  const certLine =
    unitExam && toCert
      ? toCert.done >= toCert.total
        ? t('academy.exam.progress_exam_left', { subject: t(`academy.subject.${unitExam.subject}`) })
        : t('academy.exam.progress', { n: toCert.done, total: toCert.total, subject: t(`academy.subject.${unitExam.subject}`) })
      : null;

  const enter = (i: number) => (reduceMotion ? undefined : FadeInDown.delay(80 * i).duration(320));
  const xpLabel = t('academy.done.a11y_stat', { label: t('academy.done.xp'), value: `+${params.xp}` });

  const rankBar = (
    <View style={[styles.bar, { backgroundColor: colors.divider }]} accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(rankShare * 100) }}>
      <View style={[styles.fill, { width: `${Math.round(rankShare * 100)}%`, backgroundColor: colors.deepTurquoise }]} />
    </View>
  );

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <Animated.View entering={enter(0)} style={styles.hero}>
            <AnswerBurst play="done" reduceMotion={reduceMotion} glow={false}>
              <RingGlow reduceMotion={reduceMotion} style={[styles.ring, { borderColor: TURQUOISE_BORDER, shadowColor: colors.glowTurquoise }]}>
                <Image source={posed ? poseArt(teacher, 'proud', node?.day) : holoOutfitForDay(node?.day ?? 1)} style={styles.holo} contentFit="contain" accessibilityIgnoresInvertColors testID={posed ? `academy-pose-${teacher}-proud` : undefined} />
              </RingGlow>
            </AnswerBurst>
          </Animated.View>
          <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t(`academy.done.eyebrow_${kind}`)}</Text>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header" testID="academy-done-title">
            {title}
          </Text>
          {sub ? <Text style={[styles.sub, { color: colors.textSecondary }]}>{sub}</Text> : null}
          {params.offline ? (
            <Text style={[styles.sub, { color: colors.textTertiary }]} testID="academy-done-offline">
              {t('academy.done.offline')}
            </Text>
          ) : null}

          {task ? (
            <Animated.View entering={enter(1)} style={[styles.xpCard, { backgroundColor: colors.card, borderColor: TURQUOISE_BORDER, shadowColor: colors.glowTurquoise }]} accessible accessibilityLabel={xpLabel} testID="academy-done-xp">
              <Text style={[styles.xpBig, { color: colors.glowTurquoise }]} testID="academy-done-xp-value">
                {t('academy.answer.xp', { n: xp })}
              </Text>
              {lines.map((l) => (
                <View key={l.key} style={styles.line} testID="academy-done-xp-line">
                  <Text style={[styles.lineText, { color: colors.textSecondary }]}>{t(l.key, l.count !== undefined ? { count: l.count } : undefined)}</Text>
                  <Text style={[styles.lineText, { color: colors.textSecondary }]}>{`+${l.xp}`}</Text>
                </View>
              ))}
            </Animated.View>
          ) : (
            <Animated.View entering={enter(1)} style={styles.stats}>
              <View style={[styles.stat, { backgroundColor: colors.card, borderColor: TURQUOISE_BORDER, shadowColor: colors.glowTurquoise }]} accessible accessibilityLabel={xpLabel} testID="academy-done-xp">
                <Text style={[styles.statValue, { color: colors.glowTurquoise }]} testID="academy-done-xp-value">{`+${xp}`}</Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{split ? t('academy.done.xp_split', split) : t('academy.done.xp')}</Text>
              </View>
              {accuracy !== null ? (
                <View
                  style={[styles.stat, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                  accessible
                  accessibilityLabel={t('academy.done.a11y_stat', { label: t('academy.done.accuracy'), value: `${accuracy}%` })}
                  testID="academy-done-accuracy"
                >
                  <Text style={[styles.statValue, { color: colors.text }]}>{`${accuracy}%`}</Text>
                  <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                    {params.bestRun ? t('academy.done.accuracy_best', { n: params.bestRun }) : t('academy.done.accuracy')}
                  </Text>
                </View>
              ) : null}
            </Animated.View>
          )}

          {certLine ? (
            <Text style={[styles.sub, { color: colors.textSecondary }]} testID="academy-done-certificate">
              {certLine}
            </Text>
          ) : null}

          {kind === 'cook' && params.saved ? (
            <View
              style={[styles.saved, { backgroundColor: AMBER_TINT, borderColor: AMBER_BORDER }]}
              accessible
              accessibilityLabel={t('academy.done.a11y_stat', { label: t('academy.done.saved'), value: `≈ ${formatPrice(params.saved, params.currency ?? 'EUR')}` })}
              testID="academy-done-saved"
            >
              <Text style={[styles.statValue, { color: colors.warning }]}>{`≈ ${formatPrice(params.saved, params.currency ?? 'EUR')}`}</Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{t('academy.done.saved')}</Text>
            </View>
          ) : null}

          {task && rank ? (
            <Animated.View entering={enter(2)} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-done-rank">
              <View style={styles.cardTop}>
                <Text style={[styles.cardName, { color: colors.text }]}>{rankName}</Text>
                {rankTo ? <Text style={[styles.cardMeta, { color: colors.textSecondary }]}>{rankTo}</Text> : null}
              </View>
              {rankBar}
            </Animated.View>
          ) : null}

          {!task && node && skill && skill.level ? (
            <Animated.View entering={enter(2)} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-done-track">
              <View style={styles.cardTop}>
                <Text style={[styles.cardName, { color: colors.text }]}>{t('academy.done.skill', { track: t(`academy.track.${node.track}`) })}</Text>
                <Text style={[styles.cardMeta, { color: colors.deepTurquoise }]}>{t('academy.done.skill_level', { level: t(`academy.level.${skill.level}`), done: skill.done, total: skill.total })}</Text>
              </View>
              <View style={[styles.bar, { backgroundColor: colors.divider }]} accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: skill.total, now: skill.done }}>
                <View style={[styles.fill, { width: `${Math.round((skill.done / Math.max(1, skill.total)) * 100)}%`, backgroundColor: colors.deepTurquoise }]} />
              </View>
              {rank ? (
                <View style={[styles.cardTop, styles.rankRow]} testID="academy-done-rank">
                  <Text style={[styles.cardMeta, { color: colors.textSecondary }]}>{rankName}</Text>
                  {rankTo ? <Text style={[styles.cardMeta, { color: colors.textSecondary }]}>{rankTo}</Text> : null}
                </View>
              ) : null}
            </Animated.View>
          ) : null}

          {(params.newCards ?? []).map((name) => (
            <View key={name} style={styles.cardRow} testID="academy-done-new-card">
              <View style={[styles.star, { borderColor: TURQUOISE_BORDER }]}>
                <Ionicons name="star-outline" size={16} color={colors.deepTurquoise} />
              </View>
              <Text style={[styles.cardText, { color: colors.text }]}>{t('academy.done.new_card', { product: name })}</Text>
            </View>
          ))}

          <View testID="academy-done-next">
            {posed ? <HoloCoach pose="happy" teacher={teacher} line={holo} day={node?.day} /> : <HoloLine text={holo} />}
          </View>
        </ScrollView>
        <View style={styles.footer}>
          <Button title={t('academy.lesson.continue')} onPress={() => (params.then === 'path' ? navigation.popTo('AcademyPath') : navigation.goBack())} />
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const RING = 220;

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.xl, paddingBottom: spacing.xl, alignItems: 'stretch' },
  hero: { alignItems: 'center', marginBottom: spacing.lg },
  ring: { width: RING, height: RING, borderRadius: RING / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.35, shadowRadius: 32, shadowOffset: { width: 0, height: 0 } },
  holo: { width: RING * 0.62, height: RING * 0.62 },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textAlign: 'center' },
  title: { ...textStyles.h1, textAlign: 'center', marginTop: spacing.xs },
  sub: { ...textStyles.body, textAlign: 'center', marginTop: spacing.sm },
  xpCard: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.lg, marginTop: spacing.xl, shadowOpacity: 0.25, shadowRadius: 24, shadowOffset: { width: 0, height: 0 } },
  xpBig: { ...textStyles.h1, fontSize: 56, lineHeight: 64, fontWeight: '800', textAlign: 'center' },
  line: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm },
  lineText: { ...textStyles.body },
  stats: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl },
  stat: { flex: 1, borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base },
  statValue: { ...textStyles.h1, fontWeight: '700' },
  statLabel: { ...textStyles.caption, marginTop: 2 },
  saved: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base, marginTop: spacing.base },
  card: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base, marginTop: spacing.base },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginBottom: spacing.sm },
  rankRow: { marginTop: spacing.sm, marginBottom: 0 },
  cardName: { ...textStyles.bodyLarge, fontWeight: '600', flexShrink: 1 },
  cardMeta: { ...textStyles.caption, flexShrink: 1, textAlign: 'right' },
  bar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.base },
  star: { width: 36, height: 36, borderRadius: borderRadius.small, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  cardText: { ...textStyles.body, flex: 1 },
  footer: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.base, paddingTop: spacing.sm },
});
