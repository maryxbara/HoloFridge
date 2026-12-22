/**
 * useHoloActions Hook
 * Handles Holo chat action responses and triggers appropriate UI updates
 * 
 * This hook processes action payloads from Holo Free Chat and:
 * - Refreshes inventory/shopping data when items are added/removed
 * - Shows toast notifications for user feedback
 * - Handles navigation to relevant screens
 */

import { useCallback, useRef } from 'react';
import { Alert, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import * as Haptics from 'expo-haptics';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useAuthStore } from '@/store/useAuthStore';
import type { RootStackParamList } from '@/navigation/types';
import { openInventory } from '@/widgets/links';

type StorageKey = 'fridge' | 'freezer' | 'pantry' | 'longTerm';
const STORAGE_KEYS: readonly StorageKey[] = ['fridge', 'freezer', 'pantry', 'longTerm'];

export interface HoloAction {
  type: string;
  payload?: Record<string, unknown>;
  refresh?: string[];
}

interface UseHoloActionsReturn {
  handleHoloAction: (action: HoloAction) => Promise<void>;
}

/**
 * Hook to handle Holo chat actions and refresh relevant data
 */
export function useHoloActions(): UseHoloActionsReturn {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const { fetchItems } = useInventoryStore();
  const { fetchLists, fetchListItems, lists } = useShoppingListStore();
  const { user } = useAuthStore();

  const listsRef = useRef(lists);
  listsRef.current = lists;

  const handleHoloAction = useCallback(async (action: HoloAction) => {
    if (!action || !action.type) return;

    console.log('[useHoloActions] Processing action:', action.type, action.payload);

    try {
      // Handle specific action types
      switch (action.type) {
        // ==================== INVENTORY ACTIONS ====================
        case 'pantry_add': {
          // Haptic feedback for successful add
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }
          const itemName = action.payload?.item as string;
          const location = action.payload?.location as string;
          console.log(`[useHoloActions] Added "${itemName}" to ${location}`);
          break;
        }

        case 'pantry_remove': {
          // Haptic feedback for successful remove
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }
          const itemName = action.payload?.item as string;
          console.log(`[useHoloActions] Removed "${itemName}" from inventory`);
          break;
        }

        case 'pantry_remove_not_found': {
          // Item not found - no action needed, Holo will respond appropriately
          console.log(`[useHoloActions] Item not found: ${action.payload?.query}`);
          break;
        }

        case 'confirm_remove': {
          // Multiple matches found - Holo will ask user to clarify
          // The UI should show the matches as quick replies
          console.log(`[useHoloActions] Multiple matches for remove:`, action.payload?.matches);
          break;
        }

        case 'pantry_update_qty': {
          if (Platform.OS !== 'web') {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }
          console.log(`[useHoloActions] Updated quantity for "${action.payload?.item}"`);
          break;
        }

        case 'pantry_move_location': {
          if (Platform.OS !== 'web') {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }
          console.log(`[useHoloActions] Moved "${action.payload?.item}" to ${action.payload?.location}`);
          break;
        }

        case 'show_inventory': {
          // Could navigate to home screen with specific location
          console.log(`[useHoloActions] Showing inventory:`, action.payload);
          break;
        }

        case 'show_expiring': {
          // Could navigate to home screen with expiring filter
          console.log(`[useHoloActions] Showing expiring items:`, action.payload);
          break;
        }

        case 'show_low_stock': {
          console.log(`[useHoloActions] Showing low stock items:`, action.payload);
          break;
        }

        // ==================== SHOPPING ACTIONS ====================
        case 'shopping_add': {
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }
          console.log(`[useHoloActions] Added "${action.payload?.item}" to shopping list`);
          break;
        }

        case 'shopping_remove': {
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }
          console.log(`[useHoloActions] Removed "${action.payload?.item}" from shopping list`);
          break;
        }

        case 'shopping_clear': {
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          }
          console.log(`[useHoloActions] Cleared shopping list`);
          break;
        }

        case 'show_shopping': {
          console.log(`[useHoloActions] Showing shopping list:`, action.payload);
          break;
        }

        // ==================== RECIPE ACTIONS ====================
        case 'open_recipe': {
          const recipeId = action.payload?.recipe_id as string;
          if (recipeId) {
            console.log(`[useHoloActions] Opening recipe: ${recipeId}`);
            // Navigate to recipe detail
            navigation.navigate('RecipeDetail', { recipeId });
          }
          break;
        }

        case 'show_steps':
        case 'show_ingredients':
        case 'show_nutrition': {
          // These are informational - Holo will display in chat
          console.log(`[useHoloActions] Recipe info action:`, action.type);
          break;
        }

        case 'add_missing_to_shopping': {
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }
          console.log(`[useHoloActions] Added ${action.payload?.count} missing ingredients to shopping`);
          break;
        }

        // ==================== NAVIGATION ACTIONS ====================
        case 'navigate_home': {
          const location = action.payload?.location as string;
          // Open the product list on the named storage tab, when it is one
          openInventory(
            navigation as any,
            STORAGE_KEYS.includes(location as StorageKey) ? { storage: location as StorageKey } : undefined,
          );
          break;
        }

        case 'navigate_shopping': {
          navigation.popTo('Main', { screen: 'ShoppingList' } as any);
          break;
        }

        case 'navigate_recipes': {
          navigation.popTo('Main', { screen: 'Recipes' } as any);
          break;
        }

        // ==================== PROFILE ACTIONS ====================
        case 'show_profile':
        case 'update_profile_pref': {
          console.log(`[useHoloActions] Profile action:`, action.type);
          break;
        }

        // ==================== REFRESH ACTIONS (from v1 pipeline) ====================
        case 'REFRESH_INVENTORY': {
          if (Platform.OS !== 'web') {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }
          console.log(`[useHoloActions] Inventory refresh triggered`);
          break;
        }

        case 'REFRESH_SHOPPING_LIST': {
          if (Platform.OS !== 'web') {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }
          console.log(`[useHoloActions] Shopping list refresh triggered`);
          break;
        }

        default:
          console.log(`[useHoloActions] Unhandled action type: ${action.type}`);
      }

      // Handle refresh signals
      if (action.refresh && action.refresh.length > 0) {
        const userId = user?.id;
        
        for (const refreshType of action.refresh) {
          switch (refreshType) {
            case 'inventory':
              if (userId) {
                console.log('[useHoloActions] Refreshing inventory...');
                await fetchItems(userId);
              }
              break;
              
            case 'shopping': {
              console.log('[useHoloActions] Refreshing shopping lists...');
              if (userId) await fetchLists(userId);
              const currentLists = listsRef.current;
              if (currentLists.length > 0) {
                await fetchListItems(currentLists[0].id);
              }
              break;
            }
              
            default:
              console.log(`[useHoloActions] Unknown refresh type: ${refreshType}`);
          }
        }
      }
    } catch (error) {
      console.error('[useHoloActions] Error handling action:', error);
    }
  }, [user, fetchItems, fetchLists, fetchListItems, navigation]);

  return { handleHoloAction };
}

export default useHoloActions;
