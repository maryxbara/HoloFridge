/**
 * HoloChatContext Service
 * 
 * Builds the Context Snapshot - the single source of truth for user data at message time.
 * This is fetched fresh from the database on EVERY message - no caching.
 * 
 * The Context Snapshot contains:
 * - User profile (name, locale, country, units, diet, allergies, preferences)
 * - Inventory counts by section + expiring items with days left
 * - Shopping list items with checked status
 */

import { supabase } from '../config/supabase.js';
import { EXPIRING_SOON_DAYS } from '../config/constants.js';
import { logger } from '../utils/logger.js';

// Valid categories by location - MUST match frontend HomeScreen exactly
const VALID_CATEGORIES_BY_LOCATION: Record<string, string[]> = {
  fridge: [
    'vegetables_fruits',
    'dairy_eggs', 
    'meat_fish_protein',
    'grains_bakery',
    'fats_oils',
    'ready_meals_leftovers',
    'sweets_snacks',
  ],
  pantry: [
    'vegetables_fruits',
    'grains_pasta',
    'legumes_beans',
    'spices_seasonings',
    'baking',
    'canned_goods_jars',
    'drinks',
    'oils_vinegar_sauces',
  ],
  freezer: [
    'frozen_protein',
    'frozen_veg',
    'frozen_meals',
    'desserts',
    'ice',
  ],
  longTerm: [
    'bulk_storage',
    'ferments',
    'preserves',
    'emergency',
  ],
};

/**
 * HoloChatContext - The complete context snapshot for chat processing
 */
export interface HoloChatContext {
  user: {
    id: string;
    name?: string;
    locale: string;
    country?: string;
    unitSystem: 'metric' | 'imperial';
    dietType?: string;
    allergies?: string[];
    preferences?: {
      dislikedIngredients?: string[];
    };
  };
  inventory: {
    counts: {
      fridge: number;
      freezer: number;
      pantry: number;
      longTerm: number;
      total: number;
    };
    expiringSoon: Array<{
      id: string;
      name: string;
      quantity: number;
      unit: string;
      daysLeft: number;
      location: string;
    }>;
    /**
     * Items whose expiration date is already in the past, oldest first.
     * Distinct from `expiringSoon`, which only covers today..+3 days — an
     * expired item is excluded from that window and would otherwise be
     * invisible to the chat.
     */
    expired: Array<{
      id: string;
      name: string;
      quantity: number;
      unit: string;
      daysOverdue: number;
      location: string;
    }>;
    itemsIndex: Record<string, {
      id: string;
      name: string;
      quantity: number;
      unit: string;
      location: string;
      expirationDate?: string;
    }>;
  };
  shoppingList: {
    count: number;
    items: Array<{
      id: string;
      name: string;
      quantity?: number;
      unit?: string;
      checked: boolean;
    }>;
    listId?: string;
  };
  /**
   * Sources that could not be read. The snapshot never throws, so without this
   * a failed read looked exactly like an empty fridge or list.
   */
  unavailable?: { inventory?: true; shoppingList?: true };
}

export interface ContextSnapshotOptions {
  /**
   * The shopping list the user is currently looking at. Users can own several
   * lists, so without it the snapshot has to guess which one "their list" means.
   */
  shoppingListId?: string | null;
}

/**
 * Builds a fresh context snapshot from the database
 * 
 * @param userId - User ID
 * @param locale - User's locale (defaults to 'en')
 * @param options - Which of the user's rows to read where there is a choice
 * @returns Complete context snapshot
 */
export async function buildContextSnapshot(
  userId: string,
  locale: string = 'en',
  options: ContextSnapshotOptions = {}
): Promise<HoloChatContext> {
  const startTime = Date.now();
  
  // Get DB server time for accurate expiry calculations
  let now = new Date();
  try {
    const { data: dbTimeResult, error: rpcError } = await supabase.rpc('holo_server_now');
    if (!rpcError && dbTimeResult) {
      now = new Date(dbTimeResult);
      logger.debug({ dbTime: now.toISOString() }, 'Using DB server time for context snapshot');
    } else {
      logger.warn({ error: rpcError?.message }, 'DB time RPC failed, using app server time');
    }
  } catch (err: any) {
    logger.warn({ error: err?.message }, 'Could not fetch DB time, using app server time');
  }

  const context: HoloChatContext = {
    user: {
      id: userId,
      locale,
      unitSystem: 'metric', // Default, will be overridden from user_settings
    },
    inventory: {
      counts: {
        fridge: 0,
        freezer: 0,
        pantry: 0,
        longTerm: 0,
        total: 0,
      },
      expiringSoon: [],
      expired: [],
      itemsIndex: {},
    },
    shoppingList: {
      count: 0,
      items: [],
    },
  };
  // Whether each source's outcome (read, or failed and flagged) is settled; a
  // throw before that leaves it unread.
  let inventoryDone = false;
  let listDone = false;

  try {
    // Fetch user profile and settings
    const [settingsResult, userResult] = await Promise.all([
      supabase
        .from('user_settings')
        .select('diet_type, allergies, disliked_ingredients, country, units, language')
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

    // Build user context
    context.user.name = user?.full_name || user?.email?.split('@')[0] || undefined;
    context.user.locale = settings?.language || locale;
    context.user.country = settings?.country || undefined;
    context.user.unitSystem = settings?.units === 'imperial' ? 'imperial' : 'metric';
    context.user.dietType = settings?.diet_type || undefined;
    context.user.allergies = settings?.allergies || undefined;
    context.user.preferences = {
      dislikedIngredients: settings?.disliked_ingredients || undefined,
    };

    // Fetch inventory items with category for proper filtering (matching HomeScreen)
    const { data: inventoryItems, error: inventoryError } = await supabase
      .from('inventory_items')
      .select('id, name, quantity, unit, expiration_date, location, category')
      .eq('user_id', userId)
      .order('expiration_date', { ascending: true, nullsFirst: false })
      .limit(1000); // Reasonable limit for performance

    if (inventoryError) {
      logger.error({ userId, error: inventoryError.message }, 'Error fetching inventory for context snapshot');
      context.unavailable = { ...context.unavailable, inventory: true };
      inventoryDone = true;
    } else if (inventoryItems) {
      inventoryDone = true;
      // Count by location - ONLY items with valid categories (matching HomeScreen exactly)
      const counts = {
        fridge: 0,
        freezer: 0,
        pantry: 0,
        longTerm: 0,
        total: 0,
      };

      // Normalize to start of day (midnight) — matches HomeScreen logic exactly.
      // Without this, items expiring "today" are excluded because
      // new Date("2026-02-14") = midnight < now (afternoon), so `expiry >= now` fails.
      const todayStart = new Date(now);
      todayStart.setHours(0, 0, 0, 0);
      const todayStartMs = todayStart.getTime();
      const DAY_MS = 86_400_000;

      // Calculate days left for expiring items (3-day window from start of today)
      const threeDaysFromToday = new Date(todayStart);
      threeDaysFromToday.setDate(threeDaysFromToday.getDate() + 3);

      const expiringSoon: HoloChatContext['inventory']['expiringSoon'] = [];
      const expired: HoloChatContext['inventory']['expired'] = [];
      const itemsIndex: HoloChatContext['inventory']['itemsIndex'] = {};

      for (const item of inventoryItems) {
        const location = item.location as string;
        const category = item.category as string;
        
        // Only count items with valid categories for their location (matching HomeScreen)
        const validCategories = VALID_CATEGORIES_BY_LOCATION[location] || [];
        const isValidItem = validCategories.includes(category);
        
        if (isValidItem) {
          // Count by location - only valid items
          if (location === 'fridge') counts.fridge++;
          else if (location === 'freezer') counts.freezer++;
          else if (location === 'pantry') counts.pantry++;
          else if (location === 'longTerm') counts.longTerm++;
          counts.total++;

          // Build items index (only valid items)
          itemsIndex[item.id] = {
            id: item.id,
            name: item.name,
            quantity: item.quantity || 1,
            unit: item.unit || 'pieces',
            location: item.location,
            expirationDate: item.expiration_date || undefined,
          };

          // Expiring soon and already expired are separate categories; see
          // EXPIRING_SOON_DAYS for the shared definition.
          if (item.expiration_date) {
            const expiry = new Date(item.expiration_date);
            const daysLeft = Math.ceil((expiry.getTime() - todayStartMs) / DAY_MS);
            if (daysLeft >= 0 && daysLeft <= EXPIRING_SOON_DAYS) {
              expiringSoon.push({
                id: item.id,
                name: item.name,
                quantity: item.quantity || 1,
                unit: item.unit || 'pieces',
                daysLeft,
                location: item.location,
              });
            } else if (daysLeft < 0) {
              expired.push({
                id: item.id,
                name: item.name,
                quantity: item.quantity || 1,
                unit: item.unit || 'pieces',
                daysOverdue: -daysLeft,
                location: item.location,
              });
            }
          }
        }
      }

      // Oldest first: the longest-overdue item is the most urgent to deal with.
      expired.sort((a, b) => b.daysOverdue - a.daysOverdue);

      context.inventory.counts = counts;
      context.inventory.expiringSoon = expiringSoon;
      context.inventory.expired = expired;
      context.inventory.itemsIndex = itemsIndex;

      logger.debug(
        { userId, rawCount: inventoryItems.length, validCount: counts.total },
        'Inventory filtered by valid categories'
      );
    }

    // Fetch family group inventory (if user is in a family group)
    try {
      const { data: memberRows } = await supabase
        .from('family_members')
        .select('family_group_id')
        .eq('user_id', userId)
        .eq('status', 'accepted')
        .limit(5);

      if (memberRows && memberRows.length > 0) {
        const groupIds = memberRows.map(r => r.family_group_id);
        const { data: allFamilyMembers } = await supabase
          .from('family_members')
          .select('user_id')
          .in('family_group_id', groupIds)
          .eq('status', 'accepted');

        if (allFamilyMembers) {
          const familyUserIds = allFamilyMembers
            .map(m => m.user_id)
            .filter(id => id !== userId);

          if (familyUserIds.length > 0) {
            const { data: familyItems } = await supabase
              .from('inventory_items')
              .select('name, quantity, unit, location, expiration_date')
              .in('user_id', familyUserIds)
              .limit(500);

            if (familyItems && familyItems.length > 0) {
              (context as any).familyInventory = {
                count: familyItems.length,
                items: familyItems.map(i => ({
                  name: i.name,
                  quantity: i.quantity || 1,
                  unit: i.unit || 'pcs',
                  location: i.location,
                })),
              };
            }
          }
        }
      }
    } catch (err: any) {
      logger.warn({ userId, error: err?.message }, 'Could not fetch family inventory for context');
    }

    // Fetch shopping list. The caller can name the list the user has open; the
    // ownership filter is what makes that id safe to accept. Without an id we
    // fall back to the newest list, which is also the one the app selects by
    // default — an unordered limit(1) would answer about an arbitrary list.
    const requestedListId = options.shoppingListId?.trim() || null;
    let listId: string | null = null;

    if (requestedListId) {
      const { data: ownedList, error: ownedListError } = await supabase
        .from('shopping_lists')
        .select('id')
        .eq('id', requestedListId)
        .eq('user_id', userId)
        .maybeSingle();

      if (ownedListError) {
        logger.warn(
          { userId, requestedListId, error: ownedListError.message },
          'Error resolving requested shopping list; falling back to the newest one'
        );
      } else if (ownedList) {
        listId = ownedList.id;
      } else {
        logger.warn(
          { userId, requestedListId },
          'Requested shopping list does not belong to this user; falling back to the newest one'
        );
      }
    }

    if (!listId) {
      const { data: shoppingLists, error: shoppingListsError } = await supabase
        .from('shopping_lists')
        .select('id')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1);

      if (shoppingListsError) {
        logger.error({ userId, error: shoppingListsError.message }, 'Error fetching shopping lists for context snapshot');
        context.unavailable = { ...context.unavailable, shoppingList: true };
      } else if (shoppingLists && shoppingLists.length > 0) {
        listId = shoppingLists[0].id;
      }
    }

    if (listId) {
      context.shoppingList.listId = listId;

      const { data: shoppingItems, error: shoppingItemsError } = await supabase
        .from('shopping_list_items')
        .select('id, name, quantity, unit, is_checked')
        .eq('shopping_list_id', listId)
        .order('created_at', { ascending: false })
        .limit(500); // Reasonable limit for performance

      if (shoppingItemsError) {
        logger.error({ userId, error: shoppingItemsError.message }, 'Error fetching shopping list items for context snapshot');
        context.unavailable = { ...context.unavailable, shoppingList: true };
      } else if (shoppingItems) {
        context.shoppingList.count = shoppingItems.length;
        context.shoppingList.items = shoppingItems.map(item => ({
          id: item.id,
          name: item.name,
          quantity: item.quantity ?? undefined,
          unit: item.unit ?? undefined,
          checked: item.is_checked,
        }));
      }
    }

    listDone = true;

    const duration = Date.now() - startTime;
    logger.debug(
      { userId, duration, inventoryCount: context.inventory.counts.total, shoppingCount: context.shoppingList.count },
      'Context snapshot built successfully'
    );

  } catch (err: any) {
    logger.error({ userId, error: err?.message, stack: err?.stack }, 'Error building context snapshot');
    // Return partial context - better than nothing - but say which parts are missing.
    if (!listDone) context.unavailable = { ...context.unavailable, shoppingList: true };
    if (!inventoryDone) context.unavailable = { ...context.unavailable, inventory: true };
  }

  return context;
}
