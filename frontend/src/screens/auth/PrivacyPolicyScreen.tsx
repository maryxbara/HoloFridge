/**
 * Privacy Policy & Terms of Service Screen
 * Displays the full privacy policy and terms of service document
 * Content is translated for all supported languages via privacyPolicyContent.ts
 */

import React, { useRef, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Animated,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useTheme } from '@/hooks/useTheme';
import { spacing, layout, textStyles, borderRadius } from '@/theme';
import { useProfileV2 } from '@/hooks/useProfileV2';
import { SegmentedTabs } from '@/components/ui/SegmentedTabs';
import { SettingsPageHeader } from '@/components/profile/SettingsSheet';
import {
  getPrivacyPolicySections,
  getTermsOfServiceSections,
  getPrivacyPolicyTitle,
  getTermsOfServiceTitle,
  getPrivacyPolicyPreamble,
  getTermsOfServicePreamble,
  getTermsOfServiceAgreement,
  getLegalLastUpdated,
} from './privacyPolicyContent';

type Section = 'privacy' | 'terms';

export const PrivacyPolicyScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
  const theme = useTheme();
  const colors = theme.colors;
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();
  const [activeSection, setActiveSection] = useState<Section>('privacy');
  const tabIndicatorAnim = useRef(new Animated.Value(0)).current;

  const isDark = colors.scheme === 'dark';
  // Profile v2 look (9 Oct): header, SegmentedTabs, group cards with eyebrow titles. Text unchanged.
  const v2 = useProfileV2();
  const ps = v2 ? { ...styles, ...stylesV2 } : styles;
  const lang = i18n.language;

  const privacySections = useMemo(() => getPrivacyPolicySections(lang), [lang]);
  const termsSections = useMemo(() => getTermsOfServiceSections(lang), [lang]);
  const preamble = useMemo(
    () =>
      activeSection === 'privacy'
        ? getPrivacyPolicyPreamble(lang)
        : getTermsOfServicePreamble(lang),
    [activeSection, lang]
  );

  const switchSection = (section: Section) => {
    setActiveSection(section);
    Animated.timing(tabIndicatorAnim, {
      toValue: section === 'privacy' ? 0 : 1,
      duration: 250,
      useNativeDriver: false,
    }).start();
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const sections = activeSection === 'privacy' ? privacySections : termsSections;

  const cardBg = isDark ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.7)';
  const cardBorder = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)';
  const highlightBg = isDark ? 'rgba(50,192,181,0.08)' : 'rgba(50,192,181,0.06)';
  const highlightBorder = isDark ? 'rgba(50,192,181,0.2)' : 'rgba(50,192,181,0.15)';
  const warnBg = isDark ? 'rgba(255,183,77,0.1)' : 'rgba(255,183,77,0.08)';
  const warnBorder = isDark ? 'rgba(255,183,77,0.25)' : 'rgba(255,183,77,0.2)';

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        {/* Header */}
        {v2 ? (
          <View style={stylesV2.headerWrap}>
            <SettingsPageHeader eyebrow={t('profile.settings')} title={t('privacy.documentTitle')} onBack={() => navigation.goBack()} backLabel={t('common.back')} testID="privacy-policy" />
          </View>
        ) : (
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backButton}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </TouchableOpacity>
          <FitText style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
            {t('privacy.documentTitle')}
          </FitText>
          <View style={styles.headerSpacer} />
        </View>
        )}

        {/* Tab Switcher */}
        {v2 ? (
          <View style={stylesV2.tabOuter}>
            <SegmentedTabs
              tabs={[{ key: 'privacy' as Section, label: t('privacy.privacyPolicy') }, { key: 'terms' as Section, label: t('privacy.termsOfUse') }]}
              value={activeSection}
              onChange={switchSection}
              testID="privacy-policy-tabs"
            />
          </View>
        ) : (
        <View style={styles.tabOuter}>
          <View style={[styles.tabContainer, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)' }]}>
            <Animated.View
              style={[
                styles.tabPill,
                {
                  backgroundColor: isDark ? 'rgba(50,192,181,0.2)' : '#fff',
                  ...(isDark ? {} : {
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 1 },
                    shadowOpacity: 0.08,
                    shadowRadius: 4,
                    elevation: 2,
                  }),
                  left: tabIndicatorAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['1%', '50%'],
                  }),
                },
              ]}
            />
            <TouchableOpacity
              style={styles.tab}
              onPress={() => switchSection('privacy')}
              activeOpacity={0.7}
            >
              <Ionicons
                name="shield-checkmark-outline"
                size={14}
                color={activeSection === 'privacy' ? '#32C0B5' : colors.textSecondary}
                style={styles.tabIcon}
              />
              <FitText style={[
                styles.tabText,
                { color: activeSection === 'privacy' ? colors.text : colors.textSecondary },
                activeSection === 'privacy' && styles.tabTextActive,
              ]} numberOfLines={1}>
                {t('privacy.privacyPolicy')}
              </FitText>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.tab}
              onPress={() => switchSection('terms')}
              activeOpacity={0.7}
            >
              <Ionicons
                name="document-text-outline"
                size={14}
                color={activeSection === 'terms' ? '#32C0B5' : colors.textSecondary}
                style={styles.tabIcon}
              />
              <FitText style={[
                styles.tabText,
                { color: activeSection === 'terms' ? colors.text : colors.textSecondary },
                activeSection === 'terms' && styles.tabTextActive,
              ]} numberOfLines={1}>
                {t('privacy.termsOfUse')}
              </FitText>
            </TouchableOpacity>
          </View>
        </View>
        )}

        {/* Content */}
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={ps.scrollContent}
          showsVerticalScrollIndicator={false}
          bounces={Platform.OS === 'ios'}
          {...scrollProps}
        >
          {/* Document Header */}
          <View style={styles.docHeader}>
            <View style={[styles.docIconWrap, { backgroundColor: isDark ? 'rgba(50,192,181,0.12)' : 'rgba(50,192,181,0.1)' }]}>
              <Ionicons
                name={activeSection === 'privacy' ? 'shield-checkmark' : 'document-text'}
                size={22}
                color="#32C0B5"
              />
            </View>
            <Text style={[styles.documentTitle, { color: colors.text }]}>
              {activeSection === 'privacy'
                ? getPrivacyPolicyTitle(lang)
                : getTermsOfServiceTitle(lang)}
            </Text>
            <Text style={[styles.docDate, { color: colors.textSecondary }]}>
              {getLegalLastUpdated(lang)}
            </Text>
          </View>

          {/* Document preamble (translation notice, contracting entity) */}
          {preamble.length > 0 && (
            <Text
              style={[
                styles.preamble,
                { color: isDark ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.55)' },
              ]}
            >
              {preamble}
            </Text>
          )}

          {/* Terms Warning */}
          {activeSection === 'terms' && (
            <View style={[styles.warningBox, { backgroundColor: warnBg, borderColor: warnBorder }]}>
              <Ionicons name="alert-circle" size={18} color="#FFB74D" style={styles.warningIcon} />
              <Text style={[styles.warningText, { color: colors.text }]}>
                {getTermsOfServiceAgreement(lang)}
              </Text>
            </View>
          )}

          {/* Sections */}
          {sections.map((section, index) => (
            <View
              key={`${activeSection}-${index}`}
              style={[
                ps.sectionCard,
                {
                  backgroundColor: section.highlight ? highlightBg : v2 ? (isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.96)') : cardBg,
                  borderColor: section.highlight ? highlightBorder : v2 ? (isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.06)') : cardBorder,
                },
              ]}
            >
              <View style={styles.sectionHeader}>
                {!v2 && <View style={[styles.sectionDot, { backgroundColor: section.highlight ? '#32C0B5' : (isDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.15)') }]} />}
                <Text style={[ps.sectionTitle, { color: v2 ? (section.highlight ? colors.deepTurquoise : colors.textTertiary) : colors.text }]}>
                  {section.title}
                </Text>
              </View>
              <Text style={[ps.sectionContent, { color: isDark ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.6)' }]}>
                {section.content}
              </Text>
            </View>
          ))}

          <View style={styles.bottomPadding} />
        </ScrollView>

        {!v2 && <ScrollArrows {...arrowProps} />}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    minHeight: 48,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  headerTitle: {
    ...textStyles.h3,
    fontSize: 17,
    fontWeight: '600',
    flex: 1,
    textAlign: 'center',
  },
  headerSpacer: {
    width: 40,
  },
  tabOuter: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  tabContainer: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    position: 'relative',
    height: 44,
  },
  tabPill: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    width: '49%',
    borderRadius: 11,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
    paddingHorizontal: 4,
  },
  tabIcon: {
    marginRight: 5,
  },
  tabText: {
    fontSize: 13,
    lineHeight: 16,
    flexShrink: 1,
  },
  tabTextActive: {
    fontWeight: '700',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: layout.screenPaddingLarge,
  },
  docHeader: {
    alignItems: 'center',
    paddingBottom: spacing.xl,
  },
  docIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  documentTitle: {
    ...textStyles.h2,
    fontSize: 20,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  docDate: {
    fontSize: 12,
    opacity: 0.6,
  },
  preamble: {
    fontSize: 13,
    lineHeight: 21,
    marginBottom: spacing.lg,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: spacing.md,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: spacing.lg,
  },
  warningIcon: {
    marginRight: spacing.sm,
    marginTop: 1,
  },
  warningText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 20,
  },
  sectionCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  sectionDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: spacing.sm,
  },
  sectionTitle: {
    ...textStyles.h3,
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
    letterSpacing: 0.1,
  },
  sectionContent: {
    fontSize: 13,
    lineHeight: 21,
    paddingLeft: 14,
  },
  bottomPadding: {
    height: 80,
  },
});
// Profile v2 (9 Oct): Settings page header, SegmentedTabs, group cards with
// eyebrow section titles; the document text itself is unchanged.
const stylesV2 = StyleSheet.create({
  headerWrap: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.sm },
  tabOuter: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.md },
  scrollContent: { paddingHorizontal: layout.screenPadding },
  sectionCard: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base, marginBottom: spacing.md },
  sectionTitle: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase', flex: 1 },
  sectionContent: { fontSize: 13, lineHeight: 21, paddingLeft: 0 },
});

