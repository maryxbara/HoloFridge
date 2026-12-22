/**
 * Level exam result (Academy v2, board 1): passed or not yet, from the
 * server's attempt. Passed opens the certificate; not yet says 8 passes and
 * that tomorrow brings new questions. The 30 XP shows only on the try that
 * paid it.
 */

import React, { useEffect } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { layout, spacing, textStyles } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { certificatesOf, examFor } from '@/academy/exam';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { poseArt } from '@/academy/poses';
import { TURQUOISE_BORDER } from '@/components/academy/lesson/LessonParts';
import { HoloCoach } from '@/components/academy/lesson/HoloCoach';

type Route = RouteProp<RootStackParamList, 'AcademyExamResult'>;

export const AcademyExamResultScreen: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { params } = useRoute<Route>();
  const v2 = examFor(params.nodeId);
  // A V3 level exam is not in the v2 list, so it names its subject and level.
  const exam = params.subject && params.level ? { subject: params.subject, level: params.level } : v2;
  const known = useAcademyStore((s) => (exam ? certificatesOf(s.state).find((c) => c.subject === exam.subject && c.level === exam.level) ?? null : null));
  const cert = params.certificate ?? known;

  useEffect(() => {
    if (params.passed) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  }, [params.passed]);

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scroll} testID="academy-exam-result">
          <View style={styles.hero}>
            <View style={[styles.ring, { borderColor: TURQUOISE_BORDER, shadowColor: colors.glowTurquoise }]}>
              <Image
                source={poseArt('holo', params.passed ? 'proud' : 'encouraging')}
                style={styles.holo}
                contentFit="contain"
                accessible={false}
                accessibilityIgnoresInvertColors
                testID={`academy-pose-holo-${params.passed ? 'proud' : 'encouraging'}`}
              />
            </View>
          </View>
          <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t(params.passed ? 'academy.exam.eyebrow_passed' : 'academy.exam.eyebrow_failed')}</Text>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header" testID="academy-exam-result-title">
            {t(params.passed ? 'academy.exam.title_passed' : 'academy.exam.title_failed', { score: params.correct })}
          </Text>
          {params.passed ? (
            cert ? <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('academy.exam.earned')}</Text> : null
          ) : (
            <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('academy.exam.sub_failed')}</Text>
          )}
          {params.xp > 0 ? (
            <Text style={[styles.xp, { color: colors.glowTurquoise }]} testID="academy-exam-result-xp">
              {t('academy.answer.xp', { n: params.xp })}
            </Text>
          ) : null}
          {params.passed ? null : <HoloCoach pose="encouraging" line={t('academy.exam.holo_failed')} />}
        </ScrollView>
        <View style={styles.footer}>
          {params.passed && cert && exam ? (
            <Button title={t('academy.exam.see_certificate')} onPress={() => navigation.replace('AcademyCertificate', { subject: exam.subject, level: exam.level, certificate: cert })} />
          ) : (
            <Button title={t('academy.lesson.continue')} onPress={() => navigation.goBack()} />
          )}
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
  holo: { width: RING * 0.72, height: RING * 0.72 },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textAlign: 'center' },
  title: { ...textStyles.h1, textAlign: 'center', marginTop: spacing.xs },
  sub: { ...textStyles.body, textAlign: 'center', marginTop: spacing.sm },
  xp: { ...textStyles.bodyLarge, fontWeight: '700', textAlign: 'center', marginTop: spacing.base },
  footer: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.base, paddingTop: spacing.sm },
});
