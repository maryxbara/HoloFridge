/**
 * Academy lesson (spec 7; screens 05, 06, 07, 11): one question at a time,
 * then feedback with its source line and Continue. A miss is asked once more
 * at the end and never costs anything; closing keeps the place. The lesson
 * comes from the device cache when there is one, and answers go through the
 * store's outbox, so it works offline.
 *
 * With academy_v2 on, the server adds the v2 tasks (photo, spot, match,
 * build, mission, watch) and days 1–6 show the teacher in a pose. With it
 * off, any cached task is left out and Holo's line is as before.
 *
 * A unit test with an exam config is the level exam while academy_v2 is on:
 * every question once, nothing again at the end, the rule card, one try a
 * day (a used try opens the result), and the result screen after it. Holo is
 * posed through the exam whatever its day. The exam never touches the cache
 * or the outbox: it starts only from a fresh lesson, sends each answer and the
 * finish straight away, and a failed request shows that it needs a connection,
 * so a queued answer can never grade it or use the day's try.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { appLanguage } from '@/i18n/appLanguage';
import * as Haptics from 'expo-haptics';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useTheme } from '@/hooks/useTheme';
import { layout, spacing, textStyles } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { isCorrect, isPaying, isTask, localDate, type Choice, type GeneratedQuestion, type LessonPayload } from '@/academy/lesson';
import { taskShown } from '@/academy/taskImages';
import { examRight, examStep, nextStep, answeredCount, type Step } from '@/academy/lessonFlow';
import { certLevelKey, examFor } from '@/academy/exam';
import { fetchLesson, postAnswer, postComplete } from '@/academy/api';
import { PREVIEW_PRODUCTS, previewAttempts, previewCertificate, previewChoice, previewCombo, previewLesson } from '@/academy/preview';
import { newKey } from '@/academy/outbox';
import { ExamRule } from '@/components/academy/lesson/ExamRule';
import { nodeById } from '@/academy/path';
import { lessonKey, useAcademyStore } from '@/academy/useAcademyStore';
import { FeedbackPanel, HoloLine, LessonHeading, LessonTop, useOptionalText, useSourceText, type FeedbackTone } from '@/components/academy/lesson/LessonParts';
import { AnswerBurst } from '@/components/academy/lesson/AnswerBurst';
import { bestRun, trickedBy } from '@/academy/doneSummary';
import { answerXp, firstTryCorrect, HOLO_RIGHT_VARIANTS, HOLO_WRONG_VARIANTS, lessonXp, nextCombo, payingCount, RIGHT_VARIANTS, variant, willRepeat } from '@/academy/answers';
import { CompareQuestion, OrderQuestion, QuestionFade, ShelfQuestion, SortQuestion, type Result } from '@/components/academy/lesson/Questions';
import { BuildTask, MatchTask, MissionTask, PhotoTask, SpotTask, WatchTask } from '@/components/academy/lesson/TaskQuestions';
import { HoloCoach } from '@/components/academy/lesson/HoloCoach';
import { poseFor, posesOn, teacherFor } from '@/academy/poses';
import { useAcademyV2 } from '@/academy/v2';

type Route = RouteProp<RootStackParamList, 'AcademyLesson'>;

const HOLO_LINE: Record<GeneratedQuestion['template'], string> = {
  L1: 'academy.holo.sort',
  L2: 'academy.holo.shelf',
  L3: 'academy.holo.compare',
  L7: 'academy.holo.order',
};

/** Tasks answered with Check after a choice, rather than by the tap itself. */
const CHECKED = ['match', 'build', 'watch'];

const EMPTY: Record<string, { correct: boolean; tries: number }> = {};

export const AcademyLessonScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { params } = useRoute<Route>();
  const reduceMotion = useReduceMotion();
  const optional = useOptionalText();
  const sourceText = useSourceText();
  const v2 = useAcademyV2();

  const node = nodeById(params.nodeId);
  const [date] = useState(() => params.date ?? localDate());
  /** A seeded v2 preview: graded on this phone, nothing sent or queued, cleared on the way out. */
  const preview = params.preview ?? null;
  /** A Preview row's state: the lesson opens already in it. */
  const previewState = preview ? params.previewState ?? null : null;
  const previewTask = preview ? params.previewTask : undefined;
  const key = lessonKey(preview ? `preview:${params.nodeId}` : params.nodeId, date);
  const attempts = useAcademyStore((s) => s.attempts[key]) ?? EMPTY;
  const exam = v2 && node?.kind === 'test' ? examFor(node.id) : null;
  const examState = useAcademyStore((s) => (exam && !preview ? s.state?.v2?.exams.find((e) => e.node_id === exam.node) ?? null : null));
  /** Today's exam try is used: the result opens instead, with no new attempt. */
  const usedToday = Boolean(exam && examState?.tried_today && examState.last);

  const [payload, setPayload] = useState<LessonPayload | null>(() => {
    if (exam) return null;
    const cached = useAcademyStore.getState().lessons[key] ?? null;
    // A lesson cached in another app language is refetched so product names match the UI.
    return cached && cached.lang && cached.lang !== appLanguage(i18n.language) ? null : cached;
  });
  const [failed, setFailed] = useState(false);
  /** The exam lost (or never had) the server: it stops here, ungraded. */
  const [examOffline, setExamOffline] = useState(false);
  const examSends = useRef<Promise<unknown>[]>([]);
  const examFresh = useRef(false);
  const tRef = useRef(t);
  tRef.current = t;
  const load = useCallback(async () => {
    setFailed(false);
    if (preview) {
      if (previewState === 'lesson_offline') {
        setFailed(true);
        return;
      }
      if (previewState === 'exam_offline') {
        setExamOffline(true);
        return;
      }
      const seeded = previewLesson(preview, date, Object.fromEntries(PREVIEW_PRODUCTS.map((p) => [p, tRef.current(`products.${p}`)])), previewTask);
      const answered = previewAttempts(seeded.lesson, previewState);
      useAcademyStore.setState((st) => {
        const { [key]: _dropped, ...rest } = st.attempts;
        return { attempts: Object.keys(answered).length ? { ...rest, [key]: answered } : rest };
      });
      examFresh.current = true;
      setPayload(seeded);
      return;
    }
    if (exam) {
      const res = await fetchLesson(params.nodeId, date, i18n.language || 'en').catch(() => null);
      if (!res?.ok) {
        setExamOffline(true);
        return;
      }
      // Answers this phone holds but the server may not: asked again, and the server keeps each question's first answer.
      useAcademyStore.setState((st) => {
        const { [key]: _dropped, ...rest } = st.attempts;
        return { attempts: rest };
      });
      examFresh.current = true;
      setPayload(res.data);
      return;
    }
    const res = await useAcademyStore.getState().lesson(params.nodeId, date);
    if (res) setPayload(res);
    else setFailed(true);
  }, [params.nodeId, date, exam, key, i18n.language, preview, previewState, previewTask]);
  useEffect(
    () => () => {
      if (!preview) return;
      useAcademyStore.setState((st) => {
        const { [key]: _dropped, ...rest } = st.attempts;
        return { attempts: rest };
      });
    },
    [preview, key],
  );
  useEffect(() => {
    if (exam && payload && !examFresh.current) setPayload(null);
  }, [exam, payload]);
  useEffect(() => {
    if (!payload && !usedToday && !examOffline) void load();
  }, [payload, load, usedToday, examOffline]);

  useEffect(() => {
    if (!usedToday || !exam || !examState?.last || finished.current) return;
    finished.current = true;
    const last = examState.last;
    navigation.replace('AcademyExamResult', { nodeId: exam.node, xp: 0, correct: last.correct, total: last.total, pass: exam.pass, passed: last.passed });
  }, [usedToday, exam, examState, navigation]);

  const all = payload?.lesson.questions;
  const questions = useMemo(() => (all ?? []).filter((q) => (v2 || isPaying(q)) && taskShown(q, preview !== null)), [all, v2, preview]);
  const [active, setActive] = useState<Step | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  /** Right answers in a row this session, the run the last miss ended, and the XP the last one earned. */
  const [combo, setCombo] = useState(() => previewCombo(previewState));
  const [brokenRun, setBrokenRun] = useState(0);
  const [chip, setChip] = useState(0);
  const [order, setOrder] = useState<string[]>([]);
  /** A task's choice waiting for Check (match, build, watch). */
  const [draft, setDraft] = useState<Choice | null>(null);
  /** Spot it: the first miss, while its one retry in place is open. */
  const [spotMiss, setSpotMiss] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const finished = useRef(false);
  const [openedAt] = useState(() => new Date().toISOString());

  useEffect(() => {
    if (!payload || active || finishing || usedToday) return;
    const step = exam ? examStep(questions, attempts) : nextStep(questions, attempts);
    if (step) {
      setActive(step);
      setDraft(null);
      setSpotMiss(null);
      if (step.question.template === 'L7') setOrder(step.question.steps);
      return;
    }
    if (finished.current || !node) return;
    finished.current = true;
    setFinishing(true);
    const firstTry = firstTryCorrect(questions, attempts);
    const localXp = node.kind === 'test' ? 30 : lessonXp(firstTry);
    const tricked = trickedBy(questions, attempts);
    if (preview) {
      if (!exam) {
        navigation.goBack();
        return;
      }
      const correct = questions.filter((x) => attempts[x.key]?.correct && attempts[x.key]?.tries === 1).length;
      const passed = correct >= exam.pass;
      navigation.replace('AcademyExamResult', { nodeId: node.id, xp: 0, correct, total: questions.length, pass: exam.pass, passed, ...(passed ? { certificate: previewCertificate(exam.subject, exam.level) } : {}) });
      return;
    }
    // One try a day, so each day's exam is its own request.
    const sent = exam
      ? Promise.all(examSends.current)
          .then(() => postComplete({ node_id: node.id, date }, `academy:${node.id}:${date}`))
          .then(async (r) => {
            if (!r.ok) return null;
            await useAcademyStore.getState().refresh().catch(() => undefined);
            return r.data;
          })
          .catch(() => null)
      : useAcademyStore.getState().complete({ id: node.id, day: node.day, kind: node.kind }, date).catch(() => null);
    void sent.then((res) => {
      if (exam && !res) {
        setExamOffline(true);
        return;
      }
      if (exam && res?.exam) {
        navigation.replace('AcademyExamResult', {
          nodeId: node.id,
          xp: res.xp,
          correct: res.exam.correct,
          total: res.exam.total,
          pass: res.exam.pass,
          passed: res.exam.passed,
          ...(res.certificate ? { certificate: res.certificate } : {}),
        });
        return;
      }
      const cards = (useAcademyStore.getState().state?.atlas.cards ?? []).filter((c) => c.mastered_at && c.mastered_at >= openedAt);
      navigation.replace('AcademyDone', {
        nodeId: node.id,
        xp: res?.xp ?? localXp,
        offline: !res,
        correct: res?.correct ?? firstTry,
        total: res?.total ?? payingCount(questions),
        newCards: cards.map((c) => payload.names[c.product_key] ?? c.product_key),
        ...(node.kind === 'lesson' ? { bestRun: bestRun(questions.filter(isPaying), attempts) } : {}),
        ...(tricked ? { tricked: payload.names[tricked] ?? tricked } : {}),
      });
    });
  }, [payload, active, finishing, questions, attempts, node, date, navigation, openedAt, exam, usedToday, preview]);

  const q = active?.question ?? null;
  const l7Tries = q?.template === 'L7' ? attempts[q.key]?.tries ?? 0 : 0;

  /** The exam's answer: kept on this phone and sent now, never queued. */
  const examAnswer = useCallback((question: NonNullable<typeof q>, choice: Choice) => {
    const prev = useAcademyStore.getState().attempts[key]?.[question.key];
    const firstTry = !prev;
    const correct = isCorrect(question, choice);
    useAcademyStore.setState((st) => ({
      attempts: { ...st.attempts, [key]: { ...(st.attempts[key] ?? {}), [question.key]: { correct: correct || Boolean(prev?.correct), tries: (prev?.tries ?? 0) + 1 } } },
    }));
    if (preview) return { correct, firstTry };
    const send = postAnswer({ node_id: params.nodeId, date, question_key: question.key, choice, first_try: firstTry }, newKey('academy-a'))
      .then((r) => {
        if (!r.ok) throw new Error(r.reason);
      })
      .catch((e) => {
        setExamOffline(true);
        throw e;
      });
    send.catch(() => undefined);
    examSends.current.push(send);
    return { correct, firstTry };
  }, [key, params.nodeId, date, preview]);

  const choose = useCallback(
    (choice: Choice) => {
      if (!q || result || examOffline) return;
      const { correct, firstTry } = exam || preview ? examAnswer(q, choice) : useAcademyStore.getState().answer(params.nodeId, date, q, choice);
      const tries = useAcademyStore.getState().attempts[key]?.[q.key]?.tries ?? 0;
      setBrokenRun(correct ? 0 : combo);
      setCombo((c) => nextCombo(c, correct));
      if (q.template === 'spot' && !correct && tries < 2) {
        setSpotMiss(typeof choice === 'string' ? choice : null);
        return;
      }
      setSpotMiss(null);
      setResult({ choice, correct });
      setChip(node ? answerXp(node.kind, { correct, firstTry }, firstTryCorrect(questions, useAcademyStore.getState().attempts[key] ?? EMPTY), isPaying(q)) : 0);
      if (correct && Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      if (!correct && q.template === 'L7' && tries >= 2) setOrder(q.answer);
    },
    [q, result, params.nodeId, date, key, node, questions, combo, exam, examOffline, examAnswer, preview],
  );

  /** A Preview state that opens answered: the first question it reaches, answered once. */
  const staged = useRef(false);
  useEffect(() => {
    if (!previewState || staged.current || !q || result) return;
    const right = previewState === 'right' || previewState === 'combo';
    if (!right && previewState !== 'wrong' && previewState !== 'spot_miss' && previewState !== 'surprised') return;
    staged.current = true;
    choose(previewChoice(q, right));
  }, [previewState, q, result, choose]);

  const next = () => {
    setResult(null);
    setActive(null);
  };
  /** L7 gets one more Check in place after a miss. */
  const l7Retry = q?.template === 'L7' && result && !result.correct && l7Tries < 2;

  const title = useMemo(() => {
    if (!q || !payload) return '';
    const name = (k: string) => payload.names[k] ?? k;
    if (isTask(q)) return t(q.title_key);
    switch (q.template) {
      case 'L1':
        return t('academy.sort.title');
      case 'L2':
        return t('academy.shelf.title', { product: name(q.product_key) });
      case 'L3':
        return t('academy.compare.title', { nutrient: t(`academy.nutrient.${q.nutrient}`) });
      case 'L7':
        return t('academy.order.title', { dish: t(q.dish_key) });
    }
  }, [q, payload, t]);

  const feedback = useMemo((): { tone: FeedbackTone; verdict: string; sub: string | null; why: string | null; source: string | null; icon: React.ComponentProps<typeof FeedbackPanel>['icon'] } | null => {
    if (!q || !result || !payload) return null;
    const position = active?.position ?? 1;
    if (isTask(q)) {
      const source = q.source ? sourceText(q.source, false) : null;
      const why = optional(q.why_key);
      if (result.correct) return { tone: 'right', verdict: t(`academy.answer.right_${variant(position, RIGHT_VARIANTS)}`), sub: null, why, source, icon: undefined };
      const sub = !exam && willRepeat(q, Boolean(active?.retry), false) ? t('academy.answer.again_at_end') : null;
      switch (q.template) {
        case 'photo':
          return { tone: 'wrong', verdict: t('academy.answer.wrong', { answer: t(q.options.find((o) => o.id === q.answer)?.label_key ?? '') }), sub, why, source, icon: 'image-outline' };
        case 'spot':
          return { tone: 'wrong', verdict: t('academy.answer.wrong', { answer: t(q.answer_key) }), sub, why, source, icon: 'search-outline' };
        case 'match':
          return { tone: 'wrong', verdict: t('academy.task.match.wrong'), sub, why, source, icon: 'swap-horizontal-outline' };
        case 'build':
          return { tone: 'wrong', verdict: t('academy.answer.wrong', { answer: t(`academy.task.build.${q.answer}`) }), sub, why, source, icon: 'pie-chart-outline' };
        case 'watch':
          return { tone: 'wrong', verdict: t('academy.answer.wrong', { answer: t(q.options.find((o) => o.id === q.answer)?.label_key ?? '') }), sub, why, source, icon: 'play-outline' };
        case 'mission':
          return null;
      }
    }
    const common = node?.products === 'own' && 'from' in q && q.from === 'common';
    const source = sourceText(q.source, common);
    const why =
      q.template === 'L3' ? t(q.wording.key, { n: q.wording.n }) : q.template === 'L7' ? optional(q.why_key) : optional(q.note_key);
    if (q.template === 'L7' && l7Retry) {
      const placed = (result.choice as string[]).filter((s, i) => s === q.answer[i]).length;
      return { tone: 'neutral', verdict: t('academy.lesson.progress', { n: placed, total: q.answer.length }), sub: null, why, source, icon: 'list-outline' };
    }
    if (result.correct) return { tone: 'right', verdict: t(`academy.answer.right_${variant(position, RIGHT_VARIANTS)}`), sub: null, why, source, icon: undefined };
    const sub = !exam && willRepeat(q, Boolean(active?.retry), false) ? t('academy.answer.again_at_end') : null;
    switch (q.template) {
      case 'L1':
        return { tone: 'wrong', verdict: t('academy.answer.wrong', { answer: t(`academy.sort.${q.answer}`) }), sub, why, source, icon: q.answer === 'counter' ? 'sunny-outline' : 'snow-outline' };
      case 'L2':
        return { tone: 'wrong', verdict: t('academy.answer.wrong', { answer: t(`academy.shelf.bucket_${q.answer}`) }), sub, why, source, icon: 'time-outline' };
      case 'L3':
        return { tone: 'wrong', verdict: t('academy.answer.wrong', { answer: payload.names[q.answer] ?? q.answer }), sub, why, source, icon: 'nutrition-outline' };
      case 'L7':
        return { tone: 'wrong', verdict: t('academy.answer.wrong_order'), sub, why, source, icon: 'list-outline' };
    }
  }, [q, result, payload, node, sourceText, optional, t, l7Retry, active, exam]);

  const rightKey = q && (q.template === 'spot' || q.template === 'mission') ? q.right_key : null;
  const reaction =
    result && !l7Retry
      ? result.correct && rightKey
        ? t(rightKey)
        : t(result.correct ? `academy.answer.holo_right_${variant(active?.position ?? 1, HOLO_RIGHT_VARIANTS)}` : `academy.answer.holo_wrong_${variant(active?.position ?? 1, HOLO_WRONG_VARIANTS)}`)
      : null;

  const holoText = !q
    ? ''
    : spotMiss
      ? t('academy.task.spot.miss')
      : active?.retry
        ? t('academy.lesson.retry_hint')
        : isTask(q)
          ? t(q.holo_key)
          : exam
            ? t('academy.exam.holo_intro')
            : 'from' in q && q.from === 'own'
            ? t('academy.holo.your_kitchen')
            : t(HOLO_LINE[q.template]);

  const posed = posesOn(v2, node?.day) || exam !== null;
  const teacher = exam ? 'holo' : teacherFor(node?.track ?? '');
  const line = (text: string, correct: boolean | null) =>
    posed && q ? <HoloCoach pose={poseFor({ template: q.template, correct, combo, brokenRun })} teacher={teacher} line={text} day={node?.day} /> : <HoloLine text={text} />;

  if (!node) return null;

  const task = () => {
    if (!q || !isTask(q)) return null;
    switch (q.template) {
      case 'photo':
        return <PhotoTask q={q} result={result} onChoose={choose} />;
      case 'spot':
        return <SpotTask q={q} result={result} onChoose={choose} missed={spotMiss} />;
      case 'match':
        return <MatchTask q={q} result={result} setDraft={setDraft} />;
      case 'build':
        return <BuildTask q={q} result={result} setDraft={setDraft} />;
      case 'mission':
        return <MissionTask q={q} result={result} onChoose={choose} />;
      case 'watch':
        return <WatchTask q={q} result={result} setDraft={setDraft} />;
    }
  };

  const body = () => {
    if (examOffline) {
      return (
        <View style={styles.center} testID="academy-exam-offline">
          <Text style={[styles.message, { color: colors.textSecondary }]}>{t('academy.exam.needs_connection')}</Text>
        </View>
      );
    }
    if (failed && !payload) {
      return (
        <View style={styles.center} testID="academy-lesson-offline">
          <Text style={[styles.message, { color: colors.textSecondary }]}>{t('academy.lesson.needs_connection')}</Text>
          <Button title={t('academy.lesson.try_again')} variant="secondary" onPress={load} />
        </View>
      );
    }
    if (!q || !payload || finishing) {
      return (
        <View style={styles.center}>
          <ActivityIndicator color={colors.deepTurquoise} />
        </View>
      );
    }
    const asTask = isTask(q);
    return (
      <QuestionFade id={`${q.key}:${active?.retry ? 'r' : 'f'}`} reduceMotion={reduceMotion}>
        <LessonHeading
          track={node.track}
          level={node.level}
          title={title}
          eyebrow={exam ? t('academy.exam.eyebrow', { subject: t(`academy.subject.${exam.subject}`), level: t(certLevelKey(exam.level)) }) : undefined}
        />
        {/* 14 Dec 2026 (Mariia): no product photo above a card that already shows the product's Holo picture. */}
        {!asTask && q.template !== 'L2' && (!result || l7Retry) ? line(holoText, null) : null}
        {q.template === 'L1' ? <SortQuestion q={q} names={payload.names} result={result} onChoose={choose} reduceMotion={reduceMotion} /> : null}
        <AnswerBurst play={q.template !== 'L1' && q.template !== 'mission' && result?.correct ? q.key : null} reduceMotion={reduceMotion} glow={false}>
          {q.template === 'L2' ? <ShelfQuestion q={q} names={payload.names} result={result} onChoose={choose} reduceMotion={reduceMotion} /> : null}
          {q.template === 'L3' ? <CompareQuestion q={q} names={payload.names} result={result} onChoose={choose} reduceMotion={reduceMotion} /> : null}
          {q.template === 'L7' ? <OrderQuestion q={q} result={result} order={order} setOrder={setOrder} /> : null}
          {asTask ? <React.Fragment key={`${q.key}:${active?.retry ? 'r' : 'f'}`}>{task()}</React.Fragment> : null}
        </AnswerBurst>
        {asTask && !result ? line(holoText, spotMiss ? false : null) : null}
        {exam ? <ExamRule right={examRight(questions, attempts)} /> : null}
        {feedback ? (
          <View style={styles.feedback}>
            <FeedbackPanel tone={feedback.tone} verdict={feedback.verdict} sub={feedback.sub} why={feedback.why} source={feedback.source} icon={feedback.icon} xp={chip} combo={combo} />
          </View>
        ) : null}
        {reaction ? line(reaction, result?.correct ?? null) : null}
        <View style={styles.cta}>
          {q.template === 'L7' && (!result || l7Retry) ? (
            <Button title={t('academy.lesson.check')} onPress={() => (l7Retry ? setResult(null) : choose(order))} />
          ) : CHECKED.includes(q.template) && !result ? (
            <Button title={t('academy.lesson.check')} disabled={draft === null} onPress={() => draft !== null && choose(draft)} />
          ) : result?.correct ? (
            <Button title={t('academy.answer.next')} onPress={next} />
          ) : result ? (
            <Button title={t('academy.answer.got_it')} variant="ghost" onPress={next} style={[styles.outline, { borderColor: colors.cardBorder }]} textStyle={{ color: colors.text }} />
          ) : null}
        </View>
      </QuestionFade>
    );
  };

  const done = payload && active ? answeredCount(questions, attempts) - (result ? 1 : 0) - (spotMiss ? 1 : 0) : 0;

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="academy-lesson">
          <LessonTop done={Math.max(0, done)} total={active?.total ?? questions.length} onClose={() => navigation.goBack()} reduceMotion={reduceMotion} />
          {body()}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { paddingHorizontal: layout.screenPaddingLarge, paddingTop: spacing.md, paddingBottom: spacing['3xl'] },
  center: { alignItems: 'center', justifyContent: 'center', paddingTop: spacing['5xl'], gap: spacing.base },
  message: { ...textStyles.body, textAlign: 'center' },
  feedback: { marginTop: spacing.base },
  cta: { marginTop: spacing.lg },
  outline: { borderWidth: 1 },
});
