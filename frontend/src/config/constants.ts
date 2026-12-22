/**
 * App-wide constants
 */

export const APP_NAME = 'Holo Fridge';
/** Sent as `meta.appVersion` on feedback submissions. Must match `version` in
 * frontend/app.config.ts — when they drift, feedback reports the wrong build. */
export const APP_VERSION = '1.2.0';

/** Stable public URLs required by App Store Connect + Play Console. */
export const LEGAL_URLS = {
  privacyPolicy: 'https://holofridge.com/privacy',
  termsOfService: 'https://holofridge.com/terms',
  deleteAccount: 'https://holofridge.com/delete-account',
  support: 'https://holofridge.com/support',
  statusPage: 'https://status.holofridge.com',
} as const;

/**
 * Food-data attribution links shown in About (ODbL share-alike). The dump URL
 * is the public Storage bucket `food-db-public` on the Holo Supabase project
 * (holo-food-db-kit/publish_dump.sh refreshes `latest.json` + README after
 * every monthly build); it is a fixed public URL, not the app's env, so it is
 * the same in every build and can be quoted in the privacy policy.
 */
export const FOOD_DATA_URLS = {
  fatsecret: 'https://platform.fatsecret.com',
  openFoodFacts: 'https://world.openfoodfacts.org',
  odblLicense: 'https://opendatacommons.org/licenses/odbl/1-0/',
  holoDatabaseDump: 'https://ercwvaaiguywpvzqwppo.supabase.co/storage/v1/object/public/food-db-public/README.md',
} as const;

/**
 * Where support mail goes. Kept out of LEGAL_URLS because that map is URLs the
 * stores fetch; this is the address a user mails from inside the app.
 *
 * Must match the support address published in the privacy policy
 * (`frontend/src/screens/auth/privacyPolicyContent.ts`) and on the web support
 * page (`backend/src/server.ts`) — Apple checks that the contact route in the
 * binary reaches the same place the listing claims.
 */
export const SUPPORT_EMAIL = 'support@holofridge.com';

/**
 * App Store Connect subscription group "HoloFridge Plans", which holds all four
 * subscription SKUs. Intro-offer eligibility is asked per group; StoreKit
 * products as react-native-iap returns them do not carry the group ID.
 */
export const APPLE_SUBSCRIPTION_GROUP_ID = '22293346';

/** Copy for store listings — mention AI-generated content (Apple 2024 requirement). */
export const STORE_LISTING = {
  aiDisclosure:
    'Holo Fridge uses AI to generate recipes, chat responses, and scan results. ' +
    'AI output may be inaccurate — always verify food safety and allergens before cooking.',
} as const;

/**
 * Size of the "expiring soon" window, in days from today (0 = expires today).
 *
 * The window is INCLUSIVE on both ends and never includes already-expired items:
 * "expiring soon" is `daysLeft >= 0 && daysLeft <= EXPIRING_SOON_DAYS`, and
 * "expired" is the separate `daysLeft < 0` category. Every count and list in the
 * app must use these two definitions so the home screen, the chat and the fridge
 * snapshot can never disagree.
 *
 * Must stay equal to EXPIRING_SOON_DAYS in backend/src/config/constants.ts.
 * Both packages have a test asserting the value so they cannot silently diverge.
 */
export const EXPIRING_SOON_DAYS = 3;

/**
 * No LANGUAGE key here on purpose. `@holo_fridge:language` is the persist key
 * of `useLanguageStore`, so a second writer putting a bare code there
 * overwrote the store's blob and the choice was lost on the next launch. Read
 * the language from `useLanguageStore` — it is hydrated before any screen
 * mounts.
 */
export const STORAGE_KEYS = {
  PRIVACY_CONSENT: '@holo_fridge:privacy_consent',
  ONBOARDING_COMPLETE: '@holo_fridge:onboarding_complete',
  /**
   * Set once the first item with an expiry date has prompted for notification
   * permission, so that path never asks twice. Present means asked, whatever the
   * answer was — see services/expiryNotificationPrompt.ts.
   */
  EXPIRY_NOTIFICATION_ASK: '@holo_fridge:expiry_notification_ask',
  /**
   * When each day's one Holo notification is due, so a rebuild later that day
   * does not queue a second — see services/localNotificationService.ts.
   */
  HOLO_LOCAL_DUE_BY_DAY: '@holo_fridge:holo_local_due_by_day',
  /**
   * A yes to AI given on the privacy screen, before there is an account to
   * record it on. Removed once user_settings has it — see
   * services/pendingAiConsent.ts.
   */
  PENDING_AI_CONSENT: '@holo_fridge:pending_ai_consent',
  THEME: '@holo_fridge:theme',
  USER_ID: '@holo_fridge:user_id',
};

export const INVENTORY_LOCATIONS = {
  FRIDGE: 'fridge',
  FREEZER: 'freezer',
  PANTRY: 'pantry',
  LONG_TERM: 'longTerm',
} as const;

/**
 * The four storage locations in display order, with the label keys and icons the
 * inventory editors already use. Lives next to INVENTORY_LOCATIONS so a screen
 * that offers a location picker does not have to hand-roll the list again.
 *
 * Some locales wrap these labels for narrow layouts, so a caller rendering them
 * on a single line should strip line breaks the way the review screens do.
 */
export const STORAGE_LOCATION_OPTIONS = [
  { key: INVENTORY_LOCATIONS.FRIDGE, labelKey: 'inventory.locations.fridge', icon: '❄️' },
  { key: INVENTORY_LOCATIONS.FREEZER, labelKey: 'inventory.locations.freezer', icon: '🧊' },
  { key: INVENTORY_LOCATIONS.PANTRY, labelKey: 'inventory.locations.pantry', icon: '🥫' },
  { key: INVENTORY_LOCATIONS.LONG_TERM, labelKey: 'inventory.locations.longTerm', icon: '📦' },
] as const;

export const INVENTORY_CATEGORIES = {
  // Fridge categories
  VEGETABLES_FRUITS: 'vegetables_fruits',
  DAIRY_EGGS: 'dairy_eggs',
  MEAT_FISH_PROTEIN: 'meat_fish_protein',
  GRAINS_BAKERY: 'grains_bakery',
  FATS_OILS: 'fats_oils',
  READY_MEALS_LEFTOVERS: 'ready_meals_leftovers',
  SWEETS_SNACKS: 'sweets_snacks',
  JUST_USED: 'just_used',
  // Pantry categories
  GRAINS_PASTA: 'grains_pasta',
  LEGUMES_BEANS: 'legumes_beans',
  SPICES_SEASONINGS: 'spices_seasonings',
  BAKING: 'baking',
  CANNED_GOODS_JARS: 'canned_goods_jars',
  DRINKS: 'drinks',
  OILS_VINEGAR_SAUCES: 'oils_vinegar_sauces',
  // Other
  OTHER: 'other',
} as const;

export const SUPPORTED_LANGUAGES = [
  'ua', // Ukrainian
  'en', // English
  'ro', // Romanian
  'pl', // Polish
  'de', // German
  'es', // Spanish
  'it', // Italian
  'fr', // French
  'ru', // Russian
  'lt', // Lithuanian
  'nl', // Dutch
  'sv', // Swedish
  'da', // Danish
  'fi', // Finnish
  'pt', // Portuguese
] as const;

export const SHOPPING_LIST_AISLES = [
  'produce',
  'dairy_eggs',
  'meat_fish',
  'bakery',
  'pantry',
  'frozen',
] as const;

// Non-food "essentials" category (diapers, toilet paper, cleaning supplies, etc.).
// These items live only on the shopping list and are never added to the home page (fridge).
export const ESSENTIALS_CATEGORY = 'essentials';

// Shopping list categories - use same categories as home page (INVENTORY_CATEGORIES)
// This ensures consistency across the app and prevents "other" category
export const SHOPPING_LIST_CATEGORIES = [
  // Fridge categories
  INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  INVENTORY_CATEGORIES.DAIRY_EGGS,
  INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  INVENTORY_CATEGORIES.GRAINS_BAKERY,
  INVENTORY_CATEGORIES.FATS_OILS,
  INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
  INVENTORY_CATEGORIES.SWEETS_SNACKS,
  // Pantry categories
  INVENTORY_CATEGORIES.GRAINS_PASTA,
  INVENTORY_CATEGORIES.LEGUMES_BEANS,
  INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  INVENTORY_CATEGORIES.BAKING,
  INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
  INVENTORY_CATEGORIES.DRINKS,
  INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
  // Household essentials (non-food) - shopping list only, not shown on the home page
  ESSENTIALS_CATEGORY,
] as const;

export const HOLO_PERSONALITY_MODES = [
  'happy',
  'caring',
  'funny',
  'serious',
  'inspired',
] as const;

