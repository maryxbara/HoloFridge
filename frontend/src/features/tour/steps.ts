/**
 * Guided Tour — step definitions
 *
 * Every step is tagged with the plans in which its feature is actually
 * available. Tags are derived from the REAL gating in the codebase:
 *  - the entitlement matrix in `features/subscription/plans.ts` (PLAN_ENTITLEMENTS)
 *  - the concrete UI gates in the screens (isPaidUser / isPremium checks),
 *    which are authoritative for what the user can actually see and tap.
 * Where the matrix and the UI disagree, the stricter UI gate wins (rule:
 * never show a step for a feature the user cannot use). Each such case is
 * commented below.
 */

import { PLAN_ENTITLEMENTS, type PlanId } from '@/features/subscription/plans';
import type { TourStep, TourPageId } from './types';

/**
 * Accounts created at/after this moment get the full first-time tour.
 * Accounts created before it are treated as existing users: all steps
 * available in their current plan are marked seen on first init, so they get
 * no full tour but still receive "What's new" mini-tours on plan changes.
 * MUST be in the past relative to the build that ships the tour — a future
 * date would classify every new account as "existing" and suppress the tour.
 */
export const TOUR_RELEASE_DATE_ISO = '2026-07-24T00:00:00Z';

const ALL: PlanId[] = ['free', 'standard', 'premium'];
const PAID: PlanId[] = ['standard', 'premium']; // isPaidUser gates
const PREMIUM: PlanId[] = ['premium']; // isPremium gates
// AddItemScreen gates the Barcode row on the matrix itself.
const BARCODE: PlanId[] = ALL.filter((plan) => PLAN_ENTITLEMENTS[plan]['scan.barcode']?.allowed);

const step = (
  id: string,
  pageId: TourPageId,
  targetElementId: string,
  order: number,
  availableInPlans: PlanId[],
): TourStep => ({
  id,
  pageId,
  targetElementId,
  order,
  availableInPlans,
  titleKey: `tour.steps.${id}.title`,
  textKey: `tour.steps.${id}.text`,
});

/** The First Week hand tour: a new account's first Home visit shows only these. */
export const HOME_LEAD_STEP_IDS = ['home.academy', 'home.academyLesson', 'home.academyCertificates', 'home.fridgeOverview', 'home.holo', 'home.quickActions'] as const;

export const TOUR_STEPS: TourStep[] = [
  // Home tab (HomeV2Screen + its widgets). Locked widgets are skipped by plan.
  // A new Home opens on Holo Academy (16 Nov, Mariia): three steps on its card, then the fridge.
  step('home.academy', 'home', 'home.academyCard', 0, ALL),
  step('home.academyLesson', 'home', 'home.academyCard', 1, ALL),
  step('home.academyCertificates', 'home', 'home.academyCard', 2, ALL),
  step('home.fridgeOverview', 'home', 'home.fridgeWidget', 3, ALL),
  step('home.holo', 'home', 'home.holoButton', 4, ALL),
  step('home.quickActions', 'home', 'home.quickAdd', 5, ALL),
  step('home.streak', 'home', 'home.streakChip', 6, ALL),
  step('home.firstWeek', 'home', 'home.firstWeekCard', 7, ALL),
  step('home.editHome', 'home', 'home.editLink', 8, ALL),
  step('home.widgetHolo', 'home', 'home.widgetHolo', 9, ALL),
  step('home.kcal', 'home', 'home.kcalRing', 10, PAID),
  step('home.activity', 'home', 'home.activityWidget', 11, ALL),
  step('home.recipePick', 'home', 'home.recipePick', 12, ALL),
  step('home.shoppingList', 'home', 'home.shoppingRow', 13, ALL),
  step('home.mealPlan', 'home', 'home.mealPlanSlots', 14, PREMIUM),
  step('home.analytics', 'home', 'home.analyticsTabs', 15, ALL),

  // Fridge inventory (Inventory route). Step ids keep their original home.* names.
  step('home.welcome', 'inventory', 'home.hero', 0, ALL),
  step('inventory.storage', 'inventory', 'inventory.storageTabs', 1, ALL),
  step('inventory.expiring', 'inventory', 'inventory.expiringPill', 2, ALL),
  step('home.sections', 'inventory', 'home.firstSection', 3, ALL),
  step('home.favoriteSection', 'inventory', 'home.favoriteButton', 4, PAID),
  step('home.reorderSections', 'inventory', 'home.reorderHandle', 5, PAID),
  step('home.justUsed', 'inventory', 'home.justUsedSection', 6, PAID),
  step('inventory.recentlyDeleted', 'inventory', 'inventory.recentlyDeleted', 7, PAID),
  step('inventory.holo', 'inventory', 'inventory.holoButton', 8, ALL),
  step('home.addItem', 'inventory', 'inventory.quickAdd', 9, ALL),

  step('itemDetail.card', 'itemDetail', 'itemDetail.card', 0, ALL),
  step('itemDetail.edit', 'itemDetail', 'itemDetail.edit', 1, ALL),
  step('itemDetail.nutrition', 'itemDetail', 'itemDetail.nutrition', 2, ALL),
  step('itemDetail.markUsed', 'itemDetail', 'itemDetail.markUsed', 3, ALL),

  step('addItem.shoppingList', 'addItem', 'addItem.shoppingListMethod', 0, ALL),
  step('addItem.manual', 'addItem', 'addItem.manualMethod', 1, ALL),
  step('addItem.voice', 'addItem', 'addItem.voiceMethod', 2, PREMIUM),
  step('addItem.barcode', 'addItem', 'addItem.barcodeMethod', 3, BARCODE),
  step('addItem.receipt', 'addItem', 'addItem.receiptMethod', 4, PREMIUM),
  step('addItem.multiPhoto', 'addItem', 'addItem.multiMethod', 5, PREMIUM),

  step('addItem.photo', 'scan', 'scan.photoMode', 0, PREMIUM),
  step('scan.multi', 'scan', 'scan.multiMode', 1, PREMIUM),

  step('products.card', 'categoryItems', 'categoryItems.firstProduct', 0, ALL),
  step('products.details', 'categoryItems', 'categoryItems.firstProduct', 1, ALL),
  step('products.useForRecipes', 'categoryItems', 'categoryItems.firstProduct', 2, ALL),
  step('products.makeRecipe', 'categoryItems', 'categoryItems.makeRecipe', 3, PAID),
  step('products.makeMyRecipe', 'categoryItems', 'categoryItems.makeMyRecipe', 4, ALL),
  step('products.holoRecipe', 'categoryItems', 'categoryItems.holoRecipe', 5, PREMIUM),
  step('products.delete', 'categoryItems', 'categoryItems.firstProduct', 6, ALL),

  // Library steps appear once the library is opened (useTourRecheck).
  step('recipes.pick', 'recipes', 'recipes.heroPick', 0, ALL),
  step('recipes.fromFridge', 'recipes', 'recipes.fridgeChip', 1, ALL),
  step('recipes.planWeek', 'recipes', 'recipes.mealPlanTab', 2, PAID),
  step('recipes.lightDinners', 'recipes', 'recipes.filtersBtn', 3, PAID),
  step('recipes.forYou', 'recipes', 'recipes.forYou', 4, ALL),
  step('recipes.library', 'recipes', 'recipes.libraryToggle', 5, ALL),
  step('recipes.search', 'recipes', 'recipes.searchBar', 6, ALL),
  step('recipes.openCard', 'recipes', 'recipes.firstCard', 7, ALL),
  step('recipeDetail.addToPlan', 'recipes', 'recipes.planButton', 8, PAID),
  step('recipes.mealPlan', 'recipes', 'recipes.mealPlanTab', 9, PAID),
  step('recipes.holoChoice', 'recipes', 'recipes.holoChoice', 10, PREMIUM),
  step('recipes.favorites', 'recipes', 'recipes.favoritesTab', 11, PAID),

  step('recipeDetail.servings', 'recipeDetail', 'recipeDetail.servings', 0, ALL),
  step('recipeDetail.ingredients', 'recipeDetail', 'recipeDetail.ingredients', 1, ALL),
  step('recipeDetail.nutrition', 'recipeDetail', 'recipeDetail.nutrition', 2, PAID),
  step('recipeDetail.useIngredients', 'recipeDetail', 'recipeDetail.cookButton', 3, ALL),
  step('recipeDetail.addMissing', 'recipeDetail', 'recipeDetail.addMissing', 4, ALL),
  step('recipeDetail.customize', 'recipeDetail', 'recipeDetail.customize', 5, PAID),
  step('recipeDetail.askHolo', 'recipeDetail', 'recipeDetail.askHolo', 6, PREMIUM),
  step('recipeDetail.another', 'recipeDetail', 'recipeDetail.another', 7, ALL),
  step('recipeDetail.favorite', 'recipeDetail', 'recipeDetail.favorite', 8, PAID),
  step('recipeDetail.planHeader', 'recipeDetail', 'recipeDetail.planHeader', 9, PAID),

  step('shopping.budget', 'shopping', 'shopping.budget', 0, PREMIUM),
  step('shopping.aisles', 'shopping', 'shopping.storeTab', 1, ALL),
  step('shopping.addItems', 'shopping', 'shopping.addButton', 2, ALL),
  step('shopping.voice', 'shopping', 'shopping.voice', 3, PREMIUM),
  step('shopping.itemRow', 'shopping', 'shopping.firstItem', 4, ALL),
  step('shopping.startShopping', 'shopping', 'shopping.startShopping', 5, ALL),
  step('shopping.addToFridge', 'shopping', 'shopping.addToFridge', 6, ALL),
  step('shopping.history', 'shopping', 'shopping.historyTab', 7, PAID),
  step('shopping.shareFamily', 'shopping', 'shopping.familyToggle', 8, PAID),
  step('shopping.moreMenu', 'shopping', 'shopping.moreMenu', 9, ALL),
  step('shopping.holoChat', 'shopping', 'shopping.holoChat', 10, PREMIUM),

  // Free/Standard show topic tiles, Premium the topic grid; both carry chat.topics.
  step('chat.topics', 'chat', 'chat.topics', 0, ALL),
  step('chat.howItWorks', 'chat', 'chat.input', 1, ALL),
  step('chat.history', 'chat', 'chat.history', 2, PREMIUM),

  // Profile (26 Nov 2026): level, achievements, your things, then the one Settings page.
  step('profile.level', 'profile', 'profile.levelCard', 0, ALL),
  step('profile.tabs', 'profile', 'profile.tabs', 1, ALL),
  step('profile.awards', 'profile', 'profile.awards', 2, ALL),
  step('profile.streak', 'profile', 'profile.streakRow', 3, ALL),
  step('profile.stats', 'profile', 'profile.insightsRow', 4, ALL),
  step('profile.analytics', 'profile', 'profile.analyticsRow', 5, ALL),
  step('profile.myRecipes', 'profile', 'profile.myRecipesRow', 6, PREMIUM),
  step('profile.family', 'profile', 'profile.familyRow', 9, PAID),
  step('profile.allSettings', 'profile', 'profile.allSettingsRow', 14, ALL),

  step('achievements.rank', 'achievements', 'achievements.rank', 0, ALL),
  step('achievements.tabs', 'achievements', 'achievements.tabs', 1, ALL),
  step('achievements.badges', 'achievements', 'achievements.badges', 2, ALL),

  step('analytics.period', 'analytics', 'analytics.period', 0, ALL),
  step('analytics.summary', 'analytics', 'analytics.summary', 1, ALL),
  step('analytics.areas', 'analytics', 'analytics.firstArea', 2, ALL),
  step('analytics.ask', 'analytics', 'analytics.ask', 3, ALL),

  step('kcal.segment', 'kcalDay', 'kcal.segment', 0, PAID),
  step('kcal.ring', 'kcalDay', 'kcal.ring', 1, PAID),
  step('kcal.photo', 'kcalDay', 'kcal.photo', 2, PREMIUM),
  step('kcal.log', 'kcalDay', 'kcal.log', 3, PAID),
  step('kcal.slots', 'kcalDay', 'kcal.slots', 4, PAID),

  step('mealPlanWeek.generate', 'mealPlanWeek', 'mealPlanWeek.generate', 0, PREMIUM),
  step('mealPlanWeek.kcal', 'mealPlanWeek', 'mealPlanWeek.kcal', 1, PREMIUM),
  step('mealPlanWeek.slot', 'mealPlanWeek', 'mealPlanWeek.firstSlot', 2, PREMIUM),

  step('rescue.card', 'rescue', 'rescue.card', 0, ALL),
  step('rescue.actions', 'rescue', 'rescue.actions', 1, ALL),
  step('rescue.pocket', 'rescue', 'rescue.pocket', 2, ALL),

  step('firstWeek.days', 'firstWeek', 'firstWeek.days', 0, ALL),
  step('firstWeek.learn', 'firstWeek', 'firstWeek.learn', 1, ALL),

  step('streakRecipes.timeline', 'streakRecipes', 'streakRecipes.firstCard', 0, ALL),

  step('editHome.rows', 'editHome', 'editHome.firstRow', 0, ALL),
  step('editHome.more', 'editHome', 'editHome.more', 1, ALL),
];

/** Map navigation route names to tour page ids. */
export const ROUTE_TO_PAGE: Record<string, TourPageId> = {
  Home: 'home',
  AddItem: 'addItem',
  Scan: 'scan',
  CategoryItems: 'categoryItems',
  Recipes: 'recipes',
  RecipeDetail: 'recipeDetail',
  ShoppingList: 'shopping',
  Holo: 'chat',
  Profile: 'profile',
  Inventory: 'inventory',
  ItemDetail: 'itemDetail',
  Achievements: 'achievements',
  Analytics: 'analytics',
  KcalDay: 'kcalDay',
  MealPlanWeek: 'mealPlanWeek',
  RescueMission: 'rescue',
  FirstWeek: 'firstWeek',
  StreakRecipes: 'streakRecipes',
  EditHome: 'editHome',
};
