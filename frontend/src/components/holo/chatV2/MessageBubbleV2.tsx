/**
 * Chat v2 message (mockups `docs/mockups/chat`): the user's turquoise bubble on
 * the right; Holo's dark glass bubble on the left with the small Holo disc at
 * its foot. A structured answer keeps the sentence and the card inside one
 * bubble, a hairline apart. While an answer is on its way the bubble shows the
 * typing dots.
 *
 * Recipe suggestions, expiring products and shopping lists have their v2 cards
 * here; every other structured type is drawn by `renderLegacyCard`, which the
 * screens supply from the existing card set so nothing stops rendering.
 *
 * No chip row under the bubble: the screen shows the newest answer's quick
 * actions once, above the composer (`FollowUpChips`).
 */
import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ChatMessage } from '@/store/useChatStore';
import { AnswerText } from '@/components/holo/AnswerText';
import { RecipeMessageCard } from '@/components/holo/RecipeMessageCard';
import type { HoloQuickAction } from '@/components/holo/HoloQuickActions';
import { presentReportAiDialog } from '@/utils/reportAiContent';
import { borderRadius, spacing } from '@/theme';
import { HoloDisc } from './HoloDisc';
import { AnswerDivider, TypingDots, useChatV2Palette } from './AnswerPrimitives';
import { RecipeAnswerCard } from './RecipeAnswerCard';
import { ExpiringAnswerCard } from './ExpiringAnswerCard';
import { ShoppingAnswerCard } from './ShoppingAnswerCard';
import { PhotoMealAnswerCard } from './PhotoMealAnswerCard';
import { MealPlanAnswerCard, TrainingPlanAnswerCard } from './PlanAnswerCard';

export type ChatV2Message = Pick<ChatMessage, 'id' | 'role' | 'content' | 'metadata'> & {
  pending?: boolean;
  /** Worded from data and fixed templates, not by a model: no "report AI content" on it. */
  deterministic?: boolean;
};

export interface MessageBubbleV2Props {
  message: ChatV2Message;
  /** Runs a card's action (navigate, add to list, follow-up). */
  onQuickAction?: (action: HoloQuickAction) => void | Promise<void>;
  /** Sends a follow-up ("Suggest something else"). */
  onSend?: (text: string) => void | Promise<void>;
  /** The legacy card for structured types v2 does not restyle (storage, how-to, week plan…). */
  renderLegacyCard?: (message: ChatV2Message) => React.ReactNode;
  /** Which Holo picture sits beside the answer (a topic's chef or shopping Holo). */
  holoImage?: number;
  testID?: string;
}

export const MessageBubbleV2: React.FC<MessageBubbleV2Props> = React.memo(
  ({ message, onQuickAction, onSend, renderLegacyCard, holoImage, testID }) => {
    const { t } = useTranslation();
    const p = useChatV2Palette();

    const report = React.useCallback(() => {
      if (message.role !== 'assistant' || message.deterministic) return;
      presentReportAiDialog({ feature: 'holo', messageId: String(message.id ?? ''), contentExcerpt: (message.content ?? '').slice(0, 2048) });
    }, [message.id, message.role, message.content, message.deterministic]);

    if (message.role === 'user') {
      // A photo sent with the question (mockup `chat-04`): the picture sits in
      // the turquoise bubble, which frames it, with the text underneath.
      const photoUri = message.metadata?.image_uri;
      return (
        <View style={styles.userRow} testID={testID ?? `bubble-user-${message.id}`}>
          <View style={[styles.bubble, styles.userBubble, photoUri ? styles.userBubblePhoto : null, { backgroundColor: p.userBubble }]}>
            {photoUri ? <Image source={{ uri: photoUri }} style={styles.userPhoto} resizeMode="cover" testID={`${testID ?? `bubble-user-${message.id}`}-photo`} /> : null}
            {message.content ? <Text style={[styles.userText, photoUri ? styles.userTextUnderPhoto : null, { color: p.userText }]}>{message.content}</Text> : null}
          </View>
        </View>
      );
    }
    if (message.role !== 'assistant') return null;

    const content = message.content?.trim() ?? '';
    const type = message.metadata?.type;
    const data = (message.metadata?.data ?? {}) as Record<string, any>;
    const pending = !!message.pending && !content;

    let card: React.ReactNode = null;
    if (!pending && type && data) {
      if (type === 'recipe_suggestions' && data.recipe) {
        card = (
          <RecipeAnswerCard
            recipe={data.recipe}
            onMoreIdeas={onSend ? () => void onSend(t('holo.quickActions.anotherIdeaMessage')) : undefined}
            onQuickAction={onQuickAction}
          />
        );
      } else if (type === 'expiring_items' && Array.isArray(data.items)) {
        card = <ExpiringAnswerCard items={data.items} />;
      } else if (type === 'shopping_list' && data.shoppingList) {
        card = <ShoppingAnswerCard shoppingList={data.shoppingList} onQuickAction={onQuickAction} />;
      } else if (type === 'photo_meal' && data.photoMeal) {
        card = <PhotoMealAnswerCard card={data.photoMeal} photoUri={message.metadata?.image_uri} />;
      } else if (type === 'training_plan' && data.trainingPlan) {
        card = <TrainingPlanAnswerCard card={data.trainingPlan} onMeals={onSend ? () => void onSend(t('trainings.meals_ask')) : undefined} />;
      } else if (type === 'meal_plan' && data.mealPlan) {
        card = <MealPlanAnswerCard card={data.mealPlan} />;
      } else {
        // Includes a v2 type whose payload is missing its card data: the
        // legacy renderer knows the fallbacks (e.g. shopping_list without a list).
        card = renderLegacyCard?.(message) ?? null;
      }
    }

    // A plain answer written as a recipe (no structured card) keeps the
    // existing recipe reader inside the bubble.
    const readsAsRecipe = !card && !pending && (content.includes('Ingredients:') || content.includes('Steps:'));

    if (!pending && !content && !card) return null;

    return (
      <View style={styles.holoRow} testID={testID ?? `bubble-holo-${message.id}`}>
        <HoloDisc size={42} fill={0.86} imageSource={holoImage} style={styles.avatar} />
        <TouchableOpacity
          activeOpacity={0.9}
          onLongPress={message.deterministic ? undefined : report}
          disabled={pending}
          accessibilityHint={message.deterministic ? undefined : t('holo.reportResponseHint')}
          style={[styles.bubble, styles.holoBubble, card ? styles.holoBubbleWide : null, { backgroundColor: p.holoBubble, borderColor: p.holoBubbleBorder }]}
        >
          {pending ? (
            <TypingDots testID={`${testID ?? 'bubble'}-typing`} />
          ) : readsAsRecipe ? (
            <RecipeMessageCard content={content} imageUrl={message.metadata?.image_url} isStreaming={message.pending} />
          ) : (
            <>
              {content ? <AnswerText content={content} textColor={p.text} accentColor={p.primary} textStyle={styles.holoText} /> : null}
              {content && card ? <AnswerDivider /> : null}
              {card}
            </>
          )}
        </TouchableOpacity>
      </View>
    );
  },
  (a, b) =>
    a.message.id === b.message.id &&
    a.message.content === b.message.content &&
    a.message.pending === b.message.pending &&
    a.message.deterministic === b.message.deterministic &&
    a.message.metadata === b.message.metadata &&
    a.onQuickAction === b.onQuickAction &&
    a.onSend === b.onSend &&
    a.renderLegacyCard === b.renderLegacyCard &&
    a.holoImage === b.holoImage
);

const styles = StyleSheet.create({
  userRow: { flexDirection: 'row', justifyContent: 'flex-end', marginBottom: spacing.md },
  holoRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, marginBottom: spacing.md },
  avatar: { marginBottom: 2 },
  bubble: { paddingHorizontal: spacing.base, paddingVertical: spacing.md, borderRadius: borderRadius.large - 4 },
  userBubble: { maxWidth: '82%', borderBottomRightRadius: 6 },
  // Photo bubble: the padding shrinks to a frame around the picture (mockup chat-04).
  userBubblePhoto: { paddingHorizontal: 4, paddingVertical: 4 },
  userPhoto: { width: 200, height: 150, borderRadius: borderRadius.large - 8 },
  userTextUnderPhoto: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.sm, maxWidth: 200 },
  holoBubble: { flexShrink: 1, maxWidth: '88%', borderWidth: 1, borderBottomLeftRadius: 6 },
  holoBubbleWide: { flex: 1, maxWidth: undefined },
  userText: { fontSize: 16, lineHeight: 22 },
  holoText: { fontSize: 16, lineHeight: 23 },
});
