/**
 * A V3 level's map (V3_SPEC.md): the level's units in order, each with its
 * shipped lessons (cover, done, open or locked) and the lessons still on their
 * way, then the level exam: open once all the level's lessons are done, one
 * try a day. Every count comes from the server, today's lessons left too
 * (Free 1, Standard 3, Premium none), and each unit 7 and 10 shows its
 * Premium Lab lesson, locked without Premium.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { localDate } from '@/academy/lesson';
import { fetchLevel } from '@/academy/v3/api';
import { v3CoverUrl } from '@/academy/v3/media';
import { useCoverFallback } from '@/academy/v3/mediaFallback';
import { V3_LEVEL_NAMES, type V3LessonRow, type V3LevelName, type V3LevelView, type V3TrackId, type V3UnitView } from '@/academy/v3/types';
import { TURQUOISE_BORDER } from '@/components/academy/lesson/LessonParts';
import { ProgressBar, TeacherDisc, V3Back, V3LoadFailed } from './AcademyTracksScreen';

type Route = RouteProp<RootStackParamList, 'AcademyLevel'>;

/** Lessons of a unit not shipped yet, besides a Lab lesson that has its own row. */
const coming = (u: V3UnitView) => u.total - u.lessons.length - (u.lab && !u.lab.shipped ? 1 : 0);

function LessonRow({ lesson, onPress }: { lesson: V3LessonRow; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const cover = v3CoverUrl(lesson.cover);
  const [showCover, onCoverError] = useCoverFallback(cover);
  const locked = lesson.state === 'locked' || lesson.state === 'premium';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={locked}
      activeOpacity={0.85}
      style={[styles.lesson, { borderColor: lesson.state === 'open' ? TURQUOISE_BORDER : colors.cardBorder, backgroundColor: colors.surface }, locked && styles.dim]}
      accessibilityRole="button"
      accessibilityLabel={t(`academy.v3.map.a11y_${lesson.state}`, { title: lesson.title })}
      accessibilityState={{ disabled: locked }}
      testID={`academy-v3-lesson-${lesson.id}-${lesson.state}`}
    >
      {showCover ? <Image source={{ uri: cover! }} style={styles.cover} contentFit="cover" accessible={false} accessibilityIgnoresInvertColors onError={onCoverError} /> : <View style={[styles.cover, { backgroundColor: colors.card }]} />}
      <View style={styles.lessonText}>
        <Text style={[styles.lessonTitle, { color: colors.text }]} numberOfLines={2}>
          {lesson.title}
        </Text>
        <View style={styles.tags}>
          {lesson.film ? <Text style={[styles.tag, { color: colors.textTertiary }]}>{t('academy.v3.map.film')}</Text> : null}
          {lesson.premium ? <Text style={[styles.tag, { color: colors.textTertiary }]}>{t('academy.v3.map.premium')}</Text> : null}
        </View>
      </View>
      <Ionicons
        name={lesson.state === 'done' ? 'checkmark-circle' : lesson.state === 'open' ? 'play-circle-outline' : 'lock-closed-outline'}
        size={22}
        color={locked ? colors.textTertiary : colors.deepTurquoise}
      />
    </TouchableOpacity>
  );
}

/** A unit's Premium Lab lesson before its content ships: locked without Premium, else on the way. */
function LabRow({ lab }: { lab: NonNullable<V3UnitView['lab']> }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const title = t('academy.v3.map.lab_title', { n: lab.n });
  const line = lab.state === 'premium' ? t('academy.v3.map.lab_locked') : t('academy.v3.map.lab_coming');
  return (
    <View
      style={[styles.lesson, { borderColor: colors.cardBorder, backgroundColor: colors.surface }, styles.dim]}
      accessible
      accessibilityLabel={lab.state === 'premium' ? t('academy.v3.map.a11y_premium', { title }) : `${title}, ${line}`}
      testID={`academy-v3-lab-${lab.id}-${lab.state}`}
    >
      <View style={[styles.cover, styles.labCover, { backgroundColor: colors.card }]}>
        <Ionicons name="flask-outline" size={20} color={colors.textTertiary} />
      </View>
      <View style={styles.lessonText}>
        <Text style={[styles.lessonTitle, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.tag, { color: colors.textTertiary }]}>{line}</Text>
      </View>
      <Ionicons name="lock-closed-outline" size={22} color={colors.textTertiary} />
    </View>
  );
}

/** Today's lessons against the plan; nothing for Premium, which has no limit. */
function TodayLine({ view }: { view: V3LevelView }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const d = view.today;
  if (d.limit === null || d.left === null) return null;
  const line = d.blocked ? t('academy.v3.today.tomorrow') : d.film ? t('academy.v3.today.film_due') : t('academy.v3.today.left', { count: d.left });
  return (
    <Text style={[styles.sub, { color: colors.textSecondary }]} testID={`academy-v3-today-${d.blocked ? 'blocked' : d.film ? 'film' : 'left'}`}>
      {line}
    </Text>
  );
}

function ExamCard({ view, onStart, onCertificate }: { view: V3LevelView; onStart: () => void; onCertificate: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const e = view.exam;
  const line = e.passed
    ? t('academy.v3.exam.passed')
    : !e.open
      ? t('academy.v3.exam.locked', { total: e.required })
      : !e.ready
        ? t('academy.v3.exam.not_ready')
        : e.tried_today
          ? t('academy.v3.exam.tried')
          : t('academy.exam.rule_sub');
  return (
    <View style={[styles.exam, { backgroundColor: colors.card, borderColor: e.open && e.ready && !e.tried_today ? TURQUOISE_BORDER : colors.cardBorder }]} testID="academy-v3-exam-card">
      <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.v3.exam.eyebrow')}</Text>
      <Text style={[styles.examTitle, { color: colors.text }]}>{t('academy.exam.rule')}</Text>
      <Text style={[styles.sub, { color: colors.textSecondary }]} testID="academy-v3-exam-line">
        {line}
      </Text>
      {e.last && !e.passed ? <Text style={[styles.tag, { color: colors.textTertiary }]}>{t('academy.v3.exam.last', { correct: e.last.correct, total: e.last.total })}</Text> : null}
      {view.certificate ? (
        <View style={styles.examButton}>
          <Button title={t('academy.exam.see_certificate')} onPress={onCertificate} />
        </View>
      ) : e.open && e.ready && !e.tried_today ? (
        <View style={styles.examButton} testID="academy-v3-exam-start">
          <Button title={t('academy.v3.exam.start')} onPress={onStart} />
        </View>
      ) : null}
    </View>
  );
}

export const AcademyLevelScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const focused = useIsFocused();
  const { params } = useRoute<Route>();
  const track = params.track as V3TrackId;
  const level = (V3_LEVEL_NAMES.includes(params.level as V3LevelName) ? params.level : 'easy') as V3LevelName;
  const preview = params.preview ?? false;
  const previewPlan = preview ? params.previewPlan : undefined;
  /** Preview only: open the map scrolled to this unit. */
  const previewUnit = preview ? params.previewUnit : undefined;
  const scroll = useRef<ScrollView>(null);
  const unitY = useRef(new Map<number, number>());
  const unitsY = useRef(0);
  const onUnitLayout = (unit: number, y: number) => {
    unitY.current.set(unit, y);
    if (unit === previewUnit) scroll.current?.scrollTo({ y: unitsY.current + y, animated: false });
  };
  const [view, setView] = useState<V3LevelView | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    let live = true;
    void fetchLevel(track, level, localDate(), i18n.language || 'en', previewPlan)
      .then((r) => {
        if (!live) return;
        if (r.ok) setView(r.data);
        else setFailed(true);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [track, level, i18n.language, previewPlan]);
  // Back from a lesson shows it done.
  useEffect(() => (focused ? load() : undefined), [focused, load]);

  const openLesson = (id: string) => navigation.navigate('AcademyV3Lesson', { lessonId: id, preview, ...(previewPlan ? { previewPlan } : {}) });

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView ref={scroll} contentContainerStyle={styles.scroll} testID="academy-v3-level">
          <View style={styles.top}>
            <V3Back testID="academy-v3-level-back" />
            {view ? <TeacherDisc teacher={view.teacher} size={44} clasped /> : null}
          </View>
          {view ? (
            <>
              <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.v3.map.eyebrow', { level: view.level, name: t(`academy.v3.level.${view.level_name}`) }).toUpperCase()}</Text>
              <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
                {view.name}
              </Text>
              <Text style={[styles.sub, { color: colors.textSecondary }]} testID="academy-v3-level-progress">
                {t('academy.v3.tracks.progress', { done: view.done, total: view.total })}
              </Text>
              <View style={styles.progress}>
                <ProgressBar done={view.done} total={view.total} />
              </View>
              <TodayLine view={view} />
              {preview ? <Text style={[styles.note, { color: colors.textTertiary }]}>{t('academy.v3.preview_note')}</Text> : null}
              <View style={styles.units} onLayout={(e) => (unitsY.current = e.nativeEvent.layout.y)}>
                {view.units.map((u) => (
                  <View key={u.unit} style={[styles.unit, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID={`academy-v3-unit-${u.unit}`} onLayout={(e) => onUnitLayout(u.unit, e.nativeEvent.layout.y)}>
                    <View style={styles.unitHead}>
                      <Text style={[styles.eyebrow, { color: colors.textTertiary }]}>{t('academy.v3.map.unit', { n: u.unit, total: u.units })}</Text>
                      <Text style={[styles.tag, { color: colors.textTertiary }]}>{t('academy.path.unit_progress', { n: u.done, total: u.total })}</Text>
                    </View>
                    <Text style={[styles.unitTitle, { color: colors.text }]}>{u.title}</Text>
                    {u.lessons.length ? (
                      <View style={styles.lessons}>
                        {u.lessons.map((l) => (
                          <LessonRow key={l.id} lesson={l} onPress={() => openLesson(l.id)} />
                        ))}
                      </View>
                    ) : null}
                    {u.lab && !u.lab.shipped ? <LabRow lab={u.lab} /> : null}
                    {coming(u) > 0 ? (
                      <Text style={[styles.tag, { color: colors.textTertiary }]} testID={`academy-v3-unit-${u.unit}-coming`}>
                        {t('academy.v3.map.coming', { n: coming(u) })}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>
              <ExamCard
                view={view}
                onStart={() => navigation.navigate('AcademyV3Lesson', { exam: { track, level }, preview })}
                onCertificate={() => view.certificate && navigation.navigate('AcademyCertificate', { subject: view.certificate.subject, level: view.certificate.level, certificate: view.certificate })}
              />
            </>
          ) : failed ? (
            <V3LoadFailed onRetry={load} />
          ) : (
            <ActivityIndicator style={styles.loading} color={colors.textSecondary} />
          )}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.md, paddingBottom: spacing.xl },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  title: { ...textStyles.h1, marginTop: spacing.xs },
  sub: { ...textStyles.body, marginTop: spacing.xs },
  note: { ...textStyles.caption, marginTop: spacing.sm },
  progress: { marginTop: spacing.md },
  loading: { marginTop: spacing.xl },
  units: { gap: spacing.md, marginTop: spacing.lg },
  unit: { borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.base, gap: spacing.sm },
  unitHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  unitTitle: { ...textStyles.bodyLarge, fontWeight: '700' },
  lessons: { gap: spacing.sm, marginTop: spacing.xs },
  lesson: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderWidth: 1, borderRadius: borderRadius.medium, padding: spacing.sm },
  dim: { opacity: 0.5 },
  cover: { width: 64, height: 48, borderRadius: borderRadius.small },
  labCover: { alignItems: 'center', justifyContent: 'center' },
  lessonText: { flex: 1 },
  lessonTitle: { ...textStyles.body, fontWeight: '600' },
  tags: { flexDirection: 'row', gap: spacing.sm, marginTop: 2 },
  tag: { ...textStyles.micro },
  exam: { borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.lg, marginTop: spacing.lg, gap: spacing.xs },
  examTitle: { ...textStyles.h3, fontWeight: '700', marginTop: spacing.xs },
  examButton: { marginTop: spacing.md },
});
