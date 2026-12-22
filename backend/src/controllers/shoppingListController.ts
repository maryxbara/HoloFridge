/**
 * Shopping List Controller
 * Handles shopping list operations with AI processing
 */

import { Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase } from '../config/supabase.js';
import { normalizeShoppingItems, mergeShoppingItems, generateAISuggestions, type ShoppingListItemInput, type ProcessedShoppingItem, type AISuggestionMode } from '../services/shoppingListService.js';
import { getUserTier } from '../utils/userTier.js';
import { capitalizeProductName } from '../utils/capitalizeProductName.js';
import { cleanIngredientName } from '../utils/cleanIngredientName.js';
import { estimateShoppingList } from '../services/priceResolverService.js';
import { persistChatTurn } from '../services/holoChatHistoryService.js';
import {
  deleteFamilyShoppingItems,
  restoreFamilyShoppingItems,
} from '../services/familyShoppingService.js';

export const shoppingListController = {
  /**
   * POST /api/shopping-list/process
   * Process shopping list items with AI based on user tier
   */
  processItems: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);
      const { items, listId } = req.body;

      if (!items || !Array.isArray(items)) {
        return res.status(400).json({
          success: false,
          message: 'Items array is required',
        });
      }

      // Get existing items from the list if listId provided
      let existingItems: ProcessedShoppingItem[] = [];
      if (listId && userId) {
        const { data } = await supabase
          .from('shopping_list_items')
          .select('name, quantity, unit, aisle_category as category, source')
          .eq('shopping_list_id', listId);
        
        existingItems = (data || []).map((item: any) => ({
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          category: item.category,
          source: item.source || 'manual',
        }));
      }

      // Process items with AI
      const inputItems: ShoppingListItemInput[] = items.map((item: any) => ({
        name: item.name || '',
        quantity: item.quantity,
        unit: item.unit,
        category: item.category || item.aisle_category,
        source: item.source || 'manual',
        metadata: item.metadata,
      }));

      const result = await normalizeShoppingItems(inputItems, userTier, userId, existingItems);

      // Merge with existing items if needed
      const mergedItems = listId && existingItems.length > 0
        ? mergeShoppingItems(result.items, existingItems)
        : result.items;

      res.json({
        success: true,
        data: {
          ...result,
          items: mergedItems,
        },
      });
    } catch (error: any) {
      console.error('[Shopping List Controller] Error processing items:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to process shopping list items',
      });
    }
  },

  /**
   * POST /api/shopping-list/add-from-recipe
   * Add recipe ingredients to shopping list with AI processing
   */
  addFromRecipe: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);
      const { recipeId, listId, ingredients } = req.body;

      if (!ingredients || !Array.isArray(ingredients)) {
        return res.status(400).json({
          success: false,
          message: 'Ingredients array is required',
        });
      }

      // Convert recipe ingredients to shopping list items with clean short names
      const inputItems: ShoppingListItemInput[] = ingredients.map((ing: any) => ({
        name: cleanIngredientName(ing.name || ''),
        quantity: ing.quantity || 1,
        unit: ing.unit || 'pieces',
        source: 'recipe',
        metadata: {
          recipeId,
          available: ing.available || false,
        },
      }));

      // Get existing items
      let existingItems: ProcessedShoppingItem[] = [];
      if (listId && userId) {
        const { data } = await supabase
          .from('shopping_list_items')
          .select('name, quantity, unit, aisle_category as category, source')
          .eq('shopping_list_id', listId);
        
        existingItems = (data || []).map((item: any) => ({
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          category: item.category,
          source: item.source || 'manual',
        }));
      }

      // Process with AI
      const result = await normalizeShoppingItems(inputItems, userTier, userId, existingItems);

      // Merge with existing
      const mergedItems = mergeShoppingItems(result.items, existingItems);

      // Charged after the work succeeded, so a failed normalise does not spend
      // a day's allowance (the route asks for `incrementAfter`).
      await req.recordUsage?.();

      res.json({
        success: true,
        data: {
          ...result,
          items: mergedItems,
        },
      });
    } catch (error: any) {
      console.error('[Shopping List Controller] Error adding from recipe:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to add recipe ingredients to shopping list',
      });
    }
  },

  /**
   * POST /api/shopping-list/add-from-scan
   * Add items from scan (photo/barcode/receipt) with AI processing
   */
  addFromScan: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const userTier = await getUserTier(userId);
      const { items, listId, scanType } = req.body;

      if (!items || !Array.isArray(items)) {
        return res.status(400).json({
          success: false,
          message: 'Items array is required',
        });
      }

      const sourceMap: Record<string, 'scan_photo' | 'barcode' | 'receipt'> = {
        photo: 'scan_photo',
        barcode: 'barcode',
        receipt: 'receipt',
      };

      const source = sourceMap[scanType] || 'scan_photo';

      // Convert scan items to shopping list items
      const inputItems: ShoppingListItemInput[] = items.map((item: any) => ({
        name: item.name || item.product_name || '',
        quantity: item.quantity || 1,
        unit: item.unit || 'pieces',
        source,
        metadata: {
          scanType,
          ...item.metadata,
        },
      }));

      // Get existing items
      let existingItems: ProcessedShoppingItem[] = [];
      if (listId && userId) {
        const { data } = await supabase
          .from('shopping_list_items')
          .select('name, quantity, unit, aisle_category as category, source')
          .eq('shopping_list_id', listId);
        
        existingItems = (data || []).map((item: any) => ({
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          category: item.category,
          source: item.source || 'manual',
        }));
      }

      // Process with AI
      const result = await normalizeShoppingItems(inputItems, userTier, userId, existingItems);

      // Merge with existing
      const mergedItems = mergeShoppingItems(result.items, existingItems);

      res.json({
        success: true,
        data: {
          ...result,
          items: mergedItems,
        },
      });
    } catch (error: any) {
      console.error('[Shopping List Controller] Error adding from scan:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to add scanned items to shopping list',
      });
    }
  },

  /**
   * POST /api/shopping-list/ai-suggestions
   * Generate AI-powered shopping list suggestions based on mode
   *
   * Reached by tapping a goal card in the shopping chat panel, so the exchange
   * is stored in that panel's history alongside its typed questions — a chat
   * made only of goal taps would otherwise vanish when the panel closes.
   */
  aiSuggestions: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const { mode, currentItems, budget, currency, language } = req.body;
      // Where this exchange belongs in the history. `goalTitle` is the label the
      // panel showed as the user's message; it is localized on the client, and
      // storing anything else would put an English row in a Ukrainian chat.
      const conversationId =
        typeof req.body?.conversationId === 'string' ? req.body.conversationId.trim() || null : null;
      const listId =
        typeof req.body?.listId === 'string' ? req.body.listId.trim().slice(0, 64) || null : null;
      const goalTitle =
        typeof req.body?.goalTitle === 'string' ? req.body.goalTitle.trim().slice(0, 200) : '';

      const validModes: AISuggestionMode[] = ['cheaper', 'balanced', 'premium', 'weekly', 'essentials'];
      if (!mode || !validModes.includes(mode)) {
        return res.status(400).json({
          success: false,
          message: `Invalid mode. Must be one of: ${validModes.join(', ')}`,
        });
      }

      if (!currentItems || !Array.isArray(currentItems)) {
        return res.status(400).json({
          success: false,
          message: 'currentItems array is required',
        });
      }

      const result = await generateAISuggestions(
        {
          mode,
          currentItems: currentItems.map((item: any) => ({
            name: String(item.name || ''),
            quantity: Number(item.quantity) || 1,
            unit: String(item.unit || 'pieces'),
            category: String(item.category || item.aisle_category || 'vegetables_fruits'),
          })),
          budget: budget || null,
          currency: currency || 'USD',
          language: language || 'en',
        },
        userId
      );

      await req.recordUsage?.();

      // Stored as the panel renders it: the summary as the message, the
      // proposal as the card. That way an opened conversation shows the same
      // "Apply to my list" card it did live instead of a bare paragraph.
      let storedConversationId: string | null = null;
      if (userId && goalTitle) {
        try {
          storedConversationId = await persistChatTurn({
            userId,
            userMessage: goalTitle,
            response: {
              message: [result.summary, result.estimatedSavings].filter(Boolean).join('\n'),
              shoppingProposal: { summary: result.summary, items: result.items },
            },
            conversationId,
            scope: 'shopping',
            scopeId: listId,
          });
        } catch (historyError: any) {
          // A lost transcript must never turn suggestions the user is about to
          // read into a failed request.
          console.warn(
            '[Shopping List Controller] Could not remember goal suggestion turn:',
            historyError?.message
          );
        }
      }

      // The conversation rides inside `data` rather than in a `meta` block: the
      // app's API client keeps only `data` and discards the rest of the
      // envelope, so the panel would never see it there.
      res.json({ success: true, data: { ...result, conversationId: storedConversationId } });
    } catch (error: any) {
      console.error('[Shopping List Controller] Error generating AI suggestions:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to generate AI suggestions',
      });
    }
  },

  /**
   * POST /api/shopping-list/estimate
   * Estimate total cost of shopping list items
   */
  estimateTotal: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      const { items, country, currency } = req.body;

      if (!items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Items array is required and must not be empty',
        });
      }

      if (!country || !currency) {
        return res.status(400).json({
          success: false,
          message: 'country and currency are required',
        });
      }

      const estimateItems = items.map((item: any) => ({
        name: String(item.name || ''),
        quantity: Number(item.quantity) || 1,
        unit: String(item.unit || 'pcs'),
      }));

      const result = await estimateShoppingList(estimateItems, country, currency, userId);

      await req.recordUsage?.();
      res.json({ success: true, data: result });
    } catch (error: any) {
      console.error('[Shopping List Controller] Error estimating total:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to estimate shopping list total',
      });
    }
  },

  /**
   * POST /api/shopping-list/family/delete
   * Remove family members' shopping list items, enforcing the same Family Plan
   * permission that governs deleting their products.
   */
  deleteFamilyItems: async (req: AuthRequest, res: Response) => {
    try {
      // This router is mounted with optional auth, but a shared delete is only
      // ever meaningful for an identified member.
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({
          success: false,
          message: 'Authentication required',
        });
      }

      const { ids } = req.body;
      if (!ids || !Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'ids array is required and must not be empty',
        });
      }

      const result = await deleteFamilyShoppingItems(userId, ids);

      res.json({ success: true, data: result });
    } catch (error: any) {
      console.error('[Shopping List Controller] Error deleting shared items:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to delete shared shopping list items',
      });
    }
  },

  /**
   * POST /api/shopping-list/family/restore
   * Put back the items a family member removed, using the notification that
   * told this user about the deletion.
   */
  restoreFamilyItems: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user?.id;
      if (!userId) {
        return res.status(401).json({
          success: false,
          message: 'Authentication required',
        });
      }

      const { notificationId } = req.body;
      if (!notificationId || typeof notificationId !== 'string') {
        return res.status(400).json({
          success: false,
          message: 'notificationId is required',
        });
      }

      const result = await restoreFamilyShoppingItems(userId, notificationId);

      res.json({ success: true, data: result });
    } catch (error: any) {
      console.error('[Shopping List Controller] Error restoring shared items:', error);
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to restore shopping list items',
      });
    }
  },
};

