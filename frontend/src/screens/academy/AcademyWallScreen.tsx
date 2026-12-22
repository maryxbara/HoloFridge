/**
 * The certificate wall (Academy v2, board 1, screen 04): 5 subjects × 4
 * levels (V3: Easy, Middle, Hard, Pro), earned ones lit with a star and the
 * newest in turquoise, the rest locked and dimmed, then the Holo Chef diploma
 * for all of them. An earned one
 * opens its certificate. Opened from a certificate and the Profile row.
 */

import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import type { AcademyCertificate } from '@/academy/lesson';
import { CERT_LEVELS, CERT_SUBJECTS, WALL_SIZE, certLevelKey, certificatesOf } from '@/academy/exam';
import { fetchCertificates } from '@/academy/api';
import type { RootStackParamList } from '@/navigation/types';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { HOLO_CERTIFICATE } from '@/academy/outfit';
import { AMBER_BORDER, TURQUOISE_BORDER } from '@/components/academy/lesson/LessonParts';

export const AcademyWallScreen: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const seeded = useRoute<RouteProp<RootStackParamList, 'AcademyWall'>>().params?.certificates ?? null;
  const cached = useAcademyStore((s) => certificatesOf(s.state));
  const [fresh, setFresh] = useState<AcademyCertificate[] | null>(null);

  useEffect(() => {
    if (seeded) return;
    let live = true;
    void fetchCertificates()
      .then((r) => {
        if (live && r.ok) setFresh(r.data.certificates);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [seeded]);

  const certs = seeded ?? fresh ?? cached;
  const newest = [...certs].sort((a, b) => b.issued_at.localeCompare(a.issued_at))[0] ?? null;
  const find = (subject: string, level: string) => certs.find((c) => c.subject === subject && c.level === level) ?? null;

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scroll} testID="academy-wall">
          <View style={styles.top}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={[styles.back, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
              accessibilityRole="button"
              accessibilityLabel={t('common.back')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              testID="academy-wall-back"
            >
              <Ionicons name="chevron-back" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
            <View style={[styles.count, { borderColor: colors.cardBorder }]}>
              <Text style={[styles.countText, { color: colors.textSecondary }]} testID="academy-wall-count">
                {t('academy.v3.wall.count', { n: certs.length, total: WALL_SIZE })}
              </Text>
            </View>
          </View>
          <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.wall.eyebrow')}</Text>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {t('academy.wall.title')}
          </Text>

          <View style={styles.grid}>
            {CERT_SUBJECTS.map((subject) => (
              <View key={subject} style={styles.row}>
                {CERT_LEVELS.map((level) => {
                  const cert = find(subject, level);
                  const s = t(`academy.subject.${subject}`);
                  const l = t(certLevelKey(level));
                  const id = `academy-wall-${subject}-${level}`;
                  if (!cert) {
                    return (
                      <View key={level} style={[styles.tile, styles.locked, { borderColor: colors.cardBorder }]} accessible accessibilityLabel={t('academy.wall.locked', { subject: s, level: l })} testID={`${id}-locked`}>
                        <Ionicons name="lock-closed-outline" size={16} color={colors.textTertiary} />
                        <Text style={[styles.subject, { color: colors.textTertiary }]}>{s}</Text>
                        <Text style={[styles.level, { color: colors.textTertiary }]}>{l}</Text>
                      </View>
                    );
                  }
                  const lit = newest === cert;
                  return (
                    <TouchableOpacity
                      key={level}
                      style={[styles.tile, { backgroundColor: colors.card, borderColor: lit ? TURQUOISE_BORDER : colors.cardBorder }]}
                      onPress={() => navigation.navigate('AcademyCertificate', { subject, level, certificate: cert })}
                      accessibilityRole="button"
                      accessibilityLabel={t('academy.wall.earned', { subject: s, level: l })}
                      testID={`${id}-earned`}
                    >
                      <Ionicons name="star-outline" size={16} color={colors.deepTurquoise} />
                      <Text style={[styles.subject, { color: colors.text }]}>{s}</Text>
                      <Text style={[styles.level, { color: colors.textSecondary }]}>{l}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
          </View>

          <View
            style={[styles.diploma, { backgroundColor: colors.card, borderColor: AMBER_BORDER }]}
            accessible
            accessibilityLabel={`${t('academy.wall.diploma_eyebrow')}, ${t('academy.v3.wall.diploma', { total: WALL_SIZE })}`}
            testID="academy-wall-diploma"
          >
            <View style={[styles.chefRing, { borderColor: AMBER_BORDER }]}>
              <Image source={HOLO_CERTIFICATE} style={styles.chef} contentFit="contain" accessible={false} accessibilityIgnoresInvertColors />
            </View>
            <View style={styles.diplomaText}>
              <Text style={[styles.diplomaEyebrow, { color: colors.warning }]}>{t('academy.wall.diploma_eyebrow')}</Text>
              <Text style={[styles.diplomaTitle, { color: colors.text }]}>{t('academy.v3.wall.diploma', { total: WALL_SIZE })}</Text>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const CHEF = 52;

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.md, paddingBottom: spacing.xl },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg },
  back: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  count: { borderWidth: 1, borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  countText: { ...textStyles.caption, fontWeight: '600' },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  title: { ...textStyles.h1, marginTop: spacing.xs },
  grid: { marginTop: spacing.lg, gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  tile: { flex: 1, aspectRatio: 1.25, borderWidth: 1, borderRadius: borderRadius.medium, alignItems: 'center', justifyContent: 'center', gap: 2 },
  locked: { borderStyle: 'dashed' },
  subject: { ...textStyles.body, fontWeight: '600', marginTop: spacing.xs },
  level: { ...textStyles.caption },
  diploma: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.base, marginTop: spacing.lg },
  chefRing: { width: CHEF, height: CHEF, borderRadius: CHEF / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  chef: { width: CHEF * 0.8, height: CHEF * 0.8 },
  diplomaText: { flex: 1 },
  diplomaEyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  diplomaTitle: { ...textStyles.bodyLarge, fontWeight: '600', marginTop: 2 },
});
