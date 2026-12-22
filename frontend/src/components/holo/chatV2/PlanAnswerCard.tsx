/**
 * Chat v2 plan answer (mockup G1, 17 Nov 2026): a training plan from the
 * Legram exercise library or a meal week from Holo's recipe library, as the
 * backend's plan library chose it. Each day is one row; a tap opens its
 * exercises or meals. A meal opens its recipe, with its photo (recipes_core,
 * the served library, so every meal opens on the recipe page). The note under the card names
 * the source and its count, nothing else is claimed.
 */
import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { spacing } from '@/theme';
import { AnswerNote, AnswerRow, useChatV2Palette } from './AnswerPrimitives';
import { TrainingPlanCard as LegramPlanCard } from '@/components/trainings/TrainingPlanCard';
import { Pill } from '@/components/lux/kit';
import { PLAN_DAYS, isMealSlot, useCookingPlanStore } from '@/store/useCookingPlanStore';
import { useLeavePanel } from './ChatPanelContext';

interface PlanItem {
  ref: string;
  name: string;
  sets: number;
  reps: string;
  rest_s: number;
  finisher?: boolean;
}
export interface TrainingPlanCard {
  type: 'training_plan';
  plan: {
    id: string;
    goal: string;
    level: string;
    place: string;
    days_per_week: number;
    weeks: number;
    days: { kind: string; items: PlanItem[]; minutes: number }[];
  };
  source?: { title: string; count: number };
}
interface MealRecipe {
  id: string;
  title: string;
  kcal: number;
  protein: number | null;
  image_url: string | null;
}
export interface MealPlanCard {
  type: 'meal_plan';
  week: {
    template: { id: string; kcal: number; diet: string; meals: number };
    days: { day: number; meals: { slot: string; target: number; recipe: MealRecipe | null }[]; kcal: number; protein: number }[];
    pool: Record<string, number>;
  };
}

const known = (t: (k: string, o?: any) => string, key: string, fallback: string) => {
  const v = t(key, { defaultValue: '' });
  return v || fallback;
};

/** A meal's photo; without one, a calm surface — recipes never show Holo art (25 Nov 2026). */
const MealPhoto: React.FC<{ recipe: MealRecipe | null; size: number }> = ({ recipe, size }) => {
  const p = useChatV2Palette();
  const box = { width: size, height: size, borderRadius: size * 0.26, backgroundColor: p.rowSurface };
  if (!recipe?.image_url) return <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}><Ionicons name="restaurant-outline" size={size * 0.38} color={p.muted} /></View>;
  return <Image source={{ uri: recipe.image_url }} style={box} resizeMode="cover" accessibilityIgnoresInvertColors />;
};

/** The day row: its meals' photos, slightly overlapped. */
const DayPhotos: React.FC<{ meals: { recipe: MealRecipe | null }[] }> = ({ meals }) => {
  const p = useChatV2Palette();
  const shown = meals.filter((m) => m.recipe).slice(0, 3);
  return (
    // 34 px photos with a 2 px ring, overlapped 14 px: the row reserves their full width so "Day N" is never covered.
    <View style={[styles.stack, { width: shown.length ? shown.length * 38 - (shown.length - 1) * 14 : 38 }]}>
      {shown.map((m, i) => (
        <View key={m.recipe!.id} style={[styles.stackItem, { marginLeft: i ? -14 : 0, borderColor: p.holoBubble, zIndex: 3 - i }]}>
          <MealPhoto recipe={m.recipe} size={34} />
        </View>
      ))}
    </View>
  );
};

export const TrainingPlanAnswerCard: React.FC<{ card: TrainingPlanCard; onMeals?: () => void; testID?: string }> = ({ card, onMeals, testID = 'plan-training' }) => {
  if (!card?.plan || !Array.isArray(card.plan.days) || card.plan.days.length === 0) return null;
  return <LegramPlanCard plan={card.plan as any} source={card.source ?? null} onMeals={onMeals} testID={testID} />;
};

export const MealPlanAnswerCard: React.FC<{ card: MealPlanCard; testID?: string }> = ({ card, testID = 'plan-meals' }) => {
  const { t } = useTranslation();
  const p = useChatV2Palette();
  const navigation = useNavigation<any>();
  const leavePanel = useLeavePanel();
  const [open, setOpen] = useState<number | null>(0);
  const [added, setAdded] = useState<'ok' | 'full' | 'none' | null>(null);
  const week = card?.week;
  if (!week || !Array.isArray(week.days) || week.days.length === 0) return null;

  const diet = known(t, `holoChatV2.plan.diet.${week.template.diet}`, week.template.diet);
  const pool = Object.values(week.pool ?? {}).reduce((s, n) => s + (Number(n) || 0), 0);
  const openRecipe = (id: string) => leavePanel(() => navigation.navigate('RecipeDetail', { recipeId: id, source: 'holo_plan' }));
  // 25 Nov 2026 (Mariia): add the week straight into my meal plan from the chat, then open it.
  const addWeek = () => {
    const add = useCookingPlanStore.getState().addToPlan;
    let added = 0;
    let full = false;
    for (const d of week.days) {
      const day = PLAN_DAYS[(d.day - 1) % 7];
      for (const m of d.meals) {
        if (!m.recipe || full) continue;
        const recipe = { id: m.recipe.id, title: m.recipe.title, image_url: m.recipe.image_url, calories: m.recipe.kcal, protein: m.recipe.protein } as any;
        if (add(recipe, day, isMealSlot(m.slot) ? m.slot : undefined)) added++;
        else full = true;
      }
    }
    setAdded(full ? 'full' : added > 0 ? 'ok' : 'none');
  };
  const openPlan = () => leavePanel(() => navigation.navigate('MealPlanWeek'));

  return (
    <View testID={testID}>
      <Text style={[styles.eyebrow, { color: p.muted }]}>{diet.toUpperCase()}</Text>
      <Text style={[styles.title, { color: p.text }]}>{t('holoChatV2.plan.meals_title', { kcal: week.template.kcal })}</Text>
      <Text style={[styles.meta, { color: p.muted }]}>{t('holoChatV2.plan.meals_meta', { count: week.template.meals })}</Text>
      {week.days.map((day, i) => {
        const expanded = open === i;
        return (
          <View key={`d${day.day}`}>
            <AnswerRow
              thumbnail={<DayPhotos meals={day.meals} />}
              title={t('holoChatV2.plan.meal_day', { n: day.day })}
              detail={t('holoChatV2.plan.meal_day_detail', { kcal: day.kcal, protein: day.protein })}
              divider={!expanded && i < week.days.length - 1}
              onPress={() => setOpen(expanded ? null : i)}
              testID={`${testID}-day-${i}`}
            />
            {expanded ? (
              <View style={[styles.list, { borderLeftColor: p.hairline }]}>
                {day.meals.map((m) => (
                  <AnswerRow
                    key={m.slot}
                    eyebrow={known(t, `holoChatV2.plan.slot.${m.slot}`, m.slot).toUpperCase()}
                    thumbnail={<MealPhoto recipe={m.recipe} size={64} />}
                    right={m.recipe ? <Ionicons name="chevron-forward" size={16} color={p.muted} /> : undefined}
                    title={m.recipe ? m.recipe.title : t('holoChatV2.plan.no_recipe')}
                    detail={m.recipe ? t('holoChatV2.plan.meal_detail', { kcal: m.recipe.kcal }) : undefined}
                    divider={false}
                    onPress={m.recipe ? () => openRecipe(m.recipe!.id) : undefined}
                    testID={`${testID}-day-${i}-${m.slot}`}
                  />
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
      <View style={styles.actions}>
        {added === 'ok' || added === 'full' ? (
          <Pill small label={t('holoChatV2.plan.open_meal_plan')} onPress={openPlan} testID={`${testID}-open`} style={styles.btn} />
        ) : (
          <Pill small icon="plus" label={t('holoChatV2.plan.add_week')} onPress={addWeek} testID={`${testID}-add`} style={styles.btn} />
        )}
      </View>
      {added === 'ok' ? <Text style={[styles.addedNote, { color: p.muted }]}>{t('holoChatV2.plan.added_week')}</Text> : null}
      {added === 'full' ? <Text style={[styles.addedNote, { color: p.muted }]}>{t('holoChatV2.plan.added_partly')}</Text> : null}
      <AnswerNote text={t('holoChatV2.plan.meals_source', { count: pool })} testID={`${testID}-source`} />
    </View>
  );
};

const styles = StyleSheet.create({
  eyebrow: { fontSize: 11, letterSpacing: 1.6, fontWeight: '600', marginBottom: 4 },
  title: { fontSize: 20, fontWeight: '600', letterSpacing: -0.2 },
  meta: { fontSize: 13, marginTop: 2, marginBottom: spacing.sm },
  list: { marginLeft: 18, paddingLeft: spacing.md, borderLeftWidth: StyleSheet.hairlineWidth, marginBottom: spacing.sm },
  item: { paddingVertical: 6 },
  stack: { flexDirection: 'row', flexShrink: 0 },
  stackItem: { borderWidth: 2, borderRadius: 12 },
  itemName: { fontSize: 14, fontWeight: '500' },
  itemMeta: { fontSize: 12, marginTop: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing.sm },
  btn: { height: 40, paddingHorizontal: 16, flexGrow: 1, maxWidth: '100%' },
  addedNote: { fontSize: 12, marginTop: 6 },
});
