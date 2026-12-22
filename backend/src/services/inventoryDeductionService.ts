/**
 * Inventory Auto-Deduction Service
 * Tier-aware ingredient deduction with AI-powered matching
 * 
 * Guest: Manual deduction only, no AI
 * Free: Basic AI matching (GPT-4o-mini/Gemini Flash/Groq)
 * Premium: Advanced AI matching (GPT-4.1/GPT-4o) with leftovers, expiration recalculation, shortages
 */

import { supabase } from '../config/supabase.js';
import { getUserTier, type UserTier } from '../utils/userTier.js';
import { hasAiConsent } from '../utils/aiConsent.js';
import { executeWithFallback, callGemini, openai, groq } from './aiService.js';
import { env } from '../config/env.js';
import { isMicroUseProduct, isMicroUseLowStock } from '../utils/microUseProducts.js';
import { recordLegacyChange } from '../stock/events.js';
import { resolveHouseholdId } from '../household/resolve.js';
import { fitScopedContent } from './holoScopedContext.js';

export interface RecipeIngredient {
  name: string;
  quantity: number;
  unit: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  category: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  expiration_date: string | null;
  is_open: boolean;
}

export interface DeductionMatch {
  ingredient: RecipeIngredient;
  inventoryItem: InventoryItem;
  quantityDeducted: number;
  unitConverted: boolean;
  conversionFactor?: number;
  shortage?: number; // Amount needed but not available
  leftoverCreated?: boolean;
  leftoverQuantity?: number;
}

export interface DeductionResult {
  success: boolean;
  userTier: UserTier;
  modelUsed?: string;
  fallbackUsed?: boolean;
  matchedIngredients: DeductionMatch[];
  shortagesDetected: Array<{
    ingredient: RecipeIngredient;
    available: number;
    needed: number;
    shortage: number;
  }>;
  leftoversCreated: Array<{
    itemId: string;
    name: string;
    quantity: number;
    unit: string;
    expirationDate: string | null;
  }>;
  expirationUpdated: Array<{
    itemId: string;
    newExpirationDate: string | null;
    reason: string;
  }>;
  errors: string[];
  processingTimeMs: number;
  shoppingListItemsAdded?: number;
}

export interface DeductionDebugInfo {
  userTier: UserTier;
  modelUsed?: string;
  fallbackUsed?: boolean;
  matchedIngredients: DeductionMatch[];
  deductedAmounts: Array<{
    itemId: string;
    name: string;
    quantityBefore: number;
    quantityAfter: number;
    unit: string;
  }>;
  shortagesDetected: Array<{
    ingredient: RecipeIngredient;
    available: number;
    needed: number;
    shortage: number;
  }>;
  leftoversCreated: Array<{
    itemId: string;
    name: string;
    quantity: number;
    unit: string;
  }>;
  expirationUpdated: Array<{
    itemId: string;
    newExpirationDate: string | null;
    reason: string;
  }>;
  errors: string[];
  processingTimeMs: number;
}

/**
 * Unit conversion factors (density-aware conversions for Premium)
 */
const UNIT_CONVERSIONS: Record<string, Record<string, number>> = {
  // Volume to Weight (approximate, density-dependent)
  'tbsp': {
    'ml': 15,
    'g': 15, // Approximate for most liquids
  },
  'cup': {
    'ml': 240,
    'g': 240, // Approximate
  },
  'ml': {
    'l': 0.001,
  },
  'l': {
    'ml': 1000,
  },
  // Weight conversions
  'g': {
    'kg': 0.001,
  },
  'kg': {
    'g': 1000,
  },
  // Count conversions
  'piece': {
    'pieces': 1,
  },
  'pieces': {
    'piece': 1,
  },
};

/**
 * Ingredient-specific density conversions (Premium only)
 * Structure: ingredient name -> source unit -> target unit -> conversion factor
 */
const INGREDIENT_DENSITIES: Record<string, Record<string, Record<string, number>>> = {
  'olive oil': { 'tbsp': { 'ml': 15, 'g': 14 } },
  'butter': { 'tbsp': { 'g': 14 } },
  'flour': { 'cup': { 'g': 120 } },
  'sugar': { 'cup': { 'g': 200 } },
  'rice': { 'cup': { 'g': 180 } },
  'spinach': { 'cup': { 'g': 30 } },
  'onion': { 'medium': { 'g': 110 } },
  'lemon': { 'whole': { 'pieces': 1 } },
};

/**
 * Convert units (basic for Free, advanced for Premium)
 */
function convertUnit(
  quantity: number,
  fromUnit: string,
  toUnit: string,
  ingredientName?: string,
  isPremium: boolean = false
): { converted: number; factor: number } | null {
  const fromLower = fromUnit.toLowerCase();
  const toLower = toUnit.toLowerCase();

  // Exact match
  if (fromLower === toLower) {
    return { converted: quantity, factor: 1 };
  }

  // Premium: Use ingredient-specific densities
  if (isPremium && ingredientName) {
    const ingLower = ingredientName.toLowerCase();
    const density = INGREDIENT_DENSITIES[ingLower];
    if (density) {
      const unitConversions = density[fromLower];
      if (unitConversions && typeof unitConversions === 'object') {
        const factor = unitConversions[toLower];
        if (typeof factor === 'number') {
          return { converted: quantity * factor, factor };
        }
      }
    }
  }

  // Standard conversions
  const conversions = UNIT_CONVERSIONS[fromLower];
  if (conversions && conversions[toLower]) {
    const factor = conversions[toLower];
    return { converted: quantity * factor, factor };
  }

  // Reverse lookup
  const reverseConversions = UNIT_CONVERSIONS[toLower];
  if (reverseConversions && reverseConversions[fromLower]) {
    const factor = 1 / reverseConversions[fromLower];
    return { converted: quantity * factor, factor };
  }

  return null;
}

/**
 * Simple name matching (Free tier)
 */
function simpleNameMatch(ingredientName: string, inventoryName: string): boolean {
  const ingLower = ingredientName.toLowerCase().trim();
  const invLower = inventoryName.toLowerCase().trim();

  // Exact match
  if (ingLower === invLower) return true;

  // Contains match
  if (invLower.includes(ingLower) || ingLower.includes(invLower)) return true;

  // Word-based match (e.g., "chicken breast" matches "chicken")
  const ingWords = ingLower.split(/\s+/);
  const invWords = invLower.split(/\s+/);
  
  return ingWords.some(word => invWords.includes(word)) ||
         invWords.some(word => ingWords.includes(word));
}

/**
 * The same product by name alone: equal once case, spacing and a plural
 * "s"/"es" are set aside. Stricter than `simpleNameMatch`, which also pairs
 * "chicken stock" with "chicken breast" — that is what the model is for.
 */
export function sameProductName(ingredientName: string, inventoryName: string): boolean {
  const norm = (s: string) => s.toLowerCase().trim().replace(/\s+/g, ' ').replace(/(es|s)$/, '');
  return norm(ingredientName) === norm(inventoryName);
}

const SEMANTIC_MATCH_SYSTEM_PROMPT = 'You are a precise culinary matching assistant. Return only valid JSON.';
const SEMANTIC_MATCH_MAX_OUTPUT = 600;

/**
 * Premium matching for a whole recipe: names that are the same product are
 * matched here, and the ingredients left over go to the model in one call
 * (fridge listed soonest-expiring first, both lists trimmed to the input
 * budget). Returns ingredient index → inventory item; an ingredient missing
 * from the map falls back to `simpleNameMatch`.
 */
export async function matchIngredientsForPremium(
  ingredients: RecipeIngredient[],
  inventoryItems: InventoryItem[]
): Promise<Map<number, InventoryItem>> {
  const matches = new Map<number, InventoryItem>();
  const leftovers: number[] = [];
  ingredients.forEach((ingredient, i) => {
    const item = inventoryItems.find((candidate) => sameProductName(ingredient.name, candidate.name));
    if (item) matches.set(i, item);
    else leftovers.push(i);
  });
  if (leftovers.length === 0 || inventoryItems.length === 0) return matches;

  const sent = [...leftovers];
  const fridge = [...inventoryItems].sort((a, b) => {
    if (a.expiration_date === b.expiration_date) return 0;
    if (!a.expiration_date) return 1;
    if (!b.expiration_date) return -1;
    return a.expiration_date < b.expiration_date ? -1 : 1;
  });

  const render = () => `Match each recipe ingredient to the inventory item that is the same food, or null.

Recipe ingredients:
${sent.map((index, n) => `${n + 1}. ${ingredients[index].name} (${ingredients[index].quantity} ${ingredients[index].unit})`).join('\n')}

Inventory items (soonest to expire first):
${fridge.map((item, n) => `${n + 1}. ${item.name} (${item.quantity} ${item.unit})`).join('\n')}

Return ONLY a JSON object:
{"matches": [{"ingredient": <ingredient number>, "item": <inventory item number or null>}]}

Consider:
- Semantic similarity (e.g., "chicken breast" matches "frozen chicken breast"; "chicken stock" does not)
- Unit compatibility
- Prefer items expiring soon`;

  const prompt = fitScopedContent(SEMANTIC_MATCH_SYSTEM_PROMPT, render, [
    () => fridge.length > 1 && fridge.pop() !== undefined,
    () => sent.length > 1 && sent.pop() !== undefined,
  ]);

  try {
    const response = await executeWithFallback(
      'chat',
      async (provider) => {
        if (provider === 'openai' && openai) {
          const completion = await openai.chat.completions.create({
            model: 'gpt-4o-mini', // Fallback to mini for cost
            messages: [
              { role: 'system', content: SEMANTIC_MATCH_SYSTEM_PROMPT },
              { role: 'user', content: prompt },
            ],
            temperature: 0.3,
            max_tokens: SEMANTIC_MATCH_MAX_OUTPUT,
            response_format: { type: 'json_object' },
          });
          return completion.choices[0]?.message?.content || '{}';
        } else if (provider === 'gemini') {
          return await callGemini(prompt, { temperature: 0.3, maxTokens: SEMANTIC_MATCH_MAX_OUTPUT, jsonMode: true });
        } else if (provider === 'groq' && groq) {
          const completion = await groq.chat.completions.create({
            model: 'llama-3.1-70b',
            messages: [
              { role: 'system', content: SEMANTIC_MATCH_SYSTEM_PROMPT },
              { role: 'user', content: prompt },
            ],
            temperature: 0.3,
            max_tokens: SEMANTIC_MATCH_MAX_OUTPUT,
            response_format: { type: 'json_object' },
          });
          return completion.choices[0]?.message?.content || '{}';
        }
        throw new Error(`Unsupported provider: ${provider}`);
      }
    );

    const parsed = JSON.parse(response);
    for (const match of Array.isArray(parsed?.matches) ? parsed.matches : []) {
      const ingredient = Number(match?.ingredient);
      const item = Number(match?.item);
      if (!Number.isInteger(ingredient) || ingredient < 1 || ingredient > sent.length) continue;
      if (!Number.isInteger(item) || item < 1 || item > fridge.length) continue;
      matches.set(sent[ingredient - 1], fridge[item - 1]);
    }
  } catch (error) {
    console.error('[Deduction] Semantic matching failed:', error);
  }
  return matches;
}

/**
 * Calculate new expiration date after partial use (Premium only)
 */
function calculateNewExpiration(
  item: InventoryItem,
  quantityUsed: number,
  totalQuantity: number,
  isPremium: boolean
): string | null {
  if (!isPremium || !item.expiration_date) {
    return item.expiration_date; // No change for Free/Guest
  }

  const originalExpiration = new Date(item.expiration_date);
  const now = new Date();
  const daysUntilExpiry = Math.ceil((originalExpiration.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

  if (daysUntilExpiry <= 0) {
    return item.expiration_date; // Already expired
  }

  // If item is opened or partially used, reduce expiration by 30-50%
  const usageRatio = quantityUsed / totalQuantity;
  let reductionFactor = 1.0;

  if (item.is_open || usageRatio > 0) {
    reductionFactor = 0.6; // Reduce by 40% for opened/partially used items
  }

  const newDaysUntilExpiry = Math.max(1, Math.floor(daysUntilExpiry * reductionFactor));
  const newExpiration = new Date(now);
  newExpiration.setDate(newExpiration.getDate() + newDaysUntilExpiry);

  return newExpiration.toISOString().split('T')[0];
}

/**
 * Main deduction function
 */
export async function deductIngredients(
  userId: string | undefined,
  recipeIngredients: RecipeIngredient[],
  options?: {
    createLeftovers?: boolean;
    updateExpiration?: boolean;
    addToShoppingList?: boolean;
  }
): Promise<DeductionResult> {
  const startTime = Date.now();
  const userTier = await getUserTier(userId);
  const result: DeductionResult = {
    success: false,
    userTier,
    matchedIngredients: [],
    shortagesDetected: [],
    leftoversCreated: [],
    expirationUpdated: [],
    errors: [],
    processingTimeMs: 0,
  };

  // Guest tier: No auto-deduction
  if (userTier === 'guest') {
    result.errors.push('Auto-deduction is disabled for guest users. Please use manual deduction.');
    result.processingTimeMs = Date.now() - startTime;
    return result;
  }

  // Read once per request, not once per ingredient, and only for the plan that
  // could reach a model anyway. Without consent the loop below takes the same
  // `simpleNameMatch` path Free takes: the deduction still happens, it is just
  // matched by name instead of by a model that would have been shown the whole
  // inventory alongside the recipe's ingredients.
  const aiConsented = userTier === 'premium' ? await hasAiConsent(userId) : false;

  try {
    // Fetch user's inventory
    const { data: inventoryItems, error: invError } = await supabase
      .from('inventory_items')
      .select('*')
      .eq('user_id', userId!);

    if (invError) throw invError;

    const inventory: InventoryItem[] = inventoryItems || [];

    // S6a: this path still writes quantity directly (deprecated, kept for the
    // released clients). Each write below also appends the matching
    // stock_events row so the history is complete; best-effort, never blocks.
    const householdId = await resolveHouseholdId(userId!, supabase);
    const recordConsume = (item: InventoryItem, consumed: number) =>
      recordLegacyChange({
        actorId: userId!,
        householdId,
        inventoryItemId: item.id,
        itemName: item.name,
        delta: -consumed,
        unit: item.unit,
        kind: 'consume',
        sourceKind: 'recipe_cook',
        sourceId: null,
      });

    // Determine AI model based on tier
    let modelUsed: string | undefined;
    let fallbackUsed = false;

    if (userTier === 'premium') {
      // Premium: the shared client (answered by the primary). Left unset without
      // consent, since nothing is called — naming a model the run never reached
      // is how a deterministic result comes to look AI-processed in the logs.
      modelUsed = aiConsented ? 'gpt-4o-mini' : undefined;
    } else if (userTier === 'free') {
      // Free: GPT-4o-mini or Gemini Flash, fallback to Groq
      modelUsed = 'gpt-4o-mini';
    }

    // Process each ingredient
    const processedItemIds = new Set<string>();
    const premiumMatches = userTier === 'premium' && aiConsented
      ? await matchIngredientsForPremium(recipeIngredients, inventory)
      : new Map<number, InventoryItem>();

    for (const [index, ingredient] of recipeIngredients.entries()) {
      try {
        // Find matching inventory item
        let matchedItem: InventoryItem | null = premiumMatches.get(index) ?? null;

        // Fallback to simple matching if semantic failed or Free tier
        if (!matchedItem) {
          matchedItem = inventory.find(
            (item) =>
              !processedItemIds.has(item.id) &&
              simpleNameMatch(ingredient.name, item.name)
          ) || null;
        }

        if (!matchedItem) {
          // No match found - add to shortages
          result.shortagesDetected.push({
            ingredient,
            available: 0,
            needed: ingredient.quantity,
            shortage: ingredient.quantity,
          });
          continue;
        }

        processedItemIds.add(matchedItem.id);

        // Convert units if needed
        let quantityToDeduct = ingredient.quantity;
        let unitConverted = false;
        let conversionFactor = 1;

        if (matchedItem.unit.toLowerCase() !== ingredient.unit.toLowerCase()) {
          const conversion = convertUnit(
            ingredient.quantity,
            ingredient.unit,
            matchedItem.unit,
            ingredient.name,
            userTier === 'premium'
          );

          if (conversion) {
            quantityToDeduct = conversion.converted;
            unitConverted = true;
            conversionFactor = conversion.factor;
          } else {
            // Units incompatible - use 1 unit as fallback
            quantityToDeduct = 1;
            result.errors.push(
              `Unit conversion failed for ${ingredient.name}: ${ingredient.unit} to ${matchedItem.unit}. Used 1 unit.`
            );
          }
        }

        // Check if enough quantity available
        const availableQuantity = matchedItem.quantity;
        const shortage = quantityToDeduct > availableQuantity ? quantityToDeduct - availableQuantity : 0;
        const actualDeducted = Math.min(quantityToDeduct, availableQuantity);

        // Record match
        const match: DeductionMatch = {
          ingredient,
          inventoryItem: matchedItem,
          quantityDeducted: actualDeducted,
          unitConverted,
          conversionFactor: unitConverted ? conversionFactor : undefined,
        };

        if (shortage > 0) {
          match.shortage = shortage;
          result.shortagesDetected.push({
            ingredient,
            available: availableQuantity,
            needed: quantityToDeduct,
            shortage,
          });
        }

        result.matchedIngredients.push(match);

        // Update inventory item
        const remainingQuantity = availableQuantity - actualDeducted;
        const microUse = isMicroUseProduct(matchedItem.name);

        if (microUse) {
          // Micro-use products: stay in place, only reduce quantity
          const updateData: any = {
            quantity: Math.max(remainingQuantity, 0),
            updated_at: new Date().toISOString(),
          };
          await supabase.from('inventory_items').update(updateData).eq('id', matchedItem.id);
          await recordConsume(matchedItem, Math.min(actualDeducted, availableQuantity));
        } else if (remainingQuantity <= 0) {
          // Move fully consumed item to "just_used" shelf (preserve quantity for display)
          await supabase.from('inventory_items').update({
            quantity: actualDeducted,
            category: 'just_used',
            location: 'fridge',
            updated_at: new Date().toISOString(),
          }).eq('id', matchedItem.id);
          await recordConsume(matchedItem, availableQuantity);
        } else {
          // Update quantity
          const updateData: any = { quantity: remainingQuantity };

          // Premium: Update expiration if enabled
          if (userTier === 'premium' && options?.updateExpiration) {
            const newExpiration = calculateNewExpiration(
              matchedItem,
              actualDeducted,
              availableQuantity,
              true
            );
            if (newExpiration !== matchedItem.expiration_date) {
              updateData.expiration_date = newExpiration;
              result.expirationUpdated.push({
                itemId: matchedItem.id,
                newExpirationDate: newExpiration,
                reason: 'Partial use reduces expiration time',
              });
            }
          }

          // Premium: Create leftover if partial package used
          if (
            userTier === 'premium' &&
            options?.createLeftovers &&
            actualDeducted < availableQuantity &&
            actualDeducted > 0
          ) {
            // Mark as opened if not already
            if (!matchedItem.is_open) {
              updateData.is_open = true;
            }

            // Create leftover entry (could be a separate item or flag)
            result.leftoversCreated.push({
              itemId: matchedItem.id,
              name: matchedItem.name,
              quantity: remainingQuantity,
              unit: matchedItem.unit,
              expirationDate: updateData.expiration_date || matchedItem.expiration_date,
            });

            match.leftoverCreated = true;
            match.leftoverQuantity = remainingQuantity;
          }

          await supabase.from('inventory_items').update(updateData).eq('id', matchedItem.id);
          await recordConsume(matchedItem, actualDeducted);
        }
      } catch (error: any) {
        result.errors.push(`Error processing ${ingredient.name}: ${error.message}`);
      }
    }

    // Premium: Add shortages to shopping list if enabled
    // Micro-use products are excluded — they only go to shopping list via low-stock threshold
    if (userTier === 'premium' && options?.addToShoppingList && result.shortagesDetected.length > 0) {
      try {
        const nonMicroShortages = result.shortagesDetected.filter(
          s => !isMicroUseProduct(s.ingredient.name)
        );

        if (nonMicroShortages.length > 0) {
          // Get or create default shopping list
          const { data: shoppingLists } = await supabase
            .from('shopping_lists')
            .select('id')
            .eq('user_id', userId!)
            .limit(1);

          let listId: string;
          if (shoppingLists && shoppingLists.length > 0) {
            listId = shoppingLists[0].id;
          } else {
            const { data: newList } = await supabase
              .from('shopping_lists')
              .insert({ user_id: userId!, name: 'Shopping List' })
              .select()
              .single();
            if (newList) listId = newList.id;
            else throw new Error('Failed to create shopping list');
          }

          // Add shortage items (non-micro-use only)
          for (const shortage of nonMicroShortages) {
            await supabase.from('shopping_list_items').insert({
              shopping_list_id: listId,
              name: shortage.ingredient.name,
              quantity: shortage.shortage,
              unit: shortage.ingredient.unit,
              aisle_category: 'other',
              is_checked: false,
            });
          }

          result.shoppingListItemsAdded = nonMicroShortages.length;
        }
      } catch (error: any) {
        result.errors.push(`Failed to add items to shopping list: ${error.message}`);
      }
    }

    // Check micro-use products for low-stock and add to shopping list with simple purchase units
    if (options?.addToShoppingList) {
      try {
        const microUseMatches = result.matchedIngredients.filter(
          m => isMicroUseProduct(m.inventoryItem.name)
        );

        for (const match of microUseMatches) {
          const { data: current } = await supabase
            .from('inventory_items')
            .select('quantity, unit, name')
            .eq('id', match.inventoryItem.id)
            .single();

          if (current && isMicroUseLowStock(current.name, current.quantity, current.unit)) {
            const { data: shoppingLists } = await supabase
              .from('shopping_lists')
              .select('id')
              .eq('user_id', userId!)
              .limit(1);

            if (shoppingLists && shoppingLists.length > 0) {
              const listId = shoppingLists[0].id;

              // Check if already on the shopping list
              const { data: existing } = await supabase
                .from('shopping_list_items')
                .select('id')
                .eq('shopping_list_id', listId)
                .ilike('name', current.name)
                .eq('is_checked', false)
                .limit(1);

              if (!existing || existing.length === 0) {
                await supabase.from('shopping_list_items').insert({
                  shopping_list_id: listId,
                  name: current.name,
                  quantity: 1,
                  unit: 'pieces',
                  aisle_category: 'spices_seasonings',
                  is_checked: false,
                });
                result.shoppingListItemsAdded = (result.shoppingListItemsAdded || 0) + 1;
              }
            }
          }
        }
      } catch (error: any) {
        console.error('[Deduction] Micro-use low-stock check failed:', error.message);
      }
    }

    result.success = result.errors.length === 0;
    result.modelUsed = modelUsed;
    result.fallbackUsed = fallbackUsed;
  } catch (error: any) {
    result.errors.push(`Deduction failed: ${error.message}`);
  }

  result.processingTimeMs = Date.now() - startTime;
  return result;
}

/**
 * Get debug information for auto-deduction
 */
export async function getDeductionDebugInfo(
  userId: string | undefined,
  lastDeductionResult?: DeductionResult
): Promise<DeductionDebugInfo> {
  const userTier = await getUserTier(userId);

  if (!lastDeductionResult) {
    return {
      userTier,
      matchedIngredients: [],
      deductedAmounts: [],
      shortagesDetected: [],
      leftoversCreated: [],
      expirationUpdated: [],
      errors: [],
      processingTimeMs: 0,
    };
  }

  // Fetch current inventory to get before/after quantities
  const deductedAmounts: Array<{
    itemId: string;
    name: string;
    quantityBefore: number;
    quantityAfter: number;
    unit: string;
  }> = [];

  for (const match of lastDeductionResult.matchedIngredients) {
    const { data: currentItem } = await supabase
      .from('inventory_items')
      .select('quantity')
      .eq('id', match.inventoryItem.id)
      .single();

    deductedAmounts.push({
      itemId: match.inventoryItem.id,
      name: match.inventoryItem.name,
      quantityBefore: match.inventoryItem.quantity,
      quantityAfter: currentItem?.quantity || 0,
      unit: match.inventoryItem.unit,
    });
  }

  return {
    userTier: lastDeductionResult.userTier,
    modelUsed: lastDeductionResult.modelUsed,
    fallbackUsed: lastDeductionResult.fallbackUsed,
    matchedIngredients: lastDeductionResult.matchedIngredients,
    deductedAmounts,
    shortagesDetected: lastDeductionResult.shortagesDetected,
    leftoversCreated: lastDeductionResult.leftoversCreated,
    expirationUpdated: lastDeductionResult.expirationUpdated,
    errors: lastDeductionResult.errors,
    processingTimeMs: lastDeductionResult.processingTimeMs,
  };
}

