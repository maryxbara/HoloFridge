import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { borderRadius } from '@/theme/borderRadius';
import { getChatBubbleStyle } from '@/utils/glassmorphism';
import { COACH_LESSON_CARD, coachLessonOn } from '@/academy/v3/coachLesson';
import type { ThreadMessage } from '@/services/trainerApi';
import { parseBody } from './trainerThreadFormat';

type Props = {
  message: ThreadMessage;
  onPreview: () => void;
};

type Kind = { label: string; icon: React.ComponentProps<typeof Ionicons>['name'] };

const KINDS: Record<string, Kind> = {
  recipe: { label: 'recipe', icon: 'restaurant-outline' },
  shopping_items: { label: 'shopping', icon: 'cart-outline' },
  [COACH_LESSON_CARD]: { label: 'lesson', icon: 'school-outline' },
  meal_plan: { label: 'plan', icon: 'calendar-outline' },
  workout_note: { label: 'note', icon: 'barbell-outline' },
  product_advice: { label: 'advice', icon: 'pricetag-outline' },
};

/**
 * A shared item in the Coach Line chat: one compact row (tile, label, title,
 * meta, status chip). The whole card opens the preview until it is added.
 */
export const TrainerLineCard: React.FC<Props> = ({ message, onPreview }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const isLight = colors.scheme === 'light';
  const body = parseBody(message);
  const acted = Boolean(message.clientAction);
  const cardType = message.cardType ?? 'recipe';

  if (cardType === COACH_LESSON_CARD && !coachLessonOn()) return null;
  const kind = KINDS[cardType] ?? KINDS.recipe!;
  const label = t(`trainer.card.label.${kind.label}`);

  let title = body.title?.trim() || label;
  let meta: string | null = null;
  if (cardType === 'recipe') {
    if (body.minutes != null && body.protein_g != null) {
      meta = t('trainer.card.metaRecipe', { minutes: body.minutes, protein: body.protein_g });
    }
  } else if (cardType === 'shopping_items') {
    title = body.items?.[0]?.name?.trim() || label;
    const n = body.items?.length ?? 0;
    meta = n > 1 ? t('trainer.card.items', { count: n }) : null;
  } else if (cardType === 'meal_plan') {
    if (body.days != null && body.meals != null) {
      meta = t('trainer.card.metaPlan', {
        count: body.days,
        meals: t('trainer.card.mealsCount', { count: body.meals }),
        fridge: body.fridge_meals ?? 0,
      });
    } else if (body.kcal != null) {
      meta = t('trainer.card.planSubtitle', { kcal: body.kcal, count: body.fridge_meals ?? 0 });
    }
  } else if (cardType === 'workout_note' || cardType === 'product_advice') {
    title = body.title?.trim() || body.note?.trim() || label;
  }

  const muted = colors.textSecondary;
  const content = (
    <>
      {body.image_url ? (
        <Image source={{ uri: body.image_url }} style={styles.tile} resizeMode="cover" accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.tile, styles.iconTile, getChatBubbleStyle(isLight), { borderColor: colors.cardBorder }]}>
          <Ionicons name={kind.icon} size={26} color={muted} />
        </View>
      )}
      <View style={styles.body}>
        <Text style={[styles.label, { color: muted }]} numberOfLines={1}>{label.toUpperCase()}</Text>
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{title}</Text>
        {meta ? <Text style={[styles.meta, { color: muted }]} numberOfLines={1}>{meta}</Text> : null}
      </View>
      {acted ? (
        <View style={[styles.chip, { backgroundColor: colors.deepTurquoise }]} testID="trainer-line-card-added">
          <Ionicons name="checkmark" size={12} color="#0a0a0a" />
          <Text style={[styles.chipText, { color: '#0a0a0a' }]}>{t('trainer.thread.added')}</Text>
        </View>
      ) : (
        <View style={[styles.chip, { borderWidth: 1, borderColor: colors.cardBorder }]} testID="trainer-line-card-view">
          <Text style={[styles.chipText, { color: colors.text }]}>{t('trainer.card.view')}</Text>
        </View>
      )}
    </>
  );

  const surface = [styles.card, getChatBubbleStyle(isLight), { borderColor: colors.cardBorder }];
  if (acted) {
    return (
      <View style={surface} testID="trainer-line-card" accessibilityLabel={`${label}. ${title}. ${t('trainer.thread.added')}`}>
        {content}
      </View>
    );
  }
  return (
    <TouchableOpacity
      style={surface}
      onPress={onPreview}
      activeOpacity={0.85}
      testID="trainer-line-card"
      accessibilityRole="button"
      accessibilityLabel={`${label}. ${title}. ${t('trainer.card.view')}`}
    >
      {content}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    width: '88%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: borderRadius.large,
  },
  tile: { width: 72, height: 72, borderRadius: borderRadius.medium },
  iconTile: { alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0, gap: 2 },
  label: { fontSize: typography.fontSize.micro, fontWeight: typography.fontWeight.semiBold, letterSpacing: 1 },
  title: { fontSize: typography.fontSize.body, fontWeight: typography.fontWeight.semiBold },
  meta: { fontSize: typography.fontSize.caption },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    height: 26,
    borderRadius: 13,
  },
  chipText: { fontSize: typography.fontSize.micro, fontWeight: typography.fontWeight.semiBold },
});
