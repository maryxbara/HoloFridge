/**
 * Recipe Data Validation Service
 * Validates recipe data integrity and consistency
 */

export interface ValidationResult {
  valid: boolean;
  issues: string[];
  warnings: string[];
}

/**
 * Validate a single recipe's data integrity
 */
export function validateRecipeData(recipe: {
  id?: string;
  title?: string;
  description?: string;
  ingredients?: Array<{ name: string; quantity?: number; unit?: string }>;
  steps?: Array<{ number: number; description: string }>;
  servings?: number;
  calories?: number;
  protein?: number;
  carbs?: number;
  fats?: number;
  cost_per_serving?: number;
  prep_time_minutes?: number;
  cook_time_minutes?: number;
}): ValidationResult {
  const issues: string[] = [];
  const warnings: string[] = [];

  // Title validation
  if (!recipe.title || recipe.title.trim().length === 0) {
    issues.push('Title is missing');
  } else if (recipe.title.length < 3) {
    issues.push('Title is too short (minimum 3 characters)');
  } else if (recipe.title.length > 100) {
    issues.push('Title is too long (maximum 100 characters)');
  }

  // Description validation
  if (!recipe.description || recipe.description.trim().length === 0) {
    warnings.push('Description is missing');
  } else if (recipe.description.length < 10) {
    warnings.push('Description is too short (minimum 10 characters)');
  } else if (recipe.description.length > 500) {
    warnings.push('Description is too long (maximum 500 characters)');
  }

  // Ingredients validation
  if (!recipe.ingredients || !Array.isArray(recipe.ingredients) || recipe.ingredients.length === 0) {
    issues.push('Ingredients array is missing or empty');
  } else if (recipe.ingredients.length < 3) {
    issues.push('Recipe needs at least 3 ingredients');
  } else if (recipe.ingredients.length > 20) {
    warnings.push('Recipe has more than 20 ingredients (may be too complex)');
  } else {
    // Validate each ingredient
    recipe.ingredients.forEach((ing, index) => {
      if (!ing.name || ing.name.trim().length === 0) {
        issues.push(`Ingredient ${index + 1}: name is missing`);
      } else if (ing.name.length < 2) {
        issues.push(`Ingredient ${index + 1}: name is too short`);
      }

      if (ing.quantity === undefined || ing.quantity === null) {
        issues.push(`Ingredient ${index + 1} (${ing.name}): quantity is missing`);
      } else if (ing.quantity <= 0) {
        issues.push(`Ingredient ${index + 1} (${ing.name}): quantity must be positive`);
      } else if (ing.quantity > 10000) {
        warnings.push(`Ingredient ${index + 1} (${ing.name}): quantity seems unrealistic (${ing.quantity})`);
      }

      if (!ing.unit || ing.unit.trim().length === 0) {
        issues.push(`Ingredient ${index + 1} (${ing.name}): unit is missing`);
      }
    });
  }

  // Steps validation
  if (!recipe.steps || !Array.isArray(recipe.steps) || recipe.steps.length === 0) {
    issues.push('Steps array is missing or empty');
  } else if (recipe.steps.length < 3) {
    issues.push('Recipe needs at least 3 cooking steps');
  } else if (recipe.steps.length > 15) {
    warnings.push('Recipe has more than 15 steps (may be too complex)');
  } else {
    // Validate each step
    recipe.steps.forEach((step, index) => {
      if (!step.description || step.description.trim().length === 0) {
        issues.push(`Step ${step.number || index + 1}: description is missing`);
      } else if (step.description.length < 10) {
        issues.push(`Step ${step.number || index + 1}: description is too short (minimum 10 characters)`);
      }
    });
  }

  // Servings validation
  if (!recipe.servings || recipe.servings < 1) {
    issues.push('Servings must be at least 1');
  } else if (recipe.servings > 20) {
    issues.push('Servings cannot exceed 20');
  }

  // Nutrition validation
  if (recipe.calories === undefined || recipe.calories === null) {
    issues.push('Calories per serving is missing');
  } else if (recipe.calories < 50) {
    warnings.push(`Calories per serving seems low (${recipe.calories} kcal)`);
  } else if (recipe.calories > 2000) {
    warnings.push(`Calories per serving seems high (${recipe.calories} kcal)`);
  }

  if (recipe.protein === undefined || recipe.protein === null) {
    issues.push('Protein per serving is missing');
  } else if (recipe.protein < 0) {
    issues.push('Protein cannot be negative');
  } else if (recipe.protein > 100) {
    warnings.push(`Protein per serving seems high (${recipe.protein} g)`);
  }

  if (recipe.carbs === undefined || recipe.carbs === null) {
    issues.push('Carbs per serving is missing');
  } else if (recipe.carbs < 0) {
    issues.push('Carbs cannot be negative');
  } else if (recipe.carbs > 200) {
    warnings.push(`Carbs per serving seems high (${recipe.carbs} g)`);
  }

  if (recipe.fats === undefined || recipe.fats === null) {
    issues.push('Fats per serving is missing');
  } else if (recipe.fats < 0) {
    issues.push('Fats cannot be negative');
  } else if (recipe.fats > 100) {
    warnings.push(`Fats per serving seems high (${recipe.fats} g)`);
  }

  // Cost validation
  if (recipe.cost_per_serving === undefined || recipe.cost_per_serving === null) {
    warnings.push('Cost per serving is missing');
  } else if (recipe.cost_per_serving < 0) {
    issues.push('Cost per serving cannot be negative');
  } else if (recipe.cost_per_serving < 0.5) {
    warnings.push(`Cost per serving seems very low ($${recipe.cost_per_serving})`);
  } else if (recipe.cost_per_serving > 50) {
    warnings.push(`Cost per serving seems very high ($${recipe.cost_per_serving})`);
  }

  // Time validation
  if (recipe.prep_time_minutes === undefined || recipe.prep_time_minutes === null) {
    warnings.push('Prep time is missing');
  } else if (recipe.prep_time_minutes < 0) {
    issues.push('Prep time cannot be negative');
  } else if (recipe.prep_time_minutes > 180) {
    warnings.push(`Prep time seems very long (${recipe.prep_time_minutes} minutes)`);
  }

  if (recipe.cook_time_minutes === undefined || recipe.cook_time_minutes === null) {
    warnings.push('Cook time is missing');
  } else if (recipe.cook_time_minutes < 0) {
    issues.push('Cook time cannot be negative');
  } else if (recipe.cook_time_minutes > 480) {
    warnings.push(`Cook time seems very long (${recipe.cook_time_minutes} minutes)`);
  }

  // Consistency checks
  if (recipe.ingredients && recipe.ingredients.length > 0 && recipe.calories) {
    // Rough check: if recipe has many ingredients but very low calories, might be inconsistent
    const avgCaloriesPerIngredient = recipe.calories / recipe.ingredients.length;
    if (avgCaloriesPerIngredient < 10 && recipe.ingredients.length > 5) {
      warnings.push('Calories seem low for the number of ingredients');
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    warnings,
  };
}

/**
 * Validate nutrition consistency
 * Checks if nutrition values align with ingredient quantities
 */
export function validateNutritionConsistency(
  ingredients: Array<{ name: string; quantity: number; unit: string }>,
  servings: number,
  actualCalories: number,
  actualProtein: number,
  actualCarbs: number,
  actualFats: number,
  tolerance: number = 0.2 // 20% tolerance
): { consistent: boolean; deviation: number; message: string } {
  // This would use the nutrition calculation service to estimate
  // For now, return a placeholder
  return {
    consistent: true,
    deviation: 0,
    message: 'Nutrition consistency check not yet implemented',
  };
}

/**
 * Validate cost consistency
 * Checks if cost aligns with ingredient prices
 */
export function validateCostConsistency(
  ingredients: Array<{ name: string; quantity: number; unit: string }>,
  servings: number,
  actualCost: number,
  tolerance: number = 0.3 // 30% tolerance
): { consistent: boolean; deviation: number; message: string } {
  // This would use the cost calculation service to estimate
  // For now, return a placeholder
  return {
    consistent: true,
    deviation: 0,
    message: 'Cost consistency check not yet implemented',
  };
}
