/**
 * Budget Detection Service
 * Detects budget-related requests in user messages and extracts budget constraints
 */

export interface BudgetRequest {
  type: 'recipe' | 'meal_plan' | 'substitution' | 'cost_breakdown' | 'shopping_list' | 'budget_adjustment' | 'extreme_budget' | 'none';
  confidence: number;
  budgetAmount?: number;
  currency?: string;
  days?: number;
  people?: number;
  mealType?: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'any';
  requiresCostBreakdown: boolean;
  requiresSubstitutions: boolean;
  requiresMultiDay: boolean;
  requiresInventoryOptimization: boolean;
  isBudgetAdjustment?: boolean; // User wants to change existing budget
  isExtremeBudget?: boolean; // Very low budget that may be unrealistic
  originalBudget?: number; // For adjustments
}

/**
 * Detect budget-related requests in user messages
 */
export function detectBudgetRequest(message: string): BudgetRequest {
  const lowerMessage = message.toLowerCase().trim();
  
  // Budget amount patterns (€2, $5, 5 euros, 2 dollars, under 3, less than 5)
  const budgetPatterns = [
    /(?:under|less than|below|max|maximum|up to|at most|no more than)\s*[€$]?(\d+(?:\.\d+)?)/i,
    /[€$](\d+(?:\.\d+)?)\s*(?:budget|total|cost|spend|spending)/i,
    /(\d+(?:\.\d+)?)\s*(?:euro|euros|dollar|dollars|eur|usd)/i,
    /budget\s*(?:of|is|at)?\s*[€$]?(\d+(?:\.\d+)?)/i,
    /cost\s*(?:of|is|at)?\s*[€$]?(\d+(?:\.\d+)?)/i,
  ];
  
  // Currency detection
  const hasEuro = /€|euro/i.test(message);
  const hasDollar = /\$|dollar/i.test(message);
  const currency = hasEuro ? 'EUR' : hasDollar ? 'USD' : 'EUR'; // Default EUR
  
  // Extract budget amount
  let budgetAmount: number | undefined;
  for (const pattern of budgetPatterns) {
    const match = message.match(pattern);
    if (match && match[1]) {
      budgetAmount = parseFloat(match[1]);
      break;
    }
  }
  
  // Days detection (3-day, 3 days, for 3 days)
  const daysMatch = message.match(/(\d+)\s*(?:-|\s)?day/i);
  const days = daysMatch ? parseInt(daysMatch[1], 10) : undefined;
  
  // People detection (for 2 people, feed 4, 2 persons)
  const peopleMatch = message.match(/(?:for|feed)\s*(\d+)\s*(?:people|persons|person)/i);
  const people = peopleMatch ? parseInt(peopleMatch[1], 10) : undefined;
  
  // Meal type detection
  let mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'any' = 'any';
  if (/breakfast/i.test(message)) mealType = 'breakfast';
  else if (/lunch/i.test(message)) mealType = 'lunch';
  else if (/dinner|supper/i.test(message)) mealType = 'dinner';
  else if (/snack/i.test(message)) mealType = 'snack';
  
  // Budget keywords
  const budgetKeywords = [
    'cheap', 'cheaper', 'cheapest', 'low-cost', 'low cost', 'budget', 'affordable',
    'inexpensive', 'economical', 'save money', 'money-saving', 'cost-effective',
    'under budget', 'budget-friendly', 'frugal', 'thrifty', 'cost', 'price',
    'expensive', 'costly', 'substitute', 'alternative', 'replace', 'swap',
    'cost breakdown', 'price breakdown', 'ingredient cost', 'per ingredient',
    'multi-day', 'weekly', 'meal plan', 'meal planning'
  ];
  
  // Substitution keywords
  const substitutionKeywords = [
    'substitute', 'alternative', 'replace', 'swap', 'instead of', 'cheaper alternative',
    'cheaper option', 'budget alternative', 'low-cost alternative'
  ];
  
  // Cost breakdown keywords
  const costBreakdownKeywords = [
    'cost breakdown', 'price breakdown', 'ingredient cost', 'per ingredient',
    'how much does', 'cost of', 'price of', 'breakdown', 'cost per'
  ];
  
  // Multi-day keywords
  const multiDayKeywords = [
    'meal plan', 'meal planning', 'weekly', 'multi-day', 'several days', 'few days',
    'plan for', 'planning for'
  ];
  
  // Inventory optimization keywords
  const inventoryKeywords = [
    'using what i have', 'with what i have', 'from my inventory', 'from my fridge',
    'using existing', 'with existing', 'already have', 'in my pantry'
  ];
  
  // Budget adjustment keywords
  const adjustmentKeywords = [
    'adjust budget', 'change budget', 'update budget', 'modify budget',
    'new budget', 'budget is now', 'actually my budget', 'update the plan',
    'adjust the plan', 'change the plan'
  ];
  
  // Extreme budget indicators
  const extremeBudgetIndicators = [
    'feed', 'people for', 'for €', 'for $', 'extremely cheap', 'as cheap as possible',
    'minimum cost', 'lowest possible', 'bare minimum'
  ];
  
  const hasBudgetKeyword = budgetKeywords.some(kw => lowerMessage.includes(kw));
  const hasSubstitutionKeyword = substitutionKeywords.some(kw => lowerMessage.includes(kw));
  const hasCostBreakdownKeyword = costBreakdownKeywords.some(kw => lowerMessage.includes(kw));
  const hasMultiDayKeyword = multiDayKeywords.some(kw => lowerMessage.includes(kw));
  const hasInventoryKeyword = inventoryKeywords.some(kw => lowerMessage.includes(kw));
  const hasAdjustmentKeyword = adjustmentKeywords.some(kw => lowerMessage.includes(kw));
  const hasExtremeIndicator = extremeBudgetIndicators.some(kw => lowerMessage.includes(kw));
  
  // Determine request type
  let type: BudgetRequest['type'] = 'none';
  let confidence = 0;
  let isBudgetAdjustment = false;
  let isExtremeBudget = false;
  let originalBudget: number | undefined;
  
  // Check for budget adjustment
  if (hasAdjustmentKeyword) {
    type = 'budget_adjustment';
    confidence = 0.9;
    isBudgetAdjustment = true;
    
    // Try to extract original budget from context
    const originalMatch = message.match(/(?:was|is|was|originally)\s*[€$]?(\d+(?:\.\d+)?)/i);
    if (originalMatch) {
      originalBudget = parseFloat(originalMatch[1]);
    }
  } else if (hasExtremeIndicator && budgetAmount !== undefined) {
    // Check if budget is extremely low
    const costPerPersonPerDay = budgetAmount / ((people || 1) * (days || 1));
    if (costPerPersonPerDay < 2) {
      type = 'extreme_budget';
      confidence = 0.95;
      isExtremeBudget = true;
    } else if (hasMultiDayKeyword || days) {
      type = 'meal_plan';
      confidence = 0.9;
    } else if (hasSubstitutionKeyword) {
      type = 'substitution';
      confidence = 0.85;
    } else if (hasCostBreakdownKeyword) {
      type = 'cost_breakdown';
      confidence = 0.9;
    } else if (lowerMessage.includes('shopping list') || lowerMessage.includes('grocery list')) {
      type = 'shopping_list';
      confidence = 0.7;
    } else if (hasBudgetKeyword || budgetAmount !== undefined) {
      type = 'recipe';
      confidence = 0.8;
    }
  } else if (hasMultiDayKeyword || days) {
    type = 'meal_plan';
    confidence = 0.9;
  } else if (hasSubstitutionKeyword) {
    type = 'substitution';
    confidence = 0.85;
  } else if (hasCostBreakdownKeyword) {
    type = 'cost_breakdown';
    confidence = 0.9;
  } else if (lowerMessage.includes('shopping list') || lowerMessage.includes('grocery list')) {
    type = 'shopping_list';
    confidence = 0.7;
  } else if (hasBudgetKeyword || budgetAmount !== undefined) {
    type = 'recipe';
    confidence = 0.8;
  }
  
  // Check for extreme budget scenarios
  if (budgetAmount !== undefined && people && days) {
    const costPerPersonPerDay = budgetAmount / (people * days);
    if (costPerPersonPerDay < 2) {
      isExtremeBudget = true;
      if (type === 'none' || type === 'recipe') {
        type = 'extreme_budget';
        confidence = 0.9;
      }
    }
  }
  
  // Increase confidence if budget amount is specified
  if (budgetAmount !== undefined) {
    confidence = Math.min(0.95, confidence + 0.1);
  }
  
  return {
    type,
    confidence,
    budgetAmount,
    currency,
    days,
    people,
    mealType,
    requiresCostBreakdown: hasCostBreakdownKeyword || type === 'cost_breakdown',
    requiresSubstitutions: hasSubstitutionKeyword || type === 'substitution',
    requiresMultiDay: hasMultiDayKeyword || days !== undefined,
    requiresInventoryOptimization: hasInventoryKeyword,
    isBudgetAdjustment,
    isExtremeBudget,
    originalBudget,
  };
}

/**
 * Check if message requires premium tier for budget features
 */
export function requiresPremiumForBudget(request: BudgetRequest, userTier: 'guest' | 'free' | 'premium'): boolean {
  // Guest: No budget features
  if (userTier === 'guest') {
    return request.type !== 'none';
  }
  
  // Free: Limited features
  if (userTier === 'free') {
    // Free tier can handle:
    // - Simple budget recipe requests (without detailed breakdown)
    // - Basic substitutions
    // - 1-day meal plans with rough estimates
    
    // Premium required for:
    if (request.requiresCostBreakdown) return true;
    if (request.requiresMultiDay && (request.days || 0) > 1) return true;
    if (request.type === 'cost_breakdown') return true;
    
    return false;
  }
  
  // Premium: All features available
  return false;
}

