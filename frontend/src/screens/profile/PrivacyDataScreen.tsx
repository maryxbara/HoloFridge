/**
 * Privacy & data (S11, B5.10 group 3): the two consents, export, delete.
 *
 * - AI consent: the same `setAiConsent` the Profile switch uses (versioned route,
 *   settings PUT fallback). Shows the version text answered.
 * - Health consent: GDPR Art. 9. Granting goes through ConsentHealth → HealthRationale;
 *   revoking clears the on-device activity cache first, then posts `accepted=false`
 *   (store order, B5.12). Only the booleans ever leave the phone.
 * - Export: `GET /api/profile/export`, written to the app cache as JSON and handed to
 *   the share sheet. Nothing is uploaded anywhere.
 * - Delete my data / Delete account: the existing endpoints; the server also removes
 *   the `meal-photos/{uid}/` folder.
 */

import React, { useCallback, useState } from 'react';
import { Platform, ScrollView, Share, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useTheme } from '@/hooks/useTheme';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useUserStore } from '@/store/useUserStore';
import { useHealthConsentStore } from '@/store/useHealthConsentStore';
import { setAiConsent } from '@/services/aiConsentGate';
import { AI_CONSENT_VERSION } from '@/services/consentApi';
import { apiClient } from '@/services/api';
import { openHealthConnection } from '@/health/flow';
import { layout, spacing, textStyles } from '@/theme';
import { SectionCard, SettingRow } from './ProfileRows';
import { useProfileV2 } from '@/hooks/useProfileV2';
import { DangerButton, SettingsPageHeader, SettingsV2Context } from '@/components/profile/SettingsSheet';

export const PrivacyDataScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  // Profile v2 look (9 Oct): header, eyebrow + group cards, danger buttons at the bottom.
  const v2 = useProfileV2();
  const ps = v2 ? { ...styles, ...stylesV2 } : styles;
  const session = useAuthStore((s) => s.session);
  const signOut = useAuthStore((s) => s.signOut);
  const settings = useUserStore((s) => s.settings);
  const aiAccepted = settings?.aiConsentAccepted === true;
  const health = useHealthConsentStore();
  const [busy, setBusy] = useState<null | 'export' | 'delete'>(null);

  const toggleAi = useCallback((value: boolean) => {
    setAiConsent(value).catch((err) => console.warn('[PrivacyData] AI consent not saved:', err));
  }, []);

  const onHealthRow = useCallback(() => {
    if (!health.accepted) {
      openHealthConnection(navigation);
      return;
    }
    holoAlert(t('health.revoke_title'), t('health.revoke_body'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('health.disconnect'),
        style: 'destructive',
        onPress: async () => {
          const res = await health.revoke();
          if (!res.ok) holoAlert(t('health.consent_failed'), t('error.provider'));
        },
      },
    ]);
  }, [health, navigation, t]);

  const exportData = useCallback(async () => {
    const token = session?.access_token;
    if (!token || busy) return;
    setBusy('export');
    try {
      const res = await apiClient.get<any>('/api/profile/export', token, false);
      if (!res.success || !res.data) throw new Error(res.message || 'export failed');
      const json = JSON.stringify(res.data, null, 2);
      const dir = FileSystem.cacheDirectory;
      if (dir) {
        const path = `${dir}holo-export-${new Date().toISOString().slice(0, 10)}.json`;
        await FileSystem.writeAsStringAsync(path, json);
        await Share.share(Platform.OS === 'ios' ? { url: path } : { message: json, title: t('profile.privacyData.export') });
      } else {
        await Share.share({ message: json });
      }
    } catch (e) {
      console.warn('[PrivacyData] export failed', e);
      holoAlert(t('profile.privacyData.export'), t('error.provider'));
    } finally {
      setBusy(null);
    }
  }, [session, busy, t]);

  const confirmDelete = useCallback(
    (kind: 'data' | 'account') => {
      const token = session?.access_token;
      if (!token) {
        holoAlert(t('errors.generic'), t('profile.alerts.loginRequiredDelete'));
        return;
      }
      const run = async () => {
        setBusy('delete');
        try {
          const res = await apiClient.delete(kind === 'data' ? '/api/users/data' : '/api/users/me', token);
          if (res.success || (kind === 'account' && res.code === 'UNAUTHORIZED')) {
            try { await signOut(); } catch { /* already unusable */ }
            navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
            if (kind === 'data' && res.success) holoAlert(t('profile.alerts.successTitle'), t('profile.alerts.dataDeleted'));
            return;
          }
          throw new Error(res.message || 'delete failed');
        } catch (e) {
          holoAlert(t('errors.generic'), e instanceof Error ? e.message : t('errors.generic'));
        } finally {
          setBusy(null);
        }
      };
      if (kind === 'data') {
        holoAlert(t('profile.deleteMyData'), t('profile.alerts.deleteDataConfirm'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('common.delete'), style: 'destructive', onPress: run },
        ]);
        return;
      }
      holoAlert(t('profile.deleteAccount'), t('profile.alerts.deleteAccountConfirm'), [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('profile.deleteAccountContinue'),
          style: 'destructive',
          onPress: () =>
            holoAlert(t('profile.deleteAccountFinalTitle'), t('profile.alerts.deleteAccountFinalConfirm'), [
              { text: t('common.cancel'), style: 'cancel' },
              { text: t('profile.deleteAccountFinalAction'), style: 'destructive', onPress: run },
            ]),
        },
      ]);
    },
    [session, signOut, navigation, t],
  );

  const healthValue = !health.accepted ? t('profile.privacyData.off') : health.connected ? t('profile.privacyData.connected') : t('profile.privacyData.accepted');

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <SettingsV2Context.Provider value={v2}>
        <ScrollView style={ps.scroll} contentContainerStyle={ps.content} showsVerticalScrollIndicator={false} bounces={Platform.OS === 'ios'}>
          {v2 ? (
            <SettingsPageHeader eyebrow={t('profile.settings')} title={t('profile.privacyData.title')} onBack={() => navigation.goBack()} backLabel={t('common.back')} testID="privacy-data" />
          ) : (
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="button" accessibilityLabel={t('common.back')}>
              <Ionicons name="chevron-back" size={28} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>{t('profile.privacyData.title')}</Text>
          </View>
          )}

          <SectionCard title={t('profile.privacyData.consents')}>
            <SettingRow
              label={t('aiConsent.settingsLabel')}
              value={aiAccepted ? t('profile.privacyData.version', { version: AI_CONSENT_VERSION }) : undefined}
              icon="sparkles-outline"
              info={
                <Switch
                  value={aiAccepted}
                  onValueChange={toggleAi}
                  thumbColor={aiAccepted ? colors.deepTurquoise : (isLight ? '#f4f3f4' : '#666')}
                  trackColor={{
                    false: isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)',
                    true: isLight ? 'rgba(50, 192, 181, 0.4)' : 'rgba(50, 192, 181, 0.3)',
                  }}
                  ios_backgroundColor={isLight ? colors.divider : 'rgba(255, 255, 255, 0.1)'}
                />
              }
            />
            <TouchableOpacity onPress={() => navigation.navigate('AIConsent', { then: 'back' })} activeOpacity={0.7}>
              <SettingRow label={t('profile.privacyData.aiProcessors')} icon="document-text-outline" chevron />
            </TouchableOpacity>
            <TouchableOpacity onPress={onHealthRow} activeOpacity={0.7} testID="privacy-health-row">
              <SettingRow
                label={t('health.consent_title')}
                value={healthValue}
                valueColor={health.accepted ? colors.deepTurquoise : undefined}
                icon="heart-outline"
                chevron
              />
            </TouchableOpacity>
          </SectionCard>

          <SectionCard title={t('profile.privacyData.yourData')}>
            <TouchableOpacity onPress={exportData} activeOpacity={0.7} disabled={busy !== null}>
              <SettingRow label={t('profile.privacyData.export')} value={busy === 'export' ? t('common.loading') : undefined} icon="download-outline" chevron />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => navigation.navigate('PrivacyPolicyDetail')} activeOpacity={0.7}>
              <SettingRow label={t('profile.viewPrivacyPolicy')} icon="document-text" chevron />
            </TouchableOpacity>
            {!v2 && (
              <>
            <TouchableOpacity onPress={() => confirmDelete('data')} activeOpacity={0.7} disabled={busy !== null}>
              <SettingRow label={t('profile.deleteMyData')} icon="trash" value={t('profile.privacySection.dangerZone')} valueColor="#FF6B6B" />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => confirmDelete('account')} activeOpacity={0.7} disabled={busy !== null}>
              <SettingRow label={t('profile.deleteAccount')} icon="person-remove" value={t('profile.privacySection.dangerZone')} valueColor="#FF3B30" />
            </TouchableOpacity>
              </>
            )}
          </SectionCard>

          <Text style={[ps.note, { color: colors.textTertiary }]}>{t('profile.privacyData.note')}</Text>
          {v2 && (
            <View style={stylesV2.danger} testID="privacy-data-danger">
              <DangerButton title={t('profile.deleteMyData')} onPress={() => confirmDelete('data')} disabled={busy !== null} style={stylesV2.dangerButton} />
              <DangerButton title={t('profile.deleteAccount')} onPress={() => confirmDelete('account')} disabled={busy !== null} />
            </View>
          )}
        </ScrollView>
        </SettingsV2Context.Provider>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: 'transparent' },
  scroll: { flex: 1 },
  content: { paddingHorizontal: layout.screenPaddingLarge, paddingTop: spacing.md, paddingBottom: spacing['4xl'] + 50 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing['2xl'], gap: spacing.sm },
  title: { ...textStyles.h2, fontSize: 22, fontWeight: '600' },
  note: { ...textStyles.caption, lineHeight: 18 },
});

// Profile v2 (9 Oct): the Profile page padding; the note sits under the cards.
const stylesV2 = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.sm, paddingBottom: spacing['4xl'] + 50 },
  note: { ...textStyles.caption, lineHeight: 18, paddingHorizontal: spacing.xs },
  danger: { marginTop: spacing['2xl'] },
  dangerButton: { marginBottom: spacing.md },
});

export default PrivacyDataScreen;
