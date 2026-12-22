/**
 * Navigation Types
 * Type definitions for React Navigation
 */

import type { NavigatorScreenParams } from '@react-navigation/native';
import type { PlanId } from '@/features/subscription/plans';
import type { AcademyCertificate } from '@/academy/lesson';
import type { PreviewArtTask, PreviewLessonId, PreviewState } from '@/academy/preview';

export type RecipePreferences = {
  time?: number;
  budget?: 'low' | 'medium' | 'premium';
  mealType?: string;
  dietType?: string;
  servings?: number;
  includeIngredients?: string[];
  excludeIngredients?: string[];
};

// Selected product type for manual add flow
export type SelectedProductParam = {
  id: string;
  emoji: string;
  nameKey: string;
  defaultName: string;
  defaultUnit: 'pcs' | 'g' | 'kg' | 'ml' | 'L';
  defaultLocation: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  defaultCategory: string;
  popularityRank: number;
  synonyms?: string[];
  quantity: number;
  unit: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  category: string;
  expirationDate: string | null;
  customEmoji?: string;
  customName?: string;
};

// Selected shopping product type for shopping list manual add flow
export type SelectedShoppingProductParam = {
  id: string;
  emoji: string;
  nameKey: string;
  defaultName: string;
  defaultUnit: 'pcs' | 'g' | 'kg' | 'ml' | 'L';
  defaultLocation: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  defaultCategory: string;
  popularityRank: number;
  synonyms?: string[];
  quantity: number;
  unit: string;
  aisle_category: string;
  customEmoji?: string;
  customName?: string;
};

// Shopping list item type for Add to Fridge flow
export type ShoppingListItemParam = {
  id: string;
  shopping_list_id: string;
  name: string;
  quantity: number;
  unit: string;
  aisle_category: string;
  is_checked: boolean;
  source?: 'manual' | 'recipe' | 'scan_photo' | 'barcode' | 'receipt' | 'quick_add';
  created_at: string;
  updated_at: string;
};

export type RootStackParamList = {
  LanguageSelection: undefined;
  PrivacyConsent: undefined;
  Onboarding: undefined;
  Login: undefined;
  SetNewPassword: undefined;
  Main: NavigatorScreenParams<MainTabParamList>;
  UserProfile: { userId?: string; username?: string };
  SharedFridgeDetail: { fridgeId: string };
  Messages: { userId?: string; username?: string };
  AddItem: { mode?: 'voice' | 'barcode' | 'photo' | 'receipt' | 'multi' | 'manual' } | undefined;
  /** `mode: 'consume'` (Update inventory → Manually): the fridge is the catalog and Save opens UsedIngredients; `append` adds to the open one. */
  AddManualSelect: { existingSelections?: SelectedProductParam[]; mode?: 'consume'; append?: boolean; appendTo?: 'RecipeDetail' } | undefined;
  AddManualReview: { selectedProducts: SelectedProductParam[] };
  AddManualCreateCustom: { directToManual?: boolean; hideChangeMethod?: boolean } | undefined;
  AddShoppingItem: undefined;
  AddShoppingManualSelect: { existingSelections?: SelectedShoppingProductParam[] } | undefined;
  AddShoppingManualReview: { selectedProducts: SelectedShoppingProductParam[] };
  ShoppingRecipePreview: undefined;
  AddToFridgeFromShopping: { selectedItems: ShoppingListItemParam[] };
  CategoryItems: { category: string; location: string };
  RecentlyDeleted: undefined;
  RecipeDetail: {
    recipeId: string;
    isCustomRecipe?: boolean;
    customRecipeData?: any;
    source?: string;
    /** Seeds the servings picker (recipe list filter / Default Servings setting). */
    targetServings?: number;
    /** Plan entry the recipe was opened from; servings changes are saved to it. */
    planEntryId?: string;
    /** S10: open the Cook it anyway sheet straight away (guide card). */
    openSwaps?: boolean;
    /** "I cooked this" → Add more → Voice / Photo / Manually: rows to add to the open preview, once per key. */
    addDrafts?: import('@/utils/usedIngredientDrafts').UsedIngredientDraft[];
    addKey?: number;
    /** The evening check-in's "Yes, I made it" (14 Dec 2026): open "I cooked this" once the fridge is matched. */
    openCooked?: boolean;
  };
  CustomRecipeGenerator: { initialQuery?: string; initialPreferences?: RecipePreferences };
  ItemDetail: { itemId: string; startInEditMode?: boolean };
  MultiScanResults: undefined;
  /** `consume`: what was said is what was used, and goes to UsedIngredients; `append` adds to the open one, on `appendTo` when set. */
  HoloVoice: { mode?: 'shopping' | 'consume'; append?: boolean; appendTo?: 'RecipeDetail' } | undefined;
  HoloChatHistory: undefined;
  /** `target: 'consume'` (multi only): the photo shows what was used; `append` adds to the open preview (UsedIngredients, or `appendTo`). */
  Scan: { mode?: 'barcode' | 'product' | 'receipt' | 'multi'; target?: 'consume'; append?: boolean; appendTo?: 'RecipeDetail' };
  /** Update inventory: Manually / Voice / Photo, each ending in UsedIngredients. */
  UpdateInventory: undefined;
  /**
   * The Used Ingredients preview on its own. `drafts` are products to find in
   * the fridge with the amount used; `mealId` links the change to a logged meal;
   * `openPicker` opens "+" straight away (Manually).
   */
  UsedIngredients: {
    drafts?: import('@/utils/usedIngredientDrafts').UsedIngredientDraft[];
    mealId?: string;
    openPicker?: boolean;
    /** Where Done lands; back when absent. */
    doneRoute?: { name: 'KcalDay'; params?: { date?: string } };
    /** "Add more" → Voice / Photo: rows to add to the open preview, once per key. */
    addDrafts?: import('@/utils/usedIngredientDrafts').UsedIngredientDraft[];
    addKey?: number;
  } | undefined;
  InsightDetail: { type: InsightDetailType };
  /** Fridge / Kcal / Shopping / Recipes over a period (12 Oct). */
  Analytics: undefined;
  /** One area of Analytics in detail, with per-item actions (12 Oct). */
  AnalyticsDetails: { area: import('@/analytics/summary').AnalyticsArea; period: import('@/analytics/summary').AnalyticsPeriod; filter?: string };
  /** Holo's three report questions (12 Oct; every plan). `scope: 'activity'` asks the Activity page's two (13 Oct). */
  AnalyticsChat: { scope?: 'activity' } | undefined;
  /** The report for the answers given in the chat. */
  AnalyticsReport: { answers: import('@/analytics/useAnalyticsPrefs').ReportAnswers };
  /** The Activity widget's page (13 Oct, Standard+): today, the week, logged workouts, the weight goal. */
  Activity: { open?: 'addWorkout' | 'weightGoal'; workoutType?: import('@/health/workouts').WorkoutType } | undefined;
  /** Holo's activity report for the goals picked in the chat; computed on this phone. */
  ActivityReport: { answers: import('@/health/report').ActivityReportAnswers };
  /** The report as share pictures (12 Oct): `headline` as the page shows it, `text` the plain-text fallback. */
  AnalyticsShare: { answers: import('@/analytics/useAnalyticsPrefs').ReportAnswers; headline: string; text: string };
  MyRecipes: undefined;
  Achievements: undefined;
  /**
   * Product rules. `prefill` (13 Oct) opens the editor straight away for one
   * product — Holo's chat suggestion "Add rule" lands here: `productKey` is a
   * catalog id when the product is known, `name` the user's wording otherwise.
   */
  ProductSizes: { prefill?: { productKey?: string | null; name: string; alwaysHave?: boolean } } | undefined;
  /** Holo upgrade S5: reorder, resize, add and remove Home widgets. */
  EditHome: undefined;
  /** Choose and order the "+" quick actions (9 Oct); `menu: 'fridge'` edits the fridge page's own list (10 Oct). */
  EditQuickActions: { menu?: 'home' | 'fridge' } | undefined;
  /** Holo's recipes: the recipes kept for the days-in-a-row streak. */
  StreakRecipes: undefined;
  /** What ends within two days, one card at a time. */
  RescueMission: undefined;
  /** Sunday fridge check: still have / used / gone, one card at a time. */
  FridgeCheck: undefined;
  /** Home's "What do I cook now?": one dish from the fridge, "Another one". */
  CookNow: undefined;
  /** Home's savings ring: the month's rescued items and total (H4). */
  SavingsMonth: undefined;
  AcademyPath: undefined;
  /** The Pearl path's chapter (screen B): one unit, from its title on the path. */
  AcademyChapter: { unitId?: 'u1' | 'u2' | 'u3' } | undefined;
  /** The Pearl path's ring (screen C): the 21 days, from "Day x of 21". */
  AcademyRing: undefined;
  /** The Chef's Table (17 Nov): twelve restaurant plates, Premium. */
  ChefsTable: undefined;
  ShoppingChallenges: undefined;
  /** `card` (from the collection) shows the photo and title while the dish loads, and when it is locked. */
  ChefsDish: { id: string; card?: import('@/recipes/chefsTable').ChefCard };
  Cook: import('@/screens/recipes/CookScreen').CookParams;
  AcademyLesson: { nodeId: string; date?: string; preview?: PreviewLessonId; previewState?: PreviewState; previewTask?: PreviewArtTask };
  AcademyTask: { nodeId: string; date?: string };
  /** `productKey` (from a product card) cooks a library recipe with that product, off the path. */
  AcademyCook: { nodeId?: string; date?: string; productKey?: string; productNames?: string[] };
  AcademySkills: undefined;
  AcademyAtlas: undefined;
  AcademyProduct: { productKey: string };
  AcademyVideo: { nodeId: string; date?: string };
  AcademyGift: undefined;
  AcademyExamResult: { nodeId: string; xp: number; correct: number; total: number; pass: number; passed: boolean; certificate?: AcademyCertificate; subject?: string; level?: string };
  /** `name` (preview only) replaces the profile name; null leaves it out. */
  AcademyCertificate: { subject: string; level: string; certificate?: AcademyCertificate; name?: string | null };
  /** `certificates` (preview only) replaces the user's own. */
  AcademyWall: { certificates?: AcademyCertificate[] } | undefined;
  AcademyV2Preview: undefined;
  /** V3 after day 21. `preview` (Preview v2 only) reads the server and writes nothing. */
  AcademyTracks: { preview?: boolean } | undefined;
  AcademyKnowledge: undefined;
  AcademyArticles: { sectionKey: string; title: string };
  /** `final`: the course's final test — ten questions across its cards, eight to pass (25 Nov 2026). */
  AcademyKnowledgeGame: { sectionKey: string; title: string; slug?: string; final?: boolean };
  AcademyLevel: { track: string; level: string; preview?: boolean; previewPlan?: 'free' | 'standard' | 'premium'; previewUnit?: number };
  /** A lesson by id, or the level exam of `exam`. */
  /** `previewStep` (preview only) opens at that question, 0 to 4. */
  AcademyV3Lesson: { lessonId?: string; exam?: { track: string; level: string }; preview?: boolean; previewStep?: number; previewPlan?: 'free' | 'standard' | 'premium'; previewGate?: 'limit' | 'film' };
  AcademyDone: { nodeId: string; xp: number; offline: boolean; correct?: number | null; total?: number | null; rescued?: number; saved?: number | null; currency?: string; newCards?: string[]; dish?: string; then?: 'path'; bestRun?: number; tricked?: string };
  /** Holo's jar: the money the Rescue mission kept this month; `period` (from Analytics) shows that period instead. */
  HolosJar: { period?: 'month' | 'quarter' } | undefined;
  HolosFind: { tipId?: string } | undefined;
  /** First week with Holo: seven small steps, each opening the real screen. */
  FirstWeek: undefined;
  // S15: the fridge body as its own page (Home v2 shows widgets only).
  /** `storage` lands on that tab (10 Oct, Freezer / Pantry quick actions). */
  Inventory: { openExpiring?: boolean; openSearch?: boolean; storage?: 'fridge' | 'freezer' | 'pantry' | 'longTerm' } | undefined;
  /** The previous fridge page (selection, shelves editing), kept for its tools. */
  InventoryClassic: undefined;
  /** Holo hub → Trainings: the started Legram plan and the plan finder (G1). */
  Trainings: undefined;
  /** Saved recipes (D5): favourites and the person's own. */
  SavedRecipes: undefined;
  /** Import a recipe from any link; `url` pre-fills the field. */
  ImportRecipe: { url?: string } | undefined;
  /** Holo Christmas: open 1 Dec – 6 Jan. */
  ChristmasRecipes: undefined;
  FastHealthy: undefined;
  Advent: undefined;
  RecipeCollection: { collection: import('@/recipes/collections').CollectionKey };
  AllCollections: undefined;
  /** One training day of a Legram plan (G2). */
  Workout: { plan: import('@/trainings/plans').TrainingPlan; day?: number; source?: import('@/trainings/plans').PlanSource | null };
  /** The full product page (nutrition, name, unit, price); ItemDetail is the S-Item board. */
  ItemDetailFull: { itemId: string; startInEditMode?: boolean; returnToUsedIngredientsModal?: boolean; recipeId?: string; mergedItemIds?: string[] };
  /** Holo upgrade S4 (Standard+): one day of meals, logging, the daily target. */
  KcalDay: { date?: string; week?: boolean } | undefined;
  LogMeal: { date?: string; slot?: 'breakfast' | 'lunch' | 'dinner' | 'snack'; step?: 'recipe' | 'product' } | undefined;
  /** `method: 'formula'` opens on the measurements (13 Oct; the Activity page sends people here for them). */
  KcalGoal: { method?: 'formula' } | undefined;
  /** A logged meal of `date` (read from the kcal store): slot, grams or portion, remove. */
  EditMeal: { mealId: string; date: string };
  /**
   * `preview` opens straight at the result (a photo sent in chat was already
   * analysed there); `photoUri` is the picture it was taken from, when known.
   */
  PhotoMeal:
    | {
        date?: string;
        slot?: 'breakfast' | 'lunch' | 'dinner' | 'snack';
        preview?: import('@/kcal/photoApi').PhotoPreview;
        photoUri?: string | null;
      }
    | undefined;
  /** S21: the seven-day meal plan (Premium). */
  MealPlanWeek: undefined;
  /**
   * S19: one Holo topic chat (fridge, dieting, meal_plan, activity, shopping, budget, family).
   * `conversationId` reopens a past conversation of that topic from the history list.
   */
  HoloTopicChat: {
    topic: 'fridge' | 'dieting' | 'meal_plan' | 'activity' | 'shopping' | 'budget' | 'family';
    conversationId?: string;
  };
  Pricing: {
    /**
     * `onboarding`: opened from the first-run ready screen before sign-in; choices lead to Login.
     * `post_login_soft`: offered once on Home after "I'll do it later" (useSoftPaywall).
     * `post_wow`: the end of the "Scan your fridge" first run (onboarding/wow.ts).
     * `daily`: opened on Home on day 3 and day 7 after setup for an account on Free (useDailyPaywall).
     * `chat_welcome`: after the last of the three welcome Holo messages in the free chat (HoloFreeChatScreen).
     * `home_more`: the "More with Holo" row under a Free Home that left out Kcal, Meal plan or Activity (widgets/calmHome).
     * Sources in TRIAL_OFFER_SOURCES (features/subscription/trialOffer.ts) open the trial offer sheet instead of the full page.
     */
    source?: 'post_login' | 'post_login_soft' | 'post_wow' | 'daily' | 'locked_feature' | 'chat_want_more' | 'profile' | 'onboarding' | 'chat_welcome' | 'home_more';
    sourceFeature?: string;
    requiredPlan?: PlanId;
    returnRoute?: string;
    returnParams?: Record<string, any>;
  } | undefined;
  PrivacyPolicyDetail: undefined;
  /**
   * Opened by the AI consent gate, not by the launch sequence. `then: 'wow'`:
   * opened by the "Scan your fridge" first run, which the answer continues.
   */
  AIConsent: { then?: 'wow' | 'back' } | undefined;
  /**
   * "What's in your fridge?" tap grid and its recipe reveal. `then`: opened by
   * the first run in front of that plan page, which follows the reveal
   * (onboarding/wow.ts); unset from Home's empty-fridge card.
   */
  QuickFridge: { then?: 'post_wow' | 'post_login_soft'; from?: 'fridge' } | undefined;
  /** Holo upgrade S8: separate health consent (GDPR Art. 9). `onGranted` runs after the consent is recorded. */
  ConsentHealth: { onGranted?: () => void } | undefined;
  /** S7: what is read and why, then the OS prompt. */
  HealthRationale: undefined;
  /** S11: consents, export, delete (B5.10). */
  PrivacyData: undefined;
  /** S11: Terms, Privacy, Version, attribution. */
  About: undefined;
  /** A plan a trainer has offered. Reached from Home, or from the push tap. */
  TrainerPlanDetail: { planId: string };
  /** Profile → Settings → Trainer: the trainer code and the scopes. */
  Trainer: undefined;
  /** Trainer messaging thread (Home pill, push, plan card when linked with no pending plan). */
  TrainerThread: undefined;
  /** Coach space (coach_space): the trainer's plans from Legram. `preview`: seeded, no network (dev only). */
  CoachSpace: { tab?: 'today' | 'plan' | 'progress' | 'messages'; preview?: boolean; previewState?: 'rest' | 'empty' } | undefined;
  /** My Coach (L5): the calm one-page view of the trainer's day. `welcome`: opened right after linking. */
  MyCoach: { welcome?: boolean } | undefined;
  /** One training day of the trainer's plan, an exercise at a time. */
  CoachWorkout: { dayId: string; preview?: boolean };
  /** Preview Coach: seeded Coach screens that never change anything (dev only). */
  CoachPreview: undefined;
  /** What the trainer may see; unlink lives here. */
  TrainerSharing: undefined;
  /**
   * The notification centre. Registered on this stack by RootNavigator and
   * reached from Profile and from a push tap, so it belongs in the list — it was
   * missing, which made `navigate('Notifications')` a type error.
   */
  Notifications: undefined;
  ShoppingListFromAddItem: undefined;
};

export type MainTabParamList = {
  /** `openExpiring` opens the Expiring Soon list straight away, used by notification taps. */
  Home: { openExpiring?: boolean; openSearch?: boolean; storage?: 'fridge' | 'freezer' | 'pantry' | 'longTerm' } | undefined;
  Recipes: { selectedItems?: string[]; filters?: RecipePreferences; useExpiringItems?: boolean; tab?: 'mealPlan'; section?: 'fridge' | 'quick' } | undefined;
  Holo: undefined;
  ShoppingList: { fromAddItem?: boolean } | undefined;
  Profile: undefined;
};

export type HomeStackParamList = {
  HomeMain: undefined;
  AddItem: undefined;
  ScanBarcode: undefined;
  ItemDetail: { itemId: string; startInEditMode?: boolean };
  CategoryItems: { category: string; location: string };
};

export type RecipesStackParamList = {
  RecipesExplore: undefined;
  RecipeDetail: { recipeId: string; isCustomRecipe?: boolean; customRecipeData?: any };
  CustomRecipeGenerator: { initialQuery?: string; initialPreferences?: RecipePreferences };
};

export type ShoppingStackParamList = {
  ShoppingListOverview: undefined;
  ShoppingListAisle: { listId: string };
};

export type InsightDetailType = 'moneySaved' | 'wasteAvoided' | 'calories' | 'topItems';

export type ProfileStackParamList = {
  ProfileMain: undefined;
  Settings: undefined;
  Notifications: undefined;
  InsightDetail: { type: InsightDetailType };
};

