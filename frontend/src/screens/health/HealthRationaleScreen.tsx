/**
 * Health rationale (A7, B5.8): the short screen between our own health consent
 * and the OS prompt. Says exactly what is read (active energy, steps, workouts),
 * that nothing leaves the phone, then opens HealthKit / Health Connect.
 *
 * Also the target of Android's `ACTION_SHOW_PERMISSIONS_RATIONALE` /
 * `VIEW_PERMISSION_USAGE` intents (plugin wires them to MainActivity; the app
 * routes to this screen). On Android below 14 without the Health Connect app
 * it offers the Play link instead of a prompt.
 *
 * HealthKit never reveals a denied read, so after the sheet closes the
 * connection is marked on and the widget shows the empty state when there is
 * nothing to read.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useTheme } from '@/hooks/useTheme';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useHealthConsentStore } from '@/store/useHealthConsentStore';
import { getHealthAdapter, useActivityCache, type HealthAvailability } from '@/health';
import { HEALTH_CONNECT_PLAY_URL } from '@/health/adapters/healthConnect';
import { borderRadius, layout, spacing, textStyles } from '@/theme';

export const HealthRationaleScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const setConnected = useHealthConsentStore((s) => s.setConnected);
  const accepted = useHealthConsentStore((s) => s.accepted);
  const alreadyConnected = useHealthConsentStore((s) => s.connected);
  const refresh = useActivityCache((s) => s.refresh);
  const [availability, setAvailability] = useState<HealthAvailability | 'checking'>('checking');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const a = getHealthAdapter();
    if (!a) {
      setAvailability('unavailable');
      return;
    }
    void a.availability().then((v) => {
      if (!cancelled) setAvailability(v);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const connect = useCallback(async () => {
    if (busy) return;
    if (!accepted) {
      navigation.replace('ConsentHealth');
      return;
    }
    const a = getHealthAdapter();
    if (!a) return;
    setBusy(true);
    const granted = await a.requestRead();
    if (!granted) {
      setBusy(false);
      holoAlert(t('health.rationale_denied'));
      return;
    }
    // Reconnecting after the OS revoked the read: the server flag is already
    // true, so only the device state needs the new grant.
    const res = alreadyConnected ? { ok: true } : await setConnected(true);
    setBusy(false);
    if (!res.ok) {
      holoAlert(t('health.consent_failed'), t('error.provider'));
      return;
    }
    void refresh();
    navigation.goBack();
  }, [busy, accepted, alreadyConnected, navigation, setConnected, refresh, t]);

  const sourceKey = Platform.OS === 'ios' ? 'healthkit' : 'health_connect';
  const needsInstall = availability === 'needs_install';
  const unavailable = availability === 'unavailable';

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} bounces={Platform.OS === 'ios'}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.text }]}>{t('health.rationale_title')}</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>{t(`health.rationale_body.${sourceKey}`)}</Text>
          </View>

          <Card style={styles.card} padding={spacing.xl}>
            <Text style={[styles.detail, { color: colors.text }]}>{t('health.rationale_reads')}</Text>
            <Text style={[styles.detail, { color: colors.textSecondary }]}>{t('health.rationale_item_energy')}</Text>
            <Text style={[styles.detail, { color: colors.textSecondary }]}>{t('health.rationale_item_steps')}</Text>
            <Text style={[styles.detail, { color: colors.textSecondary }]}>{t('health.rationale_item_workouts')}</Text>
            <Text style={[styles.version, { color: colors.textTertiary }]}>{t('health.consent_detail_device')}</Text>
          </Card>

          {needsInstall ? <Text style={[styles.body, { color: colors.textSecondary }]}>{t('health.install_health_connect')}</Text> : null}
          {unavailable ? <Text style={[styles.body, { color: colors.textSecondary }]}>{t('health.unavailable')}</Text> : null}

          <View style={styles.footer}>
            {needsInstall ? (
              <Button title={t('health.install_cta')} onPress={() => void Linking.openURL(HEALTH_CONNECT_PLAY_URL)} variant="primary" size="medium" style={styles.primaryButton} />
            ) : (
              <Button title={t('health.rationale_cta')} onPress={connect} variant="primary" size="medium" disabled={busy || availability !== 'available'} loading={busy} style={styles.primaryButton} />
            )}
            <Button title={t('health.not_now')} onPress={() => navigation.goBack()} variant="secondary" size="medium" disabled={busy} style={styles.secondaryButton} />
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
  footer: { marginTop: spacing['2xl'], gap: spacing.md },
  primaryButton: { width: '100%' },
  secondaryButton: { width: '100%' },
});

export default HealthRationaleScreen;
