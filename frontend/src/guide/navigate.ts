/**
 * One place that turns a guide card into navigation (S14). The guide card,
 * the widget bubbles and the "Here's what I'd do now" sheet all call this, so a
 * card type behaves the same wherever it is tapped. Nothing here mutates data:
 * every destination is a screen the user then acts on.
 */

import type { Card } from './rules';
import type { FallbackTarget } from './fallback';
import { resolveCardRecipe } from './resolve';
import { openHealthConnection } from '@/health/flow';
import { openInventory, WIDGET_LINKS } from '@/widgets/links';
import { cachedForYouRecipes, markSeen, type ForYouItem } from '@/recipes/rotation';
import { canUseFeature } from '@/features/subscription/entitlements';
import type { FeatureKey, PlanId } from '@/features/subscription/plans';
import type { QuickActionKey } from './quickActions';

type Nav = { navigate: (...args: any[]) => void; popTo: (...args: any[]) => void };

/**
 * The exact recipe a card means, from the fridge-ranked recipes already on the
 * device (8 Oct, Mariia: open the dish Holo suggests, not just the page).
 */
export function cardRecipe(card: Card): ForYouItem | null {
  return resolveCardRecipe(card, cachedForYouRecipes());
}

/** Returns false when the type has no destination (pinned_suggestion, tip). */
export function runCardAction(card: Card, navigation: Nav): boolean {
  // Recipe suggestions open the exact recipe when one resolves; the page is the fallback.
  const pick = cardRecipe(card);
  if (pick) {
    void markSeen(pick.recipe_key);
    navigation.navigate('RecipeDetail', { recipeId: pick.id });
    return true;
  }
  switch (card.type) {
    case 'expiring_recipe':
      navigation.popTo('Main', { screen: 'Recipes', params: { useExpiringItems: true, selectedItems: card.itemIds } });
      return true;
    case 'expiring_soon':
      // Within two days opens the Rescue mission; otherwise one product opens that product, several the Expiring Soon list.
      if (card.params.variant === 'rescue') navigation.navigate('RescueMission');
      else if (card.itemIds?.length === 1) navigation.navigate('ItemDetail', { itemId: card.itemIds[0] });
      else openInventory(navigation as any, { openExpiring: true });
      return true;
    case 'inventory_check':
    case 'past_date_review':
      // S15: the Inventory page with Home v2, the Home tab before it.
      openInventory(navigation as any, { openExpiring: card.type === 'past_date_review' });
      return true;
    case 'dinner_within_kcal':
    case 'active_day_bigger_dinner':
      navigation.popTo('Main', { screen: 'Recipes', params: { filters: { mealType: 'dinner' } } });
      return true;
    case 'protein_low':
      navigation.popTo('Main', { screen: 'Recipes', params: { filters: { mealType: 'lunch', diet: 'high-protein' } } });
      return true;
    case 'photo_lunch':
      navigation.navigate('PhotoMeal', { slot: 'lunch' });
      return true;
    case 'cook_it_anyway':
      navigation.navigate('RecipeDetail', { recipeId: String(card.params.recipe_key), openSwaps: true });
      return true;
    case 'favourite_restock':
      navigation.navigate('AddShoppingItem');
      return true;
    case 'budget_swap':
    case 'weekly_list':
      navigation.popTo('Main', { screen: 'ShoppingList' });
      return true;
    case 'slot_due':
      navigation.navigate('LogMeal', { slot: card.params.slot });
      return true;
    case 'slot_empty':
      navigation.popTo('Main', { screen: 'Recipes', params: { filters: { mealType: card.params.slot } } });
      return true;
    case 'connect_health':
      openHealthConnection(navigation as any);
      return true;
    case 'connect_kcal':
      navigation.navigate('KcalGoal');
      return true;
    default:
      return false;
  }
}

/** Quick actions ("+" button, Part C2): the list lives in `quickActions.ts`; this says where each goes. */
export {
  ALL_QUICK_ACTIONS,
  FRIDGE_QUICK_ACTIONS,
  FRIDGE_QUICK_SECTIONS,
  MAX_QUICK_ACTIONS,
  QUICK_ACTIONS,
  QUICK_SECTIONS,
  defaultQuickActions,
  quickOptionsFor,
  quickSectionsFor,
  type QuickActionKey,
  type QuickMenu,
  type QuickSectionKey,
} from './quickActions';

/**
 * Family mode as one switch (10 Oct, Mariia: "family mode to both quick
 * actions, to set it"): the fridge, the shopping list and the cooking plan show
 * the group's items together or not at all. A view setting on the device, no
 * data changes. Without a group it opens Profile, where groups are made.
 * Returns the new state, or null when there was nothing to switch.
 * The stores are required here, not at the top, so this module stays free of
 * persisted storage for the guide's pure tests (same as `useOnboardingHandoff`).
 */
export function toggleFamilyMode(navigation: Nav): boolean | null {
  const { useFamilyStore } = require('@/store/useFamilyStore') as typeof import('@/store/useFamilyStore');
  const { holoToast } = require('@/store/useHoloToastStore') as typeof import('@/store/useHoloToastStore');
  const i18n = (require('i18next') as typeof import('i18next')).default;
  const family = useFamilyStore.getState();
  if (family.myGroups.length === 0) {
    navigation.popTo('Main', { screen: 'Profile' });
    return null;
  }
  const on = !family.showFamilyItems;
  if (family.showFamilyItems !== on) family.toggleFamilyItems();
  if (family.showFamilyShoppingItems !== on) family.toggleFamilyShoppingItems();
  if (family.showFamilyCookingPlan !== on) family.toggleFamilyCookingPlan();
  if (on) void family.fetchFamilyInventory();
  holoToast.info(i18n.t(on ? 'quick.family_mode_on' : 'quick.family_mode_off'));
  return on;
}

/**
 * The plan feature behind each quick action that is not on every plan. An
 * action absent here opens on Free. Below the feature's plan the action opens
 * the plan page instead of a screen whose every request the server refuses.
 */
export const QUICK_ACTION_FEATURES: Partial<Record<QuickActionKey, FeatureKey>> = {
  photo_meal: 'meal.photo',
  log_meal: 'kcal.log',
  kcal_today: 'kcal.log',
  kcal_goal: 'kcal.log',
  scan_barcode: 'scan.barcode',
  scan_product: 'scan.photo',
  scan_receipt: 'scan.receipt',
  scan_multi: 'scan.multi_scan',
  voice_add: 'voice.add_items',
  talk_holo: 'voice.transcribe',
  add_to_list: 'shopping.manual_add',
  create_recipe: 'recipes.custom_manual',
  my_recipes: 'recipes.my_recipes',
  meal_plan_week: 'recipes.meal_plan',
  recently_deleted: 'inventory.recently_deleted',
  family_mode: 'family.mode',
};

export function runQuickAction(key: QuickActionKey, navigation: Nav, planId: PlanId): void {
  const feature = QUICK_ACTION_FEATURES[key];
  if (feature) {
    const check = canUseFeature(planId, feature);
    if (!check.allowed) {
      navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: feature, requiredPlan: check.requiredPlan });
      return;
    }
  }
  switch (key) {
    case 'open_fridge':
      openInventory(navigation as any);
      break;
    case 'open_freezer':
      openInventory(navigation as any, { storage: 'freezer' });
      break;
    case 'open_pantry':
      openInventory(navigation as any, { storage: 'pantry' });
      break;
    case 'scan_product':
      navigation.navigate('Scan', { mode: 'product' });
      break;
    case 'voice_add':
      navigation.navigate('HoloVoice');
      break;
    case 'recently_deleted':
      navigation.navigate('RecentlyDeleted');
      break;
    case 'update_inventory':
      navigation.navigate('UpdateInventory');
      break;
    case 'family_mode':
      toggleFamilyMode(navigation);
      break;
    case 'expiring_soon':
      openInventory(navigation as any, { openExpiring: true });
      break;
    case 'search_fridge':
      openInventory(navigation as any, { openSearch: true });
      break;
    case 'scan_receipt':
      navigation.navigate('AddItem', { mode: 'receipt' });
      break;
    case 'scan_multi':
      navigation.navigate('Scan', { mode: 'multi' });
      break;
    case 'kcal_today':
      navigation.navigate('KcalDay');
      break;
    case 'kcal_goal':
      navigation.navigate('KcalGoal');
      break;
    case 'find_recipe':
      navigation.popTo('Main', { screen: 'Recipes' });
      break;
    case 'cook_expiring':
      navigation.popTo('Main', { screen: 'Recipes', params: { useExpiringItems: true } });
      break;
    case 'create_recipe':
      navigation.navigate('CustomRecipeGenerator', {});
      break;
    case 'import_recipe':
      navigation.navigate('ImportRecipe');
      break;
    case 'my_recipes':
      navigation.navigate('MyRecipes');
      break;
    case 'meal_plan_week':
      WIDGET_LINKS.meal_plan(navigation as any);
      break;
    case 'open_shopping':
      navigation.popTo('Main', { screen: 'ShoppingList' });
      break;
    case 'talk_holo':
      navigation.navigate('HoloVoice');
      break;
    case 'chat_history':
      navigation.navigate('HoloChatHistory');
      break;
    case 'photo_meal':
      navigation.navigate('PhotoMeal');
      break;
    case 'log_meal':
      navigation.navigate('LogMeal');
      break;
    case 'add_product':
      navigation.navigate('AddItem');
      break;
    case 'scan_barcode':
      navigation.navigate('AddItem', { mode: 'barcode' });
      break;
    case 'add_to_list':
      navigation.navigate('AddShoppingItem');
      break;
    case 'ask_holo':
      navigation.popTo('Main', { screen: 'Holo' });
      break;
  }
}

/** Where Holo's fallback line goes; false when the line only closes the bubble. */
export function runFallbackTarget(target: FallbackTarget, navigation: Nav): boolean {
  if (!target) return false;
  switch (target.kind) {
    case 'rescue':
      navigation.navigate('RescueMission');
      return true;
    case 'recipe':
      navigation.navigate('RecipeDetail', { recipeId: target.recipeId });
      return true;
    case 'jar':
      navigation.navigate('HolosJar');
      return true;
    case 'streak': {
      // Lazy: the persisted store reaches native storage, which the sheet's tests do not load.
      const { useStreakStore } = require('@/streak/useStreakStore') as typeof import('@/streak/useStreakStore');
      useStreakStore.getState().setSheetOpen(true);
      navigation.popTo('Main', { screen: 'Home' });
      return true;
    }
    case 'shopping':
      navigation.popTo('Main', { screen: 'ShoppingList' });
      return true;
    case 'find':
      navigation.navigate('HolosFind');
      return true;
  }
}
