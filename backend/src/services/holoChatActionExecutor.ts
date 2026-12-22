/**
 * Holo Chat Action Executor
 * 
 * Routes intents to appropriate action handlers and returns mutation flags.
 */

import type { HoloChatContext } from './holoChatContextService.js';
import type { Slots } from './holoChatIntentRouter.js';
import {
  handleInventoryAdd,
  handleInventoryRemove,
  handleInventoryMove,
  handleShoppingAdd,
  handleShoppingRemove,
  handleShoppingToggle,
  type ActionResult,
} from './holoChatActionHandlers.js';
import { addMissingIngredientsToShoppingList } from './holoChatRecipeEngine.js';
import { logger } from '../utils/logger.js';

/**
 * Execute action for intent
 * 
 * @param intentKey - Intent key (e.g., "INVENTORY_ADD", "SHOPPING_LIST_ADD")
 * @param context - Current context snapshot
 * @param slots - Extracted slots from intent router
 * @param clientMessageId - Client message ID for idempotency
 * @returns Action result with mutation flags
 */
export async function executeAction(
  intentKey: string,
  context: HoloChatContext,
  slots: Slots,
  clientMessageId: string
): Promise<{
  success: boolean;
  updatedContext?: HoloChatContext;
  inventoryUpdated: boolean;
  shoppingListUpdated: boolean;
  error?: string;
}> {
  const result = {
    success: false,
    inventoryUpdated: false,
    shoppingListUpdated: false,
    error: undefined as string | undefined,
  };

  try {
    let actionResult: ActionResult | null = null;

    // Route intent to appropriate handler (supports both DB keys and legacy keys)
    switch (intentKey) {
      // Inventory add
      case 'pantry_add':
      case 'INVENTORY_ADD':
        actionResult = await handleInventoryAdd(context, slots, clientMessageId);
        if (actionResult.success) {
          result.inventoryUpdated = true;
        }
        break;

      // Inventory remove/use
      case 'pantry_remove':
      case 'pantry_mark_used':
      case 'INVENTORY_REMOVE_OR_USE':
      case 'INVENTORY_REMOVE':
        actionResult = await handleInventoryRemove(context, slots, clientMessageId);
        if (actionResult.success) {
          result.inventoryUpdated = true;
        }
        break;

      // Inventory move
      case 'pantry_move_location':
      case 'INVENTORY_MOVE_SECTION':
      case 'INVENTORY_MOVE':
        actionResult = await handleInventoryMove(context, slots, clientMessageId);
        if (actionResult.success) {
          result.inventoryUpdated = true;
        }
        break;

      // Shopping add
      case 'shopping_add':
      case 'SHOPPING_LIST_ADD':
        actionResult = await handleShoppingAdd(context, slots, clientMessageId);
        if (actionResult.success) {
          result.shoppingListUpdated = true;
        }
        break;

      // Shopping remove
      case 'shopping_remove':
      case 'SHOPPING_LIST_REMOVE':
        actionResult = await handleShoppingRemove(context, slots, clientMessageId);
        if (actionResult.success) {
          result.shoppingListUpdated = true;
        }
        break;

      // Shopping toggle
      case 'shopping_mark_bought':
      case 'SHOPPING_LIST_TOGGLE':
        actionResult = await handleShoppingToggle(context, slots, clientMessageId);
        if (actionResult.success) {
          result.shoppingListUpdated = true;
        }
        break;

      // Add missing ingredients from recipe
      case 'add_missing_to_shopping':
      case 'add_recipe_ingredients_to_shopping':
      case 'RECIPE_ADD_MISSING_TO_SHOPPING_LIST':
        // Handle adding missing ingredients from a recipe to shopping list
        if (slots.recipeId) {
          const addResult = await addMissingIngredientsToShoppingList(
            slots.recipeId,
            context,
            'en' // locale - will be passed properly in future
          );
          if (addResult.success) {
            result.shoppingListUpdated = addResult.addedCount > 0;
            result.success = true;
          } else {
            result.error = addResult.error;
          }
        } else {
          result.error = 'Missing recipeId for add_missing_to_shopping';
        }
        break;

      // Read-only intents (no action needed)
      case 'show_inventory':
      case 'show_expiring':
      case 'show_low_stock':
      case 'show_shopping':
      case 'suggest_from_inventory':
      case 'suggest_expiring_recipes':
      case 'search_by_ingredients':
      case 'search_by_name':
      case 'open_recipe':
      case 'show_steps':
      case 'show_ingredients':
      case 'show_nutrition':
      case 'greeting':
      case 'help':
      case 'fallback':
      case 'INVENTORY_SUMMARY':
      case 'INVENTORY_SECTION_LIST':
      case 'EXPIRING_SOON_LIST':
      case 'SHOPPING_LIST_SUMMARY':
      case 'RECIPE_SUGGEST_FROM_INVENTORY':
      case 'RECIPE_SEARCH_BY_INGREDIENTS':
      case 'RECIPE_OPEN':
      case 'HELP':
        // No action needed, just return success
        return {
          success: true,
          inventoryUpdated: false,
          shoppingListUpdated: false,
        };

      default:
        // For unknown intents, don't log warning - just return success
        // This allows the response builder to handle the intent
        return {
          success: true,
          inventoryUpdated: false,
          shoppingListUpdated: false,
        };
    }

    if (actionResult) {
      result.success = actionResult.success;
      result.error = actionResult.error;
      if (actionResult.updatedContext) {
        return {
          ...result,
          updatedContext: actionResult.updatedContext,
        };
      }
    }

    return result;
  } catch (err: any) {
    logger.error({ intentKey, error: err?.message, stack: err?.stack }, 'Error executing action');
    return {
      success: false,
      inventoryUpdated: false,
      shoppingListUpdated: false,
      error: err?.message || 'Unknown error',
    };
  }
}
