/**
 * Preview v2 (local runs only, see academy/preview.ts): every v2 screen with
 * seeded data: every task type, the tasks waiting for their pictures, each
 * in-lesson state, then results and certificates. Lessons here grade on the
 * phone and send nothing; the exam results, certificates and wall get their
 * data from this list. Below it, the Home widgets in each of their states; the
 * trainer card's buttons do nothing here.
 *
 * V3 (after day 21): the real screens on the local server's data, which
 * ACADEMY_V2_FORCE opens before day 21; they read and write nothing. The exam
 * is drawn from the pilot lessons and graded on the phone.
 */

import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { GroupCard, GroupRow } from '@/components/profile/ProfileGroup';
import { useTheme } from '@/hooks/useTheme';
import { layout, spacing, textStyles } from '@/theme';
import { useAuthStore } from '@/store/useAuthStore';
import { useUserStore } from '@/store/useUserStore';
import { PREVIEW_ART_TASKS, PREVIEW_CERTIFICATE, previewCertificate, previewNode, previewTaskNode, previewTaskQuestion, type PreviewLessonId, type PreviewState } from '@/academy/preview';
import { taskShown } from '@/academy/taskImages';
import { WALL_SIZE, examFor } from '@/academy/exam';
import { rankWidget, unitProgress } from '@/academy/homeWidgets';
import { CertificateWidgetCard, RankWidgetCard, TrainerWidgetCard } from '@/components/academy/home/AcademyHomeWidgets';
import { certificateName } from './AcademyCertificateScreen';

const LESSONS: PreviewLessonId[] = ['photo', 'spot', 'match', 'build', 'mission', 'watch', 'exam', 'exam_u2', 'exam_u3'];
/** Each state opens on the lesson that shows it. */
const STATES: [PreviewState, PreviewLessonId][] = [
  ['right', 'spot'],
  ['wrong', 'photo'],
  ['spot_miss', 'spot'],
  ['retry', 'photo'],
  ['combo', 'combo'],
  ['surprised', 'combo'],
  ['lesson_offline', 'photo'],
  ['exam_offline', 'exam'],
];
const COOKING = previewCertificate('cooking', 'foundations', 124);
const FRIDGE_APPLIED = previewCertificate('fridge', 'applied', 125);
const TOP_XP = 1_000_000;
/** One lesson from each of units 2 to 6, across the tracks. */
const V3_UNITS: [number, string][] = [[2, 'fh1-2-1'], [3, 'ks1-3-1'], [4, 'sh1-4-1'], [5, 'nu1-5-1'], [6, 'sp1-6-1']];
const V3_PILOTS = [
  ['fridge', 'fh1-1-1'],
  ['kitchen', 'ks1-1-1'],
  ['shopping', 'sh1-1-1'],
  ['nutrition', 'nu1-1-1'],
  ['sport', 'sp1-1-1'],
] as const;
const FRIDGE_PRO = previewCertificate('fridge', 'pro', 126);

type Row = { id: string; icon: keyof typeof Ionicons.glyphMap; open?: () => void; subtitle?: string };

export const AcademyV2PreviewScreen: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const fullName = useUserStore((s) => s.profile?.fullName);
  const email = useAuthStore((s) => s.user?.email);
  const name = certificateName(fullName, email) ?? t('academy.preview.sample_name');
  const pass = examFor('u1.test')?.pass ?? 8;
  const cert = { subject: PREVIEW_CERTIFICATE.subject, level: PREVIEW_CERTIFICATE.level, certificate: PREVIEW_CERTIFICATE };
  const result = (passed: boolean) => ({ nodeId: 'u1.test', xp: passed ? 30 : 0, correct: passed ? 9 : 6, total: 10, pass, passed, ...(passed ? { certificate: PREVIEW_CERTIFICATE } : {}) });

  const lessons: Row[] = LESSONS.map((id) => ({ id, icon: 'play-outline', open: () => navigation.navigate('AcademyLesson', { nodeId: previewNode(id), preview: id }) }));
  // A task opens once its pictures are bundled; until then its row says so and opens nothing.
  const art: Row[] = PREVIEW_ART_TASKS.map((id) =>
    taskShown(previewTaskQuestion(id))
      ? { id: `task_${id}`, icon: 'image-outline', open: () => navigation.navigate('AcademyLesson', { nodeId: previewTaskNode(id), preview: 'photo', previewTask: id }) }
      : { id: `task_${id}`, icon: 'image-outline', subtitle: t('academy.preview.waits_art') },
  );
  const states: Row[] = STATES.map(([state, lesson]) => ({
    id: `state_${state}`,
    icon: 'layers-outline',
    open: () => navigation.navigate('AcademyLesson', { nodeId: previewNode(lesson), preview: lesson, previewState: state }),
  }));
  const results: Row[] = [
    { id: 'passed', icon: 'checkmark-circle-outline', open: () => navigation.navigate('AcademyExamResult', result(true)) },
    { id: 'not_yet', icon: 'refresh-outline', open: () => navigation.navigate('AcademyExamResult', result(false)) },
    { id: 'cert_name', icon: 'ribbon-outline', open: () => navigation.navigate('AcademyCertificate', { ...cert, name }) },
    { id: 'cert_no_name', icon: 'ribbon-outline', open: () => navigation.navigate('AcademyCertificate', { ...cert, name: null }) },
    { id: 'cert_cooking', icon: 'ribbon-outline', open: () => navigation.navigate('AcademyCertificate', { subject: COOKING.subject, level: COOKING.level, certificate: COOKING, name }) },
    { id: 'cert_fridge_applied', icon: 'ribbon-outline', open: () => navigation.navigate('AcademyCertificate', { subject: FRIDGE_APPLIED.subject, level: FRIDGE_APPLIED.level, certificate: FRIDGE_APPLIED, name }) },
    { id: 'wall', icon: 'grid-outline', open: () => navigation.navigate('AcademyWall', { certificates: [PREVIEW_CERTIFICATE, COOKING, FRIDGE_APPLIED] }) },
  ];

  const v3: Row[] = [
    { id: 'v3_tracks', icon: 'compass-outline', open: () => navigation.navigate('AcademyTracks', { preview: true }) },
    { id: 'v3_level_fridge', icon: 'map-outline', open: () => navigation.navigate('AcademyLevel', { track: 'fridge', level: 'easy', preview: true }) },
    { id: 'v3_level_nutrition', icon: 'map-outline', open: () => navigation.navigate('AcademyLevel', { track: 'nutrition', level: 'easy', preview: true }) },
    ...V3_PILOTS.map(([track, id]): Row => ({ id: `v3_lesson_${track}`, icon: 'play-outline', open: () => navigation.navigate('AcademyV3Lesson', { lessonId: id, preview: true }) })),
    { id: 'v3_level_free', icon: 'flask-outline', open: () => navigation.navigate('AcademyLevel', { track: 'fridge', level: 'easy', preview: true, previewPlan: 'free' }) },
    ...V3_UNITS.map(([unit, id]): Row => ({ id: `v3_unit_${unit}`, icon: 'play-outline', open: () => navigation.navigate('AcademyV3Lesson', { lessonId: id, preview: true }) })),
    { id: 'v3_film_lesson', icon: 'film-outline', open: () => navigation.navigate('AcademyV3Lesson', { lessonId: 'fh1-3-2', preview: true }) },
    { id: 'v3_film_gate', icon: 'time-outline', open: () => navigation.navigate('AcademyV3Lesson', { lessonId: 'fh1-1-2', preview: true, previewGate: 'film' }) },
    { id: 'v3_limit', icon: 'moon-outline', open: () => navigation.navigate('AcademyV3Lesson', { lessonId: 'fh1-1-2', preview: true, previewGate: 'limit' }) },
    { id: 'v3_exam', icon: 'school-outline', open: () => navigation.navigate('AcademyV3Lesson', { exam: { track: 'fridge', level: 'easy' }, preview: true }) },
    { id: 'v3_passed', icon: 'checkmark-circle-outline', open: () => navigation.navigate('AcademyExamResult', { ...result(true), nodeId: 'v3:fridge:pro:exam', subject: 'fridge', level: 'pro', certificate: FRIDGE_PRO }) },
    { id: 'v3_not_yet', icon: 'refresh-outline', open: () => navigation.navigate('AcademyExamResult', { ...result(false), nodeId: 'v3:fridge:pro:exam', subject: 'fridge', level: 'pro' }) },
    { id: 'v3_cert_pro', icon: 'ribbon-outline', open: () => navigation.navigate('AcademyCertificate', { subject: 'fridge', level: 'pro', certificate: FRIDGE_PRO, name }) },
    { id: 'v3_wall', icon: 'grid-outline', open: () => navigation.navigate('AcademyWall', { certificates: [PREVIEW_CERTIFICATE, COOKING, FRIDGE_APPLIED, FRIDGE_PRO] }) },
  ];

  const u1 = examFor('u1.test')!;
  const u1Total = unitProgress(1, new Set())?.total ?? 0;
  const examLesson = () => navigation.navigate('AcademyLesson', { nodeId: 'u1.test', preview: 'exam' });
  const wall = () => navigation.navigate('AcademyWall', { certificates: [PREVIEW_CERTIFICATE] });
  const skills = () => navigation.navigate('AcademySkills');
  const nothing = () => undefined;

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scroll} testID="academy-v2-preview">
          <View style={styles.top}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={[styles.back, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              testID="academy-v2-preview-back"
            >
              <Ionicons name="chevron-back" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {t('academy.preview.title')}
          </Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('academy.preview.sub')}</Text>
          {([
            ['lessons', lessons],
            ['art', art],
            ['states', states],
            ['results', results],
            ['v3', v3],
          ] as const).map(([section, rows]) => (
            <React.Fragment key={section}>
              <Text style={[styles.section, { color: colors.text }]} accessibilityRole="header">
                {t(`academy.preview.${section}`)}
              </Text>
              <GroupCard testID={`academy-v2-preview-section-${section}`}>
                {rows.map((r, i) => (
                  <GroupRow key={r.id} first={i === 0} label={t(`academy.preview.item.${r.id}`)} subtitle={r.subtitle} icon={r.icon} onPress={r.open} testID={`academy-v2-preview-${r.id}`} />
                ))}
              </GroupCard>
            </React.Fragment>
          ))}

          <Text style={[styles.section, { color: colors.text }]} accessibilityRole="header">
            {t('academy.preview.widgets')}
          </Text>
          <View testID="academy-v2-preview-widgets">
            <CertificateWidgetCard w={{ kind: 'progress', exam: u1, done: Math.max(0, u1Total - 2), total: u1Total }} onPress={() => navigation.navigate('AcademyPath')} />
            <CertificateWidgetCard w={{ kind: 'exam', exam: u1 }} onPress={examLesson} />
            <CertificateWidgetCard w={{ kind: 'earned', exam: u1, count: 1, total: WALL_SIZE }} onPress={wall} />
            <RankWidgetCard w={rankWidget(930, 12)} onPress={skills} />
            <RankWidgetCard w={rankWidget(930, null)} onPress={skills} />
            <RankWidgetCard w={rankWidget(TOP_XP, 30)} onPress={skills} />
            <TrainerWidgetCard w={{ name: t('academy.preview.sample_name'), line: t('academy.preview.trainer_card'), unread: 1, action: true }} onOpen={nothing} />
            <TrainerWidgetCard w={{ name: null, line: t('academy.preview.trainer_text'), unread: 0, action: false }} onOpen={nothing} />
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
  section: { ...textStyles.cardTitle, marginTop: spacing.xl, marginBottom: spacing.md },
});
