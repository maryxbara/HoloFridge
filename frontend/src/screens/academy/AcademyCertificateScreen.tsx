/**
 * A certificate (Academy v2, board 1, screen 03): Holo Academy, the title
 * ("Fridge Foundations"), "Awarded to" with the profile name (left out when the
 * profile has no real name), the exam score, the date and the number. Share
 * sends a picture of the card, so it leaves the name out the same way; the wall
 * opens below it.
 */

import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { intlLocale } from '@/i18n/intlLocale';
import type { RootStackParamList } from '@/navigation/types';
import type { AcademyCertificate } from '@/academy/lesson';
import { certLevelKey, certificatesOf } from '@/academy/exam';
import { fetchCertificates } from '@/academy/api';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { HOLO_CERTIFICATE } from '@/academy/outfit';
import { useUserStore } from '@/store/useUserStore';
import { useAuthStore } from '@/store/useAuthStore';
import { shareCertificate } from '@/academy/shareCertificate';
import { HoloCoach } from '@/components/academy/lesson/HoloCoach';
import { TURQUOISE_BORDER } from '@/components/academy/lesson/LessonParts';

type Route = RouteProp<RootStackParamList, 'AcademyCertificate'>;

/** The store fills a missing profile name with this placeholder; it is not a name to print. */
const PLACEHOLDER_NAME = 'User';

/**
 * The name to print, or null. The profile falls back to the email's local
 * part when there is no name (and may have saved it as full_name), so that and
 * anything email-like never counts as a name.
 */
export function certificateName(fullName: string | null | undefined, email: string | null | undefined): string | null {
  const name = fullName?.trim() ?? '';
  if (!name || name === PLACEHOLDER_NAME || name.includes('@')) return null;
  const local = email?.split('@')[0]?.trim().toLowerCase();
  return local && name.toLowerCase() === local ? null : name;
}

export const AcademyCertificateScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { params } = useRoute<Route>();
  const card = useRef<View>(null);
  const known = useAcademyStore((s) => certificatesOf(s.state).find((c) => c.subject === params.subject && c.level === params.level) ?? null);
  const [fetched, setFetched] = useState<AcademyCertificate | null>(null);
  const [sharing, setSharing] = useState(false);
  const fullName = useUserStore((s) => s.profile?.fullName);
  const email = useAuthStore((s) => s.user?.email);
  const name = params.name !== undefined ? params.name : certificateName(fullName, email);

  const cert = params.certificate ?? known ?? fetched;
  useEffect(() => {
    if (cert) return;
    let live = true;
    void fetchCertificates()
      .then((r) => {
        if (live && r.ok) setFetched(r.data.certificates.find((c) => c.subject === params.subject && c.level === params.level) ?? null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [cert, params.subject, params.level]);

  const subject = t(`academy.subject.${params.subject}`);
  const level = t(certLevelKey(params.level));
  const title = t(`academy.cert.title.${params.subject}_${params.level}`, { defaultValue: `${subject}. ${level}` });
  const date = cert ? new Intl.DateTimeFormat(intlLocale(i18n.language), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(cert.issued_at)) : '';

  const share = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      await shareCertificate(card, t('academy.cert.share_title'));
    } finally {
      setSharing(false);
    }
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scroll} testID="academy-certificate">
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={[styles.close, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
            accessibilityRole="button"
            accessibilityLabel={t('academy.cert.close')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            testID="academy-certificate-close"
          >
            <Ionicons name="close" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
          {cert ? (
            <>
              <View
                ref={card}
                collapsable={false}
                style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}
                accessible
                accessibilityLabel={t('academy.cert.a11y', { subject, level, score: cert.score, date })}
                testID="academy-certificate-card"
              >
                <View style={[styles.inner, { borderColor: TURQUOISE_BORDER }]}>
                  <Text style={[styles.brand, { color: colors.deepTurquoise }]}>{t('academy.profile.row').toUpperCase()}</Text>
                  <View style={[styles.ring, { borderColor: TURQUOISE_BORDER, shadowColor: colors.glowTurquoise }]}>
                    <Image source={HOLO_CERTIFICATE} style={styles.chef} contentFit="contain" accessible={false} accessibilityIgnoresInvertColors />
                  </View>
                  <Text style={[styles.eyebrow, { color: colors.textSecondary }]}>{t('academy.cert.eyebrow')}</Text>
                  <Text style={[styles.title, { color: colors.text }]} testID="academy-certificate-title">
                    {title}
                  </Text>
                  {name ? (
                    <View testID="academy-certificate-awarded">
                      <Text style={[styles.awarded, { color: colors.textSecondary }]}>{t('academy.cert.awarded_to')}</Text>
                      <Text style={[styles.name, { color: colors.text }]} testID="academy-certificate-name">
                        {name}
                      </Text>
                    </View>
                  ) : null}
                  <Text style={[styles.meta, { color: colors.textSecondary }]} testID="academy-certificate-meta">
                    {t('academy.cert.meta', { score: cert.score, date })}
                  </Text>
                  <Text style={[styles.number, { color: colors.textTertiary }]} testID="academy-certificate-number">
                    {t('academy.cert.number', { number: cert.number })}
                  </Text>
                </View>
              </View>
              <HoloCoach pose="proud" line={t('academy.cert.holo')} />
            </>
          ) : (
            <View style={styles.center}>
              <ActivityIndicator color={colors.deepTurquoise} />
            </View>
          )}
        </ScrollView>
        {cert ? (
          <View style={styles.footer}>
            <Button title={t('academy.cert.share')} onPress={share} disabled={sharing} />
            <Button title={t('academy.cert.open_wall')} variant="ghost" onPress={() => navigation.navigate('AcademyWall')} style={[styles.outline, { borderColor: colors.cardBorder }]} textStyle={{ color: colors.text }} />
          </View>
        ) : null}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const RING = 100;

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.md, paddingBottom: spacing.xl },
  close: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.lg },
  card: { borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.sm },
  inner: { borderWidth: 1, borderRadius: borderRadius.medium, paddingVertical: spacing.lg, paddingHorizontal: spacing.base, alignItems: 'center' },
  brand: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  ring: { width: RING, height: RING, borderRadius: RING / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: spacing.md, shadowOpacity: 0.35, shadowRadius: 20, shadowOffset: { width: 0, height: 0 } },
  chef: { width: RING * 0.8, height: RING * 0.8 },
  eyebrow: { ...textStyles.micro, letterSpacing: 2, marginTop: spacing.md },
  title: { ...textStyles.h1, textAlign: 'center', marginTop: spacing.xs },
  awarded: { ...textStyles.body, textAlign: 'center', marginTop: spacing.base },
  name: { ...textStyles.h2, textAlign: 'center', marginTop: spacing.xs },
  meta: { ...textStyles.caption, textAlign: 'center', marginTop: spacing.sm },
  number: { ...textStyles.caption, textAlign: 'center', marginTop: spacing.sm },
  center: { alignItems: 'center', paddingTop: spacing['5xl'] },
  footer: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.base, paddingTop: spacing.sm, gap: spacing.sm },
  outline: { borderWidth: 1 },
});
