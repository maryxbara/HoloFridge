/**
 * Where each widget deep-links (A4: "Every widget deep-links into its page").
 * One place to edit when a later session adds a route (S4 KcalDay, S7
 * HealthConnect, S9 Recipes pick), so the widgets themselves stay untouched.
 */

import type { StackNavigationProp } from '@react-navigation/stack';
import type { RootStackParamList } from '@/navigation/types';
import type { WidgetKey } from './registry';
import { openHealthConnection } from '@/health/flow';
import { isFeatureEnabled } from '@/services/featureFlags';

type Nav = StackNavigationProp<RootStackParamList>;

/** S15: with Home v2 the fridge is its own page; before that it is the Home tab. */
export function openInventory(nav: Nav, params?: { openExpiring?: boolean; openSearch?: boolean; storage?: 'fridge' | 'freezer' | 'pantry' | 'longTerm' }): void {
  if (isFeatureEnabled('home_v2')) nav.navigate('Inventory', params);
  else nav.popTo('Main', { screen: 'Home', params });
}

export const WIDGET_LINKS: Record<WidgetKey, (nav: Nav) => void> = {
  fridge: (nav) => openInventory(nav),
  shopping: (nav) => nav.popTo('Main', { screen: 'ShoppingList' }),
  recipes: (nav) => nav.popTo('Main', { screen: 'Recipes' }),
  kcal: (nav) => nav.navigate('KcalDay'),
  // 13 Oct: the Activity page (today, the week, logged workouts, the weight goal); its empty state still connects.
  activity: (nav) => nav.navigate('Activity'),
  // The plan on the Recipes page (10 Oct, Mariia); Holo's week picker (`MealPlanWeek`) is reached from "Plan my week".
  meal_plan: (nav) => nav.popTo('Main', { screen: 'Recipes', params: { tab: 'mealPlan' } }),
  // 12 Oct: the Analytics widget opens the Analytics page; its "Open ›" opens the tab's own screen.
  analytics: (nav) => nav.navigate('Analytics'),
  water: (nav) => nav.popTo('Main', { screen: 'Home' }),
  weight: (nav) => nav.popTo('Main', { screen: 'Profile' }),
  sleep: (nav) => nav.popTo('Main', { screen: 'Profile' }),
  coach_workout: (nav) => nav.navigate('CoachSpace', { tab: 'today' }),
  coach_meals: (nav) => nav.navigate('CoachSpace', { tab: 'plan' }),
  coach_session: (nav) => nav.navigate('CoachSpace', { tab: 'today' }),
  coach_progress: (nav) => nav.navigate('CoachSpace', { tab: 'progress' }),
  my_coach: (nav) => nav.navigate('MyCoach'),
  academy: (nav) => nav.navigate('AcademyPath'),
  today: (nav) => openInventory(nav),
  coach: (nav) => nav.navigate('CoachSpace', { tab: 'today' }),
  use_soon: (nav) => openInventory(nav, { openExpiring: true }),
};

/** Secondary actions shown in the empty / data states. */
export const WIDGET_ACTIONS = {
  /** S21: Holo picks seven days from the library on the week page. */
  planWeek: (nav: Nav) => (isFeatureEnabled('meal_plan_v2') ? nav.navigate('MealPlanWeek') : nav.popTo('Main', { screen: 'Recipes', params: { tab: 'mealPlan' } })),
  fridgeUseThem: (nav: Nav) => nav.popTo('Main', { screen: 'Recipes', params: { useExpiringItems: true } }),
  /** The report chat is on every plan (12 Oct); Premium only words the report differently. */
  analyticsChat: (nav: Nav) => nav.navigate('AnalyticsChat'),
  /** The Activity widget's "Connect" / "Reconnect": consent → rationale → the OS sheet. */
  connectHealth: (nav: Nav) => openHealthConnection(nav),
  /** The activity report chat (13 Oct): two questions, computed on this phone. */
  activityChat: (nav: Nav) => nav.navigate('AnalyticsChat', { scope: 'activity' }),
  seePlans: (nav: Nav, requiredPlan: 'free' | 'standard' | 'premium', widget: WidgetKey) =>
    nav.navigate('Pricing', { source: 'locked_feature', sourceFeature: `widget_${widget}`, requiredPlan }),
  /** Calmer Free Home: the "More with Holo" row under the grid stands for the widgets Free does not show. */
  homeMore: (nav: Nav) => nav.navigate('Pricing', { source: 'home_more' }),
};
