/**
 * MonthlyExperienceSurvey — the once-a-month UX questionnaire.
 *
 * Shown at most once a month (see useFeedbackStore.maybeShowMonthlySurvey).
 * Always skippable. Answers are sent to the backend (→ Holo Fridge Gmail).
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
} from 'react-native';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { TextInput } from '@/components/ui/TextInput';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/hooks/useTheme';
import { HoloDisc } from '@/components/holo/chatV2/HoloDisc';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { StarRating } from './StarRating';
import { useFeedbackStore } from '@/store/useFeedbackStore';
import { submitFeedback, type FeedbackAnswer } from '@/services/feedbackService';
import { holoToast } from '@/store/useHoloToastStore';

interface RatingQuestion {
  id: string;
  key: string;
  fallback: string;
}

const RATING_QUESTIONS: RatingQuestion[] = [
  { id: 'overall', key: 'feedback.survey.q1', fallback: 'Overall, how happy are you with Holo Fridge?' },
  { id: 'ease', key: 'feedback.survey.q2', fallback: 'How easy is the app to use?' },
  { id: 'help', key: 'feedback.survey.q3', fallback: "How helpful are Holo's recipes and suggestions?" },
];

const IMPROVE_QUESTION = { key: 'feedback.survey.q4', fallback: 'What could we improve?' };

export const MonthlyExperienceSurvey: React.FC = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();

  const surveyVisible = useFeedbackStore((s) => s.surveyVisible);
  const closeMonthlySurvey = useFeedbackStore((s) => s.closeMonthlySurvey);

  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [improve, setImprove] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const bgOpacity = useRef(new Animated.Value(0)).current;
  const cardTranslate = useRef(new Animated.Value(60)).current;

  useEffect(() => {
    if (surveyVisible) {
      setRatings({});
      setImprove('');
      setSubmitting(false);
      bgOpacity.setValue(0);
      cardTranslate.setValue(60);
      Animated.parallel([
        Animated.timing(bgOpacity, { toValue: 1, duration: 240, useNativeDriver: true }),
        Animated.spring(cardTranslate, { toValue: 0, useNativeDriver: true, tension: 60, friction: 10 }),
      ]).start();
    }
  }, [surveyVisible]);

  const close = () => {
    Animated.parallel([
      Animated.timing(bgOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
      Animated.timing(cardTranslate, { toValue: 60, duration: 200, useNativeDriver: true }),
    ]).start(() => closeMonthlySurvey());
  };

  const answeredCount = Object.values(ratings).filter((v) => v > 0).length;

  const handleSubmit = async () => {
    if (submitting) return;
    setSubmitting(true);
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }

    const answers: FeedbackAnswer[] = RATING_QUESTIONS.filter(
      (q) => (ratings[q.id] ?? 0) > 0,
    ).map((q) => ({
      question: t(q.key, q.fallback),
      rating: ratings[q.id],
    }));
    if (improve.trim()) {
      answers.push({ question: t(IMPROVE_QUESTION.key, IMPROVE_QUESTION.fallback), text: improve.trim() });
    }

    submitFeedback({
      type: 'monthly_survey',
      prompt: t('feedback.survey.title', 'Monthly experience check-in'),
      answers,
    });

    close();
    holoToast.success(
      t('feedback.thanks', 'Thank you! Your feedback helps Holo improve.'),
      { emoji: '💚', title: t('feedback.thanksTitle', 'Feedback sent') },
    );
  };

  if (!surveyVisible) return null;

  const cardBg = isLight ? 'rgba(255,255,255,0.99)' : 'rgba(22,22,22,0.99)';
  const titleColor = isLight ? '#1A2634' : '#FFFFFF';
  const subtitleColor = isLight ? '#5A6B7A' : 'rgba(255,255,255,0.7)';
  const inputBg = isLight ? '#F5F7FA' : 'rgba(255,255,255,0.06)';
  const inputBorder = isLight ? '#DDE3EA' : 'rgba(255,255,255,0.12)';
  const accent = colors.deepTurquoise;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={close}>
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
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ alignItems: 'center', paddingBottom: 8 + insets.bottom / 2 }}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.avatarWrap}>
              {/* 14 Dec 2026: the hologram's glow was cut by the card's top edge into a square; a calm disc fits. */}
              <HoloDisc size={84} fill={0.86} glow />
              <View style={[styles.emojiBadge, { backgroundColor: accent + (isLight ? '18' : '28'), borderColor: cardBg }]}>
                <HoloEmoji emoji="📝" size={24} />
              </View>
            </View>

            <Text style={[styles.leadIn, { color: accent }]}>
              {t('feedback.leadIn', 'Help Holo be better for you.')}
            </Text>
            <Text style={[styles.title, { color: titleColor }]}>
              {t('feedback.survey.title', 'Monthly experience check-in')}
            </Text>
            <Text style={[styles.subtitle, { color: subtitleColor }]}>
              {t('feedback.survey.subtitle', 'A quick monthly check-in. Answer what you like — you can skip anytime.')}
            </Text>

            {RATING_QUESTIONS.map((q) => (
              <View key={q.id} style={styles.questionBlock}>
                <Text style={[styles.questionText, { color: titleColor }]}>{t(q.key, q.fallback)}</Text>
                <StarRating
                  value={ratings[q.id] ?? 0}
                  onChange={(v) => setRatings((prev) => ({ ...prev, [q.id]: v }))}
                  size={32}
                />
              </View>
            ))}

            <View style={styles.questionBlock}>
              <Text style={[styles.questionText, { color: titleColor }]}>
                {t(IMPROVE_QUESTION.key, IMPROVE_QUESTION.fallback)}
              </Text>
              <TextInput
                style={[styles.input, { backgroundColor: inputBg, borderColor: inputBorder, color: titleColor }]}
                placeholder={t('feedback.commentPlaceholder', 'Add a comment (optional)')}
                placeholderTextColor={subtitleColor}
                value={improve}
                onChangeText={setImprove}
                multiline
                maxLength={1000}
                textAlignVertical="top"
                autoComplete="off"
                textContentType="none"
                importantForAutofill="no"
              />
            </View>

            <TouchableOpacity
              style={[
                styles.submitBtn,
                { backgroundColor: answeredCount > 0 || improve.trim() ? accent : (isLight ? '#C7D0DA' : 'rgba(255,255,255,0.15)') },
              ]}
              onPress={handleSubmit}
              disabled={(answeredCount === 0 && !improve.trim()) || submitting}
              activeOpacity={0.85}
            >
              <Text style={styles.submitText}>{t('feedback.survey.submit', 'Submit')}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.skipBtn} onPress={close} activeOpacity={0.7}>
              <Text style={[styles.skipText, { color: subtitleColor }]}>{t('feedback.survey.skip', 'Skip for now')}</Text>
            </TouchableOpacity>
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
    width: 84,
    height: 84,
    marginTop: 6,
    marginBottom: 14,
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
  leadIn: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: 0.2,
    marginBottom: 4,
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
  questionBlock: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 18,
  },
  questionText: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 10,
    lineHeight: 21,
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

export default MonthlyExperienceSurvey;
