/**
 * Shopping List AI Service
 * Tier-based AI processing for shopping list items with normalization, merging, and categorization
 */

import { callGemini, openai } from './aiService.js';
import type { UserTier } from '../utils/userTier.js';
import { hasAiConsent } from '../utils/aiConsent.js';
import { supabase } from '../config/supabase.js';
import { getLanguageName, isSupportedLanguage } from '../utils/languageDetection.js';
import { fitScopedContent } from './holoScopedContext.js';

export interface ShoppingListItemInput {
  name: string;
  quantity?: number;
  unit?: string;
  category?: string;
  source: 'manual' | 'recipe' | 'scan_photo' | 'barcode' | 'receipt' | 'quick_add';
  metadata?: Record<string, any>;
}

export interface ProcessedShoppingItem {
  name: string;
  quantity: number;
  unit: string;
  category: string;
  source: string;
  aiConfidence?: number;
  metadata?: Record<string, any>;
}

export interface ShoppingListAIResult {
  items: ProcessedShoppingItem[];
  itemsAdded: number;
  itemsMerged: number;
  categoriesAssigned: number;
  processingTimeMs: number;
  modelUsed: string;
  fallbackUsed?: string;
}

interface ProcessingMetrics {
  startTime: number;
  modelUsed: string;
  fallbackUsed?: string;
  itemsAdded: number;
  itemsMerged: number;
  categoriesAssigned: number;
}

/**
 * Normalise shopping list items. Premium uses a model; nobody else does.
 *
 * This function is on the app's busiest write path — the shopping list store calls
 * it every time items are added — and it used to route free users to gpt-4o-mini
 * or Gemini Flash. A few hundredths of a cent per call is nothing until you
 * multiply it by every item every free user ever adds, which is exactly the shape
 * of cost the "Free and Standard cost us nothing" rule exists to remove.
 *
 * Free and Standard now take the same deterministic path guests always did:
 * capitalise, default the unit, keep the category the client sent. What they lose
 * is model-assisted merging of near-duplicates and category inference for items
 * the client could not categorise — which is a Premium nicety, not the feature.
 *
 * A Premium user who has not allowed AI takes that path too. `/process` is what
 * the shopping list store calls on every add, so refusing it at the route would
 * stop them adding anything at all; the item names are what would have been sent,
 * and not sending them costs the same Premium nicety instead of the feature.
 */
export async function normalizeShoppingItems(
  items: ShoppingListItemInput[],
  userTier: UserTier,
  userId?: string,
  existingItems?: ProcessedShoppingItem[]
): Promise<ShoppingListAIResult> {
  const metrics: ProcessingMetrics = {
    startTime: Date.now(),
    modelUsed: '',
    itemsAdded: 0,
    itemsMerged: 0,
    categoriesAssigned: 0,
  };

  // Plan first, so the consent read only happens for the callers who could have
  // reached a model anyway. Everyone else answers exactly as they did before.
  if (userTier !== 'premium' || !(await hasAiConsent(userId))) {
    return processDeterministic(items, metrics, existingItems);
  }

  return processPremiumTier(items, metrics, userId, existingItems);
}

/**
 * The no-model path: capitalise, default the unit, keep the client's category.
 *
 * Named for what it is rather than for who gets it. It was `processGuestTier` and
 * reported `modelUsed: 'groq-llama-mini'`, a model it has never called — which is
 * how a free user's list could look AI-processed in the logs while nothing had
 * touched it, and made the real free-tier model calls harder to spot.
 */
async function processDeterministic(
  items: ShoppingListItemInput[],
  metrics: ProcessingMetrics,
  existingItems?: ProcessedShoppingItem[]
): Promise<ShoppingListAIResult> {
  metrics.modelUsed = 'deterministic';

  const processed: ProcessedShoppingItem[] = items.map(normalizeWithoutModel);

  metrics.itemsAdded = processed.length;
  metrics.categoriesAssigned = processed.filter((item) => item.category !== 'vegetables_fruits').length;

  return {
    items: processed,
    itemsAdded: metrics.itemsAdded,
    itemsMerged: 0, // No model, so no merging of near-duplicates
    categoriesAssigned: metrics.categoriesAssigned,
    processingTimeMs: Date.now() - metrics.startTime,
    modelUsed: metrics.modelUsed,
  };
}

/** Basic normalization: capitalize first letter, trim whitespace. */
function normalizeWithoutModel(item: ShoppingListItemInput): ProcessedShoppingItem {
  const normalizedName = item.name.trim().charAt(0).toUpperCase() + item.name.trim().slice(1).toLowerCase();

  return {
    name: normalizedName,
    quantity: item.quantity || 1,
    unit: item.unit || 'pieces',
    category: item.category || 'vegetables_fruits',
    source: item.source,
    metadata: item.metadata,
  };
}

/**
 * Premium tier processing: one model call. The shared OpenAI client answers it
 * with the primary (gpt-4o-mini if Luna fails), so there is no second attempt here.
 */
async function processPremiumTier(
  items: ShoppingListItemInput[],
  metrics: ProcessingMetrics,
  userId?: string,
  existingItems?: ProcessedShoppingItem[]
): Promise<ShoppingListAIResult> {
  try {
    if (openai) {
      metrics.modelUsed = 'gpt-4o-mini';
      return {
        ...(await processWithOpenAI(items, userId, existingItems, true)),
        processingTimeMs: Date.now() - metrics.startTime,
        modelUsed: metrics.modelUsed,
      };
    }
    
    // Fallback to Gemini if OpenAI not available
    metrics.modelUsed = 'gemini-flash';
    return {
      ...(await processWithGemini(items, userId, existingItems, true)),
      processingTimeMs: Date.now() - metrics.startTime,
      modelUsed: metrics.modelUsed,
    };
  } catch (error) {
    console.error('[Shopping List AI] Premium tier error:', error);
    // Fallback to the no-model path. Includes a spend refusal: a Premium user
    // whose AI budget is gone gets their list normalised deterministically rather
    // than an error on a write they have already made.
    return processDeterministic(items, metrics, existingItems);
  }
}

/**
 * Process items with OpenAI
 */
async function processWithOpenAI(
  items: ShoppingListItemInput[],
  userId?: string,
  existingItems?: ProcessedShoppingItem[],
  isPremium: boolean = false
): Promise<Omit<ShoppingListAIResult, 'processingTimeMs' | 'modelUsed' | 'fallbackUsed'>> {
  if (!openai) throw new Error('OpenAI not available');

  const inventory = isPremium && userId ? await inventoryNamesForPrompt(userId) : [];
  const { prompt, sent, rest } = fitNormalizationPrompt(NORMALIZATION_SYSTEM_PROMPT, items, existingItems, inventory, isPremium);

  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      {
        role: 'system',
        content: NORMALIZATION_SYSTEM_PROMPT,
      },
      {
        role: 'user',
        content: prompt,
      },
    ],
    temperature: 0.3,
    response_format: { type: 'json_object' },
  });

  const response = JSON.parse(completion.choices[0].message.content || '{}');

  return {
    items: [...(response.items || []), ...rest.map(normalizeWithoutModel)],
    itemsAdded: (response.itemsAdded || sent.length) + rest.length,
    itemsMerged: response.itemsMerged || 0,
    categoriesAssigned: response.categoriesAssigned || 0,
  };
}

const NORMALIZATION_SYSTEM_PROMPT = 'You are a shopping list AI assistant. Process and normalize shopping list items. Return ONLY valid JSON.';

/**
 * The most new items one normalisation call rewrites. Its answer repeats each
 * of them, so more would run into the 1,200-token completion roof the billing
 * wrapper applies (PAID_CALL_LIMITS.maxOutputTokens); the rest are normalised
 * without the model.
 */
export const NORMALIZE_MAX_ITEMS = 20;

/**
 * The normalisation prompt inside the input budget. Fridge names go first, then
 * the names already on the list, then new items from the end — those are
 * returned in `rest` for the no-model path.
 */
export function fitNormalizationPrompt(
  systemPrompt: string,
  items: ShoppingListItemInput[],
  existingItems: ProcessedShoppingItem[] | undefined,
  inventory: string[],
  isPremium: boolean
): { prompt: string; sent: ShoppingListItemInput[]; rest: ShoppingListItemInput[] } {
  const sent = items.slice(0, NORMALIZE_MAX_ITEMS);
  const existing = (existingItems ?? []).map((item) => item.name);
  const fridge = [...inventory];
  const prompt = fitScopedContent(systemPrompt, () => buildNormalizationPrompt(sent, existing, fridge, isPremium), [
    () => fridge.pop() !== undefined,
    () => existing.pop() !== undefined,
    () => sent.length > 1 && sent.pop() !== undefined,
  ]);
  return { prompt, sent, rest: items.slice(sent.length) };
}

/**
 * Process items with Gemini
 */
async function processWithGemini(
  items: ShoppingListItemInput[],
  userId?: string,
  existingItems?: ProcessedShoppingItem[],
  isPremium: boolean = false
): Promise<Omit<ShoppingListAIResult, 'processingTimeMs' | 'modelUsed' | 'fallbackUsed'>> {
  const { prompt, sent, rest } = fitNormalizationPrompt('', items, existingItems, [], isPremium);

  const response = await callGemini(prompt, {
    temperature: 0.3,
    maxTokens: 2000,
    jsonMode: true,
  });

  let jsonText = response.trim();
  if (jsonText.startsWith('```json')) {
    jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
  } else if (jsonText.startsWith('```')) {
    jsonText = jsonText.replace(/```\n?/g, '');
  }

  const result = JSON.parse(jsonText);
  
  return {
    items: [...(result.items || []), ...rest.map(normalizeWithoutModel)],
    itemsAdded: (result.itemsAdded || sent.length) + rest.length,
    itemsMerged: result.itemsMerged || 0,
    categoriesAssigned: result.categoriesAssigned || 0,
  };
}

/**
 * Build normalization prompt for AI
 */
function buildNormalizationPrompt(
  items: ShoppingListItemInput[],
  existingNames: string[],
  inventory: string[],
  isPremium: boolean
): string {
  const validCategories = [
    'vegetables_fruits', 'dairy_eggs', 'meat_fish_protein', 'grains_bakery',
    'fats_oils', 'ready_meals_leftovers', 'sweets_snacks',
    'grains_pasta', 'legumes_beans', 'spices_seasonings', 'baking',
    'canned_goods_jars', 'drinks', 'oils_vinegar_sauces'
  ];

  let prompt = `Normalize and process these shopping list items:

INPUT ITEMS (name — quantity unit, category, source):
${items.map((item) => `- ${item.name} — ${item.quantity ?? '?'} ${item.unit ?? ''}, ${item.category ?? '?'}, ${item.source}`).join('\n')}

${existingNames.length > 0 ? `EXISTING ITEMS IN LIST: ${existingNames.join(', ')}
` : ''}

${inventory.length > 0 ? `USER INVENTORY (for reference): ${inventory.join(', ')}
` : ''}

TASKS:
1. Extract SHORT, CLEAN product names only. Remove all preparation details (cooked, diced, chopped, sliced, нарізана, приготована, etc.), embedded quantities, and units from the name. Examples: "Cooked chicken breast, diced - 450g" → "Chicken breast", "Нут, зціджений" → "Нут", "Fresh parsley, finely chopped" → "Parsley". The name field must contain ONLY the product name, nothing else.
2. Normalize item names (handle pluralization: tomato → tomatoes, apple → apples)
3. Handle synonyms (bell pepper → capsicum, etc.)
4. Convert units to standard form (100g → 0.1 kg if needed, ml → ml, L → L, pcs → pieces)
5. Merge duplicates (e.g., "milk 1L" + "milk 500ml" → "Milk 1.5 L")
6. Assign categories from this list: ${validCategories.join(', ')}
7. Infer missing quantities (default to 1 if not specified)
7. ${isPremium ? 'For premium: Suggest healthy alternatives, optimize quantities, check inventory overlap' : 'Keep it simple'}

${isPremium ? `
PREMIUM ENHANCEMENTS:
- Check inventory and remove items already owned in sufficient quantity
- Suggest healthy alternatives where appropriate
- Optimize quantities based on typical usage
- Group related items
` : ''}

Return JSON in this format:
{
  "items": [
    {
      "name": "normalized name",
      "quantity": number,
      "unit": "standard unit",
      "category": "valid_category",
      "source": "original source",
      "aiConfidence": 0.0-1.0
    }
  ],
  "itemsAdded": number,
  "itemsMerged": number,
  "categoriesAssigned": number
}`;

  return prompt;
}

export type AISuggestionMode = 'cheaper' | 'balanced' | 'premium' | 'weekly' | 'essentials';

export interface AISuggestionInput {
  mode: AISuggestionMode;
  currentItems: Array<{ name: string; quantity: number; unit: string; category: string }>;
  budget?: number | null;
  currency: string;
  language: string;
}

export interface AISuggestionResultItem {
  name: string;
  quantity: number;
  unit: string;
  category: string;
  action: 'keep' | 'add' | 'remove' | 'replace';
  replaces?: string;
  reason?: string;
}

export interface AISuggestionResult {
  mode: AISuggestionMode;
  summary: string;
  items: AISuggestionResultItem[];
  estimatedSavings?: string;
  modelUsed: string;
  processingTimeMs: number;
}

const MODE_INSTRUCTIONS: Record<AISuggestionMode, string> = {
  cheaper: `GOAL: Optimize this shopping list for LOWER COST while keeping it useful.
- Replace premium/expensive items with cheaper alternatives where possible.
- Remove luxury or non-essential items.
- Keep essential nutrition and meal coverage.
- Suggest store-brand or generic alternatives.
- Preserve the overall meal plan intent.`,
  balanced: `GOAL: Create a BALANCED shopping list with good value and reasonable quality.
- Keep a mix of affordable and quality items.
- Don't go cheapest, don't go premium.
- Ensure good nutritional balance.
- Adjust quantities to practical amounts.
- Keep the list practical and useful for everyday cooking.`,
  premium: `GOAL: Upgrade this shopping list to PREMIUM quality.
- Suggest higher-quality or organic alternatives where appropriate.
- Add premium ingredients that elevate meals.
- Keep it realistic - premium doesn't mean extravagant.
- Upgrade protein sources, fresh produce, and key ingredients.
- Ensure the list still makes practical sense.`,
  weekly: `GOAL: Transform this into a COMPLETE WEEKLY shopping plan.
- Ensure the list covers breakfast, lunch, dinner, and snacks for a week.
- Add missing staples needed for a full week of cooking.
- Balance proteins, carbs, vegetables, and fruits across the week.
- Include pantry staples that might be running low.
- Keep portions realistic for 1-2 people unless the list suggests more.`,
  essentials: `GOAL: Reduce this list to ESSENTIALS ONLY.
- Keep only the most necessary items.
- Remove snacks, luxury items, and non-essential extras.
- Prioritize proteins, vegetables, grains, and dairy basics.
- Remove duplicates or items that serve the same purpose.
- Aim for a minimal but nutritionally adequate list.`,
};

/**
 * Spell the target language out by name for the prompt. A bare code ("ua",
 * "lt") is not reliably understood by the model, which is how English summaries
 * and reasons ended up in the shopping chat. Also accepts the client's `uk`,
 * which i18n uses for Ukrainian plural rules.
 */
function resolveLanguageName(code: string): string {
  const base = String(code || 'en').toLowerCase().split(/[-_]/)[0];
  const normalized = base === 'uk' ? 'ua' : base;
  return isSupportedLanguage(normalized) ? getLanguageName(normalized) : 'English';
}

/**
 * The shopping list UI shows quantity as a simple purchase count ("× N").
 * The AI sometimes returns weight/volume amounts (e.g. rice 500 g, cheese 200 g)
 * which then render as the nonsensical "× 500". Convert any such amount into a
 * realistic pack count so the suggestions always make sense.
 */
function normalizeShoppingQuantity(
  quantity: number,
  unit: string
): { quantity: number; unit: string } {
  const u = String(unit || 'pieces').trim().toLowerCase();
  let q = Number(quantity);
  if (!Number.isFinite(q) || q <= 0) q = 1;

  // Grams / millilitres are never a purchase count → buy one pack.
  if (u === 'g' || u === 'gram' || u === 'grams' || u === 'ml') {
    return { quantity: 1, unit: 'pieces' };
  }

  // Weight/volume by kg or L: keep a small whole amount to buy.
  if (u === 'kg' || u === 'l' || u === 'liter' || u === 'litre') {
    const normalizedUnit = u === 'kg' ? 'kg' : 'L';
    return { quantity: Math.max(1, Math.min(Math.round(q), 20)), unit: normalizedUnit };
  }

  // Everything else is a countable pack/item. A count above ~48 is almost
  // certainly a weight the model mislabelled as "pieces" → collapse to one pack.
  if (q > 48) {
    return { quantity: 1, unit: 'pieces' };
  }
  return { quantity: Math.max(1, Math.round(q)), unit: 'pieces' };
}

export async function generateAISuggestions(
  input: AISuggestionInput,
  userId?: string
): Promise<AISuggestionResult> {
  const startTime = Date.now();

  if (!openai) throw new Error('OpenAI not available');

  const validCategories = [
    'vegetables_fruits', 'dairy_eggs', 'meat_fish_protein', 'grains_bakery',
    'fats_oils', 'ready_meals_leftovers', 'sweets_snacks',
    'grains_pasta', 'legumes_beans', 'spices_seasonings', 'baking',
    'canned_goods_jars', 'drinks', 'oils_vinegar_sauces'
  ];

  const inventory = userId ? await inventoryNamesForPrompt(userId) : [];
  const listed = [...input.currentItems];
  const fridge = [...inventory];

  const langName = resolveLanguageName(input.language);
  const systemPrompt = `You are a shopping list optimization AI. Return ONLY valid JSON. Never include markdown formatting. Write every user-visible string (item names, summary, savings note, reasons) in ${langName} — only the "action", "category" and "unit" codes stay in English.`;

  const render = () => {
    const hidden = input.currentItems.length - listed.length;
    return `You are a smart shopping list optimizer. Analyze the current shopping list and apply the optimization goal below.

CURRENT SHOPPING LIST (number. name — quantity unit, category):
${listed.map((item, i) => `${i + 1}. ${item.name} — ${item.quantity} ${item.unit}, ${item.category}`).join('\n')}${hidden > 0 ? `\n(${hidden} more items stay as they are)` : ''}

${input.budget ? `USER BUDGET: ${input.budget} ${input.currency}` : ''}

${fridge.length > 0 ? `USER HOME INVENTORY (items they already have): ${fridge.join(', ')}` : ''}

LANGUAGE: ${langName}. Every string the user reads must be written in ${langName}: item names, "summary", "estimatedSavings" and each item's "reason". Never leave any of them in English unless ${langName} is English, and never mix languages inside one string. The instructions below are in English for you only — do not copy their wording into your answer, write it yourself in ${langName}.
MACHINE VALUES (keep exactly as the English codes listed below, never translate): "action", "category", "unit".

${MODE_INSTRUCTIONS[input.mode]}

RULES:
- List ONLY what changes, at most ${SUGGESTION_MAX_CHANGES} items: "add" (new item), "remove" (item to drop), or "replace" (upgraded/downgraded item - include "replaces" field with original item name). Never list an item that stays; the app keeps every item you do not mention.
- For "remove" and "replace" give "ref": the item's number in CURRENT SHOPPING LIST.
- Use ONLY these categories: ${validCategories.join(', ')}
- Item names must be SHORT and CLEAN product names only.
- Exception to the LANGUAGE rule: for a "remove" item's "name" and for any "replaces" value, copy the name EXACTLY as it appears in CURRENT SHOPPING LIST — character for character, not translated or reworded. The app matches those against the stored list, so a rewritten name silently drops the change. Only names of items you newly add or upgrade to are written in ${langName}.
- QUANTITY = how many packs/units to BUY, as a small whole number (a COUNT), typically between 1 and 12. It is NOT a weight or volume. Examples: Rice -> 1 (one bag), Cheese -> 1 (one block), Eggs -> 12, Tomatoes -> 4, Milk -> 2 (two cartons).
- NEVER output weight/volume amounts as the quantity (e.g. do NOT write 500 for rice or 200 for cheese). Convert everything to a realistic purchase count.
- Prefer unit "pieces" for anything sold as a pack/item. Only use kg or L for items genuinely bought loose by weight/volume, and even then keep the number small and realistic (e.g. 1 or 2).
- Unit must be one of: pieces, kg, L (avoid g and ml — round up to a whole pack instead).

Return ONLY valid JSON in this exact format:
{
  "summary": "Brief 1-2 sentence summary of what changed and why, written in ${langName}",
  "items": [
    {
      "name": "Product name in ${langName}",
      "quantity": 1,
      "unit": "pieces",
      "category": "valid_category",
      "action": "add|remove|replace",
      "ref": "number in CURRENT SHOPPING LIST if action is remove or replace",
      "replaces": "original item name if action is replace",
      "reason": "short reason for the change, written in ${langName}"
    }
  ],
  "estimatedSavings": "optional short note about savings or value change, written in ${langName}"
}`;
  };

  const prompt = fitScopedContent(systemPrompt, render, [
    () => fridge.pop() !== undefined,
    () => listed.length > 1 && listed.pop() !== undefined,
  ]);

  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: prompt },
    ],
    temperature: 0.4,
    response_format: { type: 'json_object' },
  });

  const response = JSON.parse(completion.choices[0].message.content || '{}');
  const category = (value: unknown) => (validCategories.includes(value as string) ? (value as string) : 'vegetables_fruits');

  return {
    mode: input.mode,
    summary: response.summary || '',
    items: withUntouchedKept(
      input.currentItems,
      listed.length,
      (Array.isArray(response.items) ? response.items : []).slice(0, SUGGESTION_MAX_CHANGES).map((item: any) => {
        const normalized = normalizeShoppingQuantity(item.quantity, item.unit);
        return {
          name: item.name || '',
          quantity: normalized.quantity,
          unit: normalized.unit,
          category: category(item.category),
          action: ['keep', 'add', 'remove', 'replace'].includes(item.action) ? item.action : 'keep',
          ref: item.ref,
          replaces: item.replaces,
          reason: item.reason,
        };
      }),
    ).map((item) => (item.action === 'keep' ? { ...item, category: category(item.category) } : item)),
    estimatedSavings: response.estimatedSavings,
    modelUsed: 'gpt-4o-mini',
    processingTimeMs: Date.now() - startTime,
  };
}

/**
 * The most changes one suggestion answer carries. The answer lists changes
 * only, so it stays well under the 1,200-token completion roof the billing
 * wrapper applies (PAID_CALL_LIMITS.maxOutputTokens).
 */
export const SUGGESTION_MAX_CHANGES = 10;

/**
 * The whole list the app applies, in list order: each item the model changed
 * becomes its change, every other item comes back as "keep". The app reads an
 * answer with any "keep" as the complete list ("Replace list" re-adds it, the
 * chat drops what it leaves out), so an item the prompt had no room for must
 * still be in it. A removal or replacement found by `ref` (or by name) carries
 * the stored name, which is what the app matches against.
 */
export function withUntouchedKept(
  currentItems: AISuggestionInput['currentItems'],
  shown: number,
  changes: Array<AISuggestionResultItem & { ref?: unknown }>,
): AISuggestionResultItem[] {
  const byPosition = new Map<number, AISuggestionResultItem[]>();
  const rest: AISuggestionResultItem[] = [];
  const indexOf = (ref: unknown, name: string | undefined): number => {
    const n = Number(ref);
    if (Number.isInteger(n) && n >= 1 && n <= shown) return n - 1;
    const key = String(name ?? '').trim().toLowerCase();
    return key ? currentItems.findIndex((item) => item.name.trim().toLowerCase() === key) : -1;
  };

  for (const { ref, ...change } of changes) {
    if (change.action === 'keep') continue;
    const at = change.action === 'remove' ? indexOf(ref, change.name) : change.action === 'replace' ? indexOf(ref, change.replaces) : -1;
    if (at < 0) {
      rest.push(change);
      continue;
    }
    const stored = currentItems[at].name;
    const resolved = change.action === 'remove' ? { ...change, name: stored } : { ...change, replaces: stored };
    byPosition.set(at, [...(byPosition.get(at) ?? []), resolved]);
  }

  return [
    ...currentItems.flatMap((item, i) => byPosition.get(i) ?? [{ ...item, action: 'keep' as const }]),
    ...rest,
  ];
}

/**
 * Fridge names for a shopping prompt, soonest to expire first and then the
 * newest, so the names a trimmed prompt keeps are the ones that matter most.
 */
async function inventoryNamesForPrompt(userId: string): Promise<string[]> {
  const { data } = await supabase
    .from('inventory_items')
    .select('name, quantity, unit')
    .eq('user_id', userId)
    .order('expiration_date', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(200);
  return (data ?? [])
    .filter((row: any) => String(row.name ?? '').trim())
    .map((row: any) => `${String(row.name).trim()}${row.quantity != null ? ` (${row.quantity}${row.unit ? ` ${row.unit}` : ''})` : ''}`);
}

/**
 * Merge processed items with existing shopping list items
 */
export function mergeShoppingItems(
  newItems: ProcessedShoppingItem[],
  existingItems: ProcessedShoppingItem[]
): ProcessedShoppingItem[] {
  const mergedMap = new Map<string, ProcessedShoppingItem>();

  // Add existing items to map
  existingItems.forEach((item) => {
    const key = item.name.toLowerCase().trim();
    mergedMap.set(key, { ...item });
  });

  // Merge new items
  newItems.forEach((item) => {
    const key = item.name.toLowerCase().trim();
    const existing = mergedMap.get(key);

    if (existing && existing.unit === item.unit) {
      // Merge quantities
      existing.quantity += item.quantity;
      // Keep highest confidence
      if (item.aiConfidence && (!existing.aiConfidence || item.aiConfidence > existing.aiConfidence)) {
        existing.aiConfidence = item.aiConfidence;
      }
    } else {
      // Add new item
      mergedMap.set(key, { ...item });
    }
  });

  return Array.from(mergedMap.values());
}

