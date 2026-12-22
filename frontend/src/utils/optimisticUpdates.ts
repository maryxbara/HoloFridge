/**
 * Optimistic Updates Utility
 * Provides instant UI feedback by updating state before API calls complete
 */

import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';

/**
 * Optimistically add an inventory item
 * Updates UI immediately, then syncs with backend
 */
export async function optimisticAddInventoryItem(
  itemData: any,
  onSuccess?: () => void,
  onError?: (error: Error) => void
) {
  const store = useInventoryStore.getState();
  
  try {
    // Add item with optimistic update
    await store.addItem(itemData);
    onSuccess?.();
  } catch (error) {
    onError?.(error as Error);
    throw error;
  }
}

/**
 * Optimistically update an inventory item
 * Updates UI immediately, then syncs with backend
 */
export async function optimisticUpdateInventoryItem(
  itemId: string,
  updates: any,
  onSuccess?: () => void,
  onError?: (error: Error) => void
) {
  const store = useInventoryStore.getState();
  const originalItems = [...store.items];
  
  // Optimistically update the UI
  store.setItems(
    store.items.map(item => 
      item.id === itemId ? { ...item, ...updates } : item
    )
  );
  
  try {
    // Sync with backend
    await store.updateItem(itemId, updates);
    onSuccess?.();
  } catch (error) {
    // Revert on error
    store.setItems(originalItems);
    onError?.(error as Error);
    throw error;
  }
}

/**
 * Optimistically delete an inventory item
 * Updates UI immediately, then syncs with backend
 */
export async function optimisticDeleteInventoryItem(
  itemId: string,
  onSuccess?: () => void,
  onError?: (error: Error) => void
) {
  const store = useInventoryStore.getState();
  const originalItems = [...store.items];
  
  // Optimistically remove from UI
  store.setItems(store.items.filter(item => item.id !== itemId));
  
  try {
    // Sync with backend
    await store.deleteItem(itemId);
    onSuccess?.();
  } catch (error) {
    // Revert on error
    store.setItems(originalItems);
    onError?.(error as Error);
    throw error;
  }
}

/**
 * Optimistically toggle shopping list item
 * Updates UI immediately, then syncs with backend
 */
export async function optimisticToggleShoppingItem(
  itemId: string,
  onSuccess?: () => void,
  onError?: (error: Error) => void
) {
  const store = useShoppingListStore.getState();
  const originalLists = [...store.lists];
  
  // Find and toggle the item optimistically
  const updatedLists = store.lists.map(list => ({
    ...list,
    items: list.items?.map(item =>
      item.id === itemId ? { ...item, is_checked: !item.is_checked } : item
    ),
  }));
  
  store.setLists(updatedLists);
  
  try {
    // Sync with backend
    await store.toggleItem(itemId);
    onSuccess?.();
  } catch (error) {
    // Revert on error
    store.setLists(originalLists);
    onError?.(error as Error);
    throw error;
  }
}

/**
 * Background sync utility - syncs data without blocking UI
 */
export async function backgroundSync(
  syncFn: () => Promise<void>,
  onError?: (error: Error) => void
) {
  try {
    await syncFn();
  } catch (error) {
    console.log('Background sync failed:', error);
    onError?.(error as Error);
  }
}

