/**
 * FeedbackPrompt — global, Holo-branded feedback card shown after key actions.
 *
 * Driven by `useFeedbackStore`. Mount once near the app root (see App.tsx).
 * Presents a localized question, a 1-5 star rating, and an optional free-text
 * field, then sends the answer to the backend (→ Holo Fridge Gmail).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { Modal } from '@/components/ui/Modal';
import { KeyboardAvoidingView } from '@/components/ui/KeyboardAvoidingView';
import { TextInput } from '@/components/ui/TextInput';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/hooks/useTheme';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { StarRating } from './StarRating';
import { useFeedbackStore, type FeedbackType } from '@/store/useFeedbackStore';
import { submitFeedback } from '@/services/feedbackService';
import { holoToast } from '@/store/useHoloToastStore';

const TYPE_META: Record<FeedbackType, { emoji: string; questionKey: string }> = {
  scan: { emoji: '🔍', questionKey: 'feedback.scan.question' },
  pricing: { emoji: '🛒', questionKey: 'feedback.pricing.question' },
  holo_help: { emoji: '✨', questionKey: 'feedback.holoHelp.question' },
  recipe: { emoji: '🍳', questionKey: 'feedback.recipe.question' },
};

const QUESTION_FALLBACK: Record<FeedbackType, string> = {
  scan: 'How was the product detection result?',
  pricing: 'How was the pricing for your shopping list?',
  holo_help: 'How did Holo help you?',
  recipe: 'Did you like the recipe?',
};

export const FeedbackPrompt: React.FC = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  const activeType = useFeedbackStore((s) => s.activeType);
  const dismissFeedback = useFeedbackStore((s) => s.dismissFeedback);

  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const bgOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.9)).current;
  const cardTranslate = useRef(new Animated.Value(40)).current;

  useEffect(() => {
    if (activeType) {
      setRating(0);
      setComment('');
      setSubmitting(false);
      bgOpacity.setValue(0);
      cardScale.setValue(0.9);
      cardTranslate.setValue(40);
      Animated.parallel([
        Animated.timing(bgOpacity, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.spring(cardScale, { toValue: 1, useNativeDriver: true, tension: 70, friction: 9 }),
        Animated.spring(cardTranslate, { toValue: 0, useNativeDriver: true, tension: 70, friction: 9 }),
      ]).start();
    }
  }, [activeType]);

  const meta = activeType ? TYPE_META[activeType] : null;
  const question = useMemo(() => {
    if (!activeType || !meta) return '';
    return t(meta.questionKey, QUESTION_FALLBACK[activeType]);
  }, [activeType, meta, t]);

  const close = () => {
    Animated.parallel([
      Animated.timing(bgOpacity, { toValue: 0, duration: 180, useNativeDriver: true }),
      Animated.timing(cardScale, { toValue: 0.92, duration: 180, useNativeDriver: true }),
      Animated.timing(cardTranslate, { toValue: 40, duration: 180, useNativeDriver: true }),
    ]).start(() => dismissFeedback());
  };

  const handleSubmit = async () => {
    if (!activeType || rating < 1 || submitting) return;
    setSubmitting(true);

    // Awaited, and the thanks withheld until it has actually landed. This used
    // to be fired and forgotten, so "Feedback sent" was shown for a request
    // that had not been made yet and would have said the same for one that
    // failed. Nothing is stored anywhere, so a submission the user was thanked
    // for and the server never took is simply gone.
    const sent = await submitFeedback({
      type: activeType,
      prompt: `${t('feedback.leadIn', 'Help Holo be better for you.')} ${question}`,
      rating,
      comment: comment.trim() || null,
    });

    if (!sent) {
      // The prompt stays up with the rating and the comment still in it, so
      // trying again does not mean typing it again.
      setSubmitting(false);
      holoToast.error(
        t('feedback.failed', 'Your feedback could not be sent. Please try again.'),
        { title: t('feedback.failedTitle', 'Not sent') },
      );
      return;
    }

    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    close();
    holoToast.success(
      t('feedback.thanks', 'Thank you! Your feedback helps Holo improve.'),
      { emoji: '💚', title: t('feedback.thanksTitle', 'Feedback sent') },
    );
  };

  if (!activeType || !meta) return null;

  const cardBg = isLight ? 'rgba(255,255,255,0.98)' : 'rgba(26,26,26,0.98)';
  const titleColor = isLight ? '#1A2634' : '#FFFFFF';
  const subtitleColor = isLight ? '#5A6B7A' : 'rgba(255,255,255,0.7)';
  const inputBg = isLight ? '#F5F7FA' : 'rgba(255,255,255,0.06)';
  const inputBorder = isLight ? '#DDE3EA' : 'rgba(255,255,255,0.12)';
  const accent = colors.deepTurquoise;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      <Animated.View style={[styles.backdrop, { opacity: bgOpacity, backgroundColor: isLight ? 'rgba(0,0,0,0.35)' : 'rgba(0,0,0,0.6)' }]} />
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
              transform: [{ scale: cardScale }, { translateY: cardTranslate }],
            },
          ]}
        >
          {/* Close (X) */}
          <TouchableOpacity style={styles.closeBtn} onPress={close} hitSlop={10} accessibilityLabel={t('common.close', 'Close')}>
            <Text style={[styles.closeText, { color: subtitleColor }]}>✕</Text>
          </TouchableOpacity>

          {/* Holo avatar + emoji badge */}
          <View style={styles.avatarWrap}>
            <HoloHologram size={72} intensity={0.95} interactive={false} animationState="talking" />
            <View style={[styles.emojiBadge, { backgroundColor: accent + (isLight ? '18' : '28'), borderColor: cardBg }]}>
              <HoloEmoji emoji={meta.emoji} size={24} />
            </View>
          </View>

          <Text style={[styles.leadIn, { color: accent }]}>
            {t('feedback.leadIn', 'Help Holo be better for you.')}
          </Text>
          <Text style={[styles.question, { color: titleColor }]}>{question}</Text>

          <StarRating value={rating} onChange={setRating} size={38} style={styles.stars} />

          <TextInput
            style={[styles.input, { backgroundColor: inputBg, borderColor: inputBorder, color: titleColor }]}
            placeholder={t('feedback.commentPlaceholder', 'Add a comment (optional)')}
            placeholderTextColor={subtitleColor}
            value={comment}
            onChangeText={setComment}
            multiline
            maxLength={1000}
            textAlignVertical="top"
            autoComplete="off"
            textContentType="none"
            importantForAutofill="no"
          />

          <TouchableOpacity
            style={[
              styles.submitBtn,
              { backgroundColor: rating >= 1 ? accent : (isLight ? '#C7D0DA' : 'rgba(255,255,255,0.15)') },
            ]}
            onPress={handleSubmit}
            disabled={rating < 1 || submitting}
            activeOpacity={0.85}
          >
            <Text style={styles.submitText}>{t('feedback.send', 'Send feedback')}</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.skipBtn} onPress={close} activeOpacity={0.7}>
            <Text style={[styles.skipText, { color: subtitleColor }]}>{t('feedback.notNow', 'Not now')}</Text>
          </TouchableOpacity>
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
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 28,
    borderWidth: 1.5,
    alignItems: 'center',
    paddingTop: 22,
    paddingBottom: 18,
    paddingHorizontal: 22,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.18, shadowRadius: 28 },
      android: { elevation: 14 },
    }),
  },
  closeBtn: {
    position: 'absolute',
    top: 12,
    right: 14,
    zIndex: 2,
    padding: 4,
  },
  closeText: {
    fontSize: 18,
    fontWeight: '600',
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
  leadIn: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: 0.2,
    marginBottom: 4,
  },
  question: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 24,
  },
  stars: {
    marginBottom: 16,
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
    marginBottom: 14,
  },
  submitBtn: {
    width: '100%',
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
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

export default FeedbackPrompt;
