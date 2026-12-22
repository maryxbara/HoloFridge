/**
 * Health consent (Holo upgrade S8, A11, B5.12; GDPR Art. 9 — separate from the
 * AI consent, never asked at onboarding). Reached from the Activity widget or
 * Profile → Connected health.
 *
 *   title    "Connect your activity"
 *   body     "Holo reads active energy, steps and workouts to show your day,
 *             and nothing leaves your phone."
 *   checkbox unticked, "I agree to Holo processing my health data for this feature."
 *   Continue disabled until ticked; Not now.
 *
 * Continue records the consent on the server (versioned) and then calls
 * `onGranted` from the route params, which S7 uses to open the OS permission
 * prompt. The OS prompt is never shown before this screen.
 */

import React, { useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useTheme } from '@/hooks/useTheme';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useHealthConsentStore } from '@/store/useHealthConsentStore';
import { HEALTH_CONSENT_VERSION } from '@/services/consentApi';
import type { RootStackParamList } from '@/navigation/types';
import { borderRadius, layout, spacing, textStyles } from '@/theme';

export const HealthConsentScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RootStackParamList, 'ConsentHealth'>>();
  const colors = useTheme().colors;
  const grant = useHealthConsentStore((s) => s.grant);
  const [ticked, setTicked] = useState(false);
  const [saving, setSaving] = useState(false);

  const onContinue = async () => {
    if (!ticked || saving) return;
    setSaving(true);
    const res = await grant();
    setSaving(false);
    if (!res.ok) {
      holoAlert(t('health.consent_failed'), t('error.provider'));
      return;
    }
    navigation.goBack();
    route.params?.onGranted?.();
  };

  const boxBorder = colors.scheme === 'light' ? 'rgba(0, 0, 0, 0.25)' : 'rgba(255, 255, 255, 0.4)';

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} bounces={Platform.OS === 'ios'}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>{t('health.consent_title')}</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>{t('health.consent_body')}</Text>
          </View>

          <Card style={styles.card} padding={spacing.xl}>
            <Text style={[styles.detail, { color: colors.textSecondary }]}>{t('health.consent_detail_device')}</Text>
            <Text style={[styles.detail, { color: colors.textSecondary }]}>{t('health.consent_detail_revoke')}</Text>
            <Text style={[styles.version, { color: colors.textTertiary }]}>{t('consent.version', { version: HEALTH_CONSENT_VERSION })}</Text>
          </Card>

          <TouchableOpacity
            onPress={() => setTicked((v) => !v)}
            style={styles.checkRow}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: ticked }}
            accessibilityLabel={t('health.consent_checkbox')}
            testID="health-consent-checkbox"
          >
            <View style={[styles.checkbox, { borderColor: ticked ? colors.deepTurquoise : boxBorder, backgroundColor: ticked ? colors.deepTurquoise : 'transparent' }]}>
              {ticked ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
            </View>
            <Text style={[styles.checkText, { color: colors.text }]}>{t('health.consent_checkbox')}</Text>
          </TouchableOpacity>

          <View style={styles.footer}>
            <Button title={t('common.continue')} onPress={onContinue} variant="primary" size="medium" disabled={!ticked || saving} loading={saving} style={styles.primaryButton} />
            <Button
              title={t('health.not_now')}
              onPress={() => navigation.goBack()}
              variant="secondary"
              size="medium"
              disabled={saving}
              style={[styles.secondaryButton, colors.scheme === 'light' && styles.secondaryButtonLight]}
              textStyle={colors.scheme === 'light' ? { color: colors.mintTeal } : undefined}
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: 'transparent' },
  scroll: { flex: 1 },
  content: { paddingHorizontal: layout.screenPaddingLarge, paddingTop: spacing['4xl'], paddingBottom: spacing['4xl'] + 50 },
  header: { alignItems: 'center', marginBottom: spacing['2xl'] },
  title: { ...textStyles.h2, fontSize: 22, textAlign: 'center', marginBottom: spacing.base },
  body: { ...textStyles.body, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  card: { borderRadius: borderRadius.extraLarge, marginBottom: spacing.xl },
  detail: { ...textStyles.body, fontSize: 14, lineHeight: 20, marginBottom: spacing.sm },
  version: { ...textStyles.caption, marginTop: spacing.xs },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: spacing.sm, minHeight: 44 },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md, marginTop: 1 },
  checkText: { ...textStyles.body, flex: 1, fontSize: 15, lineHeight: 22 },
  footer: { marginTop: spacing['2xl'], gap: spacing.md },
  primaryButton: { width: '100%' },
  secondaryButton: { width: '100%' },
  // Same local override as AIConsentScreen (light theme secondary treatment).
  secondaryButtonLight: { backgroundColor: 'rgba(255, 255, 255, 0.65)', borderWidth: 1, borderColor: 'rgba(166, 245, 232, 0.5)' },
});
