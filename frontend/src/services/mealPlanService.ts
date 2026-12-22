/**
 * Meal Plan API Service
 * Frontend service for meal plan operations
 */

import { supabase } from './supabase';
import { getApiBaseUrl } from './api';
import { fetchWithTimeout } from '@/utils/asyncSafety';
import type { MealPlan, MealPlanPreferences, ShoppingListItem } from '@/store/useMealPlanStore';

const API_URL = getApiBaseUrl();

/** AI generation is slow but must still be bounded. */
const GENERATE_TIMEOUT_MS = 90000;

/**
 * Get auth token from Supabase
 */
async function getAuthToken(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token || null;
}

/**
 * Generate meal plan
 */
export async function generateMealPlan(preferences: MealPlanPreferences): Promise<MealPlan> {
  const token = await getAuthToken();
  if (!token) throw new Error('Authentication required');
  
  const response = await fetchWithTimeout(`${API_URL}/api/meal-plans/generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify(preferences),
  }, GENERATE_TIMEOUT_MS);
  
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(data.message || 'Failed to generate meal plan');
  }
  
  return data.data;
}

/**
 * Get all user meal plans
 */
export async function getUserMealPlans(): Promise<MealPlan[]> {
  const token = await getAuthToken();
  if (!token) throw new Error('Authentication required');
  
  const response = await fetchWithTimeout(`${API_URL}/api/meal-plans`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });
  
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch meal plans');
  }
  
  return data.data;
}

/**
 * Get meal plan by ID
 */
export async function getMealPlan(planId: string): Promise<MealPlan> {
  const token = await getAuthToken();
  if (!token) throw new Error('Authentication required');
  
  const response = await fetchWithTimeout(`${API_URL}/api/meal-plans/${planId}`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });
  
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(data.message || 'Failed to fetch meal plan');
  }
  
  return data.data;
}

/**
 * Update meal plan
 */
export async function updateMealPlan(
  planId: string,
  updates: Partial<Pick<MealPlan, 'meals' | 'totalBudget'>>
): Promise<MealPlan> {
  const token = await getAuthToken();
  if (!token) throw new Error('Authentication required');
  
  const response = await fetchWithTimeout(`${API_URL}/api/meal-plans/${planId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify(updates),
  });
  
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(data.message || 'Failed to update meal plan');
  }
  
  return data.data;
}

/**
 * Generate shopping list from meal plan
 */
export async function generateShoppingListFromMealPlan(planId: string): Promise<ShoppingListItem[]> {
  const token = await getAuthToken();
  if (!token) throw new Error('Authentication required');
  
  const response = await fetchWithTimeout(`${API_URL}/api/meal-plans/${planId}/shopping-list`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  }, GENERATE_TIMEOUT_MS);
  
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(data.message || 'Failed to generate shopping list');
  }
  
  return data.data;
}

/**
 * Delete meal plan
 */
export async function deleteMealPlan(planId: string): Promise<void> {
  const token = await getAuthToken();
  if (!token) throw new Error('Authentication required');
  
  const response = await fetchWithTimeout(`${API_URL}/api/meal-plans/${planId}`, {
    method: 'DELETE',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });
  
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(data.message || 'Failed to delete meal plan');
  }
}

export const mealPlanService = {
  generateMealPlan,
  getUserMealPlans,
  getMealPlan,
  updateMealPlan,
  generateShoppingListFromMealPlan,
  deleteMealPlan,
};

