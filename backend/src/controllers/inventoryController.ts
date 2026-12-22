/**
 * Inventory Controller
 * Handles inventory item operations
 */

import { Response } from 'express';
import { supabase } from '../config/supabase.js';
import { capitalizeProductName } from '../utils/capitalizeProductName.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { getUserTier } from '../utils/userTier.js';
import { hasAiConsent } from '../utils/aiConsent.js';
import { categorizeItem } from '../services/categorizationService.js';
import { deductIngredients, getDeductionDebugInfo, type RecipeIngredient } from '../services/inventoryDeductionService.js';
import { deleteFamilyInventoryItems, updateFamilyInventoryItem } from '../services/familyInventoryService.js';

export const inventoryController = {
  getItems: async (req: AuthRequest, res: Response) => {
    try {
      const limit = Math.min(Number(req.query.limit) || 200, 500);
      const offset = Number(req.query.offset) || 0;

      const { data, error, count } = await supabase
        .from('inventory_items')
        .select('*', { count: 'exact' })
        .eq('user_id', req.user!.id)
        .order('use_first_score', { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw error;

      res.json({
        success: true,
        data,
        pagination: { limit, offset, total: count ?? data?.length ?? 0 },
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to fetch items',
      });
    }
  },

  createItem: async (req: AuthRequest, res: Response) => {
    try {
      const userTier = await getUserTier(req.user?.id);
      const itemName = req.body.name || '';
      
      // If category/location not provided, use AI categorization
      let category = req.body.category;
      let location = req.body.location;
      
      if (!category || !location) {
        const categorizationResult = await categorizeItem(
          itemName,
          userTier,
          {
            source: 'manual',
            quantity: req.body.quantity,
            unit: req.body.unit,
            expirationDate: req.body.expiration_date,
            // Adding an item by hand is not an AI feature, so this endpoint has
            // no consent gate on it — but it does send the item's name to a
            // model to guess the category. Without consent the keyword rules
            // answer instead and the item is still filed.
            allowAi: await hasAiConsent(req.user?.id),
          }
        );
        
        category = category || categorizationResult.category;
        location = location || categorizationResult.location;
      }
      
      // Capitalize product name (first letter uppercase)
      const capitalizedName = itemName ? capitalizeProductName(itemName) : itemName;
      const finalLocation = location || 'pantry';

      // Atomic upsert via raw SQL to leverage the unique index on (user_id, lower(trim(name)), location)
      const addQty = req.body.quantity || 1;
      const itemUnit = req.body.unit || 'pieces';
      const itemCategory = category || 'other';
      const expirationDate = req.body.expiration_date || null;
      const isOpen = req.body.is_open || false;
      const barcode = req.body.barcode || null;
      const brand = req.body.brand || null;

      const { data: upsertResult, error: upsertError } = await supabase.rpc('upsert_inventory_item', {
        p_user_id: req.user!.id,
        p_name: capitalizedName.trim(),
        p_category: itemCategory,
        p_location: finalLocation,
        p_quantity: addQty,
        p_unit: itemUnit,
        p_expiration_date: expirationDate,
        p_is_open: isOpen,
        p_barcode: barcode,
        p_brand: brand,
      });

      if (upsertError) throw upsertError;

      res.json({
        success: true,
        data: upsertResult,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to create item',
      });
    }
  },

  updateItem: async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;

      // Capitalize product name if it's being updated
      const updateData = {
        ...req.body,
        ...(req.body.name && { name: capitalizeProductName(req.body.name) }),
      };

      const { data, error } = await supabase
        .from('inventory_items')
        .update(updateData)
        .eq('id', id)
        .eq('user_id', req.user!.id)
        .select()
        .single();

      if (error) throw error;

      res.json({
        success: true,
        data,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to update item',
      });
    }
  },

  deleteItem: async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;

      const { error } = await supabase
        .from('inventory_items')
        .delete()
        .eq('id', id)
        .eq('user_id', req.user!.id);

      if (error) throw error;

      res.json({
        success: true,
        message: 'Item deleted successfully',
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to delete item',
      });
    }
  },

  deleteBatch: async (req: AuthRequest, res: Response) => {
    try {
      const { ids } = req.body;

      if (!ids || !Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'ids array is required and must not be empty',
        });
      }

      // Validate all IDs are strings (UUIDs)
      const validIds = ids.filter((id: any) => typeof id === 'string' && id.length > 0);
      
      if (validIds.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'No valid IDs provided',
        });
      }

      // Delete items that belong to the authenticated user
      const { data, error } = await supabase
        .from('inventory_items')
        .delete()
        .in('id', validIds)
        .eq('user_id', req.user!.id)
        .select('id');

      if (error) throw error;

      const deletedIds = data?.map((item: any) => item.id) || [];

      res.json({
        success: true,
        data: {
          deletedIds,
          deletedCount: deletedIds.length,
          requestedCount: validIds.length,
        },
        message: `Successfully deleted ${deletedIds.length} item(s)`,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to delete items',
      });
    }
  },

  // Delete products from a shared family inventory. Enforces the Family Plan
  // "members can delete products" permission per item and notifies each owner
  // when someone else removed their product.
  deleteFamilyItems: async (req: AuthRequest, res: Response) => {
    try {
      const { ids, usedForRecipe } = req.body;

      if (!ids || !Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'ids array is required and must not be empty',
        });
      }

      const result = await deleteFamilyInventoryItems(req.user!.id, ids, {
        usedForRecipe: usedForRecipe === true,
      });

      res.json({
        success: true,
        data: result,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to delete shared items',
      });
    }
  },

  // Update a product in a shared family inventory (e.g. reduce quantity after
  // cooking). Enforces the same shared-deletion permission.
  updateFamilyItem: async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const updates = req.body?.updates ?? req.body ?? {};

      const result = await updateFamilyInventoryItem(req.user!.id, id, updates);

      if (!result.ok) {
        const status = result.reason === 'forbidden' ? 403 : 404;
        return res.status(status).json({
          success: false,
          message: result.reason === 'forbidden'
            ? 'You do not have permission to modify this shared product'
            : 'Shared product not found',
          code: result.reason === 'forbidden' ? 'FORBIDDEN' : 'NOT_FOUND',
        });
      }

      res.json({
        success: true,
        data: result.data,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to update shared item',
      });
    }
  },

  deductIngredients: async (req: AuthRequest, res: Response) => {
    try {
      const { ingredients, options } = req.body;

      if (!ingredients || !Array.isArray(ingredients)) {
        return res.status(400).json({
          success: false,
          message: 'Ingredients array is required',
        });
      }

      // Validate ingredients format
      const recipeIngredients: RecipeIngredient[] = ingredients.map((ing: any) => ({
        name: ing.name || String(ing),
        quantity: typeof ing === 'object' && ing.quantity ? ing.quantity : 1,
        unit: typeof ing === 'object' && ing.unit ? ing.unit : 'pieces',
      }));

      const result = await deductIngredients(req.user?.id, recipeIngredients, {
        createLeftovers: options?.createLeftovers ?? true,
        updateExpiration: options?.updateExpiration ?? true,
        addToShoppingList: options?.addToShoppingList ?? true,
      });

      res.json({
        success: result.success,
        data: result,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to deduct ingredients',
      });
    }
  },

  getDeductionDebug: async (req: AuthRequest, res: Response) => {
    try {
      const debugInfo = await getDeductionDebugInfo(req.user?.id);
      res.json({
        success: true,
        data: debugInfo,
      });
    } catch (error: any) {
      res.status(500).json({
        success: false,
        message: error.message || 'Failed to get deduction debug info',
      });
    }
  },
};

