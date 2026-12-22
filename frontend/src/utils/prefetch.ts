/**
 * Prefetching Utility
 * Aggressively preloads data for instant screen transitions
 */

import { useInventoryStore } from '@/store/useInventoryStore';
import { useRecipeStore } from '@/store/useRecipeStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useUserStore } from '@/store/useUserStore';
import { FOCUS_REFRESH_MAX_AGE_MS, resetFocusRefresh } from './focusRefresh';

// Track what's already been prefetched to avoid duplicate requests
const prefetchStatus = {
  inventory: false,
  recipes: false,
  shopping: false,
  profile: false,
};

/**
 * A tab focused again within this window reuses the previous prefetch instead
 * of issuing another round of requests. Drumming the tab bar would otherwise
 * queue one batch per focus event.
 */
const TAB_PREFETCH_COOLDOWN_MS = 3000;

/** Re-exported so existing imports keep working; the helpers live in focusRefresh.ts. */
export { FOCUS_REFRESH_MAX_AGE_MS, shouldRefreshOnFocus } from './focusRefresh';

const lastTabPrefetchAt: Record<string, number> = {};
/** Deferred prefetch per tab, cancelled if the tab is left before it runs. */
const pendingTabPrefetch: Record<string, { cancel: () => void }> = {};

/**
 * Prefetch data for screens that are likely to be visited
 * Called on app load - only prefetches critical data
 * Optimized to reduce initial load time
 */
export async function prefetchCommonData() {
  try {
    const authState = useAuthStore.getState();
    const { user } = authState;

    // Only prefetch the most critical data on startup
    // Other data will be loaded on-demand when tabs are opened
    
    // Prefetch inventory if user is authenticated (most commonly used)
    if (user && !prefetchStatus.inventory) {
      const inventoryStore = useInventoryStore.getState();
      prefetchStatus.inventory = true;
      // Shared with Home and Inventory: a fetch that is running or under 30 s old is reused.
      inventoryStore.fetchItems(user.id, { maxAgeMs: FOCUS_REFRESH_MAX_AGE_MS }).catch(() => {
        prefetchStatus.inventory = false; // Reset on failure
      });
    }

    // Shopping lists too: the Home Shopping widget reads the store only, and a
    // signed-in user's lists are not kept on the device, so without this it
    // said "Your list is empty" until the Shopping tab was opened (12 Oct).
    if (user && !prefetchStatus.shopping) {
      const shoppingStore = useShoppingListStore.getState();
      prefetchStatus.shopping = true;
      shoppingStore.fetchLists(user.id).catch(() => {
        prefetchStatus.shopping = false;
      });
    }

    // Prefetch profile data for instant Profile screen loading
    if (user && !prefetchStatus.profile) {
      const userStore = useUserStore.getState();
      prefetchStatus.profile = true;
      
      // Fetch both profile and settings in parallel
      Promise.all([
        userStore.fetchProfile(
          user.id,
          user.email || undefined,
          user.user_metadata as { full_name?: string; username?: string } | undefined
        ),
        userStore.fetchSettings(user.id), // Sync language from backend
      ]).catch(() => {
        prefetchStatus.profile = false; // Reset on failure
      });
    }

    // Don't prefetch other data on startup - let it load on-demand
    // This significantly reduces initial load time
  } catch (error) {
    // Silently fail prefetching - it's just optimization
    console.log('Prefetch failed:', error);
  }
}

/**
 * Reset prefetch status (useful for logout/login scenarios)
 */
export function resetPrefetchStatus() {
  prefetchStatus.inventory = false;
  prefetchStatus.recipes = false;
  prefetchStatus.shopping = false;
  prefetchStatus.profile = false;
  Object.keys(lastTabPrefetchAt).forEach((key) => delete lastTabPrefetchAt[key]);
  resetFocusRefresh();
}

/**
 * Prefetch data when user navigates to a tab
 * Only fetches if not already loaded - optimized for performance
 *
 * The work is deferred until the tab transition has settled and is dropped if
 * the user has already moved on, so fast tab switching costs nothing.
 */
export function prefetchForTab(tabName: string) {
  pendingTabPrefetch[tabName]?.cancel();
  delete pendingTabPrefetch[tabName];

  const now = Date.now();
  if (now - (lastTabPrefetchAt[tabName] ?? 0) < TAB_PREFETCH_COOLDOWN_MS) return;
  lastTabPrefetchAt[tabName] = now;

  const idleId = requestIdleCallback(() => {
    delete pendingTabPrefetch[tabName];
    runTabPrefetch(tabName);
  });
  pendingTabPrefetch[tabName] = { cancel: () => cancelIdleCallback(idleId) };
}

/**
 * Drop a queued prefetch, e.g. when its tab is blurred again before the
 * transition finished.
 */
export function cancelTabPrefetch(tabName: string) {
  const pending = pendingTabPrefetch[tabName];
  if (!pending) return;
  pending.cancel();
  delete pendingTabPrefetch[tabName];
  // It never ran, so it must not count against the cooldown of the next visit.
  delete lastTabPrefetchAt[tabName];
}

function runTabPrefetch(tabName: string) {
  try {
    const authState = useAuthStore.getState();
    const { user } = authState;

    switch (tabName) {
      case 'Recipes':
        // Only fetch recipes if not already loaded
        if (!prefetchStatus.recipes) {
          const recipeStore = useRecipeStore.getState();
          prefetchStatus.recipes = true;
          recipeStore.fetchRecipes().catch(() => {
            prefetchStatus.recipes = false;
          });
        }
        break;

      case 'Home':
        // Inventory is already prefetched on startup
        // Only refresh if explicitly needed
        break;

      case 'ShoppingList':
        // Only fetch shopping lists if not already loaded
        if (user && !prefetchStatus.shopping) {
          const shoppingStore = useShoppingListStore.getState();
          prefetchStatus.shopping = true;
          shoppingStore.fetchLists(user.id).catch(() => {
            prefetchStatus.shopping = false;
          });
        }
        break;

      case 'Profile':
        // Profile data is already prefetched on startup
        // Just ensure it's still fresh when navigating to profile
        if (user) {
          const userStore = useUserStore.getState();
          // This uses stale-while-revalidate, so it won't refetch if still fresh
          userStore.fetchProfile(
            user.id,
            user.email || undefined,
            user.user_metadata as { full_name?: string; username?: string } | undefined
          ).catch(() => {
            // Silent fail - user will still see cached data
          });
        }
        break;
    }
  } catch (error) {
    // Silently fail
    console.log('Tab prefetch failed:', error);
  }
}

