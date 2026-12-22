/**
 * USDA FoodData Central Service
 * Lightweight search + details to fetch basic nutrition per 100g
 */

import axios from 'axios';
import { env } from '../config/env.js';

export interface Nutrition100g {
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
}

interface USDAFood {
  fdcId: number;
  description: string;
  dataType: string;
}

interface USDASearchResponse {
  foods?: USDAFood[];
}

interface USDANutrient {
  nutrientName: string;
  unitName: string;
  value: number;
}

interface USDAFoodDetails {
  foodNutrients?: USDANutrient[];
}

const USDA_BASE = 'https://api.nal.usda.gov/fdc/v1';

function mapNutrient(nutrient: USDANutrient, macros: Nutrition100g) {
  const name = nutrient.nutrientName.toLowerCase();
  const value = nutrient.value || 0;
  if (name.includes('energy') && nutrient.unitName === 'KCAL') {
    macros.calories = value;
  } else if (name === 'protein') {
    macros.protein = value;
  } else if (name === 'total lipid (fat)' || name === 'fatty acids, total saturated') {
    // Use total fat; if saturated only, still use as proxy
    macros.fat = value;
  } else if (name.includes('carbohydrate') || name === 'carbohydrate, by difference') {
    macros.carbs = value;
  }
}

export async function getNutritionByName(name: string): Promise<Nutrition100g | null> {
  if (!env.USDA_API_KEY) return null;
  try {
    // Search food
    const searchRes = await axios.get<USDASearchResponse>(`${USDA_BASE}/foods/search`, {
      params: {
        query: name,
        api_key: env.USDA_API_KEY,
        pageSize: 1,
        dataType: ['Foundation', 'SR Legacy', 'Survey (FNDDS)'],
      },
      timeout: 8000,
    });
    
    const hit = searchRes.data.foods?.[0];
    if (!hit?.fdcId) return null;
    
    // Fetch details
    const detailRes = await axios.get<USDAFoodDetails>(`${USDA_BASE}/food/${hit.fdcId}`, {
      params: { api_key: env.USDA_API_KEY },
      timeout: 8000,
    });
    
    const nutrients = detailRes.data.foodNutrients || [];
    const macros: Nutrition100g = { calories: 0, protein: 0, fat: 0, carbs: 0 };
    
    nutrients.forEach(n => mapNutrient(n, macros));
    if (macros.calories === 0 && macros.protein === 0 && macros.fat === 0 && macros.carbs === 0) {
      return null;
    }
    return macros;
  } catch (error: any) {
    if (error?.response?.status === 429) {
      console.warn('[USDA] Rate limit hit');
      return null;
    }
    console.warn('[USDA] lookup failed', error?.message);
    return null;
  }
}
