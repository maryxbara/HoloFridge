/**
 * AI Consent Screen
 *
 * The one place the user is asked whether Holo may use AI, opened by the consent
 * gate the first time they reach for an AI feature and every time afterwards
 * while the answer is not yes (see services/aiConsentGate.ts).
 *
 * Presented as a modal over whatever they were doing, rather than as a step in
 * the launch sequence, because the question only means something next to the
 * thing that prompted it — and answering it should put them back where they
 * were, not somewhere down a setup flow.
 *
 * Neither answer retries the request that was refused. "Allow" leaves the user
 * one tap from repeating an action they had already decided to take, which is
 * cheaper than guessing at a call they may no longer want. "Not now" opens the
 * fridge tap grid in its place, the way to fill the fridge without AI; opened
 * from Privacy & data (`then: 'back'`) it only closes.
 */

import React from 'react';
import { View, Text, StyleSheet, Platform, ScrollView, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { RootStackParamList } from '@/navigation/types';
import { continueWowAfterConsent } from '@/onboarding/wow';
import { HoloOrb } from '@/components/onboarding/HoloOrb';
import { OnboardingCta } from '@/components/onboarding/OnboardingCta';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { ScrollArrows } from '@/components/ui/ScrollArrows';
import { useScrollArrows } from '@/hooks/useScrollArrows';
import { useTheme } from '@/hooks/useTheme';
import { setAiConsent } from '@/services/aiConsentGate';
import { AI_CONSENT_VERSION } from '@/services/consentApi';
import { spacing, layout, textStyles } from '@/theme';

export const AIConsentScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'AIConsent'>>();
  const theme = useTheme();
  const colors = theme.colors;
  const { scrollRef, scrollProps, arrowProps } = useScrollArrows<ScrollView>();
  const [isSaving, setIsSaving] = React.useState(false);

  /**
   * Awaited rather than dismissed optimistically. A guest's answer goes to
   * AsyncStorage, so returning before that write lands would let an immediate
   * retry read the old value and be refused by the gate a second time — with the
   * user looking at this screen again having just answered it.
   */
  const answer = async (accepted: boolean) => {
    if (isSaving) return;
    setIsSaving(true);
    let recorded = false;
    try {
      await setAiConsent(accepted);
      recorded = accepted;
    } finally {
      setIsSaving(false);
      const then = route.params?.then;
      if (then === 'wow') continueWowAfterConsent(navigation as any, recorded);
      else if (accepted || then === 'back') navigation.goBack();
      else (navigation as any).replace('QuickFridge');
    }
  };

  // 27 Nov 2026 (Mariia, mockup E2): orb, the question, three quiet tags and one button; the full
  // text (what is shared, with whom, never for training, the processors and the version) sits
  // behind "What Holo shares", unchanged. "Not now" stays one tap away.
  const [open, setOpen] = React.useState(false);
  const tags = [t('aiConsent.tag_scan'), t('aiConsent.tag_recipes'), t('aiConsent.tag_chat')];
  const hairline = colors.scheme === 'dark' ? 'rgba(255,255,255,0.10)' : 'rgba(20,40,38,0.10)';

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
        <ScrollView
          ref={scrollRef}
          style={styles.scrollView}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          bounces={Platform.OS === 'ios'}
          overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
          {...scrollProps}
        >
          <View style={styles.hero}>
            <HoloOrb size={128} testID="ai-consent-orb" />
            <Text style={[styles.preTitle, { color: colors.mintTeal }]}>{t('aiConsent.kicker')}</Text>
            <Text style={[styles.title, { color: colors.text }]}>{t('aiConsent.title')}</Text>
            <View style={styles.tags} testID="ai-consent-tags">
              {tags.map((tag) => (
                <View key={tag} style={[styles.tag, { borderColor: hairline }]}>
                  <Text style={[styles.tagText, { color: colors.text }]}>{tag}</Text>
                </View>
              ))}
            </View>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{t('aiConsent.holoSubtitle')}</Text>
          </View>

          {open ? (
            <View style={[styles.details, { borderColor: hairline }]} testID="ai-consent-details">
              {[t('aiConsent.subtitle'), t('aiConsent.point1'), t('aiConsent.point2'), t('aiConsent.point3')].map((point) => (
                <View key={point} style={styles.point}>
                  <Text style={[styles.star, { color: colors.mintTeal }]}>✦</Text>
                  <Text style={[styles.pointText, { color: colors.textSecondary }]}>{point}</Text>
                </View>
              ))}
              <Text style={[styles.processors, { color: colors.textTertiary }]}>{t('consent.processors_line')}</Text>
              <Text style={[styles.processors, { color: colors.textTertiary }]}>{t('consent.version', { version: AI_CONSENT_VERSION })}</Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <OnboardingCta title={t('aiConsent.allow')} onPress={() => answer(true)} disabled={isSaving} testID="aiConsent.allow" />
          <View style={styles.lineRow}>
            <Pressable onPress={() => setOpen((v) => !v)} hitSlop={10} accessibilityRole="button" accessibilityState={{ expanded: open }} testID="ai-consent-shares">
              <Text style={[styles.link, { color: colors.mintTeal }]}>{t('aiConsent.shares')} {open ? '⌄' : '›'}</Text>
            </Pressable>
            <Text style={[styles.dot, { color: colors.textTertiary }]}>·</Text>
            <Pressable onPress={() => answer(false)} disabled={isSaving} hitSlop={10} accessibilityRole="button" testID="aiConsent.notNow">
              <Text style={[styles.notNow, { color: colors.textSecondary }]}>{t('aiConsent.notNow')}</Text>
            </Pressable>
          </View>
        </View>
        <ScrollArrows {...arrowProps} />
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: 'transparent' },
  scrollView: { flex: 1 },
  content: { paddingHorizontal: layout.screenPaddingLarge, paddingTop: spacing['4xl'], paddingBottom: spacing.xl },
  hero: { alignItems: 'center' },
  preTitle: { ...textStyles.caption, fontSize: 11, letterSpacing: 3.2, textTransform: 'uppercase', fontWeight: '600', marginTop: spacing['2xl'] },
  title: { ...textStyles.h2, fontSize: 28, letterSpacing: -0.6, textAlign: 'center', marginTop: spacing.xs },
  tags: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: spacing.lg },
  tag: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: 'rgba(255,255,255,0.03)' },
  tagText: { fontSize: 12.5, fontWeight: '500' },
  subtitle: { ...textStyles.body, fontSize: 13.5, lineHeight: 20, textAlign: 'center', marginTop: spacing.lg, maxWidth: 300 },
  details: { marginTop: spacing['2xl'], borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.lg },
  point: { flexDirection: 'row', gap: 10, marginBottom: spacing.md },
  star: { fontSize: 12, marginTop: 3 },
  pointText: { ...textStyles.body, fontSize: 13.5, lineHeight: 20, flex: 1 },
  processors: { ...textStyles.caption, marginTop: spacing.xs },
  footer: { paddingHorizontal: layout.screenPaddingLarge, paddingBottom: spacing.lg, paddingTop: spacing.sm },
  lineRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, marginTop: spacing.md },
  link: { fontSize: 13.5, fontWeight: '500' },
  dot: { fontSize: 13.5 },
  notNow: { fontSize: 13.5 },
});
