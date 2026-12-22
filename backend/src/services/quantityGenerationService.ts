/**
 * Quantity Generation Service
 * Generates realistic ingredient quantities when missing
 */

// Standard quantities per serving (in grams or milliliters)
const STANDARD_QUANTITIES_PER_SERVING: Record<string, {
  amount: number;
  unit: string;
  category: 'protein' | 'vegetable' | 'grain' | 'dairy' | 'fat' | 'spice' | 'other';
}> = {
  // Proteins (per serving)
  'chicken': { amount: 150, unit: 'g', category: 'protein' },
  'chicken breast': { amount: 150, unit: 'g', category: 'protein' },
  'beef': { amount: 150, unit: 'g', category: 'protein' },
  'pork': { amount: 150, unit: 'g', category: 'protein' },
  'salmon': { amount: 150, unit: 'g', category: 'protein' },
  'fish': { amount: 150, unit: 'g', category: 'protein' },
  'eggs': { amount: 2, unit: 'pcs', category: 'protein' },
  'egg': { amount: 2, unit: 'pcs', category: 'protein' },
  'tofu': { amount: 150, unit: 'g', category: 'protein' },

  // Vegetables (per serving)
  'tomato': { amount: 100, unit: 'g', category: 'vegetable' },
  'tomatoes': { amount: 100, unit: 'g', category: 'vegetable' },
  'onion': { amount: 50, unit: 'g', category: 'vegetable' },
  'onions': { amount: 50, unit: 'g', category: 'vegetable' },
  'garlic': { amount: 5, unit: 'g', category: 'vegetable' },
  'carrot': { amount: 80, unit: 'g', category: 'vegetable' },
  'carrots': { amount: 80, unit: 'g', category: 'vegetable' },
  'potato': { amount: 150, unit: 'g', category: 'vegetable' },
  'potatoes': { amount: 150, unit: 'g', category: 'vegetable' },
  'spinach': { amount: 50, unit: 'g', category: 'vegetable' },
  'broccoli': { amount: 100, unit: 'g', category: 'vegetable' },
  'bell pepper': { amount: 100, unit: 'g', category: 'vegetable' },
  'mushrooms': { amount: 100, unit: 'g', category: 'vegetable' },
  'mushroom': { amount: 100, unit: 'g', category: 'vegetable' },
  'zucchini': { amount: 100, unit: 'g', category: 'vegetable' },
  'cucumber': { amount: 80, unit: 'g', category: 'vegetable' },

  // Grains & Starches (per serving)
  'rice': { amount: 80, unit: 'g', category: 'grain' },
  'pasta': { amount: 100, unit: 'g', category: 'grain' },
  'bread': { amount: 50, unit: 'g', category: 'grain' },
  'flour': { amount: 100, unit: 'g', category: 'grain' },
  'quinoa': { amount: 80, unit: 'g', category: 'grain' },

  // Dairy (per serving)
  'milk': { amount: 200, unit: 'ml', category: 'dairy' },
  'cheese': { amount: 50, unit: 'g', category: 'dairy' },
  'butter': { amount: 15, unit: 'g', category: 'dairy' },
  'cream': { amount: 50, unit: 'ml', category: 'dairy' },
  'yogurt': { amount: 150, unit: 'g', category: 'dairy' },

  // Fats & Oils (per serving)
  'olive oil': { amount: 15, unit: 'ml', category: 'fat' },
  'oil': { amount: 15, unit: 'ml', category: 'fat' },
  'vegetable oil': { amount: 15, unit: 'ml', category: 'fat' },

  // Fruits (per serving)
  'lemon': { amount: 30, unit: 'g', category: 'other' },
  'lime': { amount: 30, unit: 'g', category: 'other' },
  'apple': { amount: 150, unit: 'g', category: 'other' },
  'banana': { amount: 120, unit: 'g', category: 'other' },

  // Legumes (per serving)
  'beans': { amount: 100, unit: 'g', category: 'protein' },
  'lentils': { amount: 100, unit: 'g', category: 'protein' },
  'chickpeas': { amount: 100, unit: 'g', category: 'protein' },

  // Spices & Herbs (per serving)
  'salt': { amount: 2, unit: 'g', category: 'spice' },
  'pepper': { amount: 1, unit: 'g', category: 'spice' },
  'black pepper': { amount: 1, unit: 'g', category: 'spice' },
  'garlic powder': { amount: 2, unit: 'g', category: 'spice' },
  'paprika': { amount: 2, unit: 'g', category: 'spice' },
  'cumin': { amount: 2, unit: 'g', category: 'spice' },
  'oregano': { amount: 2, unit: 'g', category: 'spice' },
  'basil': { amount: 5, unit: 'g', category: 'spice' },
  'parsley': { amount: 5, unit: 'g', category: 'spice' },
};

/**
 * Normalize ingredient name
 */
function normalizeIngredientName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Find standard quantity for ingredient
 */
function findStandardQuantity(ingredientName: string): {
  amount: number;
  unit: string;
  category: string;
} | null {
  const normalized = normalizeIngredientName(ingredientName);

  // Direct match
  if (STANDARD_QUANTITIES_PER_SERVING[normalized]) {
    return STANDARD_QUANTITIES_PER_SERVING[normalized];
  }

  // Partial match
  for (const [key, value] of Object.entries(STANDARD_QUANTITIES_PER_SERVING)) {
    if (normalized.includes(key) || key.includes(normalized)) {
      return value;
    }
  }

  // Category-based defaults
  if (normalized.includes('meat') || normalized.includes('beef') || normalized.includes('pork')) {
    return STANDARD_QUANTITIES_PER_SERVING['beef'];
  }
  if (normalized.includes('poultry') || normalized.includes('chicken') || normalized.includes('turkey')) {
    return STANDARD_QUANTITIES_PER_SERVING['chicken'];
  }
  if (normalized.includes('fish') || normalized.includes('seafood')) {
    return STANDARD_QUANTITIES_PER_SERVING['fish'];
  }
  if (normalized.includes('vegetable') || normalized.includes('veggie')) {
    return STANDARD_QUANTITIES_PER_SERVING['tomato'];
  }
  if (normalized.includes('grain') || normalized.includes('cereal') || normalized.includes('rice') || normalized.includes('pasta')) {
    return STANDARD_QUANTITIES_PER_SERVING['rice'];
  }

  // Default fallback
  return { amount: 100, unit: 'g', category: 'other' };
}

/**
 * Generate missing quantities for ingredients
 */
export async function generateMissingQuantities(
  ingredients: Array<{ name: string; quantity?: number; unit?: string }>,
  servings: number,
  mealType?: string
): Promise<Array<{ name: string; quantity: number; unit: string }>> {
  // Recipe type factor (soups/stews need more liquid, salads need more vegetables)
  let recipeFactor = 1.0;
  if (mealType) {
    const mealLower = mealType.toLowerCase();
    if (mealLower.includes('soup') || mealLower.includes('stew')) {
      recipeFactor = 1.5; // More liquid
    } else if (mealLower.includes('salad')) {
      recipeFactor = 1.3; // More vegetables
    }
  }

  return ingredients.map((ingredient) => {
    // If quantity and unit exist, keep them
    if (ingredient.quantity && ingredient.quantity > 0 && ingredient.unit) {
      return {
        name: ingredient.name,
        quantity: ingredient.quantity,
        unit: ingredient.unit,
      };
    }

    // Generate quantity
    const standard = findStandardQuantity(ingredient.name);
    if (!standard) {
      // Fallback
      return {
        name: ingredient.name,
        quantity: 100 * servings,
        unit: 'g',
      };
    }

    // Calculate quantity for recipe
    const baseQuantity = standard.amount * servings * recipeFactor;

    // Round appropriately
    let quantity = baseQuantity;
    if (standard.unit === 'pcs') {
      quantity = Math.round(baseQuantity);
    } else if (standard.unit === 'g' || standard.unit === 'ml') {
      quantity = Math.round(baseQuantity);
    } else {
      quantity = Math.round(baseQuantity * 10) / 10; // 1 decimal
    }

    return {
      name: ingredient.name,
      quantity: Math.max(1, quantity), // At least 1
      unit: standard.unit,
    };
  });
}
