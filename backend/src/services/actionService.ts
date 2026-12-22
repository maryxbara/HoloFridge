/**
 * Action Service
 * Detects and executes actions from chat messages
 * Handles recipe generation, inventory updates, shopping lists, etc.
 */

import { supabase } from '../config/supabase.js';

export interface ActionIntent {
  type: 'generate_recipe' | 'adjust_recipe' | 'update_inventory' | 'create_shopping' | 'suggest_meals' | 'none';
  confidence: number;
  params: Record<string, any>;
}

export interface ActionResult {
  success: boolean;
  type: string;
  data?: any;
  message: string;
}

/**
 * Detect action intent from user message
 */
export function detectActionIntent(message: string, context?: any): ActionIntent {
  const lowerMessage = message.toLowerCase().trim();
  
  // === GENERATE RECIPE ===
  const recipeGenerationPatterns = [
    /(?:make|create|generate|cook|prepare)\s+(?:a\s+)?(?:recipe\s+(?:for|with|using)?\s*)?(.+)/i,
    /(?:i\s+want|i'd\s+like)\s+(?:to\s+(?:make|cook|eat|have))?\s*(.+)/i,
    /(?:recipe\s+(?:for|with))\s+(.+)/i,
    /(?:what\s+can\s+i\s+(?:make|cook))\s+(?:with)?\s*(.+)?/i,
  ];
  
  for (const pattern of recipeGenerationPatterns) {
    const match = message.match(pattern);
    if (match) {
      const ingredients = match[1]?.trim() || '';
      return {
        type: 'generate_recipe',
        confidence: 0.9,
        params: {
          query: message,
          ingredients: ingredients.split(/,|\s+and\s+/).map(i => i.trim()).filter(i => i),
        },
      };
    }
  }
  
  // === ADJUST RECIPE ===
  const adjustPatterns = [
    /(?:double|triple|halve|half|adjust|scale|change)\s+(?:this|the)?\s*(?:recipe|portions?|servings?)/i,
    /(?:make\s+it)\s+(?:for\s+)?(\d+)\s+(?:people|servings?|portions?)/i,
    /(?:reduce|increase|lower|raise)\s+(?:the\s+)?(?:calories|protein|carbs|fats?)/i,
  ];
  
  for (const pattern of adjustPatterns) {
    if (pattern.test(message)) {
      return {
        type: 'adjust_recipe',
        confidence: 0.85,
        params: {
          adjustment: message,
        },
      };
    }
  }
  
  // === UPDATE INVENTORY ===
  const inventoryPatterns = [
    /(?:i\s+used|used\s+(?:the|my)|finished|ate|consumed)\s+(?:the\s+)?(.+)/i,
    /(?:remove|delete|take\s+out)\s+(.+)\s+from\s+(?:my\s+)?(?:fridge|inventory|pantry)/i,
    /(?:mark|set)\s+(.+)\s+as\s+used/i,
  ];
  
  for (const pattern of inventoryPatterns) {
    const match = message.match(pattern);
    if (match) {
      return {
        type: 'update_inventory',
        confidence: 0.8,
        params: {
          item: match[1]?.trim(),
          action: 'remove',
        },
      };
    }
  }
  
  // === CREATE SHOPPING LIST ===
  const shoppingPatterns = [
    /(?:add|put)\s+(.+)\s+(?:to|on)\s+(?:my\s+)?shopping\s+list/i,
    /(?:i\s+need\s+to\s+buy|need\s+to\s+get|buy|get)\s+(.+)/i,
    /shopping\s+list.*add\s+(.+)/i,
  ];
  
  for (const pattern of shoppingPatterns) {
    const match = message.match(pattern);
    if (match) {
      return {
        type: 'create_shopping',
        confidence: 0.85,
        params: {
          items: match[1]?.split(/,|\s+and\s+/).map(i => i.trim()).filter(i => i),
        },
      };
    }
  }
  
  // === SUGGEST MEALS ===
  const mealSuggestionPatterns = [
    /what\s+should\s+i\s+(?:cook|make|eat|have)\s+(?:now|today|tonight|for\s+\w+)?/i,
    /suggest\s+(?:a\s+)?(?:meal|recipe|dish)/i,
    /(?:give\s+me|show\s+me)\s+(?:some\s+)?(?:meal|recipe|food)\s+ideas/i,
  ];
  
  for (const pattern of mealSuggestionPatterns) {
    if (pattern.test(message)) {
      return {
        type: 'suggest_meals',
        confidence: 0.9,
        params: {
          context: extractMealContext(message),
        },
      };
    }
  }
  
  return {
    type: 'none',
    confidence: 0,
    params: {},
  };
}

/**
 * Extract meal context (time of day, meal type, etc.)
 */
function extractMealContext(message: string): Record<string, any> {
  const lowerMessage = message.toLowerCase();
  const context: Record<string, any> = {};
  
  // Meal type
  if (lowerMessage.includes('breakfast')) context.mealType = 'breakfast';
  else if (lowerMessage.includes('lunch')) context.mealType = 'lunch';
  else if (lowerMessage.includes('dinner')) context.mealType = 'dinner';
  else if (lowerMessage.includes('snack')) context.mealType = 'snack';
  
  // Time constraints
  const quickMatch = lowerMessage.match(/(?:quick|fast|easy|simple|under\s+(\d+)\s+min)/);
  if (quickMatch) {
    context.quick = true;
    context.maxTime = quickMatch[1] ? parseInt(quickMatch[1]) : 30;
  }
  
  // Dietary preferences
  if (lowerMessage.includes('vegetarian')) context.dietType = 'vegetarian';
  else if (lowerMessage.includes('vegan')) context.dietType = 'vegan';
  else if (lowerMessage.includes('keto')) context.dietType = 'keto';
  
  return context;
}

/**
 * Execute detected action
 */
export async function executeAction(
  intent: ActionIntent,
  userId: string,
  userContext?: any
): Promise<ActionResult> {
  try {
    switch (intent.type) {
      case 'generate_recipe':
        return await generateRecipeAction(intent.params, userId, userContext);
      
      case 'adjust_recipe':
        return await adjustRecipeAction(intent.params, userId);
      
      case 'update_inventory':
        return await updateInventoryAction(intent.params, userId);
      
      case 'create_shopping':
        return await createShoppingAction(intent.params, userId);
      
      case 'suggest_meals':
        return await suggestMealsAction(intent.params, userId, userContext);
      
      default:
        return {
          success: false,
          type: 'none',
          message: 'No action detected',
        };
    }
  } catch (error: any) {
    console.error('Action execution error:', error);
    return {
      success: false,
      type: intent.type,
      message: `Failed to execute action: ${error.message}`,
    };
  }
}

/**
 * Generate recipe action
 */
async function generateRecipeAction(
  params: any,
  userId: string,
  userContext?: any
): Promise<ActionResult> {
  // Use user's inventory if no specific ingredients provided
  let ingredients = params.ingredients?.length > 0
    ? params.ingredients
    : userContext?.inventory?.slice(0, 5).map((item: any) => item.name) || [];
  
  // If no ingredients available, use common ingredients as fallback
  if (ingredients.length === 0) {
    console.log('[ActionService] No inventory items, using common ingredients fallback');
    ingredients = [
      'chicken', 'onion', 'garlic', 'tomato', 'pasta',
      'rice', 'eggs', 'cheese', 'bread', 'potato'
    ];
  }
  
  return {
    success: true,
    type: 'generate_recipe',
    data: {
      query: params.query,
      ingredients,
      userInventory: userContext?.inventory?.map((item: any) => item.name) || [],
    },
    message: `Generating recipe with: ${ingredients.join(', ')}`,
  };
}

/**
 * Adjust recipe action
 */
async function adjustRecipeAction(params: any, userId: string): Promise<ActionResult> {
  // Extract adjustment parameters
  const adjustment = params.adjustment.toLowerCase();
  
  let multiplier = 1;
  if (adjustment.includes('double')) multiplier = 2;
  else if (adjustment.includes('triple')) multiplier = 3;
  else if (adjustment.includes('halve') || adjustment.includes('half')) multiplier = 0.5;
  
  // Extract servings if specified
  const servingsMatch = adjustment.match(/(\d+)\s+(?:people|servings?|portions?)/);
  const targetServings = servingsMatch ? parseInt(servingsMatch[1]) : null;
  
  return {
    success: true,
    type: 'adjust_recipe',
    data: {
      multiplier,
      targetServings,
      adjustment,
    },
    message: targetServings
      ? `Adjusting recipe for ${targetServings} servings`
      : `Adjusting recipe by ${multiplier}x`,
  };
}

/**
 * Update inventory action
 */
async function updateInventoryAction(params: any, userId: string): Promise<ActionResult> {
  const itemName = params.item;
  
  // Find matching items in inventory
  const { data: items, error } = await supabase
    .from('inventory_items')
    .select('id, name, quantity')
    .eq('user_id', userId)
    .ilike('name', `%${itemName}%`)
    .limit(5);
  
  if (error) {
    throw error;
  }
  
  if (!items || items.length === 0) {
    return {
      success: false,
      type: 'update_inventory',
      message: `Couldn't find "${itemName}" in your inventory.`,
    };
  }
  
  // If exact match, remove it
  const exactMatch = items.find(item => item.name.toLowerCase() === itemName.toLowerCase());
  if (exactMatch) {
    const { error: deleteError } = await supabase
      .from('inventory_items')
      .delete()
      .eq('id', exactMatch.id);
    
    if (deleteError) {
      throw deleteError;
    }
    
    return {
      success: true,
      type: 'update_inventory',
      data: {
        removed: exactMatch,
      },
      message: `Removed ${exactMatch.name} from your inventory.`,
    };
  }
  
  // Multiple matches - ask user to clarify
  return {
    success: true,
    type: 'update_inventory',
    data: {
      matches: items,
      needsConfirmation: true,
    },
    message: `Found ${items.length} items matching "${itemName}". Which one did you use?`,
  };
}

/**
 * Create shopping list action
 */
async function createShoppingAction(params: any, userId: string): Promise<ActionResult> {
  const items = params.items || [];
  
  if (items.length === 0) {
    return {
      success: false,
      type: 'create_shopping',
      message: 'No items specified to add to shopping list.',
    };
  }
  
  // Get or create default shopping list
  let { data: lists, error: listError } = await supabase
    .from('shopping_lists')
    .select('id')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1);
  
  if (listError) {
    throw listError;
  }
  
  let listId: string;
  
  if (!lists || lists.length === 0) {
    // Create new list
    const { data: newList, error: createError } = await supabase
      .from('shopping_lists')
      .insert({
        user_id: userId,
        name: 'My Shopping List',
      })
      .select('id')
      .single();
    
    if (createError) {
      throw createError;
    }
    
    listId = newList.id;
  } else {
    listId = lists[0].id;
  }
  
  // Add items to list
  const itemsToInsert = items.map((item: string) => ({
    shopping_list_id: listId,
    name: item,
    quantity: 1,
    unit: 'item',
    is_checked: false,
  }));
  
  const { error: insertError } = await supabase
    .from('shopping_list_items')
    .insert(itemsToInsert);
  
  if (insertError) {
    throw insertError;
  }
  
  return {
    success: true,
    type: 'create_shopping',
    data: {
      items: itemsToInsert,
      listId,
    },
    message: `Added ${items.length} item${items.length !== 1 ? 's' : ''} to your shopping list: ${items.join(', ')}`,
  };
}

/**
 * Suggest meals action
 */
async function suggestMealsAction(
  params: any,
  userId: string,
  userContext?: any
): Promise<ActionResult> {
  const context = params.context || {};
  
  // Get ingredients from inventory
  const ingredients = userContext?.inventory?.slice(0, 10).map((item: any) => item.name) || [];
  
  // Prioritize expiring items
  const expiringItems = userContext?.expiringItems?.slice(0, 3).map((item: any) => item.name) || [];
  
  return {
    success: true,
    type: 'suggest_meals',
    data: {
      ingredients,
      expiringItems,
      mealType: context.mealType,
      dietType: context.dietType,
      quick: context.quick,
      maxTime: context.maxTime,
    },
    message: expiringItems.length > 0
      ? `Suggesting meals using your ingredients. Priority: ${expiringItems.join(', ')}`
      : `Suggesting meals based on your inventory`,
  };
}

