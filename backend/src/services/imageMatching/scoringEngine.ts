/**
 * Scoring Engine
 * 
 * Scores image candidates against recipe intents using:
 * - Text relevance (0-40 points)
 * - Ingredient alignment (0-20 points)
 * - Cuisine/plating alignment (0-10 points)
 * - Negative filtering (0-30 penalty)
 * 
 * Total score: 0-100
 * - >= 85: Auto-approve
 * - 70-84: Needs review
 * - < 70: Reject
 */

import { ImageIntent, ImageCandidate, ScoringResult, MatchDebug, CandidateScore } from './types.js';
import { checkHardReject } from './imageIntentBuilder.js';
import { GLOBAL_NEGATIVES, DISH_DICTIONARY } from '../../config/dishDictionary.js';
import { styleScoreFromText } from '../../config/recipeImageStyle.js';

// Scoring thresholds - optimized for food photography matching
const DEFAULT_APPROVE_THRESHOLD = 40; // Auto-approve if score >= 40 (lowered for food photos)
const DEFAULT_REVIEW_THRESHOLD = 30; // Needs review if 30-39, reject if < 30
const MIN_WIDTH = 640; // Minimum acceptable width
const MIN_HEIGHT = 480; // Minimum acceptable height

/**
 * Normalize text for matching
 */
function normalizeText(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tokenize text into words
 */
function tokenize(s: string): string[] {
  return normalizeText(s)
    .split(' ')
    .filter(t => t.length > 2);
}

/**
 * Calculate Jaccard similarity between two sets
 */
function jaccardSimilarity(set1: Set<string>, set2: Set<string>): number {
  if (set1.size === 0 && set2.size === 0) return 0;
  
  const intersection = new Set([...set1].filter(x => set2.has(x)));
  const union = new Set([...set1, ...set2]);
  
  return intersection.size / union.size;
}

/**
 * Check if a token matches any in a set (with partial matching)
 */
function tokenMatches(token: string, targetSet: Set<string>): boolean {
  if (targetSet.has(token)) return true;
  
  // Check partial matches (token contains or is contained by target)
  for (const target of targetSet) {
    if (token.includes(target) || target.includes(token)) {
      return true;
    }
  }
  
  return false;
}

/**
 * Find matching tokens between two sets
 */
function findMatchingTokens(tokens: string[], targetSet: Set<string>): string[] {
  return tokens.filter(t => tokenMatches(t, targetSet));
}

/**
 * Food category keywords that indicate a relevant food photo
 */
const FOOD_CATEGORY_KEYWORDS = [
  'food', 'dish', 'meal', 'recipe', 'cooking', 'cuisine', 'homemade', 'delicious',
  'tasty', 'gourmet', 'fresh', 'plate', 'plated', 'served', 'serving', 'dinner',
  'lunch', 'breakfast', 'appetizer', 'entree', 'main course', 'side dish',
];

/**
 * Dish type keywords for category matching
 */
const DISH_TYPE_KEYWORDS: Record<string, string[]> = {
  bread: ['bread', 'loaf', 'baked', 'bakery', 'dough', 'crust', 'slice', 'toast'],
  cake: ['cake', 'baked', 'dessert', 'sweet', 'frosting', 'icing', 'layer'],
  cookie: ['cookie', 'cookies', 'biscuit', 'baked', 'sweet', 'dessert'],
  pie: ['pie', 'tart', 'pastry', 'crust', 'baked', 'dessert'],
  soup: ['soup', 'broth', 'stew', 'bowl', 'liquid', 'hot'],
  salad: ['salad', 'greens', 'vegetables', 'fresh', 'bowl', 'healthy'],
  pasta: ['pasta', 'noodles', 'spaghetti', 'italian', 'sauce'],
  pizza: ['pizza', 'cheese', 'italian', 'slice', 'crust', 'toppings'],
  chicken: ['chicken', 'poultry', 'meat', 'fried', 'grilled', 'roasted'],
  beef: ['beef', 'steak', 'meat', 'grilled', 'roasted'],
  fish: ['fish', 'seafood', 'salmon', 'tuna', 'grilled', 'fried'],
  rice: ['rice', 'grain', 'bowl', 'asian'],
  casserole: ['casserole', 'baked', 'dish', 'oven'],
  sandwich: ['sandwich', 'bread', 'filling', 'lunch'],
  burger: ['burger', 'hamburger', 'bun', 'patty', 'meat'],
  pancake: ['pancake', 'pancakes', 'breakfast', 'stack', 'syrup', 'flapjack'],
  waffle: ['waffle', 'waffles', 'breakfast', 'syrup'],
  eggs: ['egg', 'eggs', 'breakfast', 'fried', 'scrambled', 'omelette'],
  pudding: ['pudding', 'dessert', 'sweet', 'custard', 'cream'],
  sauce: ['sauce', 'gravy', 'dressing', 'condiment'],
  drink: ['drink', 'beverage', 'glass', 'cup', 'liquid'],
  chocolate: ['chocolate', 'cocoa', 'sweet', 'dessert', 'dark', 'milk'],
  cream: ['cream', 'whipped', 'dessert', 'topping'],
  fruit: ['fruit', 'fresh', 'sweet', 'healthy', 'berry', 'berries'],
  vegetable: ['vegetable', 'vegetables', 'veggie', 'fresh', 'healthy', 'green'],
};

/**
 * Extract dish type from recipe title
 */
function extractDishType(title: string): string | null {
  const titleLower = title.toLowerCase();
  for (const [dishType, keywords] of Object.entries(DISH_TYPE_KEYWORDS)) {
    if (keywords.some(kw => titleLower.includes(kw))) {
      return dishType;
    }
  }
  return null;
}

/**
 * Calculate text relevance score (0-40)
 * 
 * Scoring strategy - focus on title/dish name matching:
 * - Title word matches: Primary scoring factor (+25 max)
 * - Food category: Is it a food photo? (+10)
 * - Dish type bonus: Category match (+5)
 */
function calculateTextRelevance(
  intent: ImageIntent,
  candidate: ImageCandidate
): { score: number; matchedTokens: string[] } {
  // Combine all candidate text
  const candidateText = [
    ...candidate.tags,
    candidate.altText,
    candidate.description,
  ].join(' ');
  
  const candidateTextLower = candidateText.toLowerCase();
  const candidateTokens = new Set(tokenize(candidateText));
  
  // Find matched tokens for debugging
  const matchedTokens = findMatchingTokens(
    intent.positiveTokens.map(t => normalizeText(t)),
    candidateTokens
  );
  
  let score = 0;
  
  // 1. Title/dish name matching - PRIMARY FACTOR (+25 max)
  const titleToMatch = intent.canonicalDish || intent.recipeTitle;
  const titleWords = tokenize(titleToMatch).filter(w => w.length > 2);
  
  if (titleWords.length > 0) {
    // Count how many title words appear in candidate
    const matchedWords = titleWords.filter(word => 
      candidateTokens.has(word) || 
      candidateTextLower.includes(word) ||
      [...candidateTokens].some(t => t.includes(word) || word.includes(t))
    );
    
    const matchRatio = matchedWords.length / titleWords.length;
    
    // Score based on match ratio
    if (matchRatio >= 0.7) {
      score += 25; // Excellent - most words match
    } else if (matchRatio >= 0.5) {
      score += 20; // Good - half or more match
    } else if (matchRatio >= 0.3) {
      score += 15; // Fair - some words match
    } else if (matchedWords.length >= 1) {
      score += 10; // At least one key word matches
    }
  }
  
  // 2. Food category bonus (+10)
  const hasFoodKeyword = FOOD_CATEGORY_KEYWORDS.some(kw => candidateTextLower.includes(kw));
  if (hasFoodKeyword) {
    score += 10;
  }
  
  // 3. Dish type bonus (+5)
  const dishType = extractDishType(intent.recipeTitle);
  if (dishType && DISH_TYPE_KEYWORDS[dishType]) {
    const typeKeywords = DISH_TYPE_KEYWORDS[dishType];
    if (typeKeywords.some(kw => candidateTextLower.includes(kw))) {
      score += 5;
    }
  }
  
  // Cap at 40
  return {
    score: Math.min(40, score),
    matchedTokens,
  };
}

/**
 * Calculate ingredient alignment score (0-20)
 * 
 * Stock photos rarely tag specific ingredients, so we're generous here:
 * - Any ingredient match is good
 * - No matches doesn't penalize heavily (stock photos are generic)
 */
function calculateIngredientAlignment(
  intent: ImageIntent,
  candidate: ImageCandidate
): { score: number; matchedIngredients: string[] } {
  // Base score of 10 - stock photos rarely have ingredient tags
  if (intent.topIngredients.length === 0) {
    return { score: 15, matchedIngredients: [] }; // Good score if no ingredients to check
  }
  
  const candidateText = [
    ...candidate.tags,
    candidate.altText,
    candidate.description,
  ].join(' ').toLowerCase();
  
  const candidateTokens = new Set(tokenize(candidateText));
  
  // Check how many top ingredients appear in candidate
  const matchedIngredients: string[] = [];
  
  for (const ingredient of intent.topIngredients) {
    const ingTokens = tokenize(ingredient);
    const anyMatch = ingTokens.some(t => 
      candidateTokens.has(t) || 
      [...candidateTokens].some(ct => ct.includes(t) || t.includes(ct))
    );
    
    if (anyMatch) {
      matchedIngredients.push(ingredient);
    }
  }
  
  // Generous scoring: base 10, +2 per matched ingredient (max +10)
  const bonusScore = Math.min(10, matchedIngredients.length * 2);
  const score = 10 + bonusScore;
  
  return { score: Math.min(20, score), matchedIngredients };
}

/**
 * Calculate cuisine/plating alignment score (0-10)
 * 
 * Generous scoring - most stock photos don't have cuisine tags
 */
function calculateCuisineAlignment(
  intent: ImageIntent,
  candidate: ImageCandidate
): number {
  const candidateText = [
    ...candidate.tags,
    candidate.altText,
    candidate.description,
  ].join(' ').toLowerCase();
  
  // Base score of 5 (neutral)
  let score = 5;
  
  // Cuisine match bonus (+3)
  if (intent.cuisine && intent.cuisine !== 'international') {
    const cuisineVariants = [
      intent.cuisine.toLowerCase(),
      // Add common variants
      ...(intent.cuisine.toLowerCase() === 'american' ? ['usa', 'united states', 'comfort food'] : []),
      ...(intent.cuisine.toLowerCase() === 'italian' ? ['italy', 'italia', 'mediterranean'] : []),
      ...(intent.cuisine.toLowerCase() === 'mexican' ? ['mexico', 'tex-mex', 'latin'] : []),
      ...(intent.cuisine.toLowerCase() === 'chinese' ? ['china', 'asian', 'oriental'] : []),
      ...(intent.cuisine.toLowerCase() === 'japanese' ? ['japan', 'asian', 'oriental'] : []),
      ...(intent.cuisine.toLowerCase() === 'indian' ? ['india', 'curry', 'spicy'] : []),
      ...(intent.cuisine.toLowerCase() === 'french' ? ['france', 'french cuisine', 'european'] : []),
      ...(intent.cuisine.toLowerCase() === 'thai' ? ['thailand', 'asian', 'spicy'] : []),
      ...(intent.cuisine.toLowerCase() === 'greek' ? ['greece', 'mediterranean'] : []),
    ];
    
    if (cuisineVariants.some(v => candidateText.includes(v))) {
      score += 3;
    }
  }
  
  // Dish format match bonus (+2)
  if (intent.dishFormat) {
    const formatKeywords: Record<string, string[]> = {
      plate: ['plate', 'plated', 'dish', 'served'],
      bowl: ['bowl', 'served'],
      salad_bowl: ['salad', 'bowl', 'fresh', 'greens'],
      soup_bowl: ['soup', 'bowl', 'broth', 'stew'],
      baking_dish: ['baked', 'casserole', 'oven', 'roasted'],
      skillet: ['skillet', 'pan', 'fried', 'sauteed'],
      stack: ['stack', 'stacked', 'pile', 'layered'],
      wrap: ['wrap', 'wrapped', 'tortilla', 'roll'],
      sandwich: ['sandwich', 'bread', 'bun', 'sub'],
      pizza_round: ['pizza', 'round', 'slice', 'pie'],
      sushi_plate: ['sushi', 'japanese', 'roll', 'maki'],
      dessert_plate: ['dessert', 'sweet', 'cake', 'pastry'],
      glass: ['glass', 'drink', 'beverage', 'smoothie'],
      mug: ['mug', 'cup', 'hot', 'coffee', 'tea'],
      board: ['board', 'cutting board', 'wooden', 'rustic'],
    };
    
    const keywords = formatKeywords[intent.dishFormat] || [];
    if (keywords.some(k => candidateText.includes(k))) {
      score += 2;
    }
  }
  
  return Math.min(10, score);
}

/**
 * Calculate negative penalty (0-30)
 */
function calculateNegativePenalty(
  intent: ImageIntent,
  candidate: ImageCandidate
): { penalty: number; negativesHit: string[]; hardReject: boolean; hardRejectReason?: string } {
  const candidateText = [
    ...candidate.tags,
    candidate.altText,
    candidate.description,
  ].join(' ').toLowerCase();
  
  const candidateTokens = new Set(tokenize(candidateText));
  
  // Check for hard reject first
  const hardRejectCheck = checkHardReject(
    candidate.tags,
    candidate.altText,
    candidate.description,
    intent.negativeTokens
  );
  
  if (hardRejectCheck.reject) {
    return {
      penalty: 100, // Ensure rejection
      negativesHit: [hardRejectCheck.reason || 'Hard reject'],
      hardReject: true,
      hardRejectReason: hardRejectCheck.reason,
    };
  }
  
  // Check soft negatives - only penalize for clear mismatches
  const negativesHit: string[] = [];
  
  // Only check critical negatives (dish type mismatches)
  const criticalNegatives = intent.negativeTokens.filter(n => 
    ['soup', 'salad', 'pasta', 'pizza', 'burger', 'dessert', 'cake', 'pie', 'sandwich'].includes(n.toLowerCase())
  );
  
  for (const negative of criticalNegatives) {
    const negLower = negative.toLowerCase();
    // Only count as hit if it's a strong match (exact word, not substring)
    if (candidateTokens.has(negLower)) {
      negativesHit.push(negative);
    }
  }
  
  // Check global negatives (watermark, logo, etc.) - these are important
  for (const globalNeg of GLOBAL_NEGATIVES) {
    const negLower = globalNeg.toLowerCase();
    if (candidateText.includes(negLower)) {
      negativesHit.push(`[global] ${globalNeg}`);
    }
  }
  
  // Calculate penalty: -10 per negative hit, max -20 (reduced from -30)
  const penalty = Math.min(20, negativesHit.length * 10);
  
  return {
    penalty,
    negativesHit,
    hardReject: false,
  };
}

/**
 * Check image quality requirements
 */
function checkImageQuality(candidate: ImageCandidate): { valid: boolean; reason?: string } {
  // Check minimum dimensions
  if (candidate.width < MIN_WIDTH || candidate.height < MIN_HEIGHT) {
    return {
      valid: false,
      reason: `Image too small: ${candidate.width}x${candidate.height} (min ${MIN_WIDTH}x${MIN_HEIGHT})`,
    };
  }
  
  // Check aspect ratio (prefer 16:9, accept 4:3 to 21:9)
  const aspectRatio = candidate.width / candidate.height;
  if (aspectRatio < 1.0 || aspectRatio > 2.5) {
    return {
      valid: false,
      reason: `Invalid aspect ratio: ${aspectRatio.toFixed(2)} (prefer landscape)`,
    };
  }
  
  return { valid: true };
}

/**
 * Score a single candidate against an intent
 */
export function scoreCandidate(
  intent: ImageIntent,
  candidate: ImageCandidate,
  options: {
    approveThreshold?: number;
    reviewThreshold?: number;
  } = {}
): ScoringResult {
  const approveThreshold = options.approveThreshold ?? DEFAULT_APPROVE_THRESHOLD;
  const reviewThreshold = options.reviewThreshold ?? DEFAULT_REVIEW_THRESHOLD;
  
  // Check image quality first
  const qualityCheck = checkImageQuality(candidate);
  if (!qualityCheck.valid) {
    return {
      score: 0,
      status: 'rejected',
      debug: {
        titleTokens: intent.positiveTokens,
        ingredientTokens: intent.topIngredients,
        cuisine: intent.cuisine,
        negativesHit: [],
        queryUsed: intent.searchQuery,
        topCandidates: [],
        textRelevanceScore: 0,
        ingredientAlignScore: 0,
        cuisineAlignScore: 0,
        negativePenalty: 0,
        hardReject: true,
        hardRejectReason: qualityCheck.reason,
      },
    };
  }
  
  // Calculate component scores
  const textRelevance = calculateTextRelevance(intent, candidate);
  const ingredientAlign = calculateIngredientAlignment(intent, candidate);
  const cuisineAlign = calculateCuisineAlignment(intent, candidate);
  const negativePenalty = calculateNegativePenalty(intent, candidate);
  
  // Check for hard reject
  if (negativePenalty.hardReject) {
    return {
      score: 0,
      status: 'rejected',
      debug: {
        titleTokens: intent.positiveTokens,
        ingredientTokens: intent.topIngredients,
        cuisine: intent.cuisine,
        negativesHit: negativePenalty.negativesHit,
        queryUsed: intent.searchQuery,
        topCandidates: [],
        textRelevanceScore: textRelevance.score,
        ingredientAlignScore: ingredientAlign.score,
        cuisineAlignScore: cuisineAlign,
        negativePenalty: negativePenalty.penalty,
        hardReject: true,
        hardRejectReason: negativePenalty.hardRejectReason,
      },
    };
  }
  
  // Style bonus/penalty (lux vs dark/stock) from alt/description
  const candidateText = [
    ...candidate.tags,
    candidate.altText,
    candidate.description,
  ].join(' ');
  const styleBonus = styleScoreFromText(candidateText);

  // Calculate total score
  const rawScore = textRelevance.score + ingredientAlign.score + cuisineAlign - negativePenalty.penalty + styleBonus;
  const score = Math.max(0, Math.min(100, rawScore));
  
  // Determine status
  let status: 'approved' | 'needs_review' | 'rejected';
  if (score >= approveThreshold && negativePenalty.negativesHit.length === 0) {
    status = 'approved';
  } else if (score >= reviewThreshold) {
    status = 'needs_review';
  } else {
    status = 'rejected';
  }
  
  return {
    score,
    status,
    debug: {
      titleTokens: intent.positiveTokens,
      ingredientTokens: intent.topIngredients,
      cuisine: intent.cuisine,
      negativesHit: negativePenalty.negativesHit,
      queryUsed: intent.searchQuery,
      topCandidates: [{
        providerAssetId: candidate.providerAssetId,
        provider: candidate.providerId,
        totalScore: score,
        textRelevance: textRelevance.score,
        ingredientAlign: ingredientAlign.score,
        cuisineAlign: cuisineAlign,
        negativePenalty: negativePenalty.penalty,
        matchedTokens: textRelevance.matchedTokens,
        matchedIngredients: ingredientAlign.matchedIngredients,
        negativesHit: negativePenalty.negativesHit,
      }],
      textRelevanceScore: textRelevance.score,
      ingredientAlignScore: ingredientAlign.score,
      cuisineAlignScore: cuisineAlign,
      negativePenalty: negativePenalty.penalty,
      hardReject: false,
    },
  };
}

/**
 * Score multiple candidates and return sorted by score
 */
export function scoreCandidates(
  intent: ImageIntent,
  candidates: ImageCandidate[],
  options: {
    approveThreshold?: number;
    reviewThreshold?: number;
    limit?: number;
  } = {}
): Array<{ candidate: ImageCandidate; result: ScoringResult }> {
  const limit = options.limit ?? 10;
  
  const scored = candidates.map(candidate => ({
    candidate,
    result: scoreCandidate(intent, candidate, options),
  }));
  
  // Sort by score descending
  scored.sort((a, b) => b.result.score - a.result.score);
  
  // Return top N
  return scored.slice(0, limit);
}

/**
 * Find the best matching candidate
 */
export function findBestMatch(
  intent: ImageIntent,
  candidates: ImageCandidate[],
  options: {
    approveThreshold?: number;
    reviewThreshold?: number;
  } = {}
): { candidate: ImageCandidate; result: ScoringResult } | null {
  if (candidates.length === 0) return null;
  
  const scored = scoreCandidates(intent, candidates, { ...options, limit: 1 });
  
  if (scored.length === 0) return null;
  
  return scored[0];
}

/**
 * Get scoring thresholds from environment or defaults
 */
export function getScoringThresholds(): {
  approveThreshold: number;
  reviewThreshold: number;
} {
  return {
    approveThreshold: parseInt(process.env.IMAGE_MATCH_MIN_SCORE || String(DEFAULT_APPROVE_THRESHOLD), 10),
    reviewThreshold: parseInt(process.env.IMAGE_MATCH_REVIEW_THRESHOLD || String(DEFAULT_REVIEW_THRESHOLD), 10),
  };
}
