/**
 * The numbers the Holo chat shows before any model is asked: card pills, the
 * topic header status and the empty-state opening lines. Everything comes from
 * stores the app already holds; nothing here makes a request.
 *
 * Health data stays on the phone: `stepsToday` is read for the Activity card
 * pill only, and `topicPayload` never sends anything but the rounded aggregate.
 */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useKcalStore } from '@/kcal/useKcalStore';
import { useUserStore } from '@/store/useUserStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useMealPlanStore } from '@/store/useMealPlanStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import { useActivityCache } from '@/health';
import { expiringWithin } from '@/widgets/widgets/FridgeWidget';
import { goalFromDietType } from '@/recipes/diets';
import { formatMoney, toMinor } from '@/utils/money';
import { localDate } from '@/kcal/helpers';
import { activityAggregate, type ExpiringFact, type TopicFacts } from '@/holo/topics';
import { activeNotUsual, deriveUsuals, localDayKey, useNotUsualStore, type PastList } from '@/shopping/buyAgain';

/** Products expiring inside this many days count as "soon". */
export const EXPIRING_WINDOW_DAYS = 3;

function daysUntil(iso: string, now: Date): number {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.max(0, Math.round((Date.parse(iso) - start) / 86_400_000));
}

export function useTopicFacts(): TopicFacts {
  const { t } = useTranslation();
  const kcalToday = useKcalStore((s) => s.today);
  const kcalGoal = useKcalStore((s) => s.goal);
  const settings = useUserStore((s) => s.settings);
  const inventory = useInventoryStore((s) => s.items);
  const plan = useMealPlanStore((s) => s.currentPlan);
  const lists = useShoppingListStore((s) => s.lists);
  const currentListId = useShoppingListStore((s) => s.currentListId);
  const activityToday = useActivityCache((s) => s.today);
  const familyGroups = useFamilyStore((s) => s.myGroups);
  const familyMembers = useFamilyStore((s) => s.members);
  const notUsualMarks = useNotUsualStore((s) => s.marks);
  const notUsual = useMemo(() => activeNotUsual(notUsualMarks, lists as PastList[]), [notUsualMarks, lists]);

  return useMemo(() => {
    const now = new Date();
    const today = localDate();
    const goal = goalFromDietType(settings.dietType);
    const list = lists.find((l) => l.id === currentListId) ?? lists[0];
    const currency = settings.currency?.code || 'USD';
    const expiring = expiringWithin(inventory, EXPIRING_WINDOW_DAYS, now);
    const first = expiring[0];
    const expiringFirst: ExpiringFact | null = first
      ? {
          id: first.id,
          name: first.name,
          emoji: first.emoji ?? null,
          quantity: first.quantity ?? null,
          unit: first.unit ?? null,
          daysUntil: daysUntil(first.expiration_date as string, now),
        }
      : null;
    // Lists arrive from the server with their lines, so lines present means loaded.
    const loadedLists = lists.filter((l) => Array.isArray(l.items));
    const usuals = loadedLists.length
      ? deriveUsuals(loadedLists as PastList[], localDayKey(now)).filter((u) => !notUsual.has(u.key))
      : null;
    const todaysMeals = plan?.meals.filter((m) => m.date === today) ?? [];
    const tonight = todaysMeals.find((m) => m.mealType === 'dinner');
    const firstGroup = familyGroups?.[0];
    const memberCount = firstGroup ? (familyMembers?.[firstGroup.id]?.length ?? null) : null;

    return {
      kcalTarget: kcalToday?.target ?? kcalGoal?.kcal_target ?? null,
      kcalRemaining: kcalToday?.remaining ?? null,
      kcalConsumed: kcalToday?.totals?.kcal ?? null,
      dietGoalLabel: goal ? t(`recipesV2.diet.goals.${goal}`) : null,
      inventoryCount: inventory.length,
      expiringCount: expiring.length,
      expiringFirst,
      plannedToday: todaysMeals.length,
      tonightTitle: tonight?.recipeTitle?.trim() || null,
      shoppingCount: list?.items?.filter((i) => !i.is_checked).length ?? 0,
      shoppingKnown: Array.isArray(list?.items),
      hasUsuals: usuals ? usuals.length > 0 : null,
      weeklyBudgetLabel:
        typeof settings.weeklyBudget === 'number' && settings.weeklyBudget > 0
          ? formatMoney({ amount: toMinor(settings.weeklyBudget, currency), currency })
          : null,
      activity: activityAggregate(activityToday) ?? null,
      stepsToday: typeof activityToday?.steps === 'number' ? activityToday.steps : null,
      familyCount: memberCount,
    };
  }, [t, kcalToday, kcalGoal, settings.dietType, settings.currency, settings.weeklyBudget, inventory, plan, lists, currentListId, notUsual, activityToday, familyGroups, familyMembers]);
}
