/**
 * Portion Inference Service
 * Infers number of portions from recipe ingredients and type
 */

/**
 * Infer portions from recipe
 */
export async function inferPortionsFromRecipe(
  ingredients: Array<{ name: string; quantity: number; unit: string }>,
  mealType?: string
): Promise<number> {
  // Default portions by meal type
  const defaultsByMealType: Record<string, number> = {
    'breakfast': 2,
    'lunch': 4,
    'dinner': 4,
    'snack': 4,
    'dessert': 8,
    'appetizer': 6,
  };

  // If meal type is known, use default
  if (mealType && defaultsByMealType[mealType.toLowerCase()]) {
    return defaultsByMealType[mealType.toLowerCase()];
  }

  // Estimate from total ingredient weight
  let totalWeightGrams = 0;

  for (const ingredient of ingredients) {
    const unitLower = ingredient.unit.toLowerCase().trim();
    let weightGrams = 0;

    if (unitLower === 'g' || unitLower === 'gram' || unitLower === 'grams') {
      weightGrams = ingredient.quantity;
    } else if (unitLower === 'kg' || unitLower === 'kilogram' || unitLower === 'kilograms') {
      weightGrams = ingredient.quantity * 1000;
    } else if (unitLower === 'ml' || unitLower === 'milliliter' || unitLower === 'milliliters') {
      // Estimate 1ml ≈ 1g for most liquids
      weightGrams = ingredient.quantity;
    } else if (unitLower === 'l' || unitLower === 'liter' || unitLower === 'liters') {
      weightGrams = ingredient.quantity * 1000;
    } else if (unitLower === 'tbsp' || unitLower === 'tablespoon' || unitLower === 'tablespoons') {
      weightGrams = ingredient.quantity * 15; // 1 tbsp ≈ 15ml ≈ 15g
    } else if (unitLower === 'tsp' || unitLower === 'teaspoon' || unitLower === 'teaspoons') {
      weightGrams = ingredient.quantity * 5; // 1 tsp ≈ 5ml ≈ 5g
    } else if (unitLower === 'cup' || unitLower === 'cups') {
      weightGrams = ingredient.quantity * 240; // 1 cup ≈ 240ml ≈ 240g
    } else if (unitLower === 'pcs' || unitLower === 'piece' || unitLower === 'pieces') {
      // Estimate piece weights
      const nameLower = ingredient.name.toLowerCase();
      let pieceWeight = 100; // Default
      if (nameLower.includes('egg')) pieceWeight = 50;
      if (nameLower.includes('tomato')) pieceWeight = 150;
      if (nameLower.includes('onion')) pieceWeight = 100;
      if (nameLower.includes('potato')) pieceWeight = 200;
      weightGrams = ingredient.quantity * pieceWeight;
    }

    totalWeightGrams += weightGrams;
  }

  // Estimate portions based on total weight
  // Average serving size: ~300-400g per person
  const averageServingGrams = 350;
  const estimatedPortions = Math.round(totalWeightGrams / averageServingGrams);

  // Clamp to reasonable range
  return Math.max(1, Math.min(20, estimatedPortions || 4));
}
