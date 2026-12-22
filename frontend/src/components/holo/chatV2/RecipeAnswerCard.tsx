/**
 * Chat v2 recipe answer (mockup `chat-02-fridge-recipes`): a picture tile with
 * the title, "15 min · 420 kcal" and "Uses 4 of yours", then Cook it / More
 * ideas. Cook it opens the same recipe view the legacy card did; More ideas is
 * a follow-up Holo answers on the next turn; the missing ingredients go to the
 * list through the shared quick-action runner (same Standard gate).
 *
 * Calories here are the server's figure for the dish; nothing is computed on
 * the client and nothing is written until the user taps.
 */
import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import type { RootStackParamList } from '@/navigation/types';
import { useRecipeStore, type Recipe } from '@/store/useRecipeStore';
import { resolveImageUrl } from '@/services/api';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { parseIngredientAmount } from '@/utils/ingredientAmount';
import { borderRadius, spacing, textStyles } from '@/theme';
import { recipeKcalPer100g } from '@/utils/mealNutrition';
import { recipeTimeKcalMeta } from '@/utils/recipeCardMeta';
import type { HoloQuickAction } from '@/components/holo/HoloQuickActions';
import { AnswerActions, AnswerLink, useChatV2Palette } from './AnswerPrimitives';

export interface RecipeAnswer {
  recipe_id?: string;
  image_url?: string;
  title: string;
  time_min?: number;
  difficulty?: string;
  servings?: number;
  calories?: number | null;
  calories_per_100g?: number | null;
  total_weight_g?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fats?: number | null;
  why_this?: string;
  ingredients_have?: string[];
  ingredients_need_to_buy?: string[];
  steps_short?: string[];
  tips?: string[];
}

interface Props {
  recipe: RecipeAnswer;
  /** Sends "Suggest something else" as the next turn. Without it the button is left out. */
  onMoreIdeas?: () => void;
  /** Adds the missing ingredients to the list (shared runner, Standard gate). */
  onQuickAction?: (action: HoloQuickAction) => void | Promise<void>;
  testID?: string;
}

/** The recipe object the detail screen needs, from the card's fields (unchanged from the legacy card). */
export function recipeFromAnswer(recipe: RecipeAnswer, imageUrl: string | null, fallbackTitle: string): Recipe {
  const have = recipe.ingredients_have ?? [];
  const buy = recipe.ingredients_need_to_buy ?? [];
  const steps = recipe.steps_short ?? [];
  return {
    id: recipe.recipe_id || recipe.title || 'default',
    title: recipe.title || fallbackTitle,
    description: recipe.why_this || '',
    image_url: imageUrl || '',
    servings: recipe.servings || 2,
    calories: recipe.calories ?? null,
    calories_per_100g: recipe.calories_per_100g ?? null,
    total_weight_g: recipe.total_weight_g ?? null,
    protein: recipe.protein ?? null,
    carbs: recipe.carbs ?? null,
    fats: recipe.fats ?? null,
    prep_time: recipe.time_min || 0,
    cook_time: 0,
    ingredients: [...have, ...buy].map(parseIngredientAmount),
    steps: steps.map((desc, idx) => ({ number: idx + 1, description: desc })),
    instructions: steps,
    tags: [],
  } as Recipe;
}

export const RecipeAnswerCard: React.FC<Props> = ({ recipe, onMoreIdeas, onQuickAction, testID = 'recipe-answer' }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const setCurrentRecipe = useRecipeStore((s) => s.setCurrentRecipe);

  const imageUrl = React.useMemo(() => (recipe.image_url ? resolveImageUrl(recipe.image_url) : null), [recipe.image_url]);
  const [imageFailed, setImageFailed] = React.useState(false);
  React.useEffect(() => setImageFailed(false), [imageUrl]);
  const fallback = React.useMemo(() => getHoloChefImage(recipe.recipe_id || recipe.title || 'default'), [recipe.recipe_id, recipe.title]);

  const have = recipe.ingredients_have?.length ?? 0;
  const buy = recipe.ingredients_need_to_buy ?? [];
  const storedPer100g = Number(recipe.calories_per_100g);
  const kcalPer100g = recipeKcalPer100g({
    calories: recipe.calories,
    servings: recipe.servings,
    total_weight_g: recipe.total_weight_g,
  }) ?? (storedPer100g > 0 ? Math.round(storedPer100g) : null);
  const meta = recipeTimeKcalMeta(t, {
    minutes: recipe.time_min,
    kcalPer100g,
    kcal: typeof recipe.calories === 'number' && recipe.calories > 0 ? Math.round(recipe.calories) : null,
  });

  const cook = React.useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const full = recipeFromAnswer(recipe, imageUrl, t('common.recipe'));
    setCurrentRecipe(full);
    navigation.navigate('RecipeDetail', { recipeId: full.id, source: 'chat' });
  }, [imageUrl, navigation, recipe, setCurrentRecipe]);

  const addMissing = React.useCallback(() => {
    void onQuickAction?.({
      id: 'shopping:add',
      label: t('holo.quickActions.addMissingToList'),
      run: { kind: 'add_to_shopping', items: buy, recipeId: recipe.recipe_id ?? null, recipeTitle: recipe.title ?? null },
    });
  }, [buy, onQuickAction, recipe.recipe_id, recipe.title, t]);

  return (
    <View testID={testID}>
      <TouchableOpacity onPress={cook} activeOpacity={0.85} accessibilityRole="button" style={[styles.tile, { backgroundColor: p.rowSurface }]} testID={`${testID}-tile`}>
        <Image
          source={imageUrl && !imageFailed ? { uri: imageUrl } : fallback}
          style={styles.image}
          resizeMode="cover"
          onError={() => setImageFailed(true)}
        />
        <View style={styles.tileBody}>
          <FitText style={[styles.title, { color: p.text }]} numberOfLines={2}>
            {recipe.title}
          </FitText>
          {meta ? <Text style={[styles.meta, { color: p.muted }]}>{meta}</Text> : null}
          {have > 0 ? (
            <Text style={[styles.uses, { color: p.primary }]} testID={`${testID}-uses`}>
              {t('holoChatV2.recipe.uses_yours', { count: have })}
            </Text>
          ) : null}
        </View>
      </TouchableOpacity>
      <AnswerActions
        primary={{ label: t('holoChatV2.recipe.cook'), onPress: cook, testID: `${testID}-cook` }}
        secondary={onMoreIdeas ? { label: t('holoChatV2.recipe.more'), onPress: onMoreIdeas, testID: `${testID}-more` } : null}
      />
      {buy.length > 0 && onQuickAction ? (
        <AnswerLink label={t('holoChatV2.recipe.add_missing', { count: buy.length })} onPress={addMissing} testID={`${testID}-add-missing`} />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  tile: { borderRadius: borderRadius.medium, overflow: 'hidden' },
  image: { width: '100%', height: 132 },
  tileBody: { padding: spacing.md },
  title: { ...textStyles.cardTitle },
  meta: { fontSize: 13, marginTop: 3 },
  uses: { fontSize: 13, fontWeight: '600', marginTop: 3 },
});
