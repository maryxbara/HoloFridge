/**
 * CancellationSurvey — one calm question when a user turns off renewal.
 *
 * Opened by useCancellationSurveyStore: from Settings → Manage subscription
 * (source 'in_app', then the store's subscription page) or once on app open
 * after renewal was turned off in the store's settings ('store_settings').
 * Skipping is stored too, so the sheet never asks twice in one period. The
 * card is MonthlyExperienceSurvey's, value for value.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  ScrollView,
  TouchableOpacity,
  Platform,
  AppState,
} from 'react-native';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { TextInput } from '@/components/ui/TextInput';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/hooks/useTheme';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { useCancellationSurveyStore } from '@/store/useCancellationSurveyStore';
import { useAuthStore } from '@/store/useAuthStore';
import {
  CANCELLATION_REASONS,
  submitCancellationFeedback,
  type CancellationReason,
} from '@/services/cancellationSurveyService';
import { holoToast } from '@/store/useHoloToastStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { navigationRef } from '@/navigation/navigationRef';
import { Linking } from 'react-native';

const REASON_FALLBACK: Record<CancellationReason, string> = {
  too_expensive: 'Too expensive',
  not_used_enough: "I don't use it enough",
  adding_takes_time: 'Adding products takes too much time',
  missing_feature: 'A feature I need is missing',
  something_broke: "Something didn't work",
  only_trying: 'I only wanted to try it',
  other: 'Other',
};

/** Lets the launch screen and the first screen settle before asking. */
export const OPEN_CHECK_DELAY_MS = 3000;

/**
 * App open (sign-in, cold start, back from the background): ask once if the
 * store reports renewal off and nothing is stored for this period yet.
 */
function useCancellationSurveyOnOpen() {
  const signedIn = useAuthStore((s) => !!s.session?.access_token);
  const checkOnOpen = useCancellationSurveyStore((s) => s.checkOnOpen);

  useEffect(() => {
    if (!signedIn) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void checkOnOpen();
      }, OPEN_CHECK_DELAY_MS);
    };
    schedule();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') schedule();
      else if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [signedIn, checkOnOpen]);
}

export const CancellationSurvey: React.FC = () => {
  useCancellationSurveyOnOpen();
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();

  const visible = useCancellationSurveyStore((s) => s.visible);
  const source = useCancellationSurveyStore((s) => s.source);
  const closeSurvey = useCancellationSurveyStore((s) => s.close);
  const keepPlan = useCancellationSurveyStore((s) => s.keep);
  const sub = useSubscriptionStore.getState();
  const ownPlan = sub.ownPlanId ?? sub.planId;
  // In-app cancel (Settings → Manage subscription): a reason is required, then
  // one offer that fits it, then the store's own page. Renewal turned off in the
  // store already ('store_settings') keeps the optional, skippable question.
  const inApp = source === 'in_app';
  const [step, setStep] = useState<'ask' | 'offer'>('ask');

  const [reason, setReason] = useState<CancellationReason | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const bgOpacity = useRef(new Animated.Value(0)).current;
  const cardTranslate = useRef(new Animated.Value(60)).current;

  useEffect(() => {
    if (visible) {
      setReason(null);
      setStep('ask');
      setComment('');
      setSubmitting(false);
      bgOpacity.setValue(0);
      cardTranslate.setValue(60);
      Animated.parallel([
        Animated.timing(bgOpacity, { toValue: 1, duration: 240, useNativeDriver: true }),
        Animated.spring(cardTranslate, { toValue: 0, useNativeDriver: true, tension: 60, friction: 10 }),
      ]).start();
    }
  }, [visible]);

  const animateOut = (done: () => void) => {
    Animated.parallel([
      Animated.timing(bgOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
      Animated.timing(cardTranslate, { toValue: 60, duration: 200, useNativeDriver: true }),
    ]).start(done);
  };

  const skip = () => {
    if (submitting || !source) return;
    setSubmitting(true);
    submitCancellationFeedback({ reason: 'skipped', source });
    animateOut(closeSurvey);
  };

  const canSend = reason != null && (reason !== 'other' || comment.trim().length > 0);

  const send = () => {
    if (submitting || !source || !reason || !canSend) return;
    setSubmitting(true);
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    submitCancellationFeedback({ reason, source, comment: comment.trim() || undefined });
    if (inApp) {
      setSubmitting(false);
      setStep('offer');
      return;
    }
    animateOut(closeSurvey);
    holoToast.success(
      t('cancelSurvey.thanks', 'Thank you, this helps Holo Fridge get better.'),
      { emoji: '💚', title: t('cancelSurvey.thanksTitle', 'Answer sent') },
    );
  };

  const continueCancel = () => animateOut(closeSurvey);
  const keep = () => animateOut(keepPlan);
  const switchToStandard = () => {
    animateOut(keepPlan);
    if (navigationRef.isReady()) (navigationRef.navigate as (n: string, p?: object) => void)('Pricing', { source: 'profile' });
  };
  const writeToUs = () => {
    Linking.openURL('mailto:support@holofridge.com?subject=Holo%20Fridge').catch(() => {});
  };
  const offerKey: 'cheaper' | 'free' | 'faster' | 'support' | 'saved' =
    reason === 'too_expensive' ? (ownPlan === 'premium' ? 'cheaper' : 'free')
      : reason === 'not_used_enough' || reason === 'adding_takes_time' ? 'faster'
        : reason === 'missing_feature' || reason === 'something_broke' ? 'support'
          : 'saved';
  const OFFER_FALLBACK = {
    cheaper: ['Keep Holo for less', 'Standard keeps your fridge, the week plan and family sharing for €2.49 a month.'],
    free: ['Your kitchen stays with you', 'On Free you keep your fridge, recipes and the Academy, and a short Holo film opens a little more.'],
    faster: ['Adding can take seconds', 'Say it or scan a receipt, and Holo adds everything at once. Your list stays as it is.'],
    support: ['Tell us what is missing', 'We read every message and often fix things within days. Write to us before you go.'],
    saved: ['Everything stays saved', 'Your fridge, recipes and progress stay on Free. Come back any time.'],
  } as const;

  if (!visible || !source) return null;

  const cardBg = isLight ? 'rgba(255,255,255,0.99)' : 'rgba(22,22,22,0.99)';
  const titleColor = isLight ? '#1A2634' : '#FFFFFF';
  const subtitleColor = isLight ? '#5A6B7A' : 'rgba(255,255,255,0.7)';
  const inputBg = isLight ? '#F5F7FA' : 'rgba(255,255,255,0.06)';
  const inputBorder = isLight ? '#DDE3EA' : 'rgba(255,255,255,0.12)';
  const accent = colors.deepTurquoise;

  const title = source === 'store_settings'
    ? t('cancelSurvey.titleStore', 'You turned off renewal — what could Holo Fridge do better?')
    : t('cancelSurvey.titleInApp', 'What could Holo Fridge do better?');

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={skip}>
      <Animated.View style={[styles.backdrop, { opacity: bgOpacity, backgroundColor: isLight ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.65)' }]} />
      <KeyboardAvoidingView
        style={styles.centerArea}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        pointerEvents="box-none"
      >
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: cardBg,
              borderColor: isLight ? 'rgba(50,192,181,0.25)' : 'rgba(255,255,255,0.1)',
              maxHeight: '86%',
              transform: [{ translateY: cardTranslate }],
            },
          ]}
          testID="cancellation-survey"
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ alignItems: 'center', paddingBottom: 8 + insets.bottom / 2 }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.avatarWrap}>
              <HoloHologram size={72} intensity={0.95} interactive={false} animationState="talking" />
              <View style={[styles.emojiBadge, { backgroundColor: accent + (isLight ? '18' : '28'), borderColor: cardBg }]}>
                <HoloEmoji emoji="💭" size={24} />
              </View>
            </View>

            {step === 'offer' ? (
              <View style={{ alignSelf: 'stretch', alignItems: 'center' }} testID="cancellation-offer">
                <Text style={[styles.title, { color: titleColor }]}>{t(`cancelSurvey.offer.${offerKey}.title`, OFFER_FALLBACK[offerKey][0])}</Text>
                <Text style={[styles.subtitle, { color: subtitleColor }]}>{t(`cancelSurvey.offer.${offerKey}.body`, OFFER_FALLBACK[offerKey][1])}</Text>
                {offerKey === 'cheaper' ? (
                  <TouchableOpacity style={[styles.submitBtn, { backgroundColor: accent, alignSelf: 'stretch' }]} onPress={switchToStandard} activeOpacity={0.85} testID="cancellation-offer-standard">
                    <Text style={styles.submitText}>{t('cancelSurvey.offer.ctaStandard', 'Switch to Standard')}</Text>
                  </TouchableOpacity>
                ) : offerKey === 'support' ? (
                  <TouchableOpacity style={[styles.submitBtn, { backgroundColor: accent, alignSelf: 'stretch' }]} onPress={writeToUs} activeOpacity={0.85} testID="cancellation-offer-write">
                    <Text style={styles.submitText}>{t('cancelSurvey.offer.ctaWrite', 'Write to us')}</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity style={[styles.submitBtn, { backgroundColor: accent, alignSelf: 'stretch' }]} onPress={keep} activeOpacity={0.85} testID="cancellation-offer-keep">
                    <Text style={styles.submitText}>{t('cancelSurvey.keep', 'Keep my plan')}</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.skipBtn} onPress={continueCancel} activeOpacity={0.7} testID="cancellation-offer-continue">
                  <Text style={[styles.skipText, { color: subtitleColor }]}>{t('cancelSurvey.continueCancel', 'Continue to cancel')}</Text>
                </TouchableOpacity>
              </View>
            ) : (<>
            <Text style={[styles.title, { color: titleColor }]}>{title}</Text>
            <Text style={[styles.subtitle, { color: subtitleColor }]}>
              {inApp
                ? t('cancelSurvey.subtitleRequired', 'Pick one answer to continue.')
                : t('cancelSurvey.subtitle', 'Pick one answer, or skip if you prefer.')}
            </Text>

            {CANCELLATION_REASONS.map((r) => {
              const selected = reason === r;
              return (
                <TouchableOpacity
                  key={r}
                  style={[
                    styles.option,
                    {
                      backgroundColor: selected ? accent + (isLight ? '18' : '28') : inputBg,
                      borderColor: selected ? accent : inputBorder,
                    },
                  ]}
                  onPress={() => setReason(r)}
                  activeOpacity={0.85}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  testID={`cancellation-survey-${r}`}
                >
                  <Text style={[styles.optionText, { color: titleColor }, selected && styles.optionTextSelected]}>
                    {t(`cancelSurvey.reason.${r}`, REASON_FALLBACK[r])}
                  </Text>
                </TouchableOpacity>
              );
            })}

            {reason === 'other' && (
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, borderColor: inputBorder, color: titleColor }]}
                placeholder={t('cancelSurvey.otherPlaceholder', 'Tell us in a few words')}
                placeholderTextColor={subtitleColor}
                value={comment}
                onChangeText={setComment}
                multiline
                maxLength={1000}
                textAlignVertical="top"
                autoComplete="off"
                textContentType="none"
                importantForAutofill="no"
                testID="cancellation-survey-comment"
              />
            )}

            <TouchableOpacity
              style={[
                styles.submitBtn,
                { backgroundColor: canSend ? accent : (isLight ? '#C7D0DA' : 'rgba(255,255,255,0.15)') },
              ]}
              onPress={send}
              disabled={!canSend || submitting}
              activeOpacity={0.85}
              testID="cancellation-survey-send"
            >
              <Text style={styles.submitText}>{inApp ? t('cancelSurvey.next', 'Continue') : t('cancelSurvey.send', 'Send')}</Text>
            </TouchableOpacity>

            {inApp ? (
              <TouchableOpacity style={styles.skipBtn} onPress={keep} activeOpacity={0.7} testID="cancellation-survey-keep">
                <Text style={[styles.skipText, { color: subtitleColor }]}>{t('cancelSurvey.keep', 'Keep my plan')}</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.skipBtn} onPress={skip} activeOpacity={0.7} testID="cancellation-survey-skip">
                <Text style={[styles.skipText, { color: subtitleColor }]}>{t('cancelSurvey.skip', 'Skip')}</Text>
              </TouchableOpacity>
            )}
            </>)}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  centerArea: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 22,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 28,
    borderWidth: 1.5,
    paddingTop: 22,
    paddingBottom: 16,
    paddingHorizontal: 22,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.2, shadowRadius: 30 },
      android: { elevation: 16 },
    }),
  },
  avatarWrap: {
    width: 72,
    height: 72,
    marginBottom: 12,
  },
  emojiBadge: {
    position: 'absolute',
    right: -6,
    bottom: -4,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 18,
    paddingHorizontal: 6,
  },
  option: {
    width: '100%',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 8,
  },
  optionText: {
    fontSize: 14,
    lineHeight: 21,
  },
  optionTextSelected: {
    fontWeight: '600',
  },
  input: {
    width: '100%',
    minHeight: 74,
    maxHeight: 140,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 8,
  },
  submitBtn: {
    width: '100%',
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  skipBtn: {
    marginTop: 10,
    paddingVertical: 6,
  },
  skipText: {
    fontSize: 14,
    fontWeight: '500',
  },
});

export default CancellationSurvey;
