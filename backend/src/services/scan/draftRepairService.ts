/**
 * Draft Repair Service for HOLO Scan
 * 
 * Attempts exactly 1 repair using Gemini text model when draft validation fails.
 * Repairs: location/category mismatch, invalid units, date format issues.
 */

import { analyzeImageWithVision, parseVisionJSON } from '../visionService.js';
import type { UserTier } from '../../utils/userTier.js';
import {
  type AddItemDraft,
  type Location,
  type Category,
  AddItemDraftSchema,
  CategoryByLocation,
  validateDraftLocationCategory,
} from '../../types/addItemSchemas.js';
import { normalizeToUiUnit } from './unitNormalizeUI.js';
import { clipToTokens, estimateTokens, PROMPT_TOKEN_BUDGET } from '../holoScopedContext.js';

/**
 * Repair prompt for Gemini
 */
export function buildRepairPrompt(draft: Partial<AddItemDraft>, validationErrors: string[]): string {
  const allowedLocations = ['Fridge', 'Freezer', 'Pantry', 'Long-term'];
  const categoryMap = JSON.stringify(CategoryByLocation);
  const rules = repairRules(allowedLocations, categoryMap);
  const errors = validationErrors.join('\n');
  // The draft is what gives way when the call would pass the input budget.
  const draftJson = clipToTokens(
    JSON.stringify(draft),
    PROMPT_TOKEN_BUDGET - estimateTokens(rules) - estimateTokens(errors) - 40,
  );

  return `You are a food inventory data fixer. Fix this item draft that failed validation.

CURRENT DRAFT:
${draftJson}

VALIDATION ERRORS:
${errors}
${rules}`;
}

function repairRules(allowedLocations: string[], categoryMap: string): string {
  return `
RULES:
1. location MUST be one of: ${allowedLocations.join(', ')}
2. category MUST be valid for the chosen location. Valid categories per location:
${categoryMap}
3. unit MUST be one of: pcs, kg, ml, L (NO grams - convert grams to kg by dividing by 1000)
4. expires_on MUST be YYYY-MM-DD format or null
5. quantity MUST be a positive number
6. name MUST be 1-120 characters

Fix the draft to pass validation. Return ONLY valid JSON with the corrected draft.
Keep fields that are already valid unchanged.

RESPOND WITH ONLY THE FIXED JSON OBJECT:`;
}

/**
 * Attempt to repair a draft using AI
 * Returns null if repair fails
 */
export async function repairDraftWithAI(
  draft: Partial<AddItemDraft>,
  validationErrors: string[],
  userTier: UserTier
): Promise<AddItemDraft | null> {
  try {
    const prompt = buildRepairPrompt(draft, validationErrors);
    
    // Use vision service with no image (text-only mode)
    const result = await analyzeImageWithVision(
      prompt,
      '', // Empty image = text-only mode
      userTier,
      {
        temperature: 0.1,
        maxTokens: 500,
      }
    );
    
    const parsed = parseVisionJSON(result.text || '{}');
    
    if (!parsed || typeof parsed !== 'object') {
      console.warn('[DraftRepair] AI returned invalid JSON');
      return null;
    }
    
    // Normalize unit if needed
    if (parsed.unit && parsed.quantity) {
      const normalized = normalizeToUiUnit({ value: parsed.quantity, unit: parsed.unit });
      parsed.quantity = normalized.value;
      parsed.unit = normalized.unit;
    }
    
    // Validate the repaired draft
    const repaired = AddItemDraftSchema.safeParse(parsed);
    
    if (!repaired.success) {
      console.warn('[DraftRepair] AI repair still fails validation:', repaired.error.issues);
      return null;
    }
    
    // Validate location-category pairing
    if (!validateDraftLocationCategory(repaired.data)) {
      console.warn('[DraftRepair] AI repair has invalid location-category pair');
      return null;
    }
    
    console.log('[DraftRepair] Successfully repaired draft');
    return repaired.data;
    
  } catch (error: any) {
    console.warn('[DraftRepair] AI repair failed:', error.message);
    return null;
  }
}

/**
 * Attempt to repair a draft using rule-based fallback (no AI call)
 * More reliable but less flexible
 */
export function repairDraftRuleBased(draft: Partial<AddItemDraft>): AddItemDraft | null {
  try {
    const repaired = { ...draft };
    
    // Fix location if invalid
    if (!repaired.location || !['Fridge', 'Freezer', 'Pantry', 'Long-term'].includes(repaired.location)) {
      repaired.location = 'Pantry';
    }
    
    // Fix category if invalid for location
    const allowedCategories = CategoryByLocation[repaired.location as Location] as readonly string[];
    if (!repaired.category || !allowedCategories.includes(repaired.category)) {
      repaired.category = allowedCategories[0] as Category;
    }
    
    // Fix unit if invalid
    if (!repaired.unit || !['pcs', 'kg', 'ml', 'L'].includes(repaired.unit)) {
      const rawUnit = repaired.unit as string | undefined;
      if (rawUnit === 'g') {
        repaired.quantity = (repaired.quantity || 1) / 1000;
        repaired.unit = 'kg';
      } else if (rawUnit === 'l' || rawUnit === 'liter') {
        repaired.unit = 'L';
      } else {
        repaired.unit = 'pcs';
      }
    }
    
    // Ensure quantity is positive
    if (!repaired.quantity || repaired.quantity <= 0) {
      repaired.quantity = 1;
    }
    
    // Ensure name exists
    if (!repaired.name || repaired.name.length === 0) {
      repaired.name = 'Unknown Item';
    }
    
    // Truncate name if too long
    if (repaired.name.length > 120) {
      repaired.name = repaired.name.slice(0, 117) + '...';
    }
    
    // Fix date format
    if (repaired.expires_on) {
      const dateMatch = String(repaired.expires_on).match(/(\d{4})-(\d{2})-(\d{2})/);
      if (dateMatch) {
        repaired.expires_on = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
      } else {
        repaired.expires_on = null;
      }
    }
    
    // Reduce confidence since we had to repair
    repaired.confidence = Math.min((repaired.confidence || 0.5) * 0.7, 0.6);
    
    // Validate final result
    const result = AddItemDraftSchema.safeParse(repaired);
    
    if (!result.success) {
      console.warn('[DraftRepair] Rule-based repair still fails:', result.error.issues);
      return null;
    }
    
    if (!validateDraftLocationCategory(result.data)) {
      console.warn('[DraftRepair] Rule-based repair has invalid location-category');
      return null;
    }
    
    return result.data;
    
  } catch (error: any) {
    console.warn('[DraftRepair] Rule-based repair failed:', error.message);
    return null;
  }
}

/**
 * Main repair function - tries AI first, falls back to rule-based
 * Only makes exactly 1 AI attempt as per spec
 */
export async function repairDraft(
  draft: Partial<AddItemDraft>,
  validationErrors: string[],
  userTier: UserTier,
  useAI: boolean = true
): Promise<{ repaired: AddItemDraft | null; method: 'ai' | 'rules' | 'failed' }> {
  // Try AI repair first (exactly 1 attempt)
  if (useAI) {
    const aiRepaired = await repairDraftWithAI(draft, validationErrors, userTier);
    if (aiRepaired) {
      return { repaired: aiRepaired, method: 'ai' };
    }
  }
  
  // Fall back to rule-based repair
  const rulesRepaired = repairDraftRuleBased(draft);
  if (rulesRepaired) {
    return { repaired: rulesRepaired, method: 'rules' };
  }
  
  return { repaired: null, method: 'failed' };
}

