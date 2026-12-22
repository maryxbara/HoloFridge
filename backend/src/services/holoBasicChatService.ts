/**
 * Holo Basic Chat Service (No AI) - MEGA Version
 * DB-driven intent system for Free plan chat without AI calls
 * 
 * PRIORITY 0 - REAL-TIME USER DATA ONLY (ABSOLUTE RULE)
 * ======================================================
 * Every message MUST use ONLY the user's actual data in real time.
 * All counts, lists, expiry dates, product amounts, shopping list items,
 * profile fields, and recipe matches MUST be generated from a fresh DB
 * snapshot at the exact moment of responding.
 * 
 * NON-NEGOTIABLE RULES:
 * - NO cached inventory/shopping/profile state across turns
 * - On EVERY user message: fetch fresh snapshot, compute from snapshot, render from snapshot
 * - After EVERY action (add/remove/update): write to DB, re-fetch snapshot, render from new snapshot
 * - Expiry calculations use server "now" (not client time), recalculated every time
 * - Recipes filtered using current snapshot (inventory + profile diet/allergies)
 * 
 * Features:
 * - Intent detection using patterns (keyword, phrase, regex, heuristic)
 * - Entity matching via holo_entity_index (products, recipes)
 * - Slot extraction (qty, unit, item, ingredients, query, product, recipe)
 * - Response templates with quick replies
 * - Session state for multi-turn conversations (minimal: only node id, no data)
 * - Pending slot flow for clarifications
 * - Off-topic streak tracking for calmer redirects
 * - Event logging for debugging
 */

import { supabase } from '../config/supabase.js';
import { EXPIRING_SOON_DAYS } from '../config/constants.js';
import { formatIngredientWithAmount, stripIngredientAmount } from '../utils/ingredientAmount.js';
import { recipeLibraryService } from './recipeLibraryService.js';
import { holoEntityIndexService, EntityMatch } from './holoEntityIndexService.js';
import { isPremiumUser, getUserPlan } from '../utils/userTier.js';
import { detectLanguage, getLanguageName, isSupportedLanguage, type SupportedLanguageCode } from '../utils/languageDetection.js';
import { withLogging } from '../utils/supabaseLogger.js';
import { logger } from '../utils/logger.js';
import { isMicroUseProduct } from '../utils/microUseProducts.js';
import { classifyStorage, type StorageLocation } from '../storage/classify.js';
import { enrichInventoryItems } from '../nutrition/enrich.js';

// ============================================================================
// TYPES
// ============================================================================

export interface HandleMessageParams {
  userId: string;
  locale: string;
  message: string;
  ui_event?: { 
    type: 'open_recipe' | 'show_steps' | 'tap_quick_reply'; 
    recipe_id?: string;
    key?: string;
  };
  context?: Record<string, unknown>;
}

export interface HoloChatReply {
  text: string;
  quick_replies?: string[];
  cards?: RecipeCard[];
  items?: InventoryItem[];
  action?: { type: string; payload?: Record<string, unknown>; refresh?: string[] };
  debug?: { intentKey: string; score: number; slots?: Slots };
}

export interface RecipeCard {
  id: string;
  title: string;
  image_url?: string;
  cook_time_minutes?: number;
  match_percentage?: number;
  ingredients_have?: string[];
  ingredients_need?: string[];
  uses_expiring?: boolean;
  expiring_used?: string[];
  source?: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  quantity?: number;
  unit?: string;
  expiry_date?: string;
  location?: string;
  category?: string;
  is_open?: boolean;
}

interface Session {
  id: string;
  user_id: string;
  locale: string;
  last_intent_key: string | null;
  last_search: {
    mode?: 'ingredients' | 'name' | 'today' | 'inventory';
    query?: string;
    ingredients?: string[];
    filters?: Record<string, unknown>;
  };
  last_results_recipe_ids: string[];
  last_open_recipe_id: string | null;
  last_open_recipe_title: string | null;
  off_topic_streak: number;
  pending: {
    awaiting?: 'product' | 'qty' | 'unit' | 'date' | 'location' | 'recipe';
    intent?: string;
    draft?: Record<string, unknown>;
  };
}

interface Intent {
  id: string;
  intent_key: string;
  category: string;
  priority: number;
  action_type: string;
  action_payload: Record<string, unknown>;
  required_slots?: string[];
}

interface Pattern {
  id: string;
  intent_id: string;
  locale: string;
  match_type: 'keyword' | 'phrase' | 'regex' | 'heuristic';
  pattern: string;
  weight: number;
  is_case_sensitive: boolean;
}

interface Response {
  id: string;
  intent_id: string;
  locale: string;
  variant: number;
  response_type: string;
  text_template: string;
  payload: { quick_replies?: string[] };
}

interface LexiconEntry {
  locale: string;
  term_type: string;
  canonical: string;
  aliases: string[];
}

interface Slots {
  qty?: number;
  unit?: string;
  item?: string;
  items?: string;
  product?: string;
  productId?: string;
  recipe?: string;
  recipeId?: string;
  ingredients?: string[];
  query?: string;
  recipeTitle?: string;
  diet?: string;
  allergy?: string;
  location?: string;
  date?: string;
  count?: number;
  calories?: number;
  protein?: number;
  carbs?: number;
  fats?: number;
  servings?: number;
  disliked?: string;
  cuisine?: string;
  allergies?: string;
  language?: string;
}

interface InventoryByLocation {
  fridge: InventoryItem[];
  freezer: InventoryItem[];
  pantry: InventoryItem[];
  longTerm: InventoryItem[];
}

interface ShoppingListItem {
  id: string;
  name: string;
  quantity?: number;
  unit?: string;
  is_checked: boolean;
}

interface UserProfile {
  name?: string;
  diet?: string;
  allergies?: string[];
  servings?: number;
  disliked?: string[];
  cuisines?: string[];
}

interface InventorySummary {
  total: number;
  byLocation: {
    fridge: number;
    freezer: number;
    pantry: number;
    longTerm: number;
  };
}

interface ShoppingSummary {
  total: number;
  unchecked: number;
  checked: number;
}

/**
 * UserSnapshot - Fresh DB state fetched on EVERY turn
 * This is the ONLY source of truth for user data in chat responses.
 * NEVER cache this across turns. ALWAYS re-fetch after DB writes.
 */
export interface UserSnapshot {
  /** Server timestamp when snapshot was taken - use for ALL time calculations */
  now: Date;
  /** User's locale */
  locale: string;
  /** User profile (diet, allergies, servings, etc.) */
  profile: UserProfile;
  /** Inventory summary counts */
  inventorySummary: InventorySummary;
  /** All inventory items grouped by storage location */
  inventoryItemsByStorage: InventoryByLocation;
  /** Items that have already expired (expiry_date < now) */
  expiredItems: InventoryItem[];
  /** Items expiring within 3 days (expiry_date >= now AND <= now + 3 days) */
  expiringSoon: InventoryItem[];
  /** Items with low stock (quantity <= 1) */
  lowStockItems: InventoryItem[];
  /** Shopping list summary */
  shoppingSummary: ShoppingSummary;
  /** Shopping list items (unchecked only) */
  shoppingItems: ShoppingListItem[];
  /** Shopping list ID for adding items */
  shoppingListId: string | null;
}

/**
 * @deprecated Use UserSnapshot instead. This interface is kept for backward compatibility
 * but will be removed. All new code should use UserSnapshot.
 */
interface UserContext {
  inventoryCount: number;
  inventoryItems: InventoryItem[];
  inventoryByLocation: InventoryByLocation;
    expiredItems: InventoryItem[];
    expiringItems: InventoryItem[];
    lowStockItems: InventoryItem[];
  shoppingCount: number;
  shoppingItems: ShoppingListItem[];
  shoppingListId: string | null;
  profile: UserProfile;
}

// ============================================================================
// CACHE
// ============================================================================

interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

const cache = {
  intents: null as CacheEntry<Intent[]> | null,
  patterns: new Map<string, CacheEntry<Pattern[]>>(),
  responses: new Map<string, CacheEntry<Response[]>>(),
  lexicon: new Map<string, CacheEntry<LexiconEntry[]>>(),
  fallbacks: new Map<string, CacheEntry<{ text_template: string; quick_replies: string[] }>>(),
};

function isCacheValid<T>(entry: CacheEntry<T> | null | undefined): entry is CacheEntry<T> {
  return entry !== null && entry !== undefined && Date.now() - entry.timestamp < CACHE_TTL_MS;
}

export function clearCache(): void {
  cache.intents = null;
  cache.patterns.clear();
  cache.responses.clear();
  cache.lexicon.clear();
  cache.fallbacks.clear();
  logger.info({}, 'BasicChat cache cleared');
}

// ============================================================================
// DATA LOADING
// ============================================================================

async function loadIntents(): Promise<Intent[]> {
  if (isCacheValid(cache.intents)) {
    return cache.intents.data;
  }

  const result = await withLogging<Intent[]>(
    { table: 'holo_chat_intents', operation: 'select', schema: 'public' },
    () => supabase
      .from('holo_chat_intents')
      .select('*')
      .eq('is_enabled', true)
      .order('priority', { ascending: false })
  );
  const { data, error } = result;

  if (error) {
    logger.error({ error: error.message }, 'Error loading intents');
    return [];
  }

  cache.intents = { data: data || [], timestamp: Date.now() };
  return cache.intents.data;
}

async function loadPatterns(locale: string): Promise<Pattern[]> {
  const cacheKey = locale;
  if (isCacheValid(cache.patterns.get(cacheKey))) {
    return cache.patterns.get(cacheKey)!.data;
  }

  const result = await withLogging<Pattern[]>(
    { table: 'holo_chat_patterns', operation: 'select', locale, schema: 'public', params: { locale, fallback: 'en' } },
    () => supabase
      .from('holo_chat_patterns')
      .select('*')
      .in('locale', [locale, 'en'])
      .eq('is_enabled', true)
  );
  const { data, error } = result;

  if (error) {
    logger.error({ error: error.message }, 'Error loading patterns');
    return [];
  }

  cache.patterns.set(cacheKey, { data: data || [], timestamp: Date.now() });
  return cache.patterns.get(cacheKey)!.data;
}

async function loadResponses(locale: string): Promise<Response[]> {
  const cacheKey = locale;
  if (isCacheValid(cache.responses.get(cacheKey))) {
    return cache.responses.get(cacheKey)!.data;
  }

  const result = await withLogging<Response[]>(
    { table: 'holo_chat_responses', operation: 'select', locale, schema: 'public', params: { locale, fallback: 'en' } },
    () => supabase
      .from('holo_chat_responses')
      .select('*')
      .in('locale', [locale, 'en'])
      .eq('is_enabled', true)
  );
  const { data, error } = result;

  if (error) {
    logger.error({ error: error.message }, 'Error loading responses');
    return [];
  }

  cache.responses.set(cacheKey, { data: data || [], timestamp: Date.now() });
  return cache.responses.get(cacheKey)!.data;
}

async function loadLexicon(locale: string): Promise<LexiconEntry[]> {
  const cacheKey = locale;
  if (isCacheValid(cache.lexicon.get(cacheKey))) {
    return cache.lexicon.get(cacheKey)!.data;
  }

  const result = await withLogging<LexiconEntry[]>(
    { table: 'holo_chat_lexicon', operation: 'select', locale, schema: 'public', params: { locale, fallback: 'en' } },
    () => supabase
      .from('holo_chat_lexicon')
      .select('locale, term_type, canonical, aliases')
      .in('locale', [locale, 'en'])
      .eq('is_enabled', true)
  );
  const { data, error } = result;

  if (error) {
    logger.error({ error: error.message }, 'Error loading lexicon');
    return [];
  }

  cache.lexicon.set(cacheKey, { data: data || [], timestamp: Date.now() });
  return cache.lexicon.get(cacheKey)!.data;
}

// Hardcoded fallbacks per locale for when DB is not seeded
const HARDCODED_FALLBACKS: Record<string, { text_template: string; quick_replies: string[] }> = {
  en: { text_template: "I didn't quite catch that. Try asking about recipes, your inventory, or shopping list!", quick_replies: ['Find recipes', 'My products', 'Shopping list', 'Help'] },
  uk: { text_template: 'Не зовсім зрозумів. Спробуй запитати про рецепти, твої продукти або список покупок!', quick_replies: ['Знайти рецепти', 'Мої продукти', 'Список покупок', 'Допомога'] },
  ru: { text_template: 'Не совсем понял. Попробуй спросить о рецептах, твоих продуктах или списке покупок!', quick_replies: ['Найти рецепты', 'Мои продукты', 'Список покупок', 'Помощь'] },
  lt: { text_template: 'Nesupratau. Pabandyk paklausti apie receptus, savo produktus ar pirkinių sąrašą!', quick_replies: ['Rasti receptus', 'Mano produktai', 'Pirkinių sąrašas', 'Pagalba'] },
  pl: { text_template: 'Nie do końca zrozumiałem. Spróbuj zapytać o przepisy, swoje produkty lub listę zakupów!', quick_replies: ['Znajdź przepisy', 'Moje produkty', 'Lista zakupów', 'Pomoc'] },
  ro: { text_template: 'Nu am înțeles. Încearcă să întrebi despre rețete, produsele tale sau lista de cumpărături!', quick_replies: ['Găsește rețete', 'Produsele mele', 'Lista de cumpărături', 'Ajutor'] },
  de: { text_template: 'Das habe ich nicht verstanden. Frag nach Rezepten, deinen Produkten oder der Einkaufsliste!', quick_replies: ['Rezepte finden', 'Meine Produkte', 'Einkaufsliste', 'Hilfe'] },
  es: { text_template: 'No entendí bien. ¡Pregunta sobre recetas, tus productos o la lista de compras!', quick_replies: ['Buscar recetas', 'Mis productos', 'Lista de compras', 'Ayuda'] },
  it: { text_template: 'Non ho capito. Prova a chiedere di ricette, i tuoi prodotti o la lista della spesa!', quick_replies: ['Trova ricette', 'I miei prodotti', 'Lista della spesa', 'Aiuto'] },
  fr: { text_template: "Je n'ai pas compris. Essaie de demander des recettes, tes produits ou la liste de courses!", quick_replies: ['Trouver recettes', 'Mes produits', 'Liste de courses', 'Aide'] },
};

async function loadFallback(locale: string): Promise<{ text_template: string; quick_replies: string[] }> {
  if (isCacheValid(cache.fallbacks.get(locale))) {
    return cache.fallbacks.get(locale)!.data;
  }

  const { data, error } = await supabase
    .from('holo_chat_fallbacks')
    .select('text_template, quick_replies')
    .eq('locale', locale)
    .single();

  if (error || !data) {
    const fallback = HARDCODED_FALLBACKS[locale] || HARDCODED_FALLBACKS.en;
    cache.fallbacks.set(locale, { data: fallback, timestamp: Date.now() });
    return fallback;
  }

  cache.fallbacks.set(locale, { data, timestamp: Date.now() });
  return data;
}

// ============================================================================
// USER SNAPSHOT - REAL-TIME DATA (PRIORITY 0)
// ============================================================================

/**
 * getUserSnapshot - Fetches a FRESH snapshot of all user data from DB
 * 
 * CRITICAL: This function MUST be called:
 * 1. At the START of every handleMessage call
 * 2. AFTER every DB write operation (add/remove/update inventory, shopping, profile)
 * 
 * The returned snapshot is the ONLY source of truth for:
 * - Inventory counts and items
 * - Shopping list counts and items
 * - Expiry calculations (using server 'now')
 * - Profile data for recipe filtering
 * 
 * NEVER cache this data. NEVER store counts/lists in session.
 * ALWAYS re-fetch to ensure chat reflects current DB state.
 */
export async function getUserSnapshot(userId: string, locale: string = 'en'): Promise<UserSnapshot> {
  // CRITICAL: Fetch DB server time (not app server time) for accurate expiry calculations
  // This ensures consistency even if app server clock drifts
  let now = new Date(); // Fallback to app server time if DB query fails
  try {
    // Use DB server time RPC function for accurate time
    const { data: dbTimeResult, error: rpcError } = await supabase.rpc('holo_server_now');
    if (!rpcError && dbTimeResult) {
      now = new Date(dbTimeResult);
      logger.debug({ dbTime: now.toISOString() }, 'Using DB server time');
    } else {
      // Fallback: Use app server time (should not happen if RPC exists)
      logger.warn({ error: rpcError?.message }, 'DB time RPC failed, using app server time');
    }
  } catch (err: any) {
    logger.warn({ error: err?.message }, 'Could not fetch DB time, using app server time');
  }
  
  const snapshot: UserSnapshot = {
    now,
    locale,
    profile: {},
    inventorySummary: {
      total: 0,
      byLocation: { fridge: 0, freezer: 0, pantry: 0, longTerm: 0 },
    },
    inventoryItemsByStorage: {
      fridge: [],
      freezer: [],
      pantry: [],
      longTerm: [],
    },
    expiredItems: [],
    expiringSoon: [],
    lowStockItems: [],
    shoppingSummary: { total: 0, unchecked: 0, checked: 0 },
    shoppingItems: [],
    shoppingListId: null,
  };

  try {
    // ========== INVENTORY ==========
    // Fetch ALL inventory items fresh from DB (NO CACHE, ALWAYS FRESH)
    const inventoryResult = await withLogging(
      { table: 'inventory_items', operation: 'select', userId, locale, schema: 'public', params: { user_id: userId } },
      () => supabase
        .from('inventory_items')
        .select('id, name, quantity, unit, expiration_date, location, category, is_open, user_id')
        .eq('user_id', userId)
        .order('expiration_date', { ascending: true, nullsFirst: false })
    );
    const inventory = inventoryResult.data;
    const inventoryError = inventoryResult.error;
    
    if (inventoryError) {
      logger.error({ userId, error: inventoryError.message }, 'Error fetching inventory');    } else {
      const count = Array.isArray(inventory) ? inventory.length : 0;
      logger.debug({ userId, count }, 'Fetched inventory items from DB');    }

    if (inventory && Array.isArray(inventory)) {
      // CRITICAL: Verify all items belong to the correct user
      const allUserIds = [...new Set(inventory.map((item: any) => item.user_id))];
      const wrongUserItems = inventory.filter((item: any) => item.user_id !== userId);      
      const allItems: InventoryItem[] = inventory.map((item: any) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        expiry_date: item.expiration_date,
        location: item.location,
        category: item.category,
        is_open: item.is_open,
      }));

      // Group by location
      snapshot.inventoryItemsByStorage = {
        fridge: allItems.filter((item) => item.location === 'fridge'),
        freezer: allItems.filter((item) => item.location === 'freezer'),
        pantry: allItems.filter((item) => item.location === 'pantry'),
        longTerm: allItems.filter((item) => item.location === 'longTerm'),
      };

      // Calculate summary from fresh data
      snapshot.inventorySummary = {
        total: allItems.length,
        byLocation: {
          fridge: snapshot.inventoryItemsByStorage.fridge.length,
          freezer: snapshot.inventoryItemsByStorage.freezer.length,
          pantry: snapshot.inventoryItemsByStorage.pantry.length,
          longTerm: snapshot.inventoryItemsByStorage.longTerm.length,
        },
      };

      // CRITICAL: Separate expired vs expiring soon (expired items should be shown separately).
      // Days are counted from the start of today, not from the current time — an
      // item whose date is today has 0 days left and is expiring, not expired.
      const todayStart = new Date(now);
      todayStart.setHours(0, 0, 0, 0);
      const daysLeftOf = (expiryDate: string): number =>
        Math.ceil((new Date(expiryDate).getTime() - todayStart.getTime()) / (24 * 60 * 60 * 1000));

      snapshot.expiredItems = allItems.filter(
        (item) => item.expiry_date && daysLeftOf(item.expiry_date) < 0
      );

      snapshot.expiringSoon = allItems.filter((item) => {
        if (!item.expiry_date) return false;
        const daysLeft = daysLeftOf(item.expiry_date);
        return daysLeft >= 0 && daysLeft <= EXPIRING_SOON_DAYS;
      });

      // Calculate low stock items (CRITICAL: must check typeof number, not just <= 1, because null <= 1 is true)
      snapshot.lowStockItems = allItems.filter(
        (item) => typeof item.quantity === 'number' && item.quantity <= 1
      );
    }

    // ========== SHOPPING LIST ==========
    // Fetch shopping list fresh from DB
    const shoppingListsResult = await withLogging<Array<{ id: string }>>(
      { table: 'shopping_lists', operation: 'select', userId, locale, schema: 'public', params: { user_id: userId } },
      () => supabase
        .from('shopping_lists')
        .select('id')
        .eq('user_id', userId)
        .limit(1)
    );
    const { data: shoppingLists, error: shoppingListsError } = shoppingListsResult;

    if (shoppingListsError) {
      logger.error({ userId, error: shoppingListsError.message }, 'Error fetching shopping lists');
    }

    if (shoppingLists && shoppingLists.length > 0) {
      snapshot.shoppingListId = shoppingLists[0].id;

      // Get all items to calculate accurate counts
      const shoppingItemsResult = await withLogging<Array<{ id: string; name: string; quantity: number | null; unit: string | null; is_checked: boolean }>>(
        { table: 'shopping_list_items', operation: 'select', userId, locale, schema: 'public', params: { shopping_list_id: shoppingLists[0].id } },
        () => supabase
          .from('shopping_list_items')
          .select('id, name, quantity, unit, is_checked')
          .eq('shopping_list_id', shoppingLists[0].id)
          .order('created_at', { ascending: false })
      );
      const { data: allShoppingItems, error: shoppingItemsError } = shoppingItemsResult;

      if (allShoppingItems) {
        const uncheckedItems = allShoppingItems.filter(i => !i.is_checked);
        const checkedItems = allShoppingItems.filter(i => i.is_checked);
        
        snapshot.shoppingSummary = {
          total: allShoppingItems.length,
          unchecked: uncheckedItems.length,
          checked: checkedItems.length,
        };
        
        // Only return unchecked items for display (convert null to undefined for compatibility)
        snapshot.shoppingItems = uncheckedItems.slice(0, 50).map(item => ({
          ...item,
          quantity: item.quantity ?? undefined,
          unit: item.unit ?? undefined,
        }));
      }
    }

    // ========== PROFILE ==========
    // Fetch profile fresh from DB
    const [settingsResult, userResult] = await Promise.all([
      supabase
        .from('user_settings')
        .select('diet_type, allergies, disliked_ingredients')
        .eq('user_id', userId)
        .single(),
      supabase
        .from('users')
        .select('full_name, email')
        .eq('id', userId)
        .single(),
    ]);

    const settings = settingsResult.data;
    const user = userResult.data;

    snapshot.profile = {
      name: user?.full_name || user?.email?.split('@')[0] || undefined,
      diet: settings?.diet_type,
      allergies: settings?.allergies,
      disliked: settings?.disliked_ingredients,
    };

  } catch (err: any) {
    logger.error({ userId, error: err?.message }, 'Error fetching user snapshot');
  }

  return snapshot;
}

/**
 * Convert UserSnapshot to legacy UserContext format
 * @deprecated This is for backward compatibility during migration
 */
function snapshotToUserContext(snapshot: UserSnapshot): UserContext {
  const allItems = [
    ...snapshot.inventoryItemsByStorage.fridge,
    ...snapshot.inventoryItemsByStorage.freezer,
    ...snapshot.inventoryItemsByStorage.pantry,
    ...snapshot.inventoryItemsByStorage.longTerm,
  ];
  
  return {
    inventoryCount: snapshot.inventorySummary.total,
    inventoryItems: allItems,
    inventoryByLocation: snapshot.inventoryItemsByStorage,
    expiredItems: snapshot.expiredItems,
    expiringItems: snapshot.expiringSoon,
    lowStockItems: snapshot.lowStockItems,
    shoppingCount: snapshot.shoppingSummary.unchecked,
    shoppingItems: snapshot.shoppingItems,
    shoppingListId: snapshot.shoppingListId,
    profile: snapshot.profile,
  };
}

// ============================================================================
// USER CONTEXT LOADING (LEGACY - uses getUserSnapshot internally)
// ============================================================================

/**
 * @deprecated Use getUserSnapshot instead. This function now wraps getUserSnapshot
 * for backward compatibility but will be removed in future versions.
 */
async function loadUserContext(userId: string, locale: string = 'en'): Promise<UserContext> {
  // PRIORITY 0: Always use fresh snapshot from DB
  const snapshot = await getUserSnapshot(userId, locale);
  return snapshotToUserContext(snapshot);
}

// ============================================================================
// HELPER FUNCTIONS FOR PENDING FLOW AND DATE PARSING
// ============================================================================

function isCancel(text: string, locale: string): boolean {
  const t = text.trim().toLowerCase();
  const cancels: Record<string, string[]> = {
    en: ['cancel', 'never mind', 'nevermind'],
    uk: ['скасувати', 'відміна', 'неважливо'],
    ru: ['отмена', 'отменить', 'неважно'],
    lt: ['atšaukti'],
    pl: ['anuluj'],
    ro: ['anulează'],
    de: ['abbrechen'],
    es: ['cancelar'],
    it: ['annulla'],
    fr: ['annuler'],
  };
  return (cancels[locale] || cancels.en).some(c => t === c);
}

function mergeSlots(base: Record<string, unknown> | undefined, next: Slots): Slots {
  return { ...(base || {}), ...(next || {}) } as Slots;
}

function parseDateToISO(input: string): string | null {
  const t = input.trim();

  // YYYY-MM-DD
  const iso = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  // DD.MM.YYYY or DD/MM/YYYY
  const dmy = t.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/);
  if (dmy) {
    const dd = String(dmy[1]).padStart(2, '0');
    const mm = String(dmy[2]).padStart(2, '0');
    const yyyy = dmy[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  return null;
}

// ============================================================================
// AUTO-DETECT HELPERS FOR PRODUCTS
// ============================================================================

/**
 * Auto-detect the category for a product based on its name
 * Uses lexicon for multilingual support (term_type='category_keyword')
 */
async function detectCategory(productName: string, locale: string = 'en'): Promise<string> {
  const name = productName.toLowerCase();
  const lexicon = await loadLexicon(locale);
  
  // Get category keywords from lexicon (multilingual)
  const categoryKeywords = lexicon
    .filter(e => e.term_type === 'category_keyword')
    .reduce((acc, e) => {
      const category = e.canonical.toLowerCase();
      if (!acc[category]) acc[category] = [];
      acc[category].push(...[e.canonical, ...e.aliases].map(a => a.toLowerCase()));
      return acc;
    }, {} as Record<string, string[]>);
  
  // Dairy & Eggs (check lexicon first, fallback to English)
  const dairyKeywords = categoryKeywords['dairy_eggs'] || ['milk', 'cheese', 'yogurt', 'butter', 'cream', 'egg', 'cottage', 'sour cream', 'kefir'];
  if (dairyKeywords.some(kw => name.includes(kw))) {
    return 'dairy_eggs';
  }
  
  // Meat, Fish & Protein (check lexicon first, fallback to English)
  const meatKeywords = categoryKeywords['meat_fish_protein'] || ['meat', 'chicken', 'beef', 'pork', 'fish', 'salmon', 'shrimp', 'bacon', 'ham', 'sausage', 'turkey', 'duck', 'lamb', 'tuna', 'crab', 'lobster', 'tofu', 'tempeh', 'seitan'];
  if (meatKeywords.some(kw => name.includes(kw))) {
    return 'meat_fish_protein';
  }
  
  // Vegetables & Fruits
  const vegKeywords = categoryKeywords['vegetables_fruits'] || ['vegetable', 'fruit', 'lettuce', 'spinach', 'salad', 'cucumber', 'tomato', 'pepper', 'carrot', 'celery', 'broccoli', 'cauliflower', 'mushroom', 'zucchini', 'eggplant', 'asparagus', 'onion', 'garlic', 'potato', 'apple', 'orange', 'banana', 'berry', 'grape', 'lemon', 'lime', 'avocado', 'mango', 'pineapple', 'melon', 'watermelon', 'peach', 'pear', 'plum', 'cherry', 'kiwi'];
  if (vegKeywords.some(kw => name.includes(kw))) {
    return 'vegetables_fruits';
  }
  
  // Grains & Bakery
  const bakeryKeywords = categoryKeywords['grains_bakery'] || ['bread', 'roll', 'bun', 'bagel', 'croissant', 'muffin', 'cake', 'pastry', 'pie', 'toast'];
  if (bakeryKeywords.some(kw => name.includes(kw))) {
    return 'grains_bakery';
  }
  
  // Grains & Pasta (pantry)
  const grainsKeywords = categoryKeywords['grains_pasta'] || ['rice', 'pasta', 'noodle', 'spaghetti', 'macaroni', 'quinoa', 'couscous', 'bulgur', 'barley', 'oat', 'cereal', 'granola'];
  if (grainsKeywords.some(kw => name.includes(kw))) {
    return 'grains_pasta';
  }
  
  // Legumes & Beans
  const legumeKeywords = categoryKeywords['legumes_beans'] || ['bean', 'lentil', 'chickpea', 'pea', 'hummus', 'falafel'];
  if (legumeKeywords.some(kw => name.includes(kw))) {
    return 'legumes_beans';
  }
  
  // Spices & Seasonings
  const spiceKeywords = categoryKeywords['spices_seasonings'] || ['spice', 'herb', 'salt', 'pepper', 'oregano', 'basil', 'thyme', 'rosemary', 'cumin', 'paprika', 'cinnamon', 'nutmeg', 'ginger', 'turmeric', 'curry', 'chili'];
  if (spiceKeywords.some(kw => name.includes(kw))) {
    return 'spices_seasonings';
  }
  
  // Oils, Vinegar & Sauces
  if (['oil', 'vinegar', 'sauce', 'ketchup', 'mustard', 'mayo', 'mayonnaise', 'soy sauce', 'dressing', 'marinade'].some(kw => name.includes(kw))) {
    return 'oils_vinegar_sauces';
  }
  
  // Fats & Oils
  if (['butter', 'margarine', 'lard', 'shortening', 'ghee'].some(kw => name.includes(kw))) {
    return 'fats_oils';
  }
  
  // Sweets & Snacks
  if (['chocolate', 'candy', 'cookie', 'biscuit', 'chip', 'cracker', 'snack', 'popcorn', 'pretzel', 'ice cream', 'dessert', 'sweet'].some(kw => name.includes(kw))) {
    return 'sweets_snacks';
  }
  
  // Drinks
  if (['juice', 'soda', 'water', 'tea', 'coffee', 'milk', 'smoothie', 'drink', 'beverage', 'wine', 'beer'].some(kw => name.includes(kw))) {
    return 'drinks';
  }
  
  // Canned Goods & Jars
  if (['canned', 'can of', 'jar', 'preserved', 'pickled'].some(kw => name.includes(kw))) {
    return 'canned_goods_jars';
  }
  
  // Baking
  if (['flour', 'sugar', 'baking', 'yeast', 'vanilla', 'cocoa', 'powder'].some(kw => name.includes(kw))) {
    return 'baking';
  }
  
  // Frozen items
  if (['frozen', 'ice'].some(kw => name.includes(kw))) {
    return 'frozen_meals';
  }
  
  // Default
  return 'other';
}

/**
 * Calculate default expiry date based on product type
 */
function calculateDefaultExpiry(productName: string, location: string, now: Date): string | null {
  // CRITICAL: Use the DB server 'now' passed from getUserSnapshot, not new Date()
  // This ensures expiry dates are calculated from the same timestamp used for expiry checks
  const name = productName.toLowerCase();
  let daysToExpiry = 7; // Default
  
  // Meat & Fish - short shelf life
  if (['chicken', 'beef', 'pork', 'fish', 'salmon', 'shrimp', 'meat'].some(kw => name.includes(kw))) {
    daysToExpiry = location === 'freezer' ? 90 : 3;
  }
  // Dairy
  else if (['milk'].some(kw => name.includes(kw))) {
    daysToExpiry = 7;
  }
  else if (['yogurt', 'cream'].some(kw => name.includes(kw))) {
    daysToExpiry = 14;
  }
  else if (['cheese', 'butter'].some(kw => name.includes(kw))) {
    daysToExpiry = 30;
  }
  // Eggs
  else if (name.includes('egg')) {
    daysToExpiry = 28;
  }
  // Fresh produce
  else if (['lettuce', 'spinach', 'salad', 'berry', 'strawberry'].some(kw => name.includes(kw))) {
    daysToExpiry = 5;
  }
  else if (['tomato', 'cucumber', 'pepper', 'mushroom'].some(kw => name.includes(kw))) {
    daysToExpiry = 7;
  }
  else if (['carrot', 'celery', 'broccoli', 'cauliflower'].some(kw => name.includes(kw))) {
    daysToExpiry = 14;
  }
  else if (['apple', 'orange', 'lemon', 'onion', 'garlic', 'potato'].some(kw => name.includes(kw))) {
    daysToExpiry = 30;
  }
  // Bread
  else if (['bread', 'roll', 'bun', 'bagel'].some(kw => name.includes(kw))) {
    daysToExpiry = location === 'freezer' ? 90 : 5;
  }
  // Pantry items - long shelf life
  else if (['rice', 'pasta', 'flour', 'sugar', 'oil', 'vinegar', 'spice', 'canned', 'dried'].some(kw => name.includes(kw))) {
    daysToExpiry = 365;
  }
  // Frozen items
  else if (location === 'freezer') {
    daysToExpiry = 90;
  }
  
  const expiryDate = new Date(now);
  expiryDate.setDate(expiryDate.getDate() + daysToExpiry);
  return expiryDate.toISOString().split('T')[0];
}

// ============================================================================
// SESSION MANAGEMENT
// ============================================================================

async function getOrCreateSession(userId: string, locale: string): Promise<Session> {
  const { data: existing, error: selectError } = await supabase
    .from('holo_chat_sessions')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (existing && !selectError) {
    if (existing.locale !== locale) {
      await supabase
        .from('holo_chat_sessions')
        .update({ locale })
        .eq('id', existing.id);
      existing.locale = locale;
    }
    return {
      ...existing,
      off_topic_streak: existing.off_topic_streak || 0,
      last_open_recipe_title: existing.last_open_recipe_title || null,
    } as Session;
  }

  const { data: newSession, error: insertError } = await supabase
    .from('holo_chat_sessions')
    .insert({
      user_id: userId,
      locale,
      last_search: {},
      last_results_recipe_ids: [],
      pending: {},
      off_topic_streak: 0,
    })
    .select()
    .single();

  if (insertError || !newSession) {
    logger.error({ userId, error: insertError?.message }, 'Error creating session');
    return {
      id: '',
      user_id: userId,
      locale,
      last_intent_key: null,
      last_search: {},
      last_results_recipe_ids: [],
      last_open_recipe_id: null,
      last_open_recipe_title: null,
      off_topic_streak: 0,
      pending: {},
    };
  }

  return newSession as Session;
}

async function updateSession(sessionId: string, updates: Partial<Session>): Promise<void> {
  if (!sessionId) return;

  const { error } = await supabase
    .from('holo_chat_sessions')
    .update(updates)
    .eq('id', sessionId);

  if (error) {
    logger.error({ sessionId, error: error.message }, 'Error updating session');
  }
}

// ============================================================================
// TEXT NORMALIZATION
// ============================================================================

function normalizeText(text: string): string {
  return text.toLowerCase().trim().replace(/\s+/g, ' ');
}

function normalizeLocaleCode(locale: string): string {
  const base = (locale || 'en').toLowerCase().split(/[-_]/)[0];
  if (base === 'ua') return 'uk';
  return base || 'en';
}

// ============================================================================
// SLOT EXTRACTION
// ============================================================================

const CONNECTORS: Record<string, string[]> = {
  en: ['and', 'with', ','],
  uk: ['і', 'та', 'й', 'з', ','],
  ru: ['и', 'с', ','],
  lt: ['ir', 'su', ','],
  pl: ['i', 'z', ','],
  ro: ['și', 'cu', ','],
  de: ['und', 'mit', ','],
  es: ['y', 'con', ','],
  it: ['e', 'con', ','],
  fr: ['et', 'avec', ','],
};

const RECIPE_PHRASES_TO_REMOVE: Record<string, string[]> = {
  en: [
    'what can i cook with', 'what can i cook', 'what to cook with', 'what to cook',
    'what should i cook with', 'what should i cook', 'what to make with', 'what to make',
    'find me a recipe for', 'find me a recipe with', 'find me a recipe',
    'find me recipe for', 'find me recipe with', 'find me recipe',
    'find a recipe for', 'find a recipe with', 'find a recipe',
    'find recipe for', 'find recipe with', 'find recipe', 'search for',
    'how to make', 'how to cook', 'recipe for', 'recipe with', 'recipe',
    'recipes with', 'recipes for', 'recipes',
    'cook with', 'make with', 'prepare with', 'dish with',
    'something with', 'meal with', 'dinner with', 'lunch with', 'breakfast with',
    'i have', 'i want', 'i need', 'can you', 'please', 'help me',
    'create for me shopping list', 'create shopping list', 'make shopping list',
    'generate shopping list', 'shopping list for me', 'create for me',
    'make me a', 'generate for me', 'build me a', 'give me a',
    'find me', 'show me', 'get me', 'search',
  ],
  uk: [
    'що приготувати', 'що можна приготувати', 'що зробити', 'як приготувати',
    'знайди рецепт', 'рецепт з', 'рецепти з', 'страва з', 'страви з',
    'приготуй', 'зроби', 'покажи рецепт', 'покажи рецепти',
    'у мене є', 'я маю', 'я хочу', 'допоможи',
  ],
  ru: [
    'что приготовить', 'что можно приготовить', 'что сделать', 'как приготовить',
    'найди рецепт', 'рецепт из', 'рецепты из', 'рецепт с', 'рецепты с',
    'блюдо из', 'блюда из', 'приготовь', 'сделай', 'покажи рецепт', 'покажи рецепты',
    'у меня есть', 'я хочу', 'помоги',
  ],
  lt: ['ką pagaminti', 'ką galiu pagaminti', 'kaip pagaminti', 'receptas su', 'receptai su'],
  pl: ['co ugotować', 'co mogę ugotować', 'jak ugotować', 'przepis z', 'przepisy z', 'znajdź przepis'],
  ro: ['ce să gătesc', 'ce pot găti', 'cum să gătesc', 'rețetă cu', 'rețete cu'],
  de: ['was kann ich kochen', 'was kochen', 'wie kocht man', 'rezept mit', 'rezepte mit', 'finde rezept'],
  es: ['qué puedo cocinar', 'qué cocinar', 'cómo cocinar', 'receta con', 'recetas con', 'buscar receta'],
  it: ['cosa posso cucinare', 'cosa cucinare', 'come cucinare', 'ricetta con', 'ricette con', 'trova ricetta'],
  fr: ['que puis-je cuisiner', 'quoi cuisiner', 'comment cuisiner', 'recette avec', 'recettes avec', 'trouver recette'],
};

const STOP_WORDS: Record<string, string[]> = {
  en: ['the', 'a', 'an', 'some', 'any', 'from', 'for', 'to', 'of', 'in', 'on', 'at', 'by', 'my', 'your', 'this', 'that', 'it', 'is', 'are', 'with', 'and'],
  uk: ['з', 'із', 'та', 'і', 'й', 'у', 'в', 'на', 'до', 'від', 'для', 'про', 'за', 'мій', 'моя', 'моє', 'мої', 'цей', 'ця', 'це', 'є'],
  ru: ['из', 'с', 'и', 'в', 'на', 'к', 'от', 'для', 'про', 'за', 'мой', 'моя', 'моё', 'мои', 'этот', 'эта', 'это', 'есть'],
  lt: ['iš', 'su', 'ir', 'į', 'ant', 'prie', 'nuo', 'dėl'],
  pl: ['z', 'ze', 'i', 'w', 'na', 'do', 'od', 'dla', 'o'],
  ro: ['din', 'cu', 'și', 'în', 'pe', 'la', 'de', 'pentru'],
  de: ['aus', 'mit', 'und', 'in', 'auf', 'zu', 'von', 'für'],
  es: ['de', 'con', 'y', 'en', 'a', 'para', 'por'],
  it: ['di', 'con', 'e', 'in', 'a', 'per', 'su', 'da'],
  fr: ['de', 'avec', 'et', 'en', 'à', 'pour', 'sur', 'par'],
};

function withoutLeadingAmount(text: string, unit: string | undefined): string {
  const amount = text.match(/^\d+(?:[.,]\d+)?/);
  if (!amount) return text;
  let rest = text.slice(amount[0].length);
  const unitPrefix = unit
    ? new RegExp(`^\\s*${unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])\\s*`, 'iu')
    : null;
  if (unitPrefix?.test(rest)) rest = rest.replace(unitPrefix, '');
  else if (/^\s+/.test(rest)) rest = rest.replace(/^\s+(?:x\s+)?/i, '');
  else return text;
  rest = rest.replace(/^(?:(?:of|de|di)\s+|d')/i, '').trim();
  return rest.length > 1 ? rest : text;
}

async function extractSlots(
  normalizedText: string,
  locale: string,
  lexicon: LexiconEntry[],
  userId?: string
): Promise<Slots> {
  const slots: Slots = {};

  // Extract quantity
  const qtyMatch = normalizedText.match(/(\d+(?:[.,]\d+)?)/);
  if (qtyMatch) {
    slots.qty = parseFloat(qtyMatch[1].replace(',', '.'));
  }

  // Extract unit
  const units = lexicon
    .filter((e) => e.term_type === 'unit')
    .flatMap((e) => [e.canonical, ...e.aliases])
    .sort((a, b) => b.length - a.length);

  for (const unit of units) {
    if (normalizedText.includes(unit.toLowerCase())) {
      slots.unit = unit;
      break;
    }
  }

  // Clean text for ingredient extraction
  let cleanedText = normalizedText;
  const phrasesToRemove = RECIPE_PHRASES_TO_REMOVE[locale] || RECIPE_PHRASES_TO_REMOVE['en'];
  const sortedPhrases = [...phrasesToRemove].sort((a, b) => b.length - a.length);
  for (const phrase of sortedPhrases) {
    cleanedText = cleanedText.replace(new RegExp(phrase, 'gi'), ' ');
  }
  cleanedText = cleanedText.replace(/\s+/g, ' ').trim();

  // Extract ingredients
  const connectors = CONNECTORS[locale] || CONNECTORS['en'];
  const stopWords = STOP_WORDS[locale] || STOP_WORDS['en'];

  const words = cleanedText.split(/\s+/);
  while (words.length > 0 && stopWords.includes(words[0].toLowerCase())) {
    words.shift();
  }
  cleanedText = words.join(' ');

  let tokens: string[] = [];
  if (cleanedText.includes(',')) {
    tokens = cleanedText.split(',').map((t) => t.trim()).filter(Boolean);
  } else {
    let splitText = cleanedText;
    for (const conn of connectors) {
      if (conn !== ',') {
        splitText = splitText.split(new RegExp(`\\s+${conn}\\s+`, 'gi')).join('|');
      }
    }
    tokens = splitText.split('|').map((t) => t.trim()).filter(Boolean);
  }

  const ingredientTerms = lexicon
    .filter((e) => e.term_type === 'ingredient' || e.term_type === 'item')
    .flatMap((e) => [e.canonical, ...e.aliases]);

  const foundIngredients: string[] = [];
  // CRITICAL: Escape units before building regex to avoid breaking on special chars
  function escapeRegExp(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  const unitsPattern = units.map(escapeRegExp).join('|');

  for (const token of tokens) {
    let cleanToken = token
      .replace(/\d+(?:[.,]\d+)?/g, '')
      .replace(new RegExp(unitsPattern, 'gi'), '')
      .trim();

    const tokenWords = cleanToken.split(/\s+/);
    while (tokenWords.length > 0 && stopWords.includes(tokenWords[0].toLowerCase())) {
      tokenWords.shift();
    }
    while (tokenWords.length > 0 && stopWords.includes(tokenWords[tokenWords.length - 1].toLowerCase())) {
      tokenWords.pop();
    }
    cleanToken = tokenWords.join(' ');

    if (cleanToken.length <= 1 || stopWords.includes(cleanToken.toLowerCase())) {
      continue;
    }

    const isKnown = ingredientTerms.some(
      (ing) => cleanToken.toLowerCase().includes(ing.toLowerCase()) || ing.toLowerCase().includes(cleanToken.toLowerCase())
    );

    // Accept token if:
    // 1. It's a known ingredient, OR
    // 2. There are multiple tokens (comma/connector separated), OR
    // 3. It's a single token that looks like a food item (2+ chars, not a command word)
    const commandWords = ['show', 'find', 'search', 'help', 'open', 'add', 'remove', 'buy', 'get'];
    const looksLikeFood = cleanToken.length >= 2 && !commandWords.includes(cleanToken.toLowerCase());
    
    if (isKnown || (tokens.length >= 2 && cleanToken.length > 2) || (tokens.length === 1 && looksLikeFood)) {
      foundIngredients.push(cleanToken);
    }
  }

  if (foundIngredients.length > 0) {
    slots.ingredients = foundIngredients;
  }

  // CRITICAL: Extract date for expiry intents
  const parsedDate = parseDateToISO(normalizedText);
  if (parsedDate) {
    slots.date = parsedDate;
  }
  
  // If we have a query but no ingredients, and the query looks like an ingredient, add it
  // But NOT if it looks like a shopping/pantry command
  const shoppingCommandWords = ['add', 'buy', 'get', 'put', 'remove', 'delete', 'додай', 'купи', 'видали', 'добавь', 'удали', 'kup', 'dodaj', 'usuń', 'cumpără', 'adaugă', 'șterge', 'kauf', 'füge', 'entferne', 'compra', 'añade', 'elimina', 'aggiungi', 'rimuovi', 'achète', 'ajoute', 'supprime', 'pirk', 'pridėk', 'pašalink'];
  const isShoppingCommand = shoppingCommandWords.some(w => normalizedText.toLowerCase().startsWith(w));
  
  if (!slots.ingredients?.length && cleanedText && cleanedText.length > 1 && !isShoppingCommand) {
    const potentialIngredient = cleanedText.replace(/^(a|the|an|some|any|with|for|me)\s+/gi, '').trim();
    if (potentialIngredient.length > 1) {
      slots.ingredients = [potentialIngredient];
    }
  }

  // FIRST: Extract item from shopping/pantry commands like "add X to shopping list" or "remove X from fridge"
  // This takes priority over generic item extraction
  const shoppingPantryPatterns = [
    // English - ADD with destination (more specific, must come first)
    /(?:add|put|buy|get)\s+(.+?)\s+(?:to|in|on|into)\s+(?:my\s+)?(?:shopping\s*list|shopping|list|cart|fridge|pantry|inventory)/i,
    /(?:add|put|buy|get)\s+(.+?)\s+(?:to|in|on|into)\s+(?:shopping\s*list|shopping|list|cart|fridge|pantry|inventory)/i,
    // English - REMOVE with source (more specific, must come first)
    /(?:remove|delete|take\s+out|throw\s+away|throw\s+out)\s+(.+?)\s+(?:from|out\s+of)\s+(?:my\s+)?(?:fridge|pantry|inventory|freezer)/i,
    /(?:remove|delete|take\s+out)\s+(.+?)\s+(?:from|out\s+of)\s+(?:fridge|pantry|inventory|freezer)/i,
    // English - simple "remove X" patterns
    /^remove\s+(?:the\s+)?(.+?)$/i,
    /^delete\s+(?:the\s+)?(.+?)$/i,
    /^take\s+out\s+(?:the\s+)?(.+?)$/i,
    // English - simple "add X" patterns (fallback for when no destination specified)
    /^add\s+(?:\d+\s*(?:kg|g|l|ml|pcs?|pieces?|items?|units?|bottles?|cans?|boxes?|packs?|bags?|bunches?|dozen|dz)?\s*)?(.+?)$/i,
    /^put\s+(?:\d+\s*(?:kg|g|l|ml|pcs?|pieces?|items?|units?|bottles?|cans?|boxes?|packs?|bags?|bunches?|dozen|dz)?\s*)?(.+?)$/i,
    /(?:buy|get|need)\s+(.+?)$/i,
    // Ukrainian - add
    /(?:додай|купи|поклади)\s+(.+?)\s+(?:до|в|у|на)\s+(?:списку?|покупок|холодильника?|кошика?)/i,
    /(?:купи|потрібно)\s+(.+?)$/i,
    // Ukrainian - remove
    /(?:видали|прибери|викинь)\s+(.+?)\s+(?:з|із)\s+(?:холодильника?|комори)/i,
    /(?:видали|прибери)\s+(.+?)$/i,
    // Russian - add
    /(?:добавь|купи|положи)\s+(.+?)\s+(?:в|на)\s+(?:список|покупки|холодильник|корзину)/i,
    /(?:купи|нужно)\s+(.+?)$/i,
    // Russian - remove
    /(?:удали|убери|выброси)\s+(.+?)\s+(?:из)\s+(?:холодильника|кладовой)/i,
    /(?:удали|убери)\s+(.+?)$/i,
    // Lithuanian - add
    /(?:pridėk|pirk|įdėk)\s+(.+?)\s+(?:į|prie)\s+(?:sąrašą|pirkinių|šaldytuvą)/i,
    /(?:pirk|reikia)\s+(.+?)$/i,
    // Lithuanian - remove
    /(?:pašalink|išimk)\s+(.+?)\s+(?:iš)\s+(?:šaldytuvo|sandėliuko)/i,
    /(?:pašalink|išimk)\s+(.+?)$/i,
    // Polish - add
    /(?:dodaj|kup|włóż)\s+(.+?)\s+(?:do|na)\s+(?:listę?|listy|zakupów|lodówki)/i,
    /(?:kup|potrzebuję)\s+(.+?)$/i,
    // Polish - remove
    /(?:usuń|wyrzuć)\s+(.+?)\s+(?:z)\s+(?:lodówki|spiżarni)/i,
    /(?:usuń|wyrzuć)\s+(.+?)$/i,
    // Romanian - add
    /(?:adaugă|cumpără|pune)\s+(.+?)\s+(?:la|în|pe)\s+(?:listă|cumpărături|frigider)/i,
    /(?:cumpără|am nevoie de)\s+(.+?)$/i,
    // Romanian - remove
    /(?:șterge|scoate)\s+(.+?)\s+(?:din)\s+(?:frigider|cămară)/i,
    /(?:șterge|scoate)\s+(.+?)$/i,
    // German - add
    /(?:füge|kauf|leg)\s+(.+?)\s+(?:zur?|auf|in)\s+(?:liste|einkaufsliste|kühlschrank)/i,
    /(?:kauf|kaufe|brauche)\s+(.+?)$/i,
    // German - remove
    /(?:entferne|lösche|nimm)\s+(.+?)\s+(?:aus)\s+(?:dem\s+)?(?:kühlschrank|vorratskammer)/i,
    /(?:entferne|lösche)\s+(.+?)$/i,
    // Spanish - add
    /(?:añade|compra|pon)\s+(.+?)\s+(?:a|en)\s+(?:la\s+)?(?:lista|compras|nevera)/i,
    /(?:compra|necesito)\s+(.+?)$/i,
    // Spanish - remove
    /(?:elimina|quita|saca)\s+(.+?)\s+(?:de)\s+(?:la\s+)?(?:nevera|despensa)/i,
    /(?:elimina|quita)\s+(.+?)$/i,
    // Italian - add
    /(?:aggiungi|compra|metti)\s+(.+?)\s+(?:alla?|nella?|in)\s+(?:lista|spesa|frigo)/i,
    /(?:compra|ho bisogno di)\s+(.+?)$/i,
    // Italian - remove
    /(?:rimuovi|togli|butta)\s+(.+?)\s+(?:dal?|dalla?)\s+(?:frigo|dispensa)/i,
    /(?:rimuovi|togli)\s+(.+?)$/i,
    // French - add
    /(?:ajoute|achète|mets)\s+(.+?)\s+(?:à|sur|dans)\s+(?:la\s+)?(?:liste|courses|frigo)/i,
    /(?:achète|j'ai besoin de)\s+(.+?)$/i,
    // French - remove
    /(?:supprime|enlève|retire)\s+(.+?)\s+(?:du|de la)\s+(?:frigo|garde-manger)/i,
    /(?:supprime|enlève)\s+(.+?)$/i,
  ];
  
  for (const pattern of shoppingPantryPatterns) {
    const match = normalizedText.match(pattern);
    if (match && match[1]) {
      // The amount is already in slots.qty / slots.unit; "3 onions" is onions.
      const extractedItem = withoutLeadingAmount(
        match[1].trim()
          .replace(/^(a|an|the|some|any)\s+/i, '')
          .replace(/\s+(please|pls)$/i, '')
          .trim(),
        slots.unit,
      );
      if (extractedItem.length > 1 && extractedItem.length < 50) {
        slots.item = extractedItem;
        break;
      }
    }
  }

  // SECOND: Extract single item from lexicon (if not already found)
  if (!slots.item) {
    const items = lexicon
      .filter((e) => e.term_type === 'ingredient' || e.term_type === 'item')
      .flatMap((e) => [e.canonical, ...e.aliases])
      .sort((a, b) => b.length - a.length);

    for (const item of items) {
      if (normalizedText.includes(item.toLowerCase())) {
        slots.item = item;
        break;
      }
    }
  }

  // THIRD: Use first ingredient as item if still not found
  if (!slots.item && foundIngredients.length > 0) {
    slots.item = foundIngredients[0];
  }

  // Try to match product from user's inventory (with timeout)
  if (userId && cleanedText.length > 2) {
    try {
      const timeoutPromise = new Promise<never>((_, reject) => 
        setTimeout(() => reject(new Error('Entity match timeout')), 2000)
      );
      const productMatches = await Promise.race([
        holoEntityIndexService.matchUserProducts(cleanedText, locale, userId, { threshold: 0.35, limit: 1 }),
        timeoutPromise
      ]);
      if (productMatches.length > 0) {
        slots.product = productMatches[0].name;
        slots.productId = productMatches[0].entityId;
      }
    } catch {
      // Entity index may not be populated yet or timed out
    }
  }

  // Try to match recipe (with timeout)
  if (cleanedText.length > 3) {
    try {
      const timeoutPromise = new Promise<never>((_, reject) => 
        setTimeout(() => reject(new Error('Entity match timeout')), 2000)
      );
      const recipeMatches = await Promise.race([
        holoEntityIndexService.matchRecipes(cleanedText, locale, { threshold: 0.4, limit: 1 }),
        timeoutPromise
      ]);
      if (recipeMatches.length > 0) {
        slots.recipe = recipeMatches[0].name;
        slots.recipeId = recipeMatches[0].entityId;
      }
    } catch {
      // Entity index may not be populated yet
    }
  }

  // Extract query from cleaned text (after recipe phrases removed)
  // The cleanedText already has recipe phrases removed, so use it directly
  if (cleanedText && cleanedText.length > 1 && cleanedText !== normalizedText) {
    // cleanedText is what remains after removing recipe phrases
    // Use it as the query if it looks like a search term
    const potentialQuery = cleanedText.replace(/^(a|the|an|some|any|with|for|me)\s+/gi, '').trim();
    if (potentialQuery.length > 1) {
      slots.query = potentialQuery;
    }
  }
  
  // Also try to extract query from original text using specific phrases
  const queryPhrases = [
    // English
    'find me recipe with', 'find me recipe for', 'find me a recipe with', 'find me a recipe for',
    'find recipe with', 'find recipe for', 'find a recipe with', 'find a recipe for',
    'find me recipes with', 'find me recipes for', 'find recipes with', 'find recipes for',
    'search for recipe', 'search for recipes', 'search recipe', 'search recipes',
    'how to make', 'how to cook', 'how do i make', 'how do i cook',
    'recipe for', 'recipe with', 'recipes with', 'recipes for',
    'show me recipe', 'show me recipes', 'give me recipe', 'give me recipes',
    'i want recipe', 'i want to cook', 'i want to make',
    'find recipe', 'find recipes',
    // Ukrainian
    'знайди мені рецепт з', 'знайди мені рецепт', 'знайди рецепт з', 'знайди рецепт',
    'покажи рецепт', 'покажи рецепти', 'як приготувати', 'що приготувати з',
    'рецепт з', 'рецепти з',
    // Russian
    'найди мне рецепт с', 'найди мне рецепт', 'найди рецепт с', 'найди рецепт',
    'покажи рецепт', 'покажи рецепты', 'как приготовить', 'что приготовить из',
    'рецепт с', 'рецепты с', 'рецепт из', 'рецепты из',
    // Polish
    'znajdź mi przepis z', 'znajdź mi przepis', 'znajdź przepis z', 'znajdź przepis',
    'pokaż przepis', 'jak zrobić',
    // German
    'finde mir rezept mit', 'finde mir rezept', 'finde rezept mit', 'finde rezept',
    'zeig mir rezept', 'wie macht man',
    // Spanish
    'buscar receta con', 'buscar receta de', 'buscar receta', 'busca receta',
    'cómo hacer', 'cómo cocinar',
    // Italian
    'trova ricetta con', 'trova ricetta di', 'trova ricetta', 'trovami ricetta',
    'come fare', 'come cucinare',
    // French
    'trouver recette avec', 'trouver recette de', 'trouver recette', 'trouve recette',
    'comment faire', 'comment cuisiner',
    // Romanian
    'găsește rețetă cu', 'găsește rețetă', 'arată rețetă', 'cum să fac',
    // Lithuanian
    'rask receptą su', 'rask receptą', 'kaip pagaminti',
  ];

  // Sort by length descending to match longer phrases first
  const sortedQueryPhrases = [...queryPhrases].sort((a, b) => b.length - a.length);

  let query = normalizedText;
  for (const phrase of sortedQueryPhrases) {
    if (query.includes(phrase)) {
      query = query.replace(phrase, '').trim();
    }
  }
  
  // Clean up remaining common words
  query = query.replace(/^(a|the|an|some|any|with|for|me)\s+/gi, '').trim();
  query = query.replace(/\s+(a|the|an|some|any)$/gi, '').trim();
  
  if (query && query !== normalizedText && query.length > 1) {
    slots.query = query;
  }
  
  // If no query extracted but we have ingredients, use first ingredient as query
  if (!slots.query && slots.ingredients && slots.ingredients.length === 1) {
    slots.query = slots.ingredients[0];
  }
  
  // If still no query, try to extract the main subject from the text
  if (!slots.query && normalizedText.length > 3) {
    // Look for pattern like "recipe with X" or "X recipe"
    const withMatch = normalizedText.match(/(?:with|з|с|con|avec|mit|cu|su)\s+(\w+)/i);
    if (withMatch) {
      slots.query = withMatch[1];
    }
  }
  
  // Handle single-word or short inputs as potential queries (e.g., "pasta", "chicken")
  // Only if no query was extracted and no ingredients found
  if (!slots.query && !slots.ingredients?.length && normalizedText.length > 2) {
    const words = normalizedText.split(/\s+/);
    // If it's 1-3 words and doesn't look like a command, treat as query
    if (words.length <= 3) {
      const commandWords = ['show', 'help', 'hello', 'hi', 'привіт', 'привет', 'допомога', 'помощь', 'hallo', 'hola', 'ciao', 'bonjour', 'salut'];
      const isCommand = commandWords.some(cmd => normalizedText.includes(cmd));
      if (!isCommand) {
        slots.query = normalizedText;
      }
    }
  }

  // Extract diet keywords
  const dietTerms = lexicon.filter((e) => e.term_type === 'diet');
  for (const diet of dietTerms) {
    const allTerms = [diet.canonical, ...diet.aliases];
    for (const term of allTerms) {
      if (normalizedText.includes(term.toLowerCase())) {
        slots.diet = diet.canonical;
        break;
      }
    }
    if (slots.diet) break;
  }

  // Extract location
  const locationTerms = lexicon.filter((e) => e.term_type === 'location');
  for (const loc of locationTerms) {
    const allTerms = [loc.canonical, ...loc.aliases];
    for (const term of allTerms) {
      if (normalizedText.includes(term.toLowerCase())) {
        slots.location = loc.canonical;
        break;
      }
    }
    if (slots.location) break;
  }

  // Extract language (for set_language intent)
  // Check for language names or codes in the message
  const languageKeywords: Record<string, string[]> = {
    en: ['english', 'англійська', 'английский', 'angielski', 'englisch', 'inglés', 'inglese', 'anglais'],
    uk: ['ukrainian', 'українська', 'украинский', 'ukraiński', 'ukrainisch', 'ucraniano', 'ucraino', 'ukrainien'],
    ru: ['russian', 'російська', 'русский', 'rosyjski', 'russisch', 'ruso', 'russo', 'russe'],
    lt: ['lithuanian', 'литовська', 'литовский', 'litewski', 'litauisch', 'lituano', 'lituano', 'lituanien'],
    pl: ['polish', 'польська', 'польский', 'polski', 'polnisch', 'polaco', 'polacco', 'polonais'],
    ro: ['romanian', 'румунська', 'румынский', 'rumuński', 'rumänisch', 'rumano', 'rumeno', 'roumain'],
    de: ['german', 'німецька', 'немецкий', 'niemiecki', 'deutsch', 'alemán', 'tedesco', 'allemand'],
    es: ['spanish', 'іспанська', 'испанский', 'hiszpański', 'spanisch', 'español', 'spagnolo', 'espagnol'],
    it: ['italian', 'італійська', 'итальянский', 'włoski', 'italienisch', 'italiano', 'italiano', 'italien'],
    fr: ['french', 'французька', 'французский', 'francuski', 'französisch', 'francés', 'francese', 'français'],
  };
  
  const lowerText = normalizedText.toLowerCase();
  for (const [code, keywords] of Object.entries(languageKeywords)) {
    if (keywords.some(kw => lowerText.includes(kw))) {
      slots.language = code;
      break;
    }
  }
  
  // Also check for language codes directly (en, uk, ru, etc.)
  if (!slots.language) {
    const codeMatch = normalizedText.match(/\b(en|uk|ua|ru|lt|pl|ro|de|es|it|fr)\b/i);
    if (codeMatch) {
      let code = codeMatch[1].toLowerCase();
      if (code === 'ua') code = 'uk'; // Normalize
      if (isSupportedLanguage(code)) {
        slots.language = code;
      }
    }
  }

  return slots;
}

// ============================================================================
// HEURISTIC FUNCTIONS
// ============================================================================

function evaluateHeuristic(
  heuristic: string,
  slots: Slots,
  uiEvent?: { type: string; recipe_id?: string },
  lexicon?: LexiconEntry[],
  normalizedText?: string,
  userContext?: UserContext
): boolean {
  switch (heuristic) {
    case 'INGREDIENT_LIST>=2':
      return (slots.ingredients?.length || 0) >= 2;

    case 'HAS_PRODUCT_ENTITY':
      return !!slots.productId;

    case 'HAS_RECIPE_ENTITY':
      return !!slots.recipeId;

    case 'WANTS_EXPIRING':
      if (!normalizedText) return false;
      const expiringKeywords = ['expir', 'spoil', 'зіпсу', 'закінч', 'испорт', 'истек', 'baig', 'zepsu', 'expir', 'abläuf', 'caduc', 'scad'];
      return expiringKeywords.some(kw => normalizedText.includes(kw));

    case 'WANTS_LOW_STOCK':
      if (!normalizedText) return false;
      const lowStockKeywords = ['low', 'running out', 'almost out', 'закінч', 'мало', 'заканч', 'kończy', 'termin', 'geht aus', 'acaba', 'finend', 'fini'];
      return lowStockKeywords.some(kw => normalizedText.includes(kw));

    case 'WANTS_SHOW_INVENTORY': {
      if (!normalizedText) return false;
      const inventoryKeywords = ['inventory', 'pantry', 'fridge', 'products', 'холодильник', 'продукт', 'lodówk', 'frigider', 'kühlschrank', 'nevera', 'frigo'];
      const hasInventoryKeyword = inventoryKeywords.some(kw => normalizedText.includes(kw));
      // Don't match if there's an add/remove/put verb (those are for pantry_add/pantry_remove)
      const inventoryActionVerbs = ['add', 'put', 'remove', 'delete', 'take out', 'throw', 'move', 'додай', 'поклади', 'видали', 'добавь', 'положи', 'удали', 'dodaj', 'włóż', 'usuń', 'adaugă', 'pune', 'șterge', 'füge', 'lege', 'entferne', 'añade', 'pon', 'elimina', 'aggiungi', 'metti', 'rimuovi', 'ajoute', 'mets', 'supprime', 'pridėk', 'įdėk', 'pašalink'];
      const hasInventoryActionVerb = inventoryActionVerbs.some(v => normalizedText.includes(v));
      return hasInventoryKeyword && !hasInventoryActionVerb;
    }

    case 'WANTS_SHOW_SHOPPING': {
      if (!normalizedText) return false;
      const showShoppingKeywords = ['shopping', 'покупок', 'покупки', 'zakupów', 'cumpărături', 'einkaufsliste', 'compras', 'spesa', 'courses'];
      const hasShowShoppingKeyword = showShoppingKeywords.some(kw => normalizedText.includes(kw));
      // Don't match if there's an add/buy/remove verb (those are for shopping_add/shopping_remove)
      const actionVerbs = ['add', 'buy', 'get', 'remove', 'delete', 'clear', 'додай', 'купи', 'видали', 'добавь', 'удали', 'kup', 'dodaj', 'usuń', 'cumpără', 'adaugă', 'șterge', 'kauf', 'füge', 'entferne', 'compra', 'añade', 'elimina', 'aggiungi', 'rimuovi', 'achète', 'ajoute', 'supprime', 'pirk', 'pridėk', 'pašalink'];
      const hasActionVerb = actionVerbs.some(v => normalizedText.includes(v));
      return hasShowShoppingKeyword && !hasActionVerb;
    }

    case 'WANTS_STEPS':
      if (!normalizedText) return false;
      const stepsKeywords = ['step', 'instruction', 'how to', 'крок', 'інструкц', 'шаг', 'инструкц', 'žingsn', 'krok', 'pași', 'schritt', 'paso', 'passagg', 'étape'];
      return stepsKeywords.some(kw => normalizedText.includes(kw));

    case 'WANTS_INGREDIENTS':
      if (!normalizedText) return false;
      const ingredientsKeywords = ['ingredient', 'what do i need', 'інгредієнт', 'що потрібно', 'ингредиент', 'что нужно', 'ingredien', 'składnik', 'zutat'];
      return ingredientsKeywords.some(kw => normalizedText.includes(kw));

    case 'WANTS_NUTRITION':
      if (!normalizedText) return false;
      const nutritionKeywords = ['nutrition', 'calorie', 'калорі', 'харчов', 'калори', 'пищев', 'kalorij', 'kalori', 'calorii', 'kalorien', 'calorías'];
      return nutritionKeywords.some(kw => normalizedText.includes(kw));

    case 'PROFILE_UPDATE_DIET':
      if (!normalizedText) return false;
      const dietPhrases = ['i am vegan', 'i am vegetarian', 'я веган', 'я вегетар', 'jestem wegan', 'sunt vegan', 'ich bin vegan', 'soy vegan', 'sono vegan', 'je suis végan'];
      return dietPhrases.some(p => normalizedText.includes(p));

    case 'RECIPE_NAME_QUERY':
      if (!normalizedText || slots.ingredients?.length || slots.qty) return false;
      const recipeKeywords = ['recipe', 'dish', 'meal', 'cook', 'make', 'find', 'search', 'рецепт', 'блюдо', 'страва', 'przepis', 'rezept', 'receta', 'ricetta', 'recette'];
      const hasRecipeKeyword = recipeKeywords.some(kw => normalizedText.includes(kw));
      return hasRecipeKeyword && normalizedText.length > 5 && normalizedText.length < 100;

    case 'OPEN_RECIPE_FROM_UI':
      return uiEvent?.type === 'open_recipe' && !!uiEvent.recipe_id;

    case 'SHOW_STEPS_FROM_UI':
      return uiEvent?.type === 'show_steps';

    case 'WANTS_ADD_PANTRY':
      if (!lexicon || !normalizedText) return false;
      const addVerbs = lexicon.filter((e) => e.term_type === 'verb_add').flatMap((e) => [e.canonical, ...e.aliases]);
      const pantryKeywords = ['pantry', 'fridge', 'inventory', 'холодильник', 'lodówk', 'frigider', 'kühlschrank', 'nevera', 'frigo'];
      const hasAddVerb = addVerbs.some((v) => normalizedText.includes(v.toLowerCase()));
      const hasPantryKeyword = pantryKeywords.some((p) => normalizedText.includes(p));
      const hasShoppingKeyword = ['shopping', 'покупок', 'zakupów', 'einkaufsliste', 'compras', 'spesa', 'courses'].some((p) => normalizedText.includes(p));
      return hasAddVerb && (hasPantryKeyword || !hasShoppingKeyword) && (!!slots.item || !!slots.product);

    case 'WANTS_REMOVE_PANTRY':
      if (!lexicon || !normalizedText) return false;
      const removeVerbs = lexicon.filter((e) => e.term_type === 'verb_remove').flatMap((e) => [e.canonical, ...e.aliases]);
      const pantryKeywordsRemove = ['pantry', 'fridge', 'inventory', 'холодильник', 'lodówk', 'frigider', 'kühlschrank', 'nevera', 'frigo'];
      const hasRemoveVerb = removeVerbs.some((v) => normalizedText.includes(v.toLowerCase()));
      const hasPantryKeywordRemove = pantryKeywordsRemove.some((p) => normalizedText.includes(p));
      return hasRemoveVerb && hasPantryKeywordRemove;

    case 'WANTS_ADD_SHOPPING':
      if (!lexicon || !normalizedText) return false;
      const buyVerbs = lexicon.filter((e) => e.term_type === 'verb_buy').flatMap((e) => [e.canonical, ...e.aliases]);
      const addVerbsShopping = lexicon.filter((e) => e.term_type === 'verb_add').flatMap((e) => [e.canonical, ...e.aliases]);
      // Extended shopping phrases for all 10 locales
      const shoppingPhrases = [
        // English
        'shopping', 'shopping list', 'list', 'cart', 'grocery',
        // Ukrainian
        'покупок', 'покупки', 'списку покупок', 'список покупок', 'кошик',
        // Russian
        'покупок', 'покупки', 'список покупок', 'корзину', 'корзина',
        // Lithuanian
        'pirkinių', 'sąrašą', 'pirkinių sąrašą',
        // Polish
        'zakupów', 'listę zakupów', 'lista zakupów',
        // Romanian
        'cumpărături', 'listă', 'lista de cumpărături',
        // German
        'einkaufsliste', 'einkauf', 'liste',
        // Spanish
        'compras', 'lista de compras', 'lista',
        // Italian
        'spesa', 'lista della spesa', 'lista',
        // French
        'courses', 'liste de courses', 'liste',
      ];
      const hasBuyVerb = buyVerbs.some((v) => normalizedText.includes(v.toLowerCase()));
      const hasAddVerbShopping = addVerbsShopping.some((v) => normalizedText.includes(v.toLowerCase()));
      const hasShoppingPhrase = shoppingPhrases.some((p) => normalizedText.includes(p));
      const hasItem = !!slots.item || !!slots.product;
      // "buy bread" should work without explicit "shopping list"
      // Also "add X to list" should work
      return (hasBuyVerb && hasItem) || (hasAddVerbShopping && hasShoppingPhrase && hasItem);

    case 'WANTS_REMOVE_SHOPPING':
      if (!lexicon || !normalizedText) return false;
      const removeVerbsShopping = lexicon.filter((e) => e.term_type === 'verb_remove').flatMap((e) => [e.canonical, ...e.aliases]);
      const shoppingPhrasesRemove = ['shopping', 'покупок', 'покупки', 'zakupów', 'cumpărături', 'einkaufsliste', 'compras', 'spesa', 'courses'];
      const hasRemoveVerbShopping = removeVerbsShopping.some((v) => normalizedText.includes(v.toLowerCase()));
      const hasShoppingPhraseRemove = shoppingPhrasesRemove.some((p) => normalizedText.includes(p));
      return hasRemoveVerbShopping && hasShoppingPhraseRemove;

    case 'OFF_TOPIC':
      if (!normalizedText) return false;
      const offTopicKeywords = ['joke', 'weather', 'news', 'translate', 'homework', 'жарт', 'анекдот', 'погода', 'новини', 'новости', 'witz', 'chiste', 'blague'];
      return offTopicKeywords.some(kw => normalizedText.includes(kw));

    default:
      return false;
  }
}

// ============================================================================
// INTENT SCORING
// ============================================================================

interface ScoredIntent {
  intent: Intent;
  score: number;
}

async function scoreIntents(
  normalizedText: string,
  locale: string,
  slots: Slots,
  uiEvent?: { type: string; recipe_id?: string },
  userContext?: UserContext
): Promise<ScoredIntent[]> {
  const intents = await loadIntents();
  const patterns = await loadPatterns(locale);
  const lexicon = await loadLexicon(locale);

  const scores = new Map<string, number>();

  for (const pattern of patterns) {
    let matched = false;

    switch (pattern.match_type) {
      case 'keyword':
        const keyword = pattern.is_case_sensitive ? pattern.pattern : pattern.pattern.toLowerCase();
        const text = pattern.is_case_sensitive ? normalizedText : normalizedText.toLowerCase();
        matched = text.includes(keyword);
        break;

      case 'phrase':
        const phrase = pattern.is_case_sensitive ? pattern.pattern : pattern.pattern.toLowerCase();
        const phraseText = pattern.is_case_sensitive ? normalizedText : normalizedText.toLowerCase();
        matched = phraseText.includes(phrase);
        break;

      case 'regex':
        try {
          const flags = pattern.is_case_sensitive ? '' : 'i';
          const regex = new RegExp(pattern.pattern, flags);
          matched = regex.test(normalizedText);
        } catch {
          logger.warn({ pattern: pattern.pattern }, 'Invalid regex pattern');
        }
        break;

      case 'heuristic':
        matched = evaluateHeuristic(pattern.pattern, slots, uiEvent, lexicon, normalizedText, userContext);
        break;
    }

    if (matched) {
      const currentScore = scores.get(pattern.intent_id) || 0;
      scores.set(pattern.intent_id, currentScore + pattern.weight);
    }
  }

  const scoredIntents: ScoredIntent[] = intents
    .map((intent) => ({
      intent,
      score: scores.get(intent.id) || 0,
    }))
    .filter((si) => si.score > 0)
    .sort((a, b) => {
      const aEffective = a.score + (a.intent.priority * 0.1);
      const bEffective = b.score + (b.intent.priority * 0.1);

      if (Math.abs(a.score - b.score) > 20) {
        return b.score - a.score;
      }

      return bEffective - aEffective;
    });

  return scoredIntents;
}

// ============================================================================
// RESPONSE RENDERING
// ============================================================================

function renderTemplate(template: string, slots: Slots): string {  let result = template;

  const replacements: Record<string, string | undefined> = {
    '{ingredients}': slots.ingredients?.join(', '),
    '{item}': slots.item,
    '{items}': slots.items, // List of items (plural) - for inventory/expiring lists
    '{product}': slots.item || slots.product, // Prefer item (from explicit pattern) over product (from entity matching)
    '{qty}': slots.qty !== undefined ? String(slots.qty) : undefined,
    '{unit}': slots.unit,
    '{query}': slots.query,
    '{recipeTitle}': slots.recipeTitle,
    '{count}': slots.count !== undefined ? String(slots.count) : undefined,
    '{total}': slots.count !== undefined ? String(slots.count) : undefined, // Alias for count
    '{expiring}': (slots as any).expiringCount !== undefined ? String((slots as any).expiringCount) : undefined,
    '{expiringCount}': (slots as any).expiringCount !== undefined ? String((slots as any).expiringCount) : undefined,
    '{expiredCount}': (slots as any).expiredCount !== undefined ? String((slots as any).expiredCount) : undefined,
    '{expiredItems}': (slots as any).expiredItems || undefined, // List of expired items with dates
    '{diet}': slots.diet,
    '{allergy}': slots.allergy,
    '{allergies}': slots.allergies,
    '{servings}': slots.servings !== undefined ? String(slots.servings) : undefined,
    '{calories}': slots.calories !== undefined ? String(slots.calories) : undefined,
    '{protein}': slots.protein !== undefined ? String(slots.protein) : undefined,
    '{carbs}': slots.carbs !== undefined ? String(slots.carbs) : undefined,
    '{fats}': slots.fats !== undefined ? String(slots.fats) : undefined,
    '{language}': slots.language,
  };

  // CRITICAL: Use global replacement (not just first occurrence)
  function escapeRegExp(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  for (const [placeholder, value] of Object.entries(replacements)) {
    if (value !== undefined) {
      result = result.replace(new RegExp(escapeRegExp(placeholder), 'g'), value);
    }
  }

  // Clean up remaining placeholders
  result = result.replace(/["']\{[^}]+\}["']/g, '');
  result = result.replace(/\{[^}]+\}/g, '');
  result = result.replace(/\s+/g, ' ').trim();

  return result;
}

/**
 * Get system response for pending flow or UI events
 * Falls back to English if locale not found
 */
async function getSystemResponse(
  systemKey: string,
  locale: string,
  slots?: Slots
): Promise<string> {
  // Try to find system intent by key (e.g., 'pending_cancelled', 'pending_ask_product')
  const intents = await loadIntents();
  const systemIntent = intents.find(i => i.intent_key === systemKey);
  
  if (systemIntent) {
    try {
      const response = await getResponse(systemIntent.id, locale, slots || {}, systemKey);
      return response.text;
    } catch {
      // Fall through to hardcoded fallback
    }
  }
  
  // Hardcoded fallbacks (English) - should be replaced by DB entries
  const fallbacks: Record<string, string> = {
    pending_cancelled: 'Okay - cancelled.',
    pending_ask_product: 'What item would you like to add?',
    pending_ask_product_remove: 'Which item should I remove?',
    pending_ask_qty: 'How many?',
    pending_ask_unit: 'What unit?',
    pending_ask_date: 'What expiry date? (YYYY-MM-DD)',
    pending_ask_date_expiry: 'What expiry date should I set? (YYYY-MM-DD)',
    pending_ask_location: 'Where should I store this?',
    pending_ask_recipe: 'Which recipe?',
    ui_opening_recipe: slots?.recipeTitle ? `Opening ${slots.recipeTitle}...` : 'Opening recipe...',
  };
  
  return fallbacks[systemKey] || 'I need more information.';
}

async function getResponse(
  intentId: string,
  locale: string,
  slots: Slots,
  intentKey?: string,
  preferredVariant?: number
): Promise<{ text: string; quick_replies?: string[]; variant: number }> {
  const responses = await loadResponses(locale);

  let matchingResponses = responses.filter((r) => r.intent_id === intentId && r.locale === locale);

  if (matchingResponses.length === 0) {
    matchingResponses = responses.filter((r) => r.intent_id === intentId && r.locale === 'en');
  }

  if (matchingResponses.length === 0) {
    const fallback = await loadFallback(locale);
    return {
      text: renderTemplate(fallback.text_template, slots),
      quick_replies: fallback.quick_replies,
      variant: 1,
    };
  }

  let response: Response;
  
  // If a specific variant is requested, try to find it
  if (preferredVariant) {
    const variantResponse = matchingResponses.find((r) => r.variant === preferredVariant);
    if (variantResponse) {
      response = variantResponse;
    } else {
      response = matchingResponses[0];
    }
  } else if (matchingResponses.length > 1 && (intentKey === 'off_topic_redirect' || intentKey === 'today_suggest')) {
    const randomIndex = Math.floor(Math.random() * matchingResponses.length);
    response = matchingResponses[randomIndex];
  } else {
    response = matchingResponses[0];
  }

  let renderedText = renderTemplate(response.text_template, slots);
  
  // ENHANCEMENT: Append personalized item information when available
  // This makes responses more informative even if templates don't include {items}
  if (intentKey === 'show_inventory' && slots.items && slots.count) {
    // If template doesn't already include items, append them
    if (!response.text_template.includes('{items}') && !renderedText.includes(slots.items.split(',')[0])) {
      renderedText += ` Here are some of your items: ${slots.items}.`;
    }
  } else if (intentKey === 'show_expiring' && slots.items) {
    // For expiring items, always show the list
    if (!response.text_template.includes('{items}') && !renderedText.includes(slots.items.split(',')[0])) {
      const expiringCount = (slots as any).expiringCount || 0;
      const expiredCount = (slots as any).expiredCount || 0;
      if (expiringCount > 0) {
        renderedText += ` Items expiring soon: ${slots.items}.`;
      }
      if (expiredCount > 0 && (slots as any).expiredItems) {
        renderedText += ` Already expired: ${(slots as any).expiredItems}.`;
      }
    }
  }  return {
    text: renderedText,
    quick_replies: response.payload?.quick_replies,
    variant: response.variant,
  };
}

// ============================================================================
// ACTION HANDLERS
// ============================================================================

/**
 * Result of executeAction including optional updated snapshot
 * PRIORITY 0: After any DB write, we re-fetch the snapshot and include it in the result
 */
interface ActionResult {
  cards?: RecipeCard[];
  items?: InventoryItem[];
  action?: { type: string; payload?: Record<string, unknown>; refresh?: string[] };
  sessionUpdates?: Partial<Session>;
  additionalText?: string;
  /** Replaces the intent's template reply. */
  text?: string;
  responseVariant?: number;
  /** Updated snapshot after DB writes - use this for rendering response */
  updatedSnapshot?: UserSnapshot;
}

// needs_translation: every locale but en and uk falls back to English.
const NUTRITION_NOT_CALCULATED: Record<string, (title: string) => string> = {
  en: (title) => `Nutrition for ${title} has not been calculated yet.`,
  uk: (title) => `Харчову цінність для «${title}» ще не розраховано.`,
};

function nutritionNotCalculated(locale: string, title: string): string {
  return (NUTRITION_NOT_CALCULATED[normalizeLocaleCode(locale)] ?? NUTRITION_NOT_CALCULATED.en)(title);
}

async function executeAction(
  actionType: string,
  actionPayload: Record<string, unknown>,
  slots: Slots,
  session: Session,
  userId: string,
  locale: string,
  userContext: UserContext,
  currentSnapshot?: UserSnapshot
): Promise<ActionResult> {
  const result: ActionResult = {};
  
  // PRIORITY 0: If snapshot provided, use it to ensure fresh data
  // Otherwise fall back to userContext (for backward compatibility)
  let freshContext = userContext;
  if (currentSnapshot) {
    freshContext = snapshotToUserContext(currentSnapshot);
  }

  switch (actionType) {
    // ==================== INVENTORY ACTIONS ====================
    case 'show_inventory': {
      // PRIORITY 0: Always use fresh context data
      slots.count = freshContext.inventoryCount;      // Include location breakdown in response
      const byLocation = freshContext.inventoryByLocation;
      result.items = freshContext.inventoryItems.slice(0, 10);
      result.action = { 
        type: 'show_inventory', 
        payload: { 
          count: freshContext.inventoryCount,
          byLocation: {
            fridge: byLocation.fridge.length,
            freezer: byLocation.freezer.length,
            pantry: byLocation.pantry.length,
            longTerm: byLocation.longTerm.length,
          },
          items: freshContext.inventoryItems.slice(0, 20).map(i => ({
            id: i.id,
            name: i.name,
            quantity: i.quantity,
            unit: i.unit,
            location: i.location,
            expiry_date: i.expiry_date,
          })),
        } 
      };
      break;
    }

    case 'show_expiring': {
      // PRIORITY 0: Always use fresh context data
      // CRITICAL: Separate expired vs expiring soon
      const expiredCount = freshContext.expiredItems.length;
      const expiringCount = freshContext.expiringItems.length;
      slots.count = expiringCount;
      (slots as any).expiredCount = expiredCount;
      slots.items = freshContext.expiringItems.slice(0, 5).map((i) => i.name).join(', ');
      result.items = freshContext.expiringItems;
      result.action = { 
        type: 'show_expiring', 
        payload: { 
          count: expiringCount,
          expiredCount: expiredCount,
          expiredItems: freshContext.expiredItems.map(i => ({
            id: i.id,
            name: i.name,
            expiry_date: i.expiry_date,
            location: i.location,
            quantity: i.quantity,
            unit: i.unit,
          })),
          items: freshContext.expiringItems.map(i => ({
            id: i.id,
            name: i.name,
            expiry_date: i.expiry_date,
            location: i.location,
            quantity: i.quantity,
            unit: i.unit,
          })),
        } 
      };
      // Use variant 2 if no expiring items, variant 3 if there are expired items
      if (expiringCount === 0) {
        result.responseVariant = 2;
      } else if (expiredCount > 0) {
        result.responseVariant = 3; // Show both expired and expiring
      }
      break;
    }

    case 'show_low_stock': {
      // PRIORITY 0: Always use fresh context data
      const lowStockCount = freshContext.lowStockItems.length;
      slots.count = lowStockCount;
      slots.items = freshContext.lowStockItems.slice(0, 5).map((i) => i.name).join(', ');
      result.items = freshContext.lowStockItems;
      result.action = { 
        type: 'show_low_stock', 
        payload: { 
          count: lowStockCount, 
          items: freshContext.lowStockItems.map(i => ({
            id: i.id,
            name: i.name,
            quantity: i.quantity,
            unit: i.unit,
            location: i.location,
          })),
        } 
      };
      // Use variant 2 if no low stock items
      if (lowStockCount === 0) {
        result.responseVariant = 2;
      }
      break;
    }

    case 'pantry_add': {
      // For add operations, prefer slots.item (from explicit "add X" pattern) over slots.product (from entity matching)
      const itemName = slots.item || slots.product;
      logger.debug({ itemName, slotsItem: slots.item, slotsProduct: slots.product }, 'pantry_add operation');
      if (itemName) {
        try {
          // Tier-based inventory limit enforcement
          const plan = await getUserPlan(userId);
          const currentInventoryCount = currentSnapshot?.inventorySummary.total || freshContext.inventoryCount;
          const INVENTORY_LIMITS: Record<string, number> = { free: 50, standard: 500, premium: 1200 };
          const inventoryLimit = INVENTORY_LIMITS[plan] ?? 50;
          
          if (currentInventoryCount >= inventoryLimit) {
            result.action = { 
              type: 'upgrade_required', 
              payload: { 
                screen: 'pricing',
                message: `Inventory limit reached (${inventoryLimit} items). Upgrade your plan for more capacity.`,
                currentCount: currentInventoryCount,
                limit: inventoryLimit,
              },
            };
            break;
          }
          
          // A location the user named is kept; otherwise the shared storage
          // rules place the product from its name and category, the same as
          // every add flow in the app.
          const detectedCategory = await detectCategory(itemName, locale);
          const placement = classifyStorage({
            name: itemName,
            category: detectedCategory,
            quantity: slots.qty || 1,
            unit: slots.unit || 'pcs',
            ...(slots.location ? { userLocation: slots.location as StorageLocation } : {}),
          });
          const detectedLocation = placement.location;
          // CRITICAL: Use DB server time from snapshot (not new Date()) for expiry calculation
          const dbNow = currentSnapshot?.now || new Date();
          const expirationDate = calculateDefaultExpiry(itemName, detectedLocation, dbNow);
          
          // Capitalize first letter
          const capitalizedName = itemName.charAt(0).toUpperCase() + itemName.slice(1);
          
          const { data: newItem, error } = await supabase.from('inventory_items').insert({
            user_id: userId,
            name: capitalizedName,
            quantity: slots.qty || 1,
            unit: slots.unit || 'pcs',
            category: detectedCategory,
            location: detectedLocation,
            location_source: placement.source,
            suggested_location: placement.suggestedLocation,
            expiration_date: expirationDate,
          }).select('id, name, quantity, unit, location, category, expiration_date').single();

          if (error) {
            logger.error({ userId, itemName: capitalizedName, error: error.message }, 'Error adding to pantry');
          } else {
            logger.info({ userId, itemName: capitalizedName, location: detectedLocation }, 'Successfully added to pantry');

            // Not awaited: the reply never waits on a nutrition lookup.
            if (newItem?.id) {
              void enrichInventoryItems({ userId, ids: [newItem.id], language: locale }).catch((err) => {
                logger.warn({ userId, code: err?.code }, 'chat add nutrition enrich failed');
              });
            }
            
            // PRIORITY 0: Re-fetch snapshot immediately after DB write
            const freshSnapshot = await getUserSnapshot(userId, locale);
            result.updatedSnapshot = freshSnapshot;
            
            // Update slots with fresh counts from new snapshot
            slots.count = freshSnapshot.inventorySummary.total;
            
            result.action = { 
              type: 'pantry_add', 
              payload: { 
                item: capitalizedName, 
                qty: slots.qty || 1, 
                unit: slots.unit || 'pcs',
                location: detectedLocation,
                category: detectedCategory,
                expiration_date: expirationDate,
                itemId: newItem?.id,
                // Include fresh totals in payload
                newTotal: freshSnapshot.inventorySummary.total,
              },
              refresh: ['inventory'], // Signal frontend to refresh inventory
            };
            // Sync entity index
            try {
              await holoEntityIndexService.syncProductsForUser(userId);
            } catch {}
          }
        } catch (err: any) {
          logger.error({ userId, error: err?.message }, 'pantry_add exception');
        }
      }
      break;
    }

    case 'pantry_remove': {
      // For remove operations, prefer slots.item (from explicit pattern) over slots.product
      const itemName = slots.item || slots.product;
      if (itemName) {
        // Find matching items
        const { data: matchingItems } = await supabase
          .from('inventory_items')
          .select('id, name, quantity, unit, location')
          .eq('user_id', userId)
          .ilike('name', `%${itemName}%`)
          .limit(5);

        if (matchingItems && matchingItems.length > 1) {
          // Multiple matches - store in pending and return confirmation request
          await updateSession(session.id, {
            pending: {
              awaiting: 'product' as const,
              intent: 'pantry_remove_confirm',
              draft: {
                ...slots,
                matches: matchingItems.map(i => ({
                  id: i.id,
                  name: i.name,
                  quantity: i.quantity,
                  unit: i.unit,
                  location: i.location,
                })),
              },
            },
          });
          
          result.action = { 
            type: 'confirm_remove', 
            payload: { 
              query: itemName,
              matches: matchingItems.map(i => ({
                id: i.id,
                name: i.name,
                quantity: i.quantity,
                unit: i.unit,
                location: i.location,
              })),
            } 
          };
        } else if (matchingItems && matchingItems.length === 1) {
          // Single match - remove it
          await supabase.from('inventory_items').delete().eq('id', matchingItems[0].id);
          
          // PRIORITY 0: Re-fetch snapshot immediately after DB write
          const freshSnapshot = await getUserSnapshot(userId, locale);
          result.updatedSnapshot = freshSnapshot;
          slots.count = freshSnapshot.inventorySummary.total;
          
          result.action = { 
            type: 'pantry_remove', 
            payload: { 
              item: matchingItems[0].name,
              itemId: matchingItems[0].id,
              location: matchingItems[0].location,
              newTotal: freshSnapshot.inventorySummary.total,
            },
            refresh: ['inventory'], // Signal frontend to refresh inventory
          };
          try {
            await holoEntityIndexService.syncProductsForUser(userId);
          } catch {}
        } else {
          // No matches found
          result.action = { 
            type: 'pantry_remove_not_found', 
            payload: { query: itemName } 
          };
        }
      }
      break;
    }

    case 'pantry_update_qty': {
      // For update operations, prefer slots.item (from explicit pattern) over slots.product
      const itemName = slots.item || slots.product;
      if (itemName && slots.qty !== undefined) {
        const { data: items } = await supabase
          .from('inventory_items')
          .select('id, name')
          .eq('user_id', userId)
          .ilike('name', `%${itemName}%`)
          .limit(1);

        if (items && items.length > 0) {
          await supabase.from('inventory_items').update({ quantity: slots.qty }).eq('id', items[0].id);
          
          // PRIORITY 0: Re-fetch snapshot immediately after DB write
          const freshSnapshot = await getUserSnapshot(userId, locale);
          result.updatedSnapshot = freshSnapshot;
          
          result.action = { 
            type: 'pantry_update_qty', 
            payload: { item: items[0].name, itemId: items[0].id, qty: slots.qty },
            refresh: ['inventory'],
          };
        }
      }
      break;
    }

    case 'pantry_set_expiry': {
      // For set expiry operations, prefer slots.item (from explicit pattern) over slots.product
      const itemName = slots.item || slots.product;
      if (itemName && slots.date) {
        const { data: items } = await supabase
          .from('inventory_items')
          .select('id, name')
          .eq('user_id', userId)
          .ilike('name', `%${itemName}%`)
          .limit(1);

        if (items && items.length > 0) {
          await supabase.from('inventory_items').update({ expiration_date: slots.date }).eq('id', items[0].id);
          
          // PRIORITY 0: Re-fetch snapshot immediately after DB write
          const freshSnapshot = await getUserSnapshot(userId, locale);
          result.updatedSnapshot = freshSnapshot;
          
          result.action = { 
            type: 'pantry_set_expiry', 
            payload: { item: items[0].name, itemId: items[0].id, expiry_date: slots.date },
            refresh: ['inventory'],
          };
        }
      }
      break;
    }

    case 'pantry_mark_used': {
      // For mark used operations, prefer slots.item (from explicit pattern) over slots.product
      const itemName = slots.item || slots.product;
      if (itemName) {
        const { data: items } = await supabase
          .from('inventory_items')
          .select('id, name, quantity')
          .eq('user_id', userId)
          .ilike('name', `%${itemName}%`)
          .limit(1);

        if (items && items.length > 0) {
          const currentQty = items[0].quantity || 1;
          const newQty = Math.max(0, currentQty - 1);
          const microUse = isMicroUseProduct(items[0].name);
          
          if (newQty === 0 && !microUse) {
            // Remove non-micro-use item if quantity reaches 0
            await supabase.from('inventory_items').delete().eq('id', items[0].id);
          } else {
            // Decrement quantity (micro-use items stay in place even at 0)
            await supabase.from('inventory_items').update({ quantity: newQty }).eq('id', items[0].id);
          }
          
          // PRIORITY 0: Re-fetch snapshot immediately after DB write
          const freshSnapshot = await getUserSnapshot(userId, locale);
          result.updatedSnapshot = freshSnapshot;
          
          result.action = { 
            type: 'pantry_mark_used', 
            payload: { item: items[0].name, itemId: items[0].id, newQty, removed: newQty === 0 && !microUse },
            refresh: ['inventory'],
          };
        }
      }
      break;
    }

    case 'pantry_move_location': {
      // For move operations, prefer slots.item (from explicit pattern) over slots.product
      const itemName = slots.item || slots.product;
      if (itemName && slots.location) {
        const { data: items } = await supabase
          .from('inventory_items')
          .select('id, name')
          .eq('user_id', userId)
          .ilike('name', `%${itemName}%`)
          .limit(1);

        if (items && items.length > 0) {
          await supabase.from('inventory_items').update({ location: slots.location }).eq('id', items[0].id);
          
          // PRIORITY 0: Re-fetch snapshot immediately after DB write
          const freshSnapshot = await getUserSnapshot(userId, locale);
          result.updatedSnapshot = freshSnapshot;
          
          result.action = { 
            type: 'pantry_move_location', 
            payload: { item: items[0].name, itemId: items[0].id, location: slots.location },
            refresh: ['inventory'],
          };
        }
      }
      break;
    }

    // ==================== SHOPPING ACTIONS ====================
    case 'show_shopping': {
      // PRIORITY 0: Always use fresh context data
      slots.count = freshContext.shoppingCount;
      result.action = { 
        type: 'show_shopping', 
        payload: { 
          count: freshContext.shoppingCount,
          items: freshContext.shoppingItems.map(i => ({
            id: i.id,
            name: i.name,
            quantity: i.quantity,
            unit: i.unit,
            is_checked: i.is_checked,
          })),
        } 
      };
      break;
    }

    case 'shopping_add': {
      // For add operations, prefer slots.item (from explicit pattern) over slots.product
      const itemName = slots.item || slots.product;
      logger.debug({ userId, itemName }, 'shopping_add operation');
      if (itemName) {
        try {
          // Capitalize first letter
          const capitalizedName = itemName.charAt(0).toUpperCase() + itemName.slice(1);
          
          let listId = freshContext.shoppingListId;
          
          if (!listId) {
            const { data: newList, error: createError } = await supabase
              .from('shopping_lists')
              .insert({ user_id: userId, name: 'Shopping List' })
              .select('id')
              .single();
            if (createError) {
              logger.error({ userId, error: createError.message }, 'Error creating shopping list');
            }
            listId = newList?.id || null;
          }

          logger.debug({ userId, listId }, 'shopping_add - listId');
          if (listId) {
            // Detect category for the item (multilingual via lexicon)
            const itemCategory = await detectCategory(capitalizedName, locale);
            
            const { data: newItem, error: insertError } = await supabase.from('shopping_list_items').insert({
              shopping_list_id: listId,
              name: capitalizedName,
              quantity: slots.qty || 1,
              unit: slots.unit || 'pcs',
              is_checked: false,
              aisle_category: itemCategory || 'other',
            }).select('id').single();
            
            if (insertError) {
              logger.error({ userId, listId, error: insertError.message }, 'Error inserting shopping item');
            } else {
              logger.info({ userId, listId, itemName: capitalizedName }, 'Successfully added item to shopping list');
              
              // PRIORITY 0: Re-fetch snapshot immediately after DB write
              const freshSnapshot = await getUserSnapshot(userId, locale);
              result.updatedSnapshot = freshSnapshot;
              slots.count = freshSnapshot.shoppingSummary.unchecked;
              
              result.action = { 
                type: 'shopping_add', 
                payload: { 
                  item: capitalizedName, 
                  itemId: newItem?.id,
                  qty: slots.qty || 1, 
                  unit: slots.unit || 'pcs',
                  newTotal: freshSnapshot.shoppingSummary.unchecked,
                },
                refresh: ['shopping'], // Signal frontend to refresh shopping list
              };
            }
          }
        } catch (err: any) {
          logger.error({ userId, error: err?.message }, 'shopping_add exception');
        }
      }
      break;
    }

    case 'shopping_remove': {
      // For remove operations, prefer slots.item (from explicit pattern) over slots.product
      const itemName = slots.item || slots.product;
      if (itemName) {
        const listId = freshContext.shoppingListId;

        if (listId) {
          const { data: items } = await supabase
            .from('shopping_list_items')
            .select('id, name')
            .eq('shopping_list_id', listId)
            .ilike('name', `%${itemName}%`)
            .limit(1);

          if (items && items.length > 0) {
            await supabase.from('shopping_list_items').delete().eq('id', items[0].id);
            
            // PRIORITY 0: Re-fetch snapshot immediately after DB write
            const freshSnapshot = await getUserSnapshot(userId, locale);
            result.updatedSnapshot = freshSnapshot;
            slots.count = freshSnapshot.shoppingSummary.unchecked;
            
            result.action = { 
              type: 'shopping_remove', 
              payload: { 
                item: items[0].name, 
                itemId: items[0].id,
                newTotal: freshSnapshot.shoppingSummary.unchecked,
              },
              refresh: ['shopping'],
            };
          }
        }
      }
      break;
    }

    case 'shopping_update_qty': {
      // For update operations, prefer slots.item (from explicit pattern) over slots.product
      const itemName = slots.item || slots.product;
      if (itemName && slots.qty !== undefined) {
        const listId = freshContext.shoppingListId;
        if (listId) {
          const { data: items } = await supabase
            .from('shopping_list_items')
            .select('id, name')
            .eq('shopping_list_id', listId)
            .ilike('name', `%${itemName}%`)
            .limit(1);

          if (items && items.length > 0) {
            await supabase.from('shopping_list_items').update({ quantity: slots.qty }).eq('id', items[0].id);
            
            // PRIORITY 0: Re-fetch snapshot immediately after DB write
            const freshSnapshot = await getUserSnapshot(userId, locale);
            result.updatedSnapshot = freshSnapshot;
            
            result.action = { 
              type: 'shopping_update_qty', 
              payload: { item: items[0].name, itemId: items[0].id, qty: slots.qty },
              refresh: ['shopping'],
            };
          }
        }
      }
      break;
    }

    case 'shopping_mark_bought': {
      // For mark bought operations, prefer slots.item (from explicit pattern) over slots.product
      const itemName = slots.item || slots.product;
      if (itemName) {
        const listId = freshContext.shoppingListId;
        if (listId) {
          const { data: items } = await supabase
            .from('shopping_list_items')
            .select('id, name')
            .eq('shopping_list_id', listId)
            .ilike('name', `%${itemName}%`)
            .limit(1);

          if (items && items.length > 0) {
            await supabase.from('shopping_list_items').update({ is_checked: true }).eq('id', items[0].id);
            
            // PRIORITY 0: Re-fetch snapshot immediately after DB write
            const freshSnapshot = await getUserSnapshot(userId, locale);
            result.updatedSnapshot = freshSnapshot;
            
            result.action = { 
              type: 'shopping_mark_bought', 
              payload: { item: items[0].name, itemId: items[0].id },
              refresh: ['shopping'],
            };
          }
        }
      }
      break;
    }

    case 'shopping_clear': {
      const listId = freshContext.shoppingListId;

      if (listId) {
        await supabase.from('shopping_list_items').delete().eq('shopping_list_id', listId);
        
        // PRIORITY 0: Re-fetch snapshot immediately after DB write
        const freshSnapshot = await getUserSnapshot(userId, locale);
        result.updatedSnapshot = freshSnapshot;
        slots.count = 0;
        
        result.action = { 
          type: 'shopping_clear', 
          payload: { newTotal: 0 },
          refresh: ['shopping'],
        };
      }
      break;
    }

    // ==================== RECIPE ACTIONS ====================
    case 'search_recipes':
    case 'today_suggest': {
      // CRITICAL: Filter recipes by profile diet/allergies/disliked/preferred_cuisines
      const profile = currentSnapshot?.profile || freshContext.profile;
      const mode = (actionPayload.mode as string) || 'today';
      let recipes: RecipeCard[] = [];

      if (mode === 'today' || actionType === 'today_suggest') {
        try {
          // Use searchByIngredients with all profile filters
          const excludeIngredients = [
            ...(profile.allergies || []),
            ...(profile.disliked || []),
          ];          const searchResult = await recipeLibraryService.searchByIngredients({
            ingredients: [],
            language: locale as 'en',
            limit: 3,
            diet_type: profile.diet,
            cuisine: profile.cuisines?.[0],
            exclude_ingredients: excludeIngredients,
            allergens: profile.allergies || [],
          });          recipes = searchResult.recipes.map((r) => ({
            id: r.id,
            title: r.title,
            image_url: r.image_url,
            cook_time_minutes: r.cook_time_minutes,
            match_percentage: r.match_percentage || 100,
          }));
        } catch (err) {
          const excludeIngredients = [
            ...(profile.allergies || []),
            ...(profile.disliked || []),
          ];
          const searchResult = await recipeLibraryService.searchByIngredients({
            ingredients: ['chicken', 'pasta', 'rice'],
            language: locale as 'en',
            limit: 3,
            diet_type: profile.diet,
            cuisine: profile.cuisines?.[0],
            exclude_ingredients: excludeIngredients,
            allergens: profile.allergies || [],
          });
          recipes = searchResult.recipes.map((r) => ({
            id: r.id,
            title: r.title,
            image_url: r.image_url,
            cook_time_minutes: r.cook_time_minutes,
            match_percentage: r.match_percentage,
          }));
        }
      } else if (mode === 'ingredients' && slots.ingredients?.length) {
        const excludeIngredients = [
          ...(profile.allergies || []),
          ...(profile.disliked || []),
        ];        const searchResult = await recipeLibraryService.searchByIngredients({
          ingredients: slots.ingredients,
          language: locale as 'en',
          limit: 5,
          diet_type: profile.diet,
          cuisine: profile.cuisines?.[0], // Use first preferred cuisine
          exclude_ingredients: excludeIngredients,
          allergens: profile.allergies || [],
        });        recipes = searchResult.recipes.map((r) => ({
          id: r.id,
          title: r.title,
          image_url: r.image_url,
          cook_time_minutes: r.cook_time_minutes,
          match_percentage: r.match_percentage,
        }));
      } else if (mode === 'name' && slots.query) {
        // Use searchByTitle for name-based searches with profile filtering
        const excludeIngredients = [
          ...(profile.allergies || []),
          ...(profile.disliked || []),
        ];        const searchResult = await recipeLibraryService.searchByTitle({
          query: slots.query,
          language: locale as 'en',
          limit: 5,
          diet_type: profile.diet,
          cuisine: profile.cuisines?.[0],
          exclude_ingredients: excludeIngredients,
          allergens: profile.allergies || [],
        });        recipes = searchResult.recipes.map((r) => ({
          id: r.id,
          title: r.title,
          image_url: r.image_url,
          cook_time_minutes: r.cook_time_minutes,
          match_percentage: r.match_percentage,
        }));
      }

      if (recipes.length > 0) {
        result.cards = recipes;
        result.sessionUpdates = {
          last_search: { mode: mode as 'ingredients' | 'name' | 'today', query: slots.query, ingredients: slots.ingredients },
          last_results_recipe_ids: recipes.map((r) => r.id),
        };      } else {      }
      break;
    }

    case 'suggest_from_inventory': {
      // Use ALL inventory items for better matching, prioritize expiring items
      const expiringNames = freshContext.expiringItems.map((i) => i.name.toLowerCase());
      const allInventoryNames = freshContext.inventoryItems.map((i) => i.name);      
      if (allInventoryNames.length > 0) {
        // CRITICAL: Filter recipes by profile diet/allergies/disliked/preferred_cuisines
        const profile = currentSnapshot?.profile || freshContext.profile;
        const excludeIngredients = [
          ...(profile.allergies || []),
          ...(profile.disliked || []),
        ];
        slots.ingredients = allInventoryNames.slice(0, 10);
        const searchResult = await recipeLibraryService.searchByIngredients({
          ingredients: allInventoryNames,
          language: locale as 'en',
          limit: 5,
          diet_type: profile.diet,
          cuisine: profile.cuisines?.[0],
          exclude_ingredients: excludeIngredients,
          allergens: profile.allergies || [],
        });        
        // Enhance recipe cards with ingredient availability info
        const inventoryNamesLower = new Set(allInventoryNames.map(n => n.toLowerCase()));
        result.cards = searchResult.recipes.map((r) => {
          const recipeIngredients = r.ingredients || [];
          const ingredientsHave = recipeIngredients
            .filter(ing => inventoryNamesLower.has(ing.name.toLowerCase()) || 
                          [...inventoryNamesLower].some(inv => ing.name.toLowerCase().includes(inv) || inv.includes(ing.name.toLowerCase())))
            .map(ing => formatIngredientWithAmount(ing.name, ing.quantity, ing.unit));
          const ingredientsNeed = recipeIngredients
            .filter(ing => !inventoryNamesLower.has(ing.name.toLowerCase()) && 
                          ![...inventoryNamesLower].some(inv => ing.name.toLowerCase().includes(inv) || inv.includes(ing.name.toLowerCase())))
            .map(ing => formatIngredientWithAmount(ing.name, ing.quantity, ing.unit));
          const usesExpiring = ingredientsHave.some(ing => expiringNames.some(exp => ing.toLowerCase().includes(exp)));
          
          return {
            id: r.id,
            title: r.title,
            image_url: r.image_url,
            cook_time_minutes: r.cook_time_minutes,
            match_percentage: r.match_percentage,
            ingredients_have: ingredientsHave,
            ingredients_need: ingredientsNeed,
            uses_expiring: usesExpiring,
            source: 'recipes_core',
          };
        });
        result.sessionUpdates = {
          last_search: { mode: 'inventory', ingredients: allInventoryNames.slice(0, 10) },
          last_results_recipe_ids: searchResult.recipes.map((r) => r.id),
        };
      }
      break;
    }

    case 'suggest_expiring_recipes': {
      // CRITICAL: Use freshContext/currentSnapshot, not stale userContext (Priority 0 rule)
      const expiringNames = freshContext.expiringItems.map((i) => i.name);
      const allInventoryNames = freshContext.inventoryItems.map((i) => i.name);
      
      if (expiringNames.length > 0) {
        // CRITICAL: Filter recipes by profile diet/allergies/disliked/preferred_cuisines
        const profile = currentSnapshot?.profile || freshContext.profile;
        const excludeIngredients = [
          ...(profile.allergies || []),
          ...(profile.disliked || []),
        ];
        slots.ingredients = expiringNames;
        // Search prioritizing expiring items
        const searchResult = await recipeLibraryService.searchByIngredients({
          ingredients: expiringNames,
          language: locale as 'en',
          limit: 5,
          diet_type: profile.diet,
          cuisine: profile.cuisines?.[0],
          exclude_ingredients: excludeIngredients,
          allergens: profile.allergies || [],
        });
        
        // Enhance recipe cards with ingredient availability info
        const inventoryNamesLower = new Set(allInventoryNames.map(n => n.toLowerCase()));
        const expiringNamesLower = new Set(expiringNames.map(n => n.toLowerCase()));
        
        result.cards = searchResult.recipes.map((r) => {
          const recipeIngredients = r.ingredients || [];
          const ingredientsHave = recipeIngredients
            .filter(ing => inventoryNamesLower.has(ing.name.toLowerCase()) || 
                          [...inventoryNamesLower].some(inv => ing.name.toLowerCase().includes(inv) || inv.includes(ing.name.toLowerCase())))
            .map(ing => formatIngredientWithAmount(ing.name, ing.quantity, ing.unit));
          const ingredientsNeed = recipeIngredients
            .filter(ing => !inventoryNamesLower.has(ing.name.toLowerCase()) && 
                          ![...inventoryNamesLower].some(inv => ing.name.toLowerCase().includes(inv) || inv.includes(ing.name.toLowerCase())))
            .map(ing => formatIngredientWithAmount(ing.name, ing.quantity, ing.unit));
          // Product names only — this list is shown to the user as items, not amounts.
          const expiringUsed = ingredientsHave
            .map(stripIngredientAmount)
            .filter(name =>
              [...expiringNamesLower].some(exp => name.toLowerCase().includes(exp) || exp.includes(name.toLowerCase()))
            );
          
          return {
            id: r.id,
            title: r.title,
            image_url: r.image_url,
            cook_time_minutes: r.cook_time_minutes,
            match_percentage: r.match_percentage,
            ingredients_have: ingredientsHave,
            ingredients_need: ingredientsNeed,
            expiring_used: expiringUsed,
            source: 'recipes_core',
          };
        });
        result.sessionUpdates = {
          last_search: { mode: 'ingredients', ingredients: expiringNames },
          last_results_recipe_ids: searchResult.recipes.map((r) => r.id),
        };
      }
      break;
    }

    // ==================== MEAL-SPECIFIC RECIPE SUGGESTIONS ====================
    case 'breakfast_suggest':
    case 'lunch_suggest':
    case 'dinner_suggest':
    case 'snack_suggest': {
      // Map action type to meal type
      const mealTypeMap: Record<string, string> = {
        'breakfast_suggest': 'Breakfast',
        'lunch_suggest': 'Lunch',
        'dinner_suggest': 'Dinner',
        'snack_suggest': 'Snack',
      };
      const mealType = mealTypeMap[actionType] || 'Dinner';
      
      // Use inventory for better matching
      const allInventoryNames = freshContext.inventoryItems.map((i) => i.name);
      const expiringNames = freshContext.expiringItems.map((i) => i.name.toLowerCase());
      
      // CRITICAL: Filter recipes by profile diet/allergies/disliked/preferred_cuisines
      const profile = currentSnapshot?.profile || freshContext.profile;
      const excludeIngredients = [
        ...(profile.allergies || []),
        ...(profile.disliked || []),
      ];
      
      const searchResult = await recipeLibraryService.searchByIngredients({
        ingredients: allInventoryNames.length > 0 ? allInventoryNames : [],
        language: locale as 'en',
        limit: 5,
        meal_type: mealType,
        diet_type: profile.diet,
        cuisine: profile.cuisines?.[0],
        exclude_ingredients: excludeIngredients,
        allergens: profile.allergies || [],
      });
      
      // Enhance recipe cards with ingredient availability info
      const inventoryNamesLower = new Set(allInventoryNames.map(n => n.toLowerCase()));
      result.cards = searchResult.recipes.map((r) => {
        const recipeIngredients = r.ingredients || [];
        const ingredientsHave = recipeIngredients
          .filter(ing => inventoryNamesLower.has(ing.name.toLowerCase()) || 
                        [...inventoryNamesLower].some(inv => ing.name.toLowerCase().includes(inv) || inv.includes(ing.name.toLowerCase())))
          .map(ing => formatIngredientWithAmount(ing.name, ing.quantity, ing.unit));
        const ingredientsNeed = recipeIngredients
          .filter(ing => !inventoryNamesLower.has(ing.name.toLowerCase()) && 
                        ![...inventoryNamesLower].some(inv => ing.name.toLowerCase().includes(inv) || inv.includes(ing.name.toLowerCase())))
          .map(ing => formatIngredientWithAmount(ing.name, ing.quantity, ing.unit));
        const usesExpiring = ingredientsHave.some(ing => expiringNames.some(exp => ing.toLowerCase().includes(exp)));
        
        return {
          id: r.id,
          title: r.title,
          image_url: r.image_url,
          cook_time_minutes: r.cook_time_minutes,
          match_percentage: r.match_percentage,
          ingredients_have: ingredientsHave,
          ingredients_need: ingredientsNeed,
          uses_expiring: usesExpiring,
          source: 'recipes_core',
        };
      });
      
      // Populate slots for response template
      slots.count = freshContext.inventoryCount;
      (slots as any).expiringCount = freshContext.expiringItems.length;
      
      result.sessionUpdates = {
        last_search: { mode: 'inventory', ingredients: allInventoryNames.slice(0, 10) },
        last_results_recipe_ids: searchResult.recipes.map((r) => r.id),
      };
      break;
    }

    case 'quick_recipes': {
      // Quick recipes = max 30 minutes total time
      const maxTime = (actionPayload.max_time as number) || 30;
      const allInventoryNames = freshContext.inventoryItems.map((i) => i.name);
      const expiringNames = freshContext.expiringItems.map((i) => i.name.toLowerCase());
      
      // CRITICAL: Filter recipes by profile diet/allergies/disliked/preferred_cuisines
      const profile = currentSnapshot?.profile || freshContext.profile;
      const excludeIngredients = [
        ...(profile.allergies || []),
        ...(profile.disliked || []),
      ];
      
      const searchResult = await recipeLibraryService.searchByIngredients({
        ingredients: allInventoryNames.length > 0 ? allInventoryNames : [],
        language: locale as 'en',
        limit: 5,
        max_time: maxTime,
        diet_type: profile.diet,
        cuisine: profile.cuisines?.[0],
        exclude_ingredients: excludeIngredients,
        allergens: profile.allergies || [],
      });
      
      // Enhance recipe cards with ingredient availability info
      const inventoryNamesLower = new Set(allInventoryNames.map(n => n.toLowerCase()));
      result.cards = searchResult.recipes.map((r) => {
        const recipeIngredients = r.ingredients || [];
        const ingredientsHave = recipeIngredients
          .filter(ing => inventoryNamesLower.has(ing.name.toLowerCase()) || 
                        [...inventoryNamesLower].some(inv => ing.name.toLowerCase().includes(inv) || inv.includes(ing.name.toLowerCase())))
          .map(ing => formatIngredientWithAmount(ing.name, ing.quantity, ing.unit));
        const ingredientsNeed = recipeIngredients
          .filter(ing => !inventoryNamesLower.has(ing.name.toLowerCase()) && 
                        ![...inventoryNamesLower].some(inv => ing.name.toLowerCase().includes(inv) || inv.includes(ing.name.toLowerCase())))
          .map(ing => formatIngredientWithAmount(ing.name, ing.quantity, ing.unit));
        const usesExpiring = ingredientsHave.some(ing => expiringNames.some(exp => ing.toLowerCase().includes(exp)));
        
        return {
          id: r.id,
          title: r.title,
          image_url: r.image_url,
          cook_time_minutes: r.cook_time_minutes,
          match_percentage: r.match_percentage,
          ingredients_have: ingredientsHave,
          ingredients_need: ingredientsNeed,
          uses_expiring: usesExpiring,
          source: 'recipes_core',
        };
      });
      
      // Populate slots for response template
      slots.count = freshContext.inventoryCount;
      (slots as any).expiringCount = freshContext.expiringItems.length;
      
      result.sessionUpdates = {
        last_search: { mode: 'inventory', ingredients: allInventoryNames.slice(0, 10) },
        last_results_recipe_ids: searchResult.recipes.map((r) => r.id),
      };
      break;
    }

    case 'search_recipe_by_name': {
      // Search recipes by name/title from user query
      // Use slots.query which should be extracted during slot extraction
      const query = slots.query || '';
      
      if (query && query.length > 1) {
        // CRITICAL: Filter recipes by profile diet/allergies/disliked/preferred_cuisines
        const profile = currentSnapshot?.profile || freshContext.profile;
        const excludeIngredients = [
          ...(profile.allergies || []),
          ...(profile.disliked || []),
        ];
        
        const searchResult = await recipeLibraryService.searchByTitle({
          query: query,
          language: locale as 'en',
          limit: 5,
          diet_type: profile.diet,
          cuisine: profile.cuisines?.[0],
          exclude_ingredients: excludeIngredients,
          allergens: profile.allergies || [],
        });
        
        // Enhance recipe cards with ingredient availability info
        const allInventoryNames = freshContext.inventoryItems.map((i) => i.name);
        const inventoryNamesLower = new Set(allInventoryNames.map(n => n.toLowerCase()));
        const expiringNames = freshContext.expiringItems.map((i) => i.name.toLowerCase());
        
        result.cards = searchResult.recipes.map((r) => {
          const recipeIngredients = r.ingredients || [];
          const ingredientsHave = recipeIngredients
            .filter(ing => inventoryNamesLower.has(ing.name.toLowerCase()) || 
                          [...inventoryNamesLower].some(inv => ing.name.toLowerCase().includes(inv) || inv.includes(ing.name.toLowerCase())))
            .map(ing => formatIngredientWithAmount(ing.name, ing.quantity, ing.unit));
          const ingredientsNeed = recipeIngredients
            .filter(ing => !inventoryNamesLower.has(ing.name.toLowerCase()) && 
                          ![...inventoryNamesLower].some(inv => ing.name.toLowerCase().includes(inv) || inv.includes(ing.name.toLowerCase())))
            .map(ing => formatIngredientWithAmount(ing.name, ing.quantity, ing.unit));
          const usesExpiring = ingredientsHave.some(ing => expiringNames.some(exp => ing.toLowerCase().includes(exp)));
          
          return {
            id: r.id,
            title: r.title,
            image_url: r.image_url,
            cook_time_minutes: r.cook_time_minutes,
            match_percentage: r.match_percentage,
            ingredients_have: ingredientsHave,
            ingredients_need: ingredientsNeed,
            uses_expiring: usesExpiring,
            source: 'recipes_core',
          };
        });
        
        slots.query = query;
        result.sessionUpdates = {
          last_search: { mode: 'name', query: query },
          last_results_recipe_ids: searchResult.recipes.map((r) => r.id),
        };
      }
      break;
    }

    case 'open_recipe': {
      let recipeId = slots.recipeId;
      if (!recipeId && session.last_results_recipe_ids?.length > 0) {
        recipeId = session.last_results_recipe_ids[0];
      }

      if (recipeId) {
        const recipe = await recipeLibraryService.getRecipeById(recipeId, locale as 'en');
        if (recipe) {
          slots.recipeTitle = recipe.title;
          result.action = { type: 'open_recipe', payload: { recipe_id: recipeId, title: recipe.title } };
          result.sessionUpdates = { last_open_recipe_id: recipeId, last_open_recipe_title: recipe.title };
        }
      }
      break;
    }

    case 'show_steps': {
      const recipeId = session.last_open_recipe_id || session.last_results_recipe_ids?.[0];
      if (recipeId) {
        const recipe = await recipeLibraryService.getRecipeById(recipeId, locale as 'en');
        if (recipe) {
          slots.recipeTitle = recipe.title;
          result.action = { type: 'show_steps', payload: { recipe_id: recipeId, title: recipe.title, steps: recipe.steps } };
        }
      }
      break;
    }

    case 'show_ingredients': {
      const recipeId = session.last_open_recipe_id || session.last_results_recipe_ids?.[0];
      if (recipeId) {
        const recipe = await recipeLibraryService.getRecipeById(recipeId, locale as 'en');
        if (recipe) {
          slots.recipeTitle = recipe.title;
          result.action = { type: 'show_ingredients', payload: { recipe_id: recipeId, title: recipe.title, ingredients: recipe.ingredients } };
        }
      }
      break;
    }

    case 'show_nutrition': {
      const recipeId = session.last_open_recipe_id || session.last_results_recipe_ids?.[0];
      if (recipeId) {
        const recipe = await recipeLibraryService.getRecipeById(recipeId, locale as 'en');
        if (recipe) {
          slots.recipeTitle = recipe.title;
          if (recipe.calories == null) {
            result.text = nutritionNotCalculated(locale, recipe.title);
            result.action = { type: 'show_nutrition', payload: { recipe_id: recipeId, title: recipe.title, nutrition: null } };
            break;
          }
          slots.calories = recipe.calories;
          slots.protein = recipe.protein ?? undefined;
          slots.carbs = recipe.carbs ?? undefined;
          slots.fats = recipe.fats ?? undefined;
          result.action = { type: 'show_nutrition', payload: { recipe_id: recipeId, title: recipe.title, nutrition: { calories: recipe.calories, protein: recipe.protein, carbs: recipe.carbs, fats: recipe.fats } } };
        }
      }
      break;
    }

    case 'add_missing_to_shopping':
    case 'add_recipe_ingredients_to_shopping': {
      // Auto-filling shopping from recipe requires Premium/Family
      const addShoppingPlan = await getUserPlan(userId);
      const canAutoAddShopping = addShoppingPlan === 'premium';
      if (!canAutoAddShopping) {
        // For Basic tier: show missing ingredients only (no DB write), or return upgrade_required
        const recipeId = session.last_open_recipe_id || session.last_results_recipe_ids?.[0];
        if (recipeId) {
          const recipe = await recipeLibraryService.getRecipeById(recipeId, locale as 'en');
          if (recipe && recipe.ingredients) {
            const inventoryNames = new Set(freshContext.inventoryItems.map((i) => i.name.toLowerCase()));
            const missingIngredients = recipe.ingredients.filter((ing) => !inventoryNames.has(ing.name.toLowerCase()));
            
            // Show missing ingredients but don't auto-add them
            result.action = { 
              type: 'upgrade_required', 
              payload: { 
                screen: 'premium',
                message: 'Auto-adding missing ingredients to shopping list is a Premium feature.',
                missingIngredients: missingIngredients.map(i => i.name),
                count: missingIngredients.length,
              },
            };
          }
        } else {
          result.action = { type: 'upgrade_required', payload: { screen: 'premium' } };
        }
        break;
      }
      
      // Premium tier: allow auto-fill
      const recipeId = session.last_open_recipe_id || session.last_results_recipe_ids?.[0];
      if (recipeId) {
        const recipe = await recipeLibraryService.getRecipeById(recipeId, locale as 'en');
        if (recipe && recipe.ingredients) {
          let { data: lists } = await supabase.from('shopping_lists').select('id').eq('user_id', userId).limit(1);
          let listId: string;
          if (lists && lists.length > 0) {
            listId = lists[0].id;
          } else {
            const { data: newList } = await supabase.from('shopping_lists').insert({ user_id: userId, name: 'Shopping List' }).select('id').single();
            listId = newList?.id || '';
          }

          if (listId) {
            const inventoryNames = new Set(freshContext.inventoryItems.map((i) => i.name.toLowerCase()));
            const missingIngredients = recipe.ingredients.filter((ing) => !inventoryNames.has(ing.name.toLowerCase()));

            const categories = await Promise.all(
              missingIngredients.map((ing) => detectCategory(ing.name, locale))
            );
            const rows = missingIngredients.map((ing, i) => ({
              shopping_list_id: listId,
              name: ing.name,
              quantity: ing.quantity || 1,
              unit: ing.unit || 'pcs',
              is_checked: false,
              aisle_category: categories[i] || 'other',
            }));
            if (rows.length > 0) {
              await supabase.from('shopping_list_items').insert(rows);
            }

            // PRIORITY 0: Re-fetch snapshot immediately after DB writes
            const freshSnapshot = await getUserSnapshot(userId, locale);
            result.updatedSnapshot = freshSnapshot;
            
            slots.count = missingIngredients.length;
            result.action = { 
              type: 'add_missing_to_shopping', 
              payload: { 
                count: missingIngredients.length, 
                items: missingIngredients.map(i => i.name),
                newTotal: freshSnapshot.shoppingSummary.unchecked,
              },
              refresh: ['shopping'],
            };
          }
        }
      }
      break;
    }

    // ==================== PROFILE ACTIONS ====================
    case 'show_profile': {
      // PRIORITY 0: Always use fresh context data
      slots.diet = freshContext.profile.diet || 'none';
      slots.allergies = freshContext.profile.allergies?.join(', ') || 'none';
      slots.servings = freshContext.profile.servings || 2;
      result.action = { type: 'show_profile', payload: { ...freshContext.profile } as Record<string, unknown> };
      break;
    }

    case 'update_profile_pref': {
      const updates: Record<string, unknown> = {};
      if (slots.diet) updates.diet_type = slots.diet;
      if (slots.allergy) updates.allergies = [slots.allergy];

      if (Object.keys(updates).length > 0) {
        await supabase.from('user_settings').upsert({ user_id: userId, ...updates }, { onConflict: 'user_id' });
        
        // PRIORITY 0: Re-fetch snapshot immediately after DB write
        const freshSnapshot = await getUserSnapshot(userId, locale);
        result.updatedSnapshot = freshSnapshot;
        
        result.action = { 
          type: 'update_profile_pref', 
          payload: { 
            ...updates,
            newProfile: freshSnapshot.profile,
          },
          refresh: ['profile'],
        };
      }
      break;
    }

    // ==================== SYSTEM ACTIONS ====================
    case 'greeting':
    case 'help':
    case 'fallback':
      break;

    case 'show_filters': {
      // Show filter options: diet, allergies, cuisines, meal types
      const profile = currentSnapshot?.profile || freshContext.profile;
      result.action = { 
        type: 'show_filters', 
        payload: { 
          diet: profile.diet || 'none',
          allergies: profile.allergies || [],
          cuisines: profile.cuisines || [],
          meal_types: ['breakfast', 'lunch', 'dinner', 'snack', 'dessert'],
        } 
      };
      break;
    }

    case 'set_language': {
      // Extract language from slots or use current locale
      let languageCode: string | undefined = slots.language;
      
      // If not in slots, use current locale (user might be switching to detected language)
      if (!languageCode) {
        languageCode = locale;
      }
      
      // Normalize language code (ua -> uk)
      if (languageCode === 'ua') languageCode = 'uk';
      
      if (languageCode && isSupportedLanguage(languageCode)) {
        // Deliberately does not persist. The language slot is filled by
        // matching words in the message, so an ordinary sentence about French
        // toast used to silently and permanently change the user's language —
        // in the app and in their push notifications. Changing the stored
        // language is now something only the user can do, from the picker.

        // Re-fetch snapshot to get updated language
        const freshSnapshot = await getUserSnapshot(userId, languageCode);
        result.updatedSnapshot = freshSnapshot;
        
        // Get localized response
        const languageName = getLanguageName(languageCode as SupportedLanguageCode);
        slots.language = languageName;
        result.action = { 
          type: 'set_language', 
          payload: { language: languageCode, languageName },
          refresh: ['profile'],
        };
      }
      break;
    }

    case 'upgrade_required':
      result.action = { type: 'upgrade_required', payload: { screen: 'premium' } };
      break;

    case 'off_topic_redirect':
    case 'none':
      break;

    case 'set_servings':
      if (slots.qty) {
        result.action = { type: 'set_servings', payload: { servings: slots.qty } };
      }
      break;
  }

  return result;
}

// ============================================================================
// EVENT LOGGING
// ============================================================================

async function logEvent(
  userId: string,
  sessionId: string | null,
  locale: string,
  inputText: string,
  normalizedText: string,
  matchedIntentKey: string | null,
  score: number,
  actionType: string | null,
  actionPayload: Record<string, unknown>,
  slots: Slots,
  responseLocale: string,
  responseVariant: number,
  latencyMs: number
): Promise<void> {
  const { error } = await supabase.from('holo_chat_events').insert({
    user_id: userId,
    session_id: sessionId || null,
    locale,
    input_text: inputText,
    normalized_text: normalizedText,
    matched_intent_key: matchedIntentKey,
    score,
    action_type: actionType,
    action_payload: actionPayload,
    slots,
    response_locale: responseLocale,
    response_variant: responseVariant,
    latency_ms: latencyMs,
  });

  if (error) {
    logger.error({ userId, sessionId, error: error.message }, 'Error logging event');
  }
}

// ============================================================================
// MAIN HANDLER
// ============================================================================

/**
 * handleMessage - Main entry point for Holo Free Chat
 * 
 * PRIORITY 0 - REAL-TIME USER DATA ONLY:
 * 1. Fetches FRESH snapshot from DB at the START of every message
 * 2. Uses snapshot for all intent scoring and action execution
 * 3. After any DB write, re-fetches snapshot and uses NEW data for response
 * 4. NEVER uses cached/stale data - every response reflects current DB state
 */
export async function handleMessage(params: HandleMessageParams): Promise<HoloChatReply> {
  const startTime = Date.now();
  const { userId, locale, message, ui_event } = params;

  const normalizedLocale = normalizeLocaleCode(locale);
  
  // PRIORITY 0: Fetch FRESH snapshot at the START of every message
  // This ensures we always have the latest DB state, even if user made changes
  // via Home page while chat was open
  const initialSnapshot = await getUserSnapshot(userId, normalizedLocale);  let userContext = snapshotToUserContext(initialSnapshot);
  
  const session = await getOrCreateSession(userId, normalizedLocale);
  const normalizedText = normalizeText(message);
  
  // DEV: /debug command for diagnostics
  if (normalizedText.trim() === '/debug' || normalizedText.trim() === 'debug') {
    const intents = await loadIntents();
    const patterns = await loadPatterns(normalizedLocale);
    const responses = await loadResponses(normalizedLocale);
    const lexicon = await loadLexicon(normalizedLocale);
    
    return {
      text: `🔍 Debug Info:\n\n` +
        `User ID: ${userId}\n` +
        `Locale: ${normalizedLocale}\n` +
        `Loaded Intents: ${intents.length}\n` +
        `Loaded Patterns: ${patterns.length}\n` +
        `Loaded Responses: ${responses.length}\n` +
        `Loaded Lexicon: ${lexicon.length}\n` +
        `Last Intent: ${session.last_intent_key || 'none'}\n` +
        `Pending: ${session.pending?.awaiting || 'none'}\n\n` +
        `Inventory Stats:\n` +
        `  Total: ${initialSnapshot.inventorySummary.total}\n` +
        `  Fridge: ${initialSnapshot.inventorySummary.byLocation.fridge}\n` +
        `  Freezer: ${initialSnapshot.inventorySummary.byLocation.freezer}\n` +
        `  Pantry: ${initialSnapshot.inventorySummary.byLocation.pantry}\n` +
        `  Long Term: ${initialSnapshot.inventorySummary.byLocation.longTerm}\n` +
        `  Expired: ${initialSnapshot.expiredItems.length}\n` +
        `  Expiring Soon: ${initialSnapshot.expiringSoon.length}\n` +
        `  Low Stock: ${initialSnapshot.lowStockItems.length}\n\n` +
        `Shopping Stats:\n` +
        `  Total: ${initialSnapshot.shoppingSummary.total}\n` +
        `  Unchecked: ${initialSnapshot.shoppingSummary.unchecked}\n` +
        `  Checked: ${initialSnapshot.shoppingSummary.checked}`,
      quick_replies: ['My products', 'Shopping list', 'Find recipes'],
      debug: {
        intentKey: 'debug',
        score: 1.0,
        slots: {},
      },
    };
  }
  
  // CRITICAL: Handle pending slot flow - if user is in a clarification, complete the original intent
  if (session.pending?.awaiting) {
    // Check if user cancelled
    if (isCancel(message, normalizedLocale)) {
      await updateSession(session.id, { pending: {} });
      const cancelledText = await getSystemResponse('pending_cancelled', normalizedLocale);
      return { 
        text: cancelledText, 
        quick_replies: ['My products', 'Find recipes', 'Shopping list'] 
      };
    }

    // Handle confirm_remove selection (number or UI event)
    if (session.pending.intent === 'pantry_remove_confirm' && session.pending.draft?.matches) {
      const matches = session.pending.draft.matches as Array<{ id: string; name: string; quantity?: number; unit?: string; location?: string }>;
      let selectedId: string | null = null;
      
      // Check UI event first
      if (ui_event?.type === 'tap_quick_reply' && ui_event.key) {
        const matchIndex = parseInt(ui_event.key) - 1;
        if (matchIndex >= 0 && matchIndex < matches.length) {
          selectedId = matches[matchIndex].id;
        }
      }
      
      // Check if user typed a number (1, 2, 3, etc.)
      if (!selectedId) {
        const numberMatch = normalizedText.match(/^(\d+)$/);
        if (numberMatch) {
          const matchIndex = parseInt(numberMatch[1]) - 1;
          if (matchIndex >= 0 && matchIndex < matches.length) {
            selectedId = matches[matchIndex].id;
          }
        }
      }
      
      // If we found a selection, remove the item
      if (selectedId) {
        await supabase.from('inventory_items').delete().eq('id', selectedId);
        await updateSession(session.id, { pending: {} });
        
        // Re-fetch snapshot and return success
        const freshSnapshot = await getUserSnapshot(userId, normalizedLocale);
        const response = await getResponse(
          (await loadIntents()).find(i => i.intent_key === 'pantry_remove')?.id || '',
          normalizedLocale,
          { count: freshSnapshot.inventorySummary.total },
          'pantry_remove'
        );
        
        return {
          text: response.text,
          quick_replies: response.quick_replies,
          action: {
            type: 'pantry_remove',
            payload: { newTotal: freshSnapshot.inventorySummary.total },
            refresh: ['inventory'],
          },
        };
      }
    }

    // Extract new slots from this message
    const lexicon = await loadLexicon(normalizedLocale);
    const newSlots = await extractSlots(normalizedText, normalizedLocale, lexicon, userId);

    // Fill awaited slot aggressively
    const awaiting = session.pending.awaiting;
    if (awaiting === 'product' && !newSlots.item && !newSlots.product) {
      newSlots.item = message.trim();
    }
    if (awaiting === 'qty' && newSlots.qty === undefined) {
      const m = normalizedText.match(/(\d+(?:[.,]\d+)?)/);
      if (m) newSlots.qty = parseFloat(m[1].replace(',', '.'));
    }
    if (awaiting === 'unit' && !newSlots.unit) {
      // Try to extract unit from message
      const unitMatch = normalizedText.match(/\b(kg|g|l|ml|pcs?|pieces?|items?|units?|bottles?|cans?|boxes?|packs?|bags?|bunches?|dozen|dz)\b/i);
      if (unitMatch) newSlots.unit = unitMatch[1];
    }
    if (awaiting === 'location' && !newSlots.location) {
      const locationMatch = normalizedText.match(/\b(fridge|freezer|pantry|longTerm|long_term)\b/i);
      if (locationMatch) {
        newSlots.location = locationMatch[1].toLowerCase() === 'long_term' ? 'longTerm' : locationMatch[1].toLowerCase();
      }
    }
    if (awaiting === 'date' && !newSlots.date) {
      const parsed = parseDateToISO(normalizedText);
      if (parsed) newSlots.date = parsed;
    }
    if (awaiting === 'recipe' && !newSlots.recipeId && !newSlots.recipe) {
      // Try to match recipe from message
      const recipeMatch = await holoEntityIndexService.matchRecipes(normalizedText, normalizedLocale, { limit: 1 });
      if (recipeMatch.length > 0) {
        newSlots.recipeId = recipeMatch[0].entityId;
      }
    }

    // Merge draft slots with new slots
    const merged = mergeSlots(session.pending.draft, newSlots);

    // Force execute the original intent
    const intents = await loadIntents();
    const pendingIntent = intents.find(i => i.intent_key === session.pending?.intent);

    if (pendingIntent) {
      const snap = await getUserSnapshot(userId, normalizedLocale);
      const ctx = snapshotToUserContext(snap);

      const actionResult = await executeAction(
        pendingIntent.action_type,
        pendingIntent.action_payload,
        merged,
        session,
        userId,
        normalizedLocale,
        ctx,
        snap
      );

      await updateSession(session.id, { pending: {} });

      const finalSnap = actionResult.updatedSnapshot || snap;
      const finalCtx = snapshotToUserContext(finalSnap);
      
      // Populate counts if needed
      if (pendingIntent.intent_key === 'show_inventory') {
        merged.count = finalSnap.inventorySummary.total;
      } else if (pendingIntent.intent_key === 'show_shopping') {
        merged.count = finalSnap.shoppingSummary.unchecked;
      } else if (pendingIntent.intent_key === 'show_expiring') {
        merged.count = finalSnap.expiringSoon.length;
      } else if (pendingIntent.intent_key === 'show_low_stock') {
        merged.count = finalSnap.lowStockItems.length;
      }

      // Render response
      const response = await getResponse(pendingIntent.id, normalizedLocale, merged, pendingIntent.intent_key, actionResult.responseVariant);

      const latencyMs = Date.now() - startTime;
      await logEvent(userId, session.id, normalizedLocale, message, normalizedText, pendingIntent.intent_key, 100, pendingIntent.action_type, pendingIntent.action_payload, merged, normalizedLocale, response.variant, latencyMs);

      return {
        text: actionResult.text ?? response.text,
        quick_replies: response.quick_replies,
        cards: actionResult.cards,
        items: actionResult.items,
        action: actionResult.action,
      };
    }

    // If intent missing for some reason, clear pending safely
    await updateSession(session.id, { pending: {} });
  }

  const lexicon = await loadLexicon(normalizedLocale);
  const slots = await extractSlots(normalizedText, normalizedLocale, lexicon, userId);

  // Handle UI events
  if (ui_event?.type === 'open_recipe' && ui_event.recipe_id) {
    const recipe = await recipeLibraryService.getRecipeById(ui_event.recipe_id, normalizedLocale as 'en');
    if (recipe) {
      slots.recipeTitle = recipe.title;
      await updateSession(session.id, { last_open_recipe_id: ui_event.recipe_id, last_open_recipe_title: recipe.title, off_topic_streak: 0 });

      const latencyMs = Date.now() - startTime;
      await logEvent(userId, session.id, normalizedLocale, message, normalizedText, 'open_recipe', 100, 'open_recipe', { recipe_id: ui_event.recipe_id }, slots, normalizedLocale, 1, latencyMs);

      const openingText = await getSystemResponse('ui_opening_recipe', normalizedLocale, { recipeTitle: recipe.title });
      return {
        text: openingText,
        quick_replies: ['Show steps', 'Ingredients', 'Nutrition', 'Add missing to shopping'],
        action: { type: 'open_recipe', payload: { recipe_id: ui_event.recipe_id, title: recipe.title } },
      };
    }
  }

  // Score intents using fresh snapshot data
  const scoredIntents = await scoreIntents(normalizedText, normalizedLocale, slots, ui_event, userContext);
  logger.debug({ 
    text: normalizedText, 
    locale: normalizedLocale,
    topIntents: scoredIntents.slice(0, 5).map(si => `${si.intent.intent_key}:${si.score}`),
    snapshot: {
      inventory: initialSnapshot.inventorySummary.total,
      shopping: initialSnapshot.shoppingSummary.unchecked,
      expired: initialSnapshot.expiredItems.length,
      expiring: initialSnapshot.expiringSoon.length,
      timestamp: initialSnapshot.now.toISOString()
    }
  }, 'Processing message');

  // Get best intent
  let bestIntent: Intent | null = null;
  let bestScore = 0;
  const intents = await loadIntents();

  // CRITICAL FIX: Detect recipe-related queries and prioritize recipe intents
  const recipeQueryIndicators = [
    'find recipe', 'find recipes', 'search recipe', 'search recipes',
    'what can i cook', 'what can i make', 'what should i cook',
    'recipe suggestion', 'recipe suggestions', 'show me recipes',
    'cook with', 'make with', 'what to cook', 'what to make',
    '🍽', '🍳', '👨‍🍳'
  ];
  const isRecipeQuery = recipeQueryIndicators.some(indicator => 
    normalizedText.toLowerCase().includes(indicator.toLowerCase())
  );

  if (scoredIntents.length > 0) {
    bestIntent = scoredIntents[0].intent;
    bestScore = scoredIntents[0].score;

    // FIX: If this is a recipe query but matched wrong intent, find correct recipe intent
    // Exclude search_by_name (which treats query as recipe name) for generic recipe queries
    if (isRecipeQuery && bestIntent.intent_key !== 'search_recipes' && 
        bestIntent.intent_key !== 'today_suggest' && 
        bestIntent.intent_key !== 'suggest_from_inventory' &&
        bestIntent.intent_key !== 'search_recipe_by_name' &&
        !(bestIntent.intent_key === 'search_by_name' && normalizedText.toLowerCase().match(/^(find|search|show|give me|i want).*recipe/i))) {
      // Look for recipe intents in scored list
      const recipeIntent = scoredIntents.find(si => 
        si.intent.intent_key === 'search_recipes' || 
        si.intent.intent_key === 'today_suggest' ||
        si.intent.intent_key === 'suggest_from_inventory'
      );
      if (recipeIntent) {
        bestIntent = recipeIntent.intent;
        bestScore = recipeIntent.score;
      } else {
        // If no recipe intent scored, find it directly
        const searchRecipesIntent = intents.find((i) => i.intent_key === 'search_recipes');
        const todaySuggestIntent = intents.find((i) => i.intent_key === 'today_suggest');
        if (searchRecipesIntent || todaySuggestIntent) {
          bestIntent = searchRecipesIntent || todaySuggestIntent || null;
          bestScore = 50; // High score to ensure it's selected
        }
      }
    }

    // Low score -> off_topic_redirect (but NOT for recipe queries)
    if (!isRecipeQuery && bestIntent && (bestIntent.intent_key === 'fallback' || bestScore < 5) && bestScore < 10) {
      const offTopicIntent = intents.find((i) => i.intent_key === 'off_topic_redirect');
      if (offTopicIntent) {
        bestIntent = offTopicIntent;
      }
    }
  } else {
    // If no intents scored but it's a recipe query, use recipe intent
    if (isRecipeQuery) {
      const searchRecipesIntent = intents.find((i) => i.intent_key === 'search_recipes');
      const todaySuggestIntent = intents.find((i) => i.intent_key === 'today_suggest');
      bestIntent = searchRecipesIntent || todaySuggestIntent || null;
  } else {
    const offTopicIntent = intents.find((i) => i.intent_key === 'off_topic_redirect');
    bestIntent = offTopicIntent || intents.find((i) => i.intent_key === 'fallback') || null;
    }
  }

  if (!bestIntent) {    const fallback = await loadFallback(normalizedLocale);
    return { text: fallback.text_template, quick_replies: fallback.quick_replies };
  }
  // Track off-topic streak
  let offTopicStreak = session.off_topic_streak || 0;
  if (bestIntent.intent_key === 'off_topic_redirect') {
    offTopicStreak++;
  } else {
    offTopicStreak = 0;
  }

  // CRITICAL: Enforce required_slots before executing action
  // If required slots are missing, set pending state and return clarification
  if (bestIntent.required_slots && bestIntent.required_slots.length > 0) {
    const missingSlots: string[] = [];
    for (const requiredSlot of bestIntent.required_slots) {
      // Map slot names to actual slot properties
      const slotValue = 
        requiredSlot === 'product' || requiredSlot === 'item' ? (slots.item || slots.product) :
        requiredSlot === 'qty' || requiredSlot === 'quantity' ? slots.qty :
        requiredSlot === 'unit' ? slots.unit :
        requiredSlot === 'date' || requiredSlot === 'expiry' ? slots.date :
        requiredSlot === 'location' ? slots.location :
        requiredSlot === 'recipe' || requiredSlot === 'recipeId' ? (slots.recipeId || slots.recipe) :
        (slots as any)[requiredSlot];
      
      if (!slotValue) {
        missingSlots.push(requiredSlot);
      }
    }
    
    if (missingSlots.length > 0) {
      // Determine what we're awaiting based on first missing slot
      const awaiting = 
        missingSlots[0] === 'product' || missingSlots[0] === 'item' ? 'product' :
        missingSlots[0] === 'qty' || missingSlots[0] === 'quantity' ? 'qty' :
        missingSlots[0] === 'unit' ? 'unit' :
        missingSlots[0] === 'date' || missingSlots[0] === 'expiry' ? 'date' :
        missingSlots[0] === 'location' ? 'location' :
        missingSlots[0] === 'recipe' || missingSlots[0] === 'recipeId' ? 'recipe' :
        'product';
      
      // Set pending state
      await updateSession(session.id, {
        pending: {
          awaiting: awaiting as 'product' | 'qty' | 'unit' | 'date' | 'location' | 'recipe',
          intent: bestIntent.intent_key,
          draft: slots as Record<string, unknown>,
        },
      });
      
      // CRITICAL: Intent-specific clarification messages
      // Try to get from DB first (system intent), fallback to hardcoded
      let clarificationText = '';
      const systemKey = `pending_ask_${awaiting}`;
      
      // Intent-specific overrides
      if (bestIntent.intent_key === 'pantry_remove' && awaiting === 'product') {
        clarificationText = await getSystemResponse('pending_ask_product_remove', normalizedLocale) || 
          await getSystemResponse(systemKey, normalizedLocale);
      } else if (bestIntent.intent_key === 'pantry_set_expiry' && awaiting === 'date') {
        clarificationText = await getSystemResponse('pending_ask_date_expiry', normalizedLocale) || 
          await getSystemResponse(systemKey, normalizedLocale);
      } else {
        clarificationText = await getSystemResponse(systemKey, normalizedLocale);
      }
      
      return {
        text: clarificationText,
        quick_replies: ['Cancel'],
      };
    }
  }

  // Execute action - this may modify DB and return updated snapshot
  // PRIORITY 0: Pass current snapshot to ensure executeAction uses fresh data
  const actionResult = await executeAction(
    bestIntent.action_type,
    bestIntent.action_payload,
    slots,
    session,
    userId,
    normalizedLocale,
    userContext,
    initialSnapshot // Pass fresh snapshot to ensure all actions use current data
  );

  // PRIORITY 0: If action modified DB, use the UPDATED snapshot for response rendering
  // This ensures confirmation messages show accurate post-action counts
  if (actionResult.updatedSnapshot) {
    userContext = snapshotToUserContext(actionResult.updatedSnapshot);
    logger.debug({ 
      inventory: actionResult.updatedSnapshot.inventorySummary.total,
      shopping: actionResult.updatedSnapshot.shoppingSummary.unchecked
    }, 'Using updated snapshot');
  }

  // PRIORITY 0: For ALL intents that display counts, populate slots with FRESH snapshot data
  // This ensures response templates ALWAYS show current inventory/expiring counts
  const currentSnapshot = actionResult.updatedSnapshot || initialSnapshot;
  const intentsNeedingFreshData = ['greeting', 'help', 'fallback', 'show_inventory', 'show_expiring', 'show_low_stock', 'show_shopping'];
  if (intentsNeedingFreshData.includes(bestIntent.intent_key)) {
    // ALWAYS use the most up-to-date snapshot (either initial or updated)
    // CRITICAL: Set counts per intent key (not always inventory total)
    if (bestIntent.intent_key === 'show_inventory') {
      slots.count = currentSnapshot.inventorySummary.total;
    } else if (bestIntent.intent_key === 'show_shopping') {
      slots.count = currentSnapshot.shoppingSummary.unchecked;
    } else if (bestIntent.intent_key === 'show_expiring') {
      slots.count = currentSnapshot.expiringSoon.length;
      (slots as any).expiredCount = currentSnapshot.expiredItems.length;
    } else if (bestIntent.intent_key === 'show_low_stock') {
      slots.count = currentSnapshot.lowStockItems.length;
    } else {
      // For greeting/help/fallback, use inventory total as default
      slots.count = currentSnapshot.inventorySummary.total;    }
    // Populate items list for different intents
    if (bestIntent.intent_key === 'show_inventory') {
      // For inventory, show first 10 items by name
      const allItems = [
        ...currentSnapshot.inventoryItemsByStorage.fridge,
        ...currentSnapshot.inventoryItemsByStorage.freezer,
        ...currentSnapshot.inventoryItemsByStorage.pantry,
        ...currentSnapshot.inventoryItemsByStorage.longTerm,
      ];
      slots.items = allItems.slice(0, 10).map((i) => i.name).join(', ');
      if (allItems.length > 10) {
        slots.items += ` and ${allItems.length - 10} more`;
      }
    } else if (bestIntent.intent_key === 'show_expiring') {
      // For expiring, show items with expiry dates
      const expiringList = currentSnapshot.expiringSoon.slice(0, 5).map((i) => {
        const date = i.expiry_date ? new Date(i.expiry_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'soon';
        return `${i.name} (${date})`;
      }).join(', ');
      slots.items = expiringList || 'none';
      // Also set expired items list
      if (currentSnapshot.expiredItems.length > 0) {
        (slots as any).expiredItems = currentSnapshot.expiredItems.slice(0, 5).map((i) => {
          const date = i.expiry_date ? new Date(i.expiry_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'expired';
          return `${i.name} (${date})`;
        }).join(', ');
      }
    } else if (bestIntent.intent_key === 'show_low_stock') {
      slots.items = currentSnapshot.lowStockItems.slice(0, 5).map((i) => i.name).join(', ');
    }
    // Add expiring count for templates that need it - ALWAYS set it
    (slots as any).expiringCount = currentSnapshot.expiringSoon.length;
    (slots as any).expiredCount = currentSnapshot.expiredItems.length;    logger.debug({ 
      intentKey: bestIntent.intent_key,
      count: slots.count,
      expired: currentSnapshot.expiredItems.length,
      expiring: currentSnapshot.expiringSoon.length,
      snapshotTime: currentSnapshot.now.toISOString()
    }, 'Populated slots');
  }

  // Update session (only navigation state, NOT data counts)
  const sessionUpdates: Partial<Session> = {
    ...actionResult.sessionUpdates,
    last_intent_key: bestIntent.intent_key,
    off_topic_streak: offTopicStreak,
  };
  await updateSession(session.id, sessionUpdates);

  // Get response - slots have been updated with fresh counts from snapshot
  const response = await getResponse(bestIntent.id, normalizedLocale, slots, bestIntent.intent_key, actionResult.responseVariant);

  // Log event
  const latencyMs = Date.now() - startTime;
  await logEvent(userId, session.id, normalizedLocale, message, normalizedText, bestIntent.intent_key, bestScore, bestIntent.action_type, bestIntent.action_payload, slots, normalizedLocale, response.variant, latencyMs);

  // Build reply
  const reply: HoloChatReply = {
    text: actionResult.text ?? response.text,
    quick_replies: response.quick_replies,
  };

  if (actionResult.cards) reply.cards = actionResult.cards;
  if (actionResult.items) reply.items = actionResult.items;
  if (actionResult.action) reply.action = actionResult.action;

  if (process.env.NODE_ENV === 'development') {
    reply.debug = { intentKey: bestIntent.intent_key, score: bestScore, slots };
  }

  return reply;
}

// Export for testing
export const _internal = {
  normalizeText,
  extractSlots,
  evaluateHeuristic,
  scoreIntents,
  renderTemplate,
  loadUserContext,
  getUserSnapshot,
  snapshotToUserContext,
  nutritionNotCalculated,
};
