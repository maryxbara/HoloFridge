/**
 * Privacy Consent Screen (docs/mockups/introduction/onb-priv-C-summary).
 * Mandatory before the intro: four short sections to unfold, the Holo AI
 * block (what AI is used for and who receives the data), one checkbox for the
 * Terms and the Privacy Policy, then "Agree and continue" (privacy and AI) or
 * "Continue without AI" (privacy only). The box starts unticked; both wait for it.
 *
 * There is no account yet, so the AI answer is kept on the device and written
 * to it after sign-in (services/pendingAiConsent.ts).
 */

import React, { useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getStorage } from '@/utils/storage';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { OnboardingCta, OnboardingFooter } from '@/components/onboarding/OnboardingCta';
import { IconTile } from '@/components/onboarding/OnboardingPrimitives';
import { ONB_ON_TURQUOISE, ONB_TURQUOISE, onbType, useOnboardingPalette } from '@/components/onboarding/palette';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { STORAGE_KEYS } from '@/config/constants';
import { spacing } from '@/theme';
import { startMeta } from '@/analytics/attribution';
import { rememberAiConsentAnswer } from '@/services/pendingAiConsent';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

export const PRIVACY_SECTIONS = [
  { id: 'stores', icon: 'cube-outline' },
  { id: 'ai', icon: 'sparkles-outline' },
  { id: 'never', icon: 'eye-off-outline' },
  { id: 'rights', icon: 'download-outline' },
] as const;

/**
 * Splits "I agree to the <terms>Terms</terms> and the <privacy>Policy</privacy>."
 * into keyed segments. react-i18next 14's <Trans> emits a missing-key warning
 * under React 19, so the two tags are rendered by hand here.
 */
export const splitTagged = (text: string): Array<{ tag: string | null; text: string }> => {
  const out: Array<{ tag: string | null; text: string }> = [];
  const re = /<(\w+)>(.*?)<\/\1>/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push({ tag: null, text: text.slice(last, m.index) });
    out.push({ tag: m[1], text: m[2] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ tag: null, text: text.slice(last) });
  return out;
};

export const PrivacyConsentScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const p = useOnboardingPalette();
  const reduceMotion = useReduceMotion();
  const [open, setOpen] = useState<string | null>(PRIVACY_SECTIONS[0].id);
  const [agreed, setAgreed] = useState(false);

  const toggle = (id: string) => {
    if (!reduceMotion) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((cur) => (cur === id ? null : id));
  };

  const handleAgree = async (withAi: boolean) => {
    if (!agreed) return;
    await getStorage().setItem(STORAGE_KEYS.PRIVACY_CONSENT, 'true');
    await rememberAiConsentAnswer(withAi);
    startMeta();
    navigation.navigate('Onboarding' as never);
  };

  const openDocuments = () => navigation.navigate('PrivacyPolicyDetail' as never);

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} bounces={Platform.OS === 'ios'}>
          <Text style={[onbType.kicker, styles.kicker, { color: p.kicker }]}>{t('privacy.kicker').toUpperCase()}</Text>
          <Text style={[onbType.pageTitle, { color: p.text }]} testID="privacy-title">
            {t('privacy.title')}
          </Text>

          <View style={[styles.card, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
            {PRIVACY_SECTIONS.map((s, i) => {
              const expanded = open === s.id;
              return (
                <View key={s.id}>
                  {i > 0 ? <View style={[styles.divider, { backgroundColor: p.divider }]} /> : null}
                  <TouchableOpacity
                    onPress={() => toggle(s.id)}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ expanded }}
                    style={styles.sectionRow}
                    testID={`privacy-section-${s.id}`}
                  >
                    <IconTile icon={s.icon} />
                    <Text style={[onbType.rowTitle, styles.sectionTitle, { color: p.text }]}>{t(`privacy.sections.${s.id}.title`)}</Text>
                    <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={p.faint} />
                  </TouchableOpacity>
                  {expanded ? (
                    <Text style={[styles.sectionBody, { color: p.muted }]} testID={`privacy-body-${s.id}`}>
                      {t(`privacy.sections.${s.id}.body`)}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>

          <View style={[styles.card, styles.aiCard, { backgroundColor: p.card, borderColor: p.cardBorder }]} testID="privacy-ai-block">
            <Text style={[onbType.kicker, styles.kicker, { color: p.kicker }]}>{t('privacy.aiBlock.kicker').toUpperCase()}</Text>
            {(['point1', 'point2', 'point3'] as const).map((point) => (
              <Text key={point} style={[styles.aiPoint, { color: p.text }]}>
                {t(`aiConsent.${point}`)}
              </Text>
            ))}
            <Text style={[styles.aiProcessors, { color: p.muted }]}>{t('consent.processors_line')}</Text>
          </View>

          <TouchableOpacity
            onPress={() => setAgreed((a) => !a)}
            activeOpacity={0.85}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            style={[
              styles.agreeRow,
              { backgroundColor: agreed ? p.selectedCard : p.card, borderColor: agreed ? 'rgba(46, 197, 182, 0.6)' : p.cardBorder },
            ]}
            testID="privacy-agree-toggle"
          >
            <View style={[styles.checkbox, agreed ? styles.checkboxOn : { borderColor: p.radioBorder }]}>
              {agreed ? <Ionicons name="checkmark" size={16} color={ONB_ON_TURQUOISE} /> : null}
            </View>
            <Text style={[styles.agreeText, { color: p.text }]}>
              {splitTagged(t('privacy.agreeTo')).map((seg, i) =>
                seg.tag ? (
                  <Text
                    key={i}
                    style={[styles.link, { color: p.kicker }]}
                    onPress={openDocuments}
                    testID={seg.tag === 'terms' ? 'privacy-link-terms' : 'privacy-link-policy'}
                  >
                    {seg.text}
                  </Text>
                ) : (
                  <Text key={i}>{seg.text}</Text>
                ),
              )}
            </Text>
          </TouchableOpacity>
        </ScrollView>

        <OnboardingFooter>
          <OnboardingCta title={t('privacy.agree')} onPress={() => handleAgree(true)} disabled={!agreed} testID="privacy-continue" />
          <TouchableOpacity
            onPress={() => handleAgree(false)}
            disabled={!agreed}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityState={{ disabled: !agreed }}
            style={[styles.withoutAi, !agreed && styles.withoutAiDisabled]}
            testID="privacy-continue-without-ai"
          >
            <Text style={[onbType.link, styles.withoutAiText, { color: p.text }]}>{t('privacy.continueWithoutAi')}</Text>
          </TouchableOpacity>
        </OnboardingFooter>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing['2xl'],
    paddingBottom: spacing.lg,
  },
  kicker: {
    marginBottom: spacing.sm,
  },
  card: {
    marginTop: spacing.xl,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.base,
  },
  sectionTitle: {
    flex: 1,
    marginLeft: spacing.base,
    fontSize: 17,
    lineHeight: 22,
  },
  sectionBody: {
    fontSize: 15,
    lineHeight: 22,
    marginLeft: 38 + spacing.base,
    marginBottom: spacing.lg,
    marginTop: -spacing.xs,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  agreeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: spacing.lg,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  checkboxOn: {
    backgroundColor: ONB_TURQUOISE,
    borderColor: ONB_TURQUOISE,
  },
  agreeText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 21,
  },
  link: {
    textDecorationLine: 'underline',
    fontWeight: '500',
  },
  aiCard: {
    marginTop: spacing.lg,
    paddingVertical: spacing.lg,
  },
  aiPoint: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: spacing.sm,
  },
  aiProcessors: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: spacing.xs,
  },
  withoutAi: {
    alignSelf: 'center',
    paddingVertical: spacing.md,
  },
  withoutAiDisabled: {
    opacity: 0.4,
  },
  withoutAiText: {
    textDecorationLine: 'underline',
  },
});
