/**
 * Inventory Deduction Service
 * Frontend service for auto-deduction of ingredients
 */

import i18n from '@/i18n';
import { fetchWithTimeout } from '@/utils/asyncSafety';
import { supabase } from './supabase';
import { getApiBaseUrl } from './api';

const API_URL = getApiBaseUrl();

export interface RecipeIngredient {
  name: string;
  quantity: number;
  unit: string;
}

export interface DeductionOptions {
  createLeftovers?: boolean;
  updateExpiration?: boolean;
  addToShoppingList?: boolean;
}

export interface DeductionResult {
  success: boolean;
  userTier: 'free' | 'premium';
  modelUsed?: string;
  fallbackUsed?: boolean;
  matchedIngredients: Array<{
    ingredient: RecipeIngredient;
    inventoryItem: {
      id: string;
      name: string;
      quantity: number;
      unit: string;
    };
    quantityDeducted: number;
    unitConverted: boolean;
    conversionFactor?: number;
    shortage?: number;
    leftoverCreated?: boolean;
    leftoverQuantity?: number;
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

/**
 * Get auth token from Supabase
 */
async function getAuthToken(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token || null;
}

/**
 * Deduct ingredients from inventory
 */
export async function deductIngredients(
  ingredients: RecipeIngredient[],
  options?: DeductionOptions
): Promise<DeductionResult> {
  const token = await getAuthToken();
  
  if (!token) {
    throw new Error(i18n.t('recipeDetailScreen.alerts.deductionFailedMessage'));
  }

  const response = await fetchWithTimeout(`${API_URL}/api/inventory/deduct`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify({
      ingredients,
      options: {
        createLeftovers: options?.createLeftovers ?? true,
        updateExpiration: options?.updateExpiration ?? true,
        addToShoppingList: options?.addToShoppingList ?? true,
      },
    }),
  }, 30000);

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Failed to deduct ingredients');
  }

  return data.data;
}

/**
 * Get deduction debug information
 */
export async function getDeductionDebugInfo(): Promise<any> {
  const token = await getAuthToken();
  if (!token) {
    throw new Error('Authentication required');
  }

  const response = await fetchWithTimeout(`${API_URL}/api/inventory/debug/auto-deduction`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Failed to get deduction debug info');
  }

  return data.data;
}

export const inventoryDeductionService = {
  deductIngredients,
  getDeductionDebugInfo,
};

