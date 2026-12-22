/**
 * About (S11, B5.10 group 4): Terms, Privacy, Version, FatSecret / Open Food
 * Facts attribution. Attribution text is the one FoodSearch already shows
 * (`food.attribution_*`), required until the paid FatSecret tier and always
 * for ODbL data.
 *
 * ODbL (13 Oct): Holo's own product base is derived from Open Food Facts, so
 * the card also names the licence, links its text, and links the public dump
 * of the derived database (share-alike) — see holo-food-db-kit/publish_dump.sh.
 */

import React, { useCallback } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useTheme } from '@/hooks/useTheme';
import { APP_VERSION, FOOD_DATA_URLS, LEGAL_URLS } from '@/config/constants';
import { layout, spacing, textStyles } from '@/theme';
import { SectionCard, SettingRow } from './ProfileRows';
import { useProfileV2 } from '@/hooks/useProfileV2';
import { SettingsPageHeader, SettingsV2Context } from '@/components/profile/SettingsSheet';

const FATSECRET_URL = FOOD_DATA_URLS.fatsecret;
const OFF_URL = FOOD_DATA_URLS.openFoodFacts;

export const AboutScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  // Profile v2 look (9 Oct): header + eyebrow / group cards.
  const v2 = useProfileV2();
  const ps = v2 ? { ...styles, ...stylesV2 } : styles;
  const version = Constants.expoConfig?.version ?? APP_VERSION;
  const build = (Platform.OS === 'ios' ? Constants.expoConfig?.ios?.buildNumber : Constants.expoConfig?.android?.versionCode?.toString()) ?? null;

  const open = useCallback(async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      /* no browser on this device; the row stays harmless */
    }
  }, []);

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <SettingsV2Context.Provider value={v2}>
        <ScrollView style={ps.scroll} contentContainerStyle={ps.content} showsVerticalScrollIndicator={false} bounces={Platform.OS === 'ios'}>
          {v2 ? (
            <SettingsPageHeader eyebrow={t('profile.settings')} title={t('aboutScreen.title')} onBack={() => navigation.goBack()} backLabel={t('common.back')} testID="about" />
          ) : (
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="button" accessibilityLabel={t('common.back')}>
              <Ionicons name="chevron-back" size={28} color={colors.text} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>{t('aboutScreen.title')}</Text>
          </View>
          )}

          <SectionCard title={t('aboutScreen.legal')}>
            <TouchableOpacity onPress={() => open(LEGAL_URLS.termsOfService)} activeOpacity={0.7}>
              <SettingRow label={t('privacy.termsOfUse')} icon="reader-outline" chevron />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => navigation.navigate('PrivacyPolicyDetail')} activeOpacity={0.7}>
              <SettingRow label={t('profile.viewPrivacyPolicy')} icon="document-text" chevron />
            </TouchableOpacity>
            <SettingRow label={t('profile.version')} value={build ? `${version} (${build})` : version} icon="information-circle-outline" />
          </SectionCard>

          <SectionCard title={t('aboutScreen.attribution')}>
            <TouchableOpacity onPress={() => open(FATSECRET_URL)} activeOpacity={0.7}>
              <SettingRow label={t('food.attribution_fatsecret')} icon="nutrition-outline" chevron />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => open(OFF_URL)} activeOpacity={0.7}>
              <SettingRow label={t('food.attribution_off')} icon="barcode-outline" chevron />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => open(FOOD_DATA_URLS.odblLicense)} activeOpacity={0.7}>
              <SettingRow label={t('aboutScreen.odbl_license')} icon="ribbon-outline" chevron />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => open(FOOD_DATA_URLS.holoDatabaseDump)} activeOpacity={0.7}>
              <SettingRow label={t('aboutScreen.odbl_download')} icon="cloud-download-outline" chevron />
            </TouchableOpacity>
            <Text style={[ps.note, { color: colors.textTertiary }]}>{t('aboutScreen.attribution_note')}</Text>
            <Text style={[ps.note, { color: colors.textTertiary }]}>{t('aboutScreen.attribution_odbl')}</Text>
          </SectionCard>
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

// Profile v2 (9 Oct): the Profile page padding; the note is a row-height line inside the card.
const stylesV2 = StyleSheet.create({
  content: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.sm, paddingBottom: spacing['4xl'] + 50 },
  note: { ...textStyles.caption, lineHeight: 18, paddingVertical: spacing.md },
});

export default AboutScreen;
