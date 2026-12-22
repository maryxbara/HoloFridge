/**
 * Recovery helper: put every shared loading flag back to a resting state.
 *
 * When an error escapes a handler entirely, the flag that handler set stays
 * true and its spinner or disabled button never comes back. Recovery paths (the
 * global error handler and the error boundary's "Try Again") call this so the
 * app is guaranteed to be interactive again afterwards.
 *
 * Stores are required lazily to avoid import cycles, and each one is isolated
 * so a single failure can't stop the rest from being reset.
 */

// Metro only supports require() with a literal path, so each entry loads its own.
const STORE_LOADING_FLAGS: Array<{ load: () => any; flags: Record<string, false> }> = [
  { load: () => require('@/store/useRecipeStore'), flags: { isLoading: false, isGenerating: false, isManualSearching: false } },
  { load: () => require('@/store/useInventoryStore'), flags: { isLoading: false } },
  { load: () => require('@/store/useShoppingListStore'), flags: { isLoading: false } },
  { load: () => require('@/store/useFamilyStore'), flags: { isLoading: false } },
  { load: () => require('@/store/useMealPlanStore'), flags: { isLoading: false } },
  { load: () => require('@/store/useInsightsStore'), flags: { isLoading: false } },
  { load: () => require('@/store/useSocialStore'), flags: { isLoading: false } },
  { load: () => require('@/store/useRecentlyDeletedStore'), flags: { isLoading: false } },
  { load: () => require('@/store/useNotificationStore'), flags: { isLoading: false } },
  { load: () => require('@/store/useAchievementStore'), flags: { isLoading: false } },
  { load: () => require('@/store/useSubscriptionStore'), flags: { isLoading: false } },
];

export function clearStuckLoadingStates(): void {
  for (const { load, flags } of STORE_LOADING_FLAGS) {
    try {
      const exports = load();
      const store = Object.values(exports).find(
        (value: any) => typeof value?.setState === 'function' && typeof value?.getState === 'function',
      ) as any;
      if (!store) continue;

      // Only touch flags the store actually has, so this never invents state.
      const current = store.getState();
      const reset: Record<string, false> = {};
      for (const key of Object.keys(flags)) {
        if (current[key] === true) reset[key] = false;
      }
      if (Object.keys(reset).length > 0) store.setState(reset);
    } catch {
      // Store not loaded yet or shaped differently — nothing to reset.
    }
  }

  // A loading toast never auto-dismisses, so drop it too.
  try {
    const { holoToast } = require('@/store/useHoloToastStore');
    const current = require('@/store/useHoloToastStore').useHoloToastStore.getState().current;
    if (current?.status === 'loading') holoToast.hide(current.id);
  } catch {}
}
