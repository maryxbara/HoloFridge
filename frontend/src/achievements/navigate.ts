/**
 * Where the one forward action of a badge sheet leads (proposal §5: "the
 * badge becomes a reason to use the app well"). Existing screens only.
 */

import type { StackNavigationProp } from '@react-navigation/stack';
import { openInventory } from '@/widgets/links';
import type { RootStackParamList } from '@/navigation/types';
import type { BadgeAction } from './catalog';

type Nav = StackNavigationProp<RootStackParamList>;

export function openBadgeAction(nav: Nav, action: BadgeAction): void {
  switch (action) {
    case 'expiring':
      openInventory(nav, { openExpiring: true });
      return;
    case 'freezer':
      openInventory(nav);
      return;
    case 'recipes':
      nav.popTo('Main', { screen: 'Recipes', params: { useExpiringItems: true } });
      return;
    case 'insights':
      nav.navigate('InsightDetail', { type: 'moneySaved' });
      return;
    case 'streak':
    case 'holo_recipes':
      nav.navigate('StreakRecipes');
      return;
    case 'meal_plan':
      nav.navigate('MealPlanWeek');
      return;
    case 'shopping':
      nav.popTo('Main', { screen: 'ShoppingList' });
      return;
    case 'family':
      nav.popTo('Main', { screen: 'Profile' });
      return;
    case 'kcal':
      nav.navigate('KcalDay');
      return;
    default:
      return;
  }
}
