import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { borderRadius } from '@/theme/borderRadius';
import { getChatCardStyle, getEnhancedShadow } from '@/utils/glassmorphism';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import type { ThreadMessage } from '@/services/trainerApi';
import { parseBody } from './trainerThreadFormat';

type Props = {
  message: ThreadMessage;
  onPreview: () => void;
};

export const TrainerThreadCard: React.FC<Props> = ({ message, onPreview }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const reduceMotion = useReduceMotion();
  const body = parseBody(message);
  const acted = Boolean(message.clientAction);
  const cardType = message.cardType ?? 'recipe';

  const shadow = reduceMotion ? {} : getEnhancedShadow();

  let kicker = t('trainer.card.recipe');
  let title = body.title?.trim() || t('trainer.card.recipe');
  let meta: string | null = null;

  if (cardType === 'meal_plan') {
    kicker = t('trainer.card.mealPlan');
    title = body.title?.trim() || kicker;
    if (body.days != null && body.meals != null) {
      meta = t('trainer.card.metaPlan', {
        count: body.days,
        meals: t('trainer.card.mealsCount', { count: body.meals }),
        fridge: body.fridge_meals ?? 0,
      });
    } else if (body.kcal != null) {
      meta = t('trainer.card.planSubtitle', {
        kcal: body.kcal,
        count: body.fridge_meals ?? 0,
      });
    }
  } else if (cardType === 'recipe') {
    kicker = t('trainer.card.recipeFromTrainer');
    title = body.title?.trim() || t('trainer.card.recipe');
    if (body.minutes != null && body.protein_g != null) {
      meta = t('trainer.card.metaRecipe', { minutes: body.minutes, protein: body.protein_g });
    }
  } else if (cardType === 'shopping_items') {
    kicker = t('trainer.card.shopping');
    const first = body.items?.[0]?.name;
    title = first?.trim() || kicker;
    const n = body.items?.length ?? 0;
    meta = n > 1 ? t('trainer.card.items', { count: n }) : null;
  } else if (cardType === 'workout_note') {
    kicker = t('trainer.card.workoutNote');
    title = body.title?.trim() || body.note?.trim() || kicker;
  } else if (cardType === 'product_advice') {
    kicker = t('trainer.card.productAdvice');
    title = body.title?.trim() || body.note?.trim() || kicker;
  }

  return (
    <View
      style={[
        styles.wrap,
        getChatCardStyle(isLight),
        {
          borderColor: isLight ? 'rgba(50, 192, 181, 0.35)' : 'rgba(50, 192, 181, 0.4)',
          shadowColor: colors.glowTurquoise,
          shadowOpacity: reduceMotion ? 0 : 0.35,
          shadowRadius: reduceMotion ? 0 : 12,
        },
        shadow,
      ]}
    >
      {body.image_url ? (
        <Image source={{ uri: body.image_url }} style={styles.hero} resizeMode="cover" accessibilityIgnoresInvertColors />
      ) : null}
      <Text style={[styles.kicker, { color: colors.deepTurquoise }]}>{kicker.toUpperCase()}</Text>
      {/* 18 Dec 2026: no second line that only repeats the kicker. */}
      {title.trim().toLowerCase() !== kicker.trim().toLowerCase() ? (
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      ) : null}
      {meta ? (
        <Text style={[styles.meta, { color: colors.textSecondary }]} numberOfLines={2}>
          {meta}
        </Text>
      ) : null}
      {acted ? (
        // 18 Dec 2026: a card the client passed on says so, never "Added".
        message.clientAction === 'dismissed' ? (
          <View style={styles.addedRow} accessibilityLabel={t('trainer.thread.dismissed')}>
            <Ionicons name="remove-circle-outline" size={16} color={colors.textSecondary} />
            <Text style={[styles.addedText, { color: colors.textSecondary }]}>{t('trainer.thread.dismissed')}</Text>
          </View>
        ) : (
          <View style={styles.addedRow} accessibilityLabel={t('trainer.thread.added')}>
            <Ionicons name="checkmark-circle" size={16} color={colors.deepTurquoise} />
            <Text style={[styles.addedText, { color: colors.deepTurquoise }]}>{t('trainer.thread.added')}</Text>
          </View>
        )
      ) : (
        <TouchableOpacity
          onPress={onPreview}
          activeOpacity={0.85}
          style={[
            styles.previewBtn,
            {
              borderColor: isLight ? 'rgba(50, 192, 181, 0.45)' : 'rgba(50, 192, 181, 0.5)',
              backgroundColor: isLight ? 'rgba(50, 192, 181, 0.08)' : 'rgba(255, 255, 255, 0.06)',
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={t('trainer.card.preview')}
        >
          <Text style={[styles.previewText, { color: colors.text }]}>{t('trainer.card.preview')}</Text>
        </TouchableOpacity>
      )}
      <Text style={[styles.from, { color: colors.textTertiary }]}>{t('trainer.card.from')}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    maxWidth: '88%',
    borderRadius: borderRadius.large,
    padding: spacing.base,
    gap: spacing.sm,
  },
  hero: {
    width: '100%',
    height: 140,
    borderRadius: borderRadius.medium,
    marginBottom: spacing.xs,
  },
  kicker: {
    fontSize: typography.fontSize.micro,
    fontWeight: typography.fontWeight.semiBold,
    letterSpacing: 0.6,
  },
  title: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.semiBold,
  },
  meta: {
    fontSize: typography.fontSize.caption,
    lineHeight: typography.lineHeight.caption,
  },
  previewBtn: {
    marginTop: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.round,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  previewText: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.semiBold,
  },
  addedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  addedText: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.semiBold,
  },
  from: {
    fontSize: typography.fontSize.micro,
    marginTop: spacing.xs,
  },
});
