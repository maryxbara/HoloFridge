/**
 * Advanced Allergies & Dietary Safety AI Service
 * Tier-based allergen detection with strict safety requirements
 * 
 * Guest: Basic text guidance only
 * Free: Explicit allergen detection, simple filtering
 * Premium: Advanced detection including hidden allergens, cross-reactivity, recipe rewriting
 */

import { getUserTier, type UserTier } from '../utils/userTier.js';
import { openai, callGemini } from './aiService.js';
import { env } from '../config/env.js';
import { ingredientImpliesAllergen } from '../utils/allergenFilter.js';

export interface AllergenDetectionResult {
  allergensDetected: string[];
  hiddenSources: string[];
  severity: 'low' | 'moderate' | 'high' | 'critical';
  warnings: string[];
  safeAlternatives: string[];
  crossReactivity?: {
    detected: boolean;
    allergens: string[];
    explanation: string;
  };
  unsafeIngredients: string[];
  safetyNotes: string[];
  processingTimeMs: number;
}

export interface RecipeSafetyCheck {
  isSafe: boolean;
  allergensFound: string[];
  hiddenAllergens: string[];
  riskLevel: 'none' | 'low' | 'moderate' | 'high' | 'critical';
  unsafeSteps: Array<{
    step: number;
    description: string;
    risk: string;
  }>;
  recommendations: string[];
  safeSubstitutions: Array<{
    original: string;
    replacement: string;
    reason: string;
  }>;
}

export interface AllergyAIDebugInfo {
  userTier: UserTier;
  modelUsed: string;
  fallbackUsed: string | null;
  allergensDetected: string[];
  hiddenAllergens: string[];
  crossReactivityDetected: boolean;
  unsafeIngredients: string[];
  safeAlternatives: string[];
  safetyNotes: string[];
  processingTimeMs: number;
}

/**
 * Hidden allergen mapping (Premium knowledge base)
 */
const HIDDEN_ALLERGEN_MAP: Record<string, string[]> = {
  'worcestershire sauce': ['fish', 'anchovies'],
  'mayonnaise': ['eggs'],
  'miso': ['soy'],
  'breadcrumbs': ['gluten', 'wheat'],
  'chocolate': ['milk', 'dairy'],
  'pesto': ['pine nuts', 'nuts'],
  'soy sauce': ['soy', 'wheat', 'gluten'],
  'teriyaki sauce': ['soy', 'wheat'],
  'hoisin sauce': ['soy'],
  'tamari': ['soy'],
  'casein': ['dairy', 'milk'],
  'whey': ['dairy', 'milk'],
  'lactose': ['dairy', 'milk'],
  'lecithin': ['soy', 'eggs'],
  'margarine': ['dairy', 'milk'],
  'ghee': ['dairy', 'milk'],
  'buttermilk': ['dairy', 'milk'],
  'cream': ['dairy', 'milk'],
  'yogurt': ['dairy', 'milk'],
  'cheese': ['dairy', 'milk'],
  'butter': ['dairy', 'milk'],
};

/**
 * Cross-reactivity groups
 */
const CROSS_REACTIVITY_GROUPS: Record<string, string[]> = {
  'peanuts': ['legumes', 'soy', 'lentils', 'peas', 'chickpeas'],
  'tree nuts': ['almonds', 'walnuts', 'cashews', 'pistachios', 'hazelnuts', 'pecans', 'brazil nuts', 'macadamia nuts'],
  'soy': ['peanuts', 'legumes', 'lentils'],
  'dairy': ['goat milk', 'sheep milk'],
  'eggs': ['chicken eggs', 'duck eggs'],
  'fish': ['shellfish', 'crustaceans'],
  'wheat': ['barley', 'rye', 'oats'],
  'gluten': ['wheat', 'barley', 'rye', 'oats'],
};

// Whether an ingredient implies an allergy is now one shared question, answered
// in utils/allergenFilter — the recommendation paths have to filter by exactly
// the rule this service warns by, and two copies of that rule drift apart. The
// maps above are still this service's own: they generate the advisory text
// ("worcestershire sauce contains fish", cross-reactivity explanations) that
// the filter has no use for.

/**
 * Get appropriate AI model for allergy detection based on user tier
 */
async function getAllergyDetectionModel(userTier: UserTier): Promise<{
  primary: string;
  fallback: string[];
  provider: 'openai' | 'gemini' | 'none';
}> {
  if (userTier === 'guest') {
    // Since Holo upgrade S2 guests reach no model (Groq retired, A12/Q8);
    // the knowledge-base detection below still runs for them.
    return { primary: 'none', fallback: [], provider: 'none' };
  }
  
  if (userTier === 'free') {
    return {
      primary: 'gpt-4o-mini',
      fallback: [],
      provider: 'openai',
    };
  }
  
  // Premium
  return {
    primary: 'gpt-4o-mini',
    fallback: [],
    provider: 'openai',
  };
}

/**
 * Basic allergen detection (Guest/Free)
 * Detects only explicit allergens in ingredients
 */
async function detectBasicAllergens(
  ingredients: string[],
  userAllergies: string[],
  userTier: UserTier
): Promise<AllergenDetectionResult> {
  const startTime = Date.now();
  const allergensDetected: string[] = [];
  const unsafeIngredients: string[] = [];
  const warnings: string[] = [];
  const safeAlternatives: string[] = [];
  
  const lowerIngredients = ingredients.map(i => i.toLowerCase());
  const lowerAllergies = userAllergies.map(a => a.toLowerCase());
  
  // Whole-word matching + hidden-source + cross-reactivity (see helpers above).
  for (let i = 0; i < lowerIngredients.length; i++) {
    const ingredient = lowerIngredients[i];
    for (const allergy of lowerAllergies) {
      if (ingredientImpliesAllergen(ingredient, allergy)) {
        const originalIngredient = ingredients[i];
        if (!allergensDetected.includes(allergy)) {
          allergensDetected.push(allergy);
        }
        if (!unsafeIngredients.includes(originalIngredient)) {
          unsafeIngredients.push(originalIngredient);
        }
      }
    }
  }
  
  // Determine severity
  let severity: 'low' | 'moderate' | 'high' | 'critical' = 'low';
  if (allergensDetected.length > 0) {
    severity = allergensDetected.length === 1 ? 'moderate' : 'high';
  }
  
  // Generate warnings
  if (allergensDetected.length > 0) {
    warnings.push(`This recipe contains ${allergensDetected.join(' and ')}.`);
    if (userTier === 'guest') {
      warnings.push('Please avoid this recipe if you are allergic to these ingredients.');
    } else {
      warnings.push('Consider using safe alternatives or avoiding this recipe.');
    }
  }
  
  // Suggest alternatives (basic)
  if (allergensDetected.includes('dairy') || allergensDetected.includes('milk')) {
    safeAlternatives.push('plant-based milk', 'coconut milk', 'almond milk (if not allergic to nuts)');
  }
  if (allergensDetected.includes('gluten') || allergensDetected.includes('wheat')) {
    safeAlternatives.push('gluten-free flour', 'rice flour', 'almond flour (if not allergic to nuts)');
  }
  
  return {
    allergensDetected,
    hiddenSources: [],
    severity,
    warnings,
    safeAlternatives,
    unsafeIngredients,
    safetyNotes: userTier === 'guest' 
      ? ['Basic detection only. Consult labels and medical advice for hidden allergens.'] 
      : ['Basic detection completed. Premium tier provides advanced hidden allergen detection.'],
    processingTimeMs: Date.now() - startTime,
  };
}

/**
 * Advanced allergen detection (Premium only)
 * Detects hidden allergens, cross-reactivity, and provides detailed analysis
 */
async function detectAdvancedAllergens(
  ingredients: string[],
  userAllergies: string[],
  userTier: UserTier
): Promise<AllergenDetectionResult> {
  const startTime = Date.now();
  
  if (userTier !== 'premium') {
    // Fallback to basic detection
    return detectBasicAllergens(ingredients, userAllergies, userTier);
  }
  
  const modelConfig = await getAllergyDetectionModel(userTier);
  
  // Build comprehensive prompt for Premium
  const prompt = `You are an advanced allergen detection AI. Analyze these ingredients for allergens.

USER ALLERGIES: ${userAllergies.join(', ')}

INGREDIENTS TO CHECK:
${ingredients.map((ing, i) => `${i + 1}. ${ing}`).join('\n')}

Perform a COMPREHENSIVE analysis:

1. DETECT EXPLICIT ALLERGENS:
   - Check if any ingredient directly contains the user's allergens
   - List all detected allergens

2. DETECT HIDDEN ALLERGENS:
   - Check for hidden sources (e.g., Worcestershire sauce contains anchovies/fish)
   - Check for derivatives (e.g., casein = dairy, lecithin = soy/eggs)
   - Check for cross-contamination risks
   - Common hidden sources:
     * Worcestershire sauce → fish/anchovies
     * Mayonnaise → eggs
     * Miso → soy
     * Breadcrumbs → gluten/wheat
     * Chocolate → milk/dairy
     * Pesto → pine nuts
     * Soy sauce → soy + wheat/gluten
     * Casein, whey, lactose → dairy
     * Lecithin → soy or eggs

3. CROSS-REACTIVITY ANALYSIS:
   - Check if user is allergic to peanuts → warn about legumes/soy
   - Check if user is allergic to tree nuts → warn about all tree nuts
   - Check if user is allergic to dairy → warn about goat/sheep milk
   - Check if user is allergic to wheat → warn about gluten/barley/rye/oats
   - Provide explanation of cross-reactivity risks

4. SEVERITY CLASSIFICATION:
   - "critical": Life-threatening allergens present
   - "high": Multiple allergens or high-risk ingredients
   - "moderate": Single allergen with potential hidden sources
   - "low": Minimal risk, but caution advised

5. SAFE ALTERNATIVES:
   - Provide specific ingredient substitutions
   - Ensure alternatives are safe for all user allergies

Return a JSON object with this exact structure:
{
  "allergensDetected": ["allergen1", "allergen2"],
  "hiddenSources": ["hidden allergen source 1", "hidden allergen source 2"],
  "severity": "critical" | "high" | "moderate" | "low",
  "warnings": ["warning 1", "warning 2"],
  "safeAlternatives": ["alternative 1", "alternative 2"],
  "crossReactivity": {
    "detected": true/false,
    "allergens": ["cross-reactive allergen 1"],
    "explanation": "explanation of cross-reactivity"
  },
  "unsafeIngredients": ["unsafe ingredient 1", "unsafe ingredient 2"],
  "safetyNotes": ["safety note 1", "safety note 2"]
}

CRITICAL: Be extremely thorough. Missing a hidden allergen could be life-threatening.`;

  try {
    // One call on the shared client; if it fails, basic detection answers below.
    if (modelConfig.provider === 'openai' && openai) {
      const completion = await openai.chat.completions.create({
        model: modelConfig.primary,
        messages: [
          {
            role: 'system',
            content: 'You are a medical-grade allergen detection AI. You must be extremely thorough and accurate. Missing allergens could be life-threatening.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.3, // Lower temperature for accuracy
        max_tokens: 2000,
        response_format: { type: 'json_object' },
      });
      
      const response = completion.choices[0].message.content?.trim() || '{}';
      const result = JSON.parse(response) as AllergenDetectionResult;
      
      // Validate and enhance result
      result.processingTimeMs = Date.now() - startTime;
      
      // Add hidden allergen detection from knowledge base
      const detectedHidden = detectHiddenAllergensInIngredients(ingredients, userAllergies);
      result.hiddenSources = [...new Set([...result.hiddenSources, ...detectedHidden])];
      
      // Add cross-reactivity detection
      const crossReactivity = detectCrossReactivity(userAllergies, ingredients);
      if (crossReactivity.detected) {
        result.crossReactivity = crossReactivity;
      }
      
      return result;
    }
    
    throw new Error('OpenAI not available for premium allergy detection');
  } catch (error: any) {
    console.error('[Allergy Detection] All models failed:', error);
    // Fallback to basic detection
    return detectBasicAllergens(ingredients, userAllergies, userTier);
  }
}

/**
 * Detect hidden allergens using knowledge base
 */
function detectHiddenAllergensInIngredients(
  ingredients: string[],
  userAllergies: string[]
): string[] {
  const hiddenSources: string[] = [];
  const lowerIngredients = ingredients.map(i => i.toLowerCase());
  const lowerAllergies = userAllergies.map(a => a.toLowerCase());
  
  for (const [ingredient, allergens] of Object.entries(HIDDEN_ALLERGEN_MAP)) {
    const lowerIngredient = ingredient.toLowerCase();
    
    // Check if this ingredient is in the list
    if (lowerIngredients.some(ing => ing.includes(lowerIngredient))) {
      // Check if any of its hidden allergens match user allergies
      for (const hiddenAllergen of allergens) {
        if (lowerAllergies.some(allergy => 
          allergy.includes(hiddenAllergen.toLowerCase()) || 
          hiddenAllergen.toLowerCase().includes(allergy)
        )) {
          hiddenSources.push(`${ingredient} contains ${hiddenAllergen}`);
        }
      }
    }
  }
  
  return hiddenSources;
}

/**
 * Detect cross-reactivity
 */
function detectCrossReactivity(
  userAllergies: string[],
  ingredients: string[]
): {
  detected: boolean;
  allergens: string[];
  explanation: string;
} {
  const lowerAllergies = userAllergies.map(a => a.toLowerCase());
  const lowerIngredients = ingredients.map(i => i.toLowerCase());
  const crossReactiveAllergens: string[] = [];
  const explanations: string[] = [];
  
  for (const [allergen, related] of Object.entries(CROSS_REACTIVITY_GROUPS)) {
    const lowerAllergen = allergen.toLowerCase();
    
    // Check if user is allergic to this allergen
    if (lowerAllergies.some(a => a.includes(lowerAllergen) || lowerAllergen.includes(a))) {
      // Check if recipe contains related allergens
      for (const relatedAllergen of related) {
        if (lowerIngredients.some(ing => ing.includes(relatedAllergen.toLowerCase()))) {
          if (!crossReactiveAllergens.includes(relatedAllergen)) {
            crossReactiveAllergens.push(relatedAllergen);
            
            if (allergen === 'peanuts' && relatedAllergen === 'soy') {
              explanations.push('Peanut allergy may cross-react with soy and other legumes. Consult your allergist.');
            } else if (allergen === 'tree nuts') {
              explanations.push('Tree nut allergies often cross-react. If allergic to one tree nut, avoid all tree nuts.');
            } else if (allergen === 'wheat' || allergen === 'gluten') {
              explanations.push('Wheat/gluten allergy may cross-react with barley, rye, and oats.');
            }
          }
        }
      }
    }
  }
  
  return {
    detected: crossReactiveAllergens.length > 0,
    allergens: crossReactiveAllergens,
    explanation: explanations.join(' '),
  };
}

/**
 * Check recipe for allergens
 */
export async function checkRecipeForAllergens(
  userId: string | undefined,
  ingredients: string[],
  steps?: Array<{ number: number; description: string }>
): Promise<AllergenDetectionResult> {
  const userTier = await getUserTier(userId);
  
  // Get user allergies from settings
  const { supabase } = await import('../config/supabase.js');
  let userAllergies: string[] = [];
  
  if (userId) {
    try {
      const { data } = await supabase
        .from('user_settings')
        .select('allergies')
        .eq('user_id', userId)
        .single();
      
      if (data?.allergies) {
        userAllergies = data.allergies;
      }
    } catch (error) {
      console.error('[Allergy Detection] Error fetching user allergies:', error);
    }
  }
  
  if (userAllergies.length === 0) {
    return {
      allergensDetected: [],
      hiddenSources: [],
      severity: 'low',
      warnings: [],
      safeAlternatives: [],
      unsafeIngredients: [],
      safetyNotes: ['No allergies specified in user profile.'],
      processingTimeMs: 0,
    };
  }
  
  // Route based on tier
  if (userTier === 'premium') {
    return detectAdvancedAllergens(ingredients, userAllergies, userTier);
  } else {
    return detectBasicAllergens(ingredients, userAllergies, userTier);
  }
}

/**
 * Validate recipe safety (Premium only)
 */
export async function validateRecipeSafety(
  userId: string | undefined,
  recipe: {
    ingredients: Array<{ name: string; quantity: number; unit: string }>;
    steps: Array<{ number: number; description: string }>;
  }
): Promise<RecipeSafetyCheck> {
  const userTier = await getUserTier(userId);
  
  if (userTier !== 'premium') {
    // Basic validation for Free/Guest
    const ingredients = recipe.ingredients.map(ing => ing.name);
    const detection = await checkRecipeForAllergens(userId, ingredients);
    
    return {
      isSafe: detection.allergensDetected.length === 0 && detection.hiddenSources.length === 0,
      allergensFound: detection.allergensDetected,
      hiddenAllergens: detection.hiddenSources,
      riskLevel: detection.severity === 'critical' ? 'critical' : 
                 detection.severity === 'high' ? 'high' :
                 detection.severity === 'moderate' ? 'moderate' : 'low',
      unsafeSteps: [],
      recommendations: detection.warnings,
      safeSubstitutions: detection.safeAlternatives.map(alt => ({
        original: '',
        replacement: alt,
        reason: 'Safe alternative for allergens',
      })),
    };
  }
  
  // Premium: Advanced validation
  const ingredients = recipe.ingredients.map(ing => ing.name);
  const detection = await checkRecipeForAllergens(userId, ingredients, recipe.steps);
  
  // Check steps for cross-contamination risks
  const unsafeSteps: Array<{ step: number; description: string; risk: string }> = [];
  for (const step of recipe.steps) {
    const lowerStep = step.description.toLowerCase();
    if (detection.allergensDetected.some(allergen => lowerStep.includes(allergen.toLowerCase()))) {
      unsafeSteps.push({
        step: step.number,
        description: step.description,
        risk: `Step contains ${detection.allergensDetected.join(' or ')}`,
      });
    }
  }
  
  return {
    isSafe: detection.allergensDetected.length === 0 && 
            detection.hiddenSources.length === 0 &&
            (!detection.crossReactivity || !detection.crossReactivity.detected),
    allergensFound: detection.allergensDetected,
    hiddenAllergens: detection.hiddenSources,
    riskLevel: detection.severity === 'critical' ? 'critical' :
               detection.severity === 'high' ? 'high' :
               detection.severity === 'moderate' ? 'moderate' : 'low',
    unsafeSteps,
    recommendations: [
      ...detection.warnings,
      ...detection.safetyNotes,
      ...(detection.crossReactivity?.explanation ? [detection.crossReactivity.explanation] : []),
    ],
    safeSubstitutions: detection.safeAlternatives.map(alt => ({
      original: '',
      replacement: alt,
      reason: 'Safe alternative',
    })),
  };
}

/**
 * Rewrite recipe to remove allergens (Premium only)
 */
export async function rewriteRecipeForAllergies(
  userId: string | undefined,
  recipe: {
    title: string;
    description: string;
    ingredients: Array<{ name: string; quantity: number; unit: string }>;
    steps: Array<{ number: number; description: string }>;
  },
  allergensToRemove: string[]
): Promise<{
  rewritten: boolean;
  recipe?: typeof recipe;
  substitutions: Array<{ original: string; replacement: string; reason: string }>;
  safetyNotes: string[];
}> {
  const userTier = await getUserTier(userId);
  
  if (userTier !== 'premium') {
    return {
      rewritten: false,
      substitutions: [],
      safetyNotes: ['Recipe rewriting is available in Premium tier only.'],
    };
  }
  
  // Premium: Use GPT-4o to rewrite recipe
  const modelConfig = await getAllergyDetectionModel(userTier);
  
  const prompt = `Rewrite this recipe to remove ALL allergens: ${allergensToRemove.join(', ')}

ORIGINAL RECIPE:
Title: ${recipe.title}
Description: ${recipe.description}

Ingredients:
${recipe.ingredients.map(ing => `- ${ing.quantity} ${ing.unit} ${ing.name}`).join('\n')}

Steps:
${recipe.steps.map(step => `${step.number}. ${step.description}`).join('\n')}

REQUIREMENTS:
1. Remove ALL ingredients containing: ${allergensToRemove.join(', ')}
2. Replace with safe alternatives that maintain recipe integrity
3. Check for hidden allergens (e.g., soy sauce contains soy + wheat)
4. Ensure no cross-contamination risks
5. Maintain flavor and texture where possible
6. Update cooking steps if needed
7. Verify ALL steps are safe

Return JSON:
{
  "title": "recipe title",
  "description": "recipe description",
  "ingredients": [
    {"name": "ingredient name", "quantity": 1, "unit": "cup"}
  ],
  "steps": [
    {"number": 1, "description": "step description"}
  ],
  "substitutions": [
    {"original": "original ingredient", "replacement": "replacement", "reason": "why"}
  ],
  "safetyNotes": ["safety note 1", "safety note 2"]
}`;

  try {
    if (!openai) {
      throw new Error('OpenAI not available');
    }
    
    const completion = await openai.chat.completions.create({
      model: modelConfig.primary,
      messages: [
        {
          role: 'system',
          content: 'You are an expert recipe developer specializing in allergen-free cooking. You must ensure 100% safety.',
        },
        {
          role: 'user',
          content: prompt,
        },
      ],
      temperature: 0.5,
      max_tokens: 3000,
      response_format: { type: 'json_object' },
    });
    
    const response = JSON.parse(completion.choices[0].message.content || '{}');
    
    return {
      rewritten: true,
      recipe: {
        title: response.title || recipe.title,
        description: response.description || recipe.description,
        ingredients: response.ingredients || recipe.ingredients,
        steps: response.steps || recipe.steps,
      },
      substitutions: response.substitutions || [],
      safetyNotes: response.safetyNotes || ['Recipe rewritten for allergen safety. Always double-check labels.'],
    };
  } catch (error: any) {
    console.error('[Recipe Rewrite] Error:', error);
    return {
      rewritten: false,
      substitutions: [],
      safetyNotes: ['Failed to rewrite recipe. Please manually check ingredients.'],
    };
  }
}

/**
 * Get debug info for allergy AI
 */
export async function getAllergyAIDebugInfo(
  userId: string | undefined,
  ingredients: string[]
): Promise<AllergyAIDebugInfo> {
  const startTime = Date.now();
  const userTier = await getUserTier(userId);
  const modelConfig = await getAllergyDetectionModel(userTier);
  
  const detection = await checkRecipeForAllergens(userId, ingredients);
  
  return {
    userTier,
    modelUsed: modelConfig.primary,
    fallbackUsed: null, // Would be set during actual detection
    allergensDetected: detection.allergensDetected,
    hiddenAllergens: detection.hiddenSources,
    crossReactivityDetected: detection.crossReactivity?.detected || false,
    unsafeIngredients: detection.unsafeIngredients,
    safeAlternatives: detection.safeAlternatives,
    safetyNotes: detection.safetyNotes,
    processingTimeMs: Date.now() - startTime,
  };
}

