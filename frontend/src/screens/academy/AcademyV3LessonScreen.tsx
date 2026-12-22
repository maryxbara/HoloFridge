/**
 * A V3 lesson (LESSONS_SPEC.md): the cover and the recall of the last
 * lesson's action, four questions marked on the phone (the lesson brings its
 * answers), the bridge to a real page, then done with the XP the server paid
 * and the next lesson.
 *
 * With `exam`, the level exam instead: today's 10 questions without their
 * answers; the server grades each one and the attempt, then the result.
 *
 * A lesson not done yet opens only while today has room (V3_SPEC.md 3): past
 * the plan's lessons it says tomorrow; a Standard user's lesson 2 or 3 first
 * plays one in-house film, which the server records.
 *
 * With `preview` (Preview v2 only) it reads the server and writes nothing:
 * answers are marked on the phone, no XP shows, and the exam is drawn from the
 * shipped pilot lessons of every track's Easy level.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AccessibilityInfo, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { LessonReward } from '@/components/academy/LessonReward';
import { Image } from 'expo-image';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { localDate } from '@/academy/lesson';
import { newKey } from '@/academy/outbox';
import { fetchLevel, fetchTracks, fetchV3Exam, fetchV3Lesson, postV3Complete, postV3ExamAnswer, postV3ExamComplete, postV3Film } from '@/academy/v3/api';
import { gradeV3, ready } from '@/academy/v3/grade';
import { v3CoverUrl } from '@/academy/v3/media';
import { useCoverFallback } from '@/academy/v3/mediaFallback';
import { V3_LEVEL_NAMES, type Teacher, type V3Choice, type V3LessonPayload, type V3LevelName, type V3PlayQuestion, type V3Source, type V3Step, type V3Today, type V3TrackId } from '@/academy/v3/types';
import { V3Film, V3FilmGate } from '@/components/academy/lesson/V3Film';
import { V3TeachFilm } from '@/components/academy/lesson/V3TeachFilm';
import { FeedbackPanel, HoloLine, LessonTop } from '@/components/academy/lesson/LessonParts';
import { BridgeTask } from '@/components/academy/lesson/BridgeTask';
import { useBridgeGuide } from '@/academy/v3/bridge';
import { endsPart, inPart, isSplit, partCount, partOf, useLessonBlocks } from '@/academy/v3/blocks';
import { V3Question, type V3Checked } from '@/components/academy/lesson/V3Questions';
import { MatchBins, SwipeCard, TeachCards, TeacherLine, anyLine, sortsIntoBins } from '@/components/academy/lesson/V3Guided';
import { V3LoadFailed } from './AcademyTracksScreen';

type Route = RouteProp<RootStackParamList, 'AcademyV3Lesson'>;
type Lesson = V3LessonPayload['lesson'];

const PREVIEW_TRACKS: V3TrackId[] = ['fridge', 'kitchen', 'shopping', 'nutrition', 'sport'];
const EXAM_PASS = 8;

/** Preview only: the exam drawn from the pilot lessons, answers kept on the phone. */
async function previewExam(lang: string): Promise<V3PlayQuestion[]> {
  const date = localDate();
  const ids = (await Promise.all(PREVIEW_TRACKS.map((tr) => fetchLevel(tr, 'easy', date, lang)))).flatMap((r) => (r.ok ? r.data.units.flatMap((u) => u.lessons.map((l) => l.id)) : []));
  const lessons = await Promise.all(ids.map((id) => fetchV3Lesson(id, date, lang)));
  return lessons.flatMap((r) => (r.ok ? r.data.lesson.questions.filter((q): q is V3PlayQuestion => q.type !== 'bridge') : [])).slice(0, 10);
}

type Checked = V3Checked & { why: string | null; source: V3Source | null };
/** The teacher's reaction shows this long before the why. */
const REACTION_MS = 1200;
type Gate = { kind: 'limit' } | { kind: 'film'; film: NonNullable<V3Today['film']> };
/** Preview only: the film gate as the server sends it when academy-media/films/ is empty. */
const PREVIEW_FILM: NonNullable<V3Today['film']> = { slot: 1, video: null, poster: 'academy-media/films/poster.jpg', seconds: 20 };

export const AcademyV3LessonScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { params } = useRoute<Route>();
  const lang = i18n.language || 'en';
  const preview = params.preview ?? false;
  const exam = params.exam ? { track: params.exam.track as V3TrackId, level: (V3_LEVEL_NAMES.includes(params.exam.level as V3LevelName) ? params.exam.level : 'easy') as V3LevelName } : null;
  const date = useRef(localDate()).current;
  const previewPlan = preview ? params.previewPlan : undefined;
  const [gate, setGate] = useState<Gate | null>(preview && params.previewGate ? (params.previewGate === 'film' ? { kind: 'film', film: PREVIEW_FILM } : { kind: 'limit' }) : null);

  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [steps, setSteps] = useState<V3Step[] | null>(null);
  const [failed, setFailed] = useState(false);
  const startAt = preview && typeof params.previewStep === 'number' ? params.previewStep : null;
  const resume = useBridgeGuide((s) => (s.resume && s.resume.lessonId === params.lessonId && !exam ? s.resume : null));
  const [phase, setPhase] = useState<'intro' | 'teach' | 'steps' | 'done'>(exam || startAt !== null || resume ? 'steps' : 'intro');
  const [index, setIndex] = useState(startAt ?? 0);
  const [draft, setDraft] = useState<V3Choice | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [busy, setBusy] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [paid, setPaid] = useState<number | null>(null);
  const [examOpen, setExamOpen] = useState(false);
  const [right, setRight] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [reaction, setReaction] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [bridgeDone, setBridgeDone] = useState(false);
  /** Between two parts of a long lesson (14 Dec 2026). */
  const [pause, setPause] = useState(false);
  const keys = useRef(new Map<string, string>());
  const keyFor = (k: string) => {
    if (!keys.current.has(k)) keys.current.set(k, newKey('academy-v3'));
    return keys.current.get(k)!;
  };

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduceMotion)
      .catch(() => undefined);
  }, []);

  const load = useCallback(() => {
    setFailed(false);
    let live = true;
    const run = async () => {
      if (exam && preview) {
        const qs = await previewExam(lang);
        if (live) qs.length ? setSteps(qs) : setFailed(true);
        return;
      }
      if (exam) {
        const r = await fetchV3Exam(exam.track, exam.level, date, lang);
        if (!live) return;
        if (r.ok) setSteps(r.data.questions);
        else setFailed(true);
        return;
      }
      const r = await fetchV3Lesson(params.lessonId ?? '', date, lang, previewPlan, preview);
      if (!live) return;
      if (r.ok) {
        setLesson(r.data.lesson);
        setSteps(r.data.lesson.questions);
        // A long lesson left at a pause opens at its next part (14 Dec 2026).
        const kept = useLessonBlocks.getState().at[r.data.lesson.id];
        if (!preview && startAt === null && !resume && typeof kept === 'number' && kept > 0 && kept < r.data.lesson.questions.length) {
          setIndex(kept);
          setPhase('steps');
        }
      } else if (r.code === 'DAILY_LIMIT') setGate({ kind: 'limit' });
      else if (r.code === 'FILM_REQUIRED') {
        const tr = await fetchTracks(date, lang, previewPlan);
        if (!live) return;
        if (tr.ok && tr.data.today.film) setGate({ kind: 'film', film: tr.data.today.film });
        else setFailed(true);
      } else setFailed(true);
    };
    void run().catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [exam?.track, exam?.level, preview, params.lessonId, date, lang, previewPlan]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (gate ? undefined : load()), [load, gate]);

  const watched = async () => {
    if (gate?.kind !== 'film') return;
    if (preview) return setGate(null);
    setBusy(true);
    setSendFailed(false);
    const r = await postV3Film({ date, slot: gate.film.slot }, keyFor(`film-${gate.film.slot}`)).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setSendFailed(true);
    setGate(null);
  };

  // Back from the bridge's page with the action done: the bridge again, done, never the start.
  useEffect(() => {
    if (!resume || !steps || lesson?.id !== resume.lessonId) return;
    const at = steps.findIndex((s) => s.type === 'bridge');
    useBridgeGuide.getState().resumed();
    if (at < 0) return;
    setReaction(null);
    setChecked(null);
    setDraft(null);
    setIndex(at);
    setPhase('steps');
    setBridgeDone(true);
  }, [resume, steps, lesson?.id]);

  const step = steps?.[index] ?? null;
  const teacher: Teacher = lesson?.teacher ?? (exam && (exam.track === 'nutrition' || exam.track === 'sport') ? 'legram' : 'holo');
  const guide = exam ? null : lesson?.guide ?? null;
  const midLine = useMemo(() => (guide ? anyLine(guide.reactions.mid) : null), [guide]);
  // Academy N3 (7 Dec 2026): a lesson's own film teaches full screen, its teach cards as subtitles; the cards stay when it cannot play.
  const [teachFilmFailed, setTeachFilmFailed] = useState(false);
  const onTeachFilmFallback = useCallback(() => setTeachFilmFailed(true), []);
  const teachFilm = !teachFilmFailed && Boolean(guide?.teach.length) && /(^|\/)lessons\/video_[^/]+\.mp4$/.test(lesson?.media.video ?? '') ? lesson!.media.video! : null;

  useEffect(() => {
    if (!reaction) return undefined;
    const timer = setTimeout(() => setReaction(null), REACTION_MS);
    return () => clearTimeout(timer);
  }, [reaction]);

  const check = async (swiped?: V3Choice) => {
    const choice = swiped ?? draft;
    if (!step || step.type === 'bridge' || !ready(step, choice) || checked) return;
    if (exam && !preview) {
      setBusy(true);
      setSendFailed(false);
      const r = await postV3ExamAnswer({ track: exam.track, level: exam.level, date, question_key: step.key, choice, first_try: true }, keyFor(step.key), lang).catch(() => null);
      setBusy(false);
      if (!r?.ok) return setSendFailed(true);
      if (r.data.correct) setRight((n) => n + 1);
      return setChecked({ correct: r.data.correct, answer: r.data.answer, choice, why: r.data.why, source: r.data.source });
    }
    const correct = gradeV3(step, choice) ?? false;
    if (correct) setRight((n) => n + 1);
    if (guide) setReaction(anyLine(correct ? guide.reactions.correct : guide.reactions.wrong));
    const answer = step.type === 'choice' || step.type === 'watch' ? String(step.answer) : step.type === 'truefalse' ? String(step.answer) : step.type === 'match' ? step.answer ?? null : null;
    setChecked({ correct, answer, choice, why: step.why ?? null, source: step.source ?? null });
  };

  const checkNow = useRef(check);
  checkNow.current = check;
  /** A guided true or false answers on the tap or the swipe itself, with no Check. */
  const answerNow = useCallback((c: V3Choice | null) => {
    if (c !== null) void checkNow.current(c);
  }, []);
  const tapToAnswer = Boolean(guide && step?.type === 'truefalse');

  const finishExam = async () => {
    if (!exam || !steps) return;
    if (preview) {
      const passed = right >= EXAM_PASS;
      return navigation.replace('AcademyExamResult', { nodeId: `v3:${exam.track}:${exam.level}:exam`, xp: 0, correct: right, total: steps.length, pass: EXAM_PASS, passed });
    }
    setBusy(true);
    setSendFailed(false);
    const r = await postV3ExamComplete({ track: exam.track, level: exam.level, date }, keyFor('exam-complete')).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setSendFailed(true);
    const d = r.data;
    navigation.replace('AcademyExamResult', { nodeId: d.node_id, xp: d.xp, correct: d.correct, total: d.total, pass: d.pass, passed: d.passed, subject: d.subject, level: d.level, ...(d.certificate ? { certificate: d.certificate } : {}) });
  };

  const next = () => {
    setReaction(null);
    setChecked(null);
    setDraft(null);
    if (steps && index + 1 < steps.length) {
      setIndex(index + 1);
      if (endsPart(index, steps.length) && steps[index + 1]?.type !== 'bridge') {
        setPause(true);
        if (lesson && !exam && !preview) useLessonBlocks.getState().keep(lesson.id, index + 1);
      }
    } else if (exam) void finishExam();
  };

  const complete = async () => {
    if (!lesson) return;
    if (preview) {
      setExamOpen(lesson.level_end);
      return setPhase('done');
    }
    setBusy(true);
    setSendFailed(false);
    const r = await postV3Complete({ lesson_id: lesson.id, date }, keyFor('complete')).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setSendFailed(true);
    useLessonBlocks.getState().clear(lesson.id);
    setPaid(r.data.already ? null : r.data.xp);
    setExamOpen(r.data.exam_open);
    setPhase('done');
  };

  // 24 Nov 2026: after a bridge the lesson can be the first screen above the tabs' root; never GO_BACK into nothing.
  const close = () => (navigation.canGoBack?.() !== false ? navigation.goBack() : (navigation as any).reset({ index: 0, routes: [{ name: 'Main' }] }));
  const cover = lesson ? v3CoverUrl(lesson.media.cover) : null;
  const [showCover, onCoverError] = useCoverFallback(cover);
  const nextCover = lesson?.next ? v3CoverUrl(lesson.next.cover) : null;
  const [showNextCover, onNextCoverError] = useCoverFallback(nextCover);
  const levelName = (n: string) => t(`academy.v3.level.${n}`);

  let body: React.ReactNode;
  let footer: React.ReactNode = null;
  if (gate?.kind === 'limit') {
    body = (
      <View testID="academy-v3-limit">
        <HoloLine text={t('academy.v3.today.tomorrow')} teacher={teacher} />
        {preview ? <Text style={[styles.note, { color: colors.textTertiary }]}>{t('academy.v3.preview_note')}</Text> : null}
      </View>
    );
    footer = <Button title={t('academy.v3.lesson.back_map')} onPress={close} />;
  } else if (gate?.kind === 'film') body = <V3FilmGate film={gate.film} busy={busy} onOpen={() => void watched()} onClose={close} />;
  else if (failed) body = <V3LoadFailed onRetry={load} />;
  else if (!steps) body = <ActivityIndicator style={styles.loading} color={colors.textSecondary} />;
  else if (phase === 'intro' && lesson) {
    body = (
      <View testID="academy-v3-intro">
        {lesson.media.video && !teachFilm ? (
          <V3Film video={lesson.media.video} poster={lesson.media.poster ?? null} caption={lesson.media.line ?? lesson.title} captionAt={lesson.media.caption_at} testID="academy-v3-intro-film" />
        ) : showCover ? (
          <Image source={{ uri: cover! }} style={styles.cover} contentFit="cover" accessibilityIgnoresInvertColors onError={onCoverError} testID="academy-v3-cover" />
        ) : null}
        <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.v3.lesson.eyebrow', { track: lesson.track_name, level: levelName(lesson.level_name), unit: lesson.unit }).toUpperCase()}</Text>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header" testID="academy-v3-title">
          {lesson.title}
        </Text>
        {lesson.recall ? <HoloLine text={lesson.recall} teacher={teacher} /> : null}
        {preview ? <Text style={[styles.note, { color: colors.textTertiary }]}>{t('academy.v3.preview_note')}</Text> : null}
      </View>
    );
    footer = <Button title={t('academy.v3.lesson.start')} onPress={() => setPhase(guide?.teach.length ? 'teach' : 'steps')} />;
  } else if (phase === 'teach' && guide && teachFilm) {
    return (
      <View style={styles.film}>
        <V3TeachFilm
          video={teachFilm}
          poster={lesson?.media.poster ?? null}
          cards={guide.teach}
          questions={steps.filter((q) => q.type !== 'bridge').length}
          onDone={() => setPhase('steps')}
          onClose={close}
          onFallback={onTeachFilmFallback}
        />
      </View>
    );
  } else if (phase === 'teach' && guide) {
    body = <TeachCards guide={guide} cover={cover} onDone={() => setPhase('steps')} reduceMotion={reduceMotion} />;
  } else if (phase === 'done' && lesson) {
    // 25 Nov 2026: the reward screen, as after a Challenge day; the next lesson sits under the XP.
    const nextCard = lesson.next ? (
      <View style={[styles.nextCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-v3-next">
        {showNextCover ? <Image source={{ uri: nextCover! }} style={styles.nextCover} contentFit="cover" accessible={false} accessibilityIgnoresInvertColors onError={onNextCoverError} /> : null}
        <Text style={[styles.eyebrow, { color: colors.textTertiary }]}>{t('academy.v3.lesson.next_eyebrow')}</Text>
        <Text style={[styles.nextTitle, { color: colors.text }]}>{lesson.next.title}</Text>
      </View>
    ) : null;
    const go = lesson.next
      ? { label: t('academy.v3.lesson.next'), onPress: () => navigation.replace('AcademyV3Lesson', { lessonId: lesson.next!.id, preview }) }
      : lesson.level_end && examOpen
        ? { label: t('academy.v3.exam.start'), onPress: () => navigation.replace('AcademyV3Lesson', { exam: { track: lesson.track, level: lesson.level_name }, preview }) }
        : { label: t('academy.v3.lesson.back_map'), onPress: close };
    return (
      <View style={{ flex: 1 }} testID="academy-v3-done">
        <LessonReward
          eyebrow={lesson.track_name}
          title={lesson.level_end ? t('academy.v3.lesson.level_done', { level: levelName(lesson.level_name) }) : `${lesson.title} — ${t('academy.v3.lesson.done_word')}`}
          sub={lesson.level_end ? null : t('academy.v3.lesson.done_title')}
          xp={paid ?? 0}
          lines={paid ? [{ label: t('academy.v3.lesson.done_line'), xp: paid }] : []}
          extra={nextCard}
          xpTestID={paid ? 'academy-v3-done-xp' : undefined}
          cta={go.label}
          onCta={go.onPress}
          secondary={lesson.next ? { label: t('academy.v3.lesson.back_map'), onPress: close } : null}
          testID={lesson.level_end ? 'academy-v3-level-done' : 'academy-v3-reward'}
        />
      </View>
    );
  } else if (step && pause && steps) {
    // The calm pause between two parts (14 Dec 2026).
    const parts = partCount(steps.length);
    const done = partOf(index, steps.length);
    body = (
      <View testID="academy-v3-pause">
        <LessonTop done={done} total={parts} onClose={close} reduceMotion={reduceMotion} />
        <Text style={[styles.eyebrow, styles.stepEyebrow, { color: colors.deepTurquoise }]}>{t('academy.v3.part.eyebrow', { n: done, total: parts }).toUpperCase()}</Text>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          {t('academy.v3.part.title')}
        </Text>
        <View style={styles.block}>
          <HoloLine text={t('academy.v3.part.line', { count: right })} teacher={guide?.who ?? teacher} />
        </View>
      </View>
    );
    footer = (
      <View style={styles.pauseActions}>
        <Button title={t('academy.v3.part.next')} onPress={() => setPause(false)} />
        {exam ? null : (
          <Button
            title={t('academy.v3.part.later')}
            variant="ghost"
            onPress={close}
            style={[styles.pauseLater, { borderColor: colors.cardBorder }]}
            textStyle={{ color: colors.text }}
          />
        )}
      </View>
    );
  } else if (step) {
    const eyebrow = exam ? t('academy.exam.eyebrow', { subject: t(`academy.v3.track.${exam.track}`), level: levelName(exam.level) }) : t('academy.v3.lesson.eyebrow', { track: lesson!.track_name, level: levelName(lesson!.level_name), unit: lesson!.unit });
    body = (
      <View>
        {/* A long lesson shows its own part's progress, not 36 dots (14 Dec 2026). */}
        <LessonTop done={inPart(index, steps.length).done} total={inPart(index, steps.length).size} onClose={close} reduceMotion={reduceMotion} />
        {isSplit(steps.length) ? (
          <Text style={[styles.partLine, { color: colors.textTertiary }]} testID="academy-v3-part">
            {t('academy.v3.part.of', { n: partOf(index, steps.length) + 1, total: partCount(steps.length) })}
          </Text>
        ) : null}
        <Text style={[styles.eyebrow, styles.stepEyebrow, { color: colors.deepTurquoise }]}>{eyebrow.toUpperCase()}</Text>
        {step.type === 'bridge' ? (
          <View style={styles.block}>
            <BridgeTask route={step.route} action={step.action} cover={cover} answered={busy} onDone={() => void complete()} teacher={guide?.who ?? teacher} line={guide?.reactions.bridge} lessonId={lesson?.id ?? null} preview={preview} actionDone={bridgeDone} />
          </View>
        ) : (
          <View key={step.key} style={styles.block}>
            {guide && midLine && index === guide.mid_beat_after ? (
              <View style={styles.mid}>
                <TeacherLine text={midLine} who={guide.who} testID="academy-v3-mid" />
              </View>
            ) : null}
            {step.type === 'truefalse' && showCover ? (
              // Academy N5 (7 Dec 2026): a true or false statement sits under the lesson's cover.
              <View style={styles.tfCover} testID="academy-v3-tf-cover">
                <Image source={{ uri: cover! }} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} accessibilityIgnoresInvertColors onError={onCoverError} />
              </View>
            ) : null}
            {guide && step.type === 'truefalse' ? (
              <SwipeCard q={step.q} result={checked} onSwipe={(c) => void check(c)} />
            ) : (
              <Text style={[styles.question, { color: colors.text }]} accessibilityRole="header" testID="academy-v3-question">
                {step.q}
              </Text>
            )}
            {guide && sortsIntoBins(step) ? <MatchBins q={step} result={checked} setDraft={setDraft} onDragging={setDragging} /> : <V3Question q={step} result={checked} setDraft={tapToAnswer ? answerNow : setDraft} />}
            {checked && reaction ? (
              <View style={styles.block} testID="academy-v3-reaction">
                <HoloLine text={reaction} teacher={guide!.who} />
              </View>
            ) : checked ? (
              <View style={styles.block}>
                <FeedbackPanel
                  tone={checked.correct ? 'right' : 'wrong'}
                  verdict={t(checked.correct ? 'academy.lesson.right' : 'academy.lesson.wrong')}
                  why={checked.why}
                  source={checked.source ? t('academy.v3.lesson.source', { title: checked.source.title }) : null}
                />
              </View>
            ) : null}
          </View>
        )}
      </View>
    );
    if (step.type !== 'bridge' && (checked || !tapToAnswer)) {
      footer = checked ? (
        <Button title={t('academy.lesson.continue')} onPress={next} disabled={busy || Boolean(reaction)} />
      ) : (
        <Button title={t('academy.lesson.check')} onPress={() => void check()} disabled={busy || !ready(step, draft)} />
      );
    }
  }

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scroll} scrollEnabled={!dragging} testID={exam ? 'academy-v3-exam' : 'academy-v3-lesson'}>
          {body}
          {sendFailed ? (
            <Text style={[styles.note, { color: colors.textSecondary }]} testID="academy-v3-send-failed">
              {t('academy.v3.send_failed')}
            </Text>
          ) : null}
        </ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  pauseActions: { gap: spacing.sm },
  pauseLater: { borderWidth: 1 },
  partLine: { ...textStyles.caption, marginTop: spacing.xs },
  safe: { flex: 1 },
  film: { flex: 1, backgroundColor: '#050606' },
  tfCover: { width: '100%', aspectRatio: 16 / 10, borderRadius: 26, overflow: 'hidden', marginBottom: spacing.lg, backgroundColor: 'rgba(255,255,255,0.04)' },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.md, paddingBottom: spacing.xl },
  loading: { marginTop: spacing.xl },
  cover: { width: '100%', aspectRatio: 16 / 9, borderRadius: borderRadius.large, marginBottom: spacing.lg },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  stepEyebrow: { marginTop: spacing.xl },
  title: { ...textStyles.h1, fontSize: 28, lineHeight: 34, fontWeight: '700', marginTop: spacing.xs },
  question: { ...textStyles.h2, fontWeight: '700' },
  note: { ...textStyles.caption, marginTop: spacing.md },
  block: { marginTop: spacing.lg },
  mid: { marginBottom: spacing.lg },
  xp: { ...textStyles.bodyLarge, fontWeight: '700', marginTop: spacing.base },
  nextCard: { borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.base, marginTop: spacing.xl, gap: spacing.xs },
  nextCover: { width: '100%', aspectRatio: 16 / 9, borderRadius: borderRadius.medium, marginBottom: spacing.sm },
  nextTitle: { ...textStyles.bodyLarge, fontWeight: '700' },
  footer: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.base, paddingTop: spacing.sm },
});
