/**
 * The Home hand tour and the full-app guide steps (`features/tour/steps.ts`)
 * are for new accounts. An account past its first week has them marked seen
 * once, in one write, so it never sees them; "Restart guide" still brings them
 * back, because the markers below are not tour steps and stay.
 */

import { useEffect } from 'react';
import { useTourStore } from '@/features/tour/useTourStore';
import { HOME_LEAD_STEP_IDS } from '@/features/tour/steps';
import { inFirstWeek } from './quest';
import { useFirstWeek } from './progress';

export const HOME_TOUR_STEP_IDS = HOME_LEAD_STEP_IDS;
const BASELINE_ID = 'firstweek.home_tour_baseline';

export const GUIDE_V2_STEP_IDS = [
  'home.streak', 'home.firstWeek', 'home.editHome', 'home.widgetHolo', 'home.kcal', 'home.activity',
  'home.recipePick', 'home.shoppingList', 'home.mealPlan', 'home.analytics',
  'inventory.storage', 'inventory.expiring', 'inventory.recentlyDeleted', 'inventory.holo',
  'itemDetail.card', 'itemDetail.edit', 'itemDetail.nutrition', 'itemDetail.markUsed',
  'addItem.receipt', 'scan.multi',
  'recipes.pick', 'recipes.fromFridge', 'recipes.planWeek', 'recipes.lightDinners', 'recipes.forYou',
  'recipes.library', 'recipes.favorites',
  'recipeDetail.servings', 'recipeDetail.ingredients', 'recipeDetail.addMissing', 'recipeDetail.customize',
  'recipeDetail.another', 'recipeDetail.favorite', 'recipeDetail.planHeader',
  'shopping.voice', 'shopping.itemRow', 'shopping.startShopping', 'shopping.addToFridge', 'shopping.moreMenu',
  'chat.topics', 'chat.history',
  'profile.level', 'profile.tabs', 'profile.streak', 'profile.myRecipes', 'profile.plan', 'profile.included',
  'profile.diet', 'profile.notifications', 'profile.appearance', 'profile.allSettings',
  'achievements.rank', 'achievements.tabs', 'achievements.badges',
  'analytics.period', 'analytics.summary', 'analytics.areas', 'analytics.ask',
  'kcal.segment', 'kcal.ring', 'kcal.photo', 'kcal.log', 'kcal.slots',
  'mealPlanWeek.generate', 'mealPlanWeek.kcal', 'mealPlanWeek.slot',
  'rescue.card', 'rescue.actions', 'rescue.pocket',
  'firstWeek.days', 'firstWeek.learn',
  'streakRecipes.timeline',
  'editHome.rows', 'editHome.more',
] as const;
const GUIDE_V2_BASELINE_ID = 'firstweek.guide_v2_baseline';

/** Holo's three Academy steps (16 Nov): for new accounts; an account past its first week has them marked seen. */
export const ACADEMY_TOUR_STEP_IDS = ['home.academy', 'home.academyLesson', 'home.academyCertificates'] as const;
const ACADEMY_BASELINE_ID = 'firstweek.academy_tour_baseline';

const BASELINES: readonly { marker: string; ids: readonly string[] }[] = [
  { marker: BASELINE_ID, ids: HOME_TOUR_STEP_IDS },
  { marker: GUIDE_V2_BASELINE_ID, ids: GUIDE_V2_STEP_IDS },
  { marker: ACADEMY_BASELINE_ID, ids: ACADEMY_TOUR_STEP_IDS },
];
const BASELINED_IDS = new Set(BASELINES.flatMap((b) => b.ids));

/** Ids to mark seen for this account, ending with a marker; empty when there is nothing to do. */
export function homeTourIdsToMark(createdAtIso: string | null | undefined, seen: readonly string[], now: Date = new Date()): string[] {
  if (inFirstWeek(createdAtIso, now)) return [];
  const steps: string[] = [];
  const markers: string[] = [];
  for (const b of BASELINES) {
    if (seen.includes(b.marker)) continue;
    steps.push(...b.ids.filter((id) => !seen.includes(id)));
    markers.push(b.marker);
  }
  return markers.length ? [...steps, ...markers] : [];
}

export function useHomeTourBaseline(): void {
  const { createdAt, ready, seen } = useFirstWeek();
  useEffect(() => {
    if (!ready) return;
    const ids = homeTourIdsToMark(createdAt, seen);
    if (!ids.length) return;
    const rest = ids.slice(0, -1);
    if (rest.length) useTourStore.setState((s) => ({ seenStepIds: [...s.seenStepIds, ...rest.filter((id) => !s.seenStepIds.includes(id))] }));
    // One server write carrying the whole set.
    useTourStore.getState().markSeen(ids[ids.length - 1]);
    const active = useTourStore.getState().active;
    if (active?.stepIds.some((id) => BASELINED_IDS.has(id))) useTourStore.getState().endChapter();
  }, [ready, createdAt, seen]);
}
