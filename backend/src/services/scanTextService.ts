/**
 * Turning text a scan already produced into a structured product.
 *
 * The scan endpoints hand back text — a photo's OCR, a barcode lookup, a
 * nutrition label. Reading one product out of that text is the second half of
 * the same scan, and it used to be done by the client posting a hand-written
 * prompt to `/api/chat`. That spent a Holo Chat message on work that is not
 * conversation, on top of the `scan.*` counter the same user action had already
 * been charged to.
 *
 * The prompt lives here now, so the client names a product and not a model, and
 * the extraction runs on the scan's own allowance. Kept character-for-character
 * as the client sent it: the field list is what the caller parses.
 */

import { callOpenAI } from './aiService.js';
import { parseVisionJSON } from './visionService.js';
import { clipToTokens, estimateTokens, PROMPT_TOKEN_BUDGET } from './holoScopedContext.js';
import type { UserTier } from '../utils/userTier.js';

/**
 * One product as the model described it, with nothing filled in.
 *
 * A field the model omitted stays null rather than getting a default here: the
 * caller has its own fallbacks for every one of them, and inventing values at
 * this layer would hide from it that the model said nothing.
 */
export interface ClassifiedScanProduct {
  name: string | null;
  category: string | null;
  location: string | null;
  quantity: number | null;
  unit: string | null;
  expiration_date: string | null;
  is_open: boolean;
  price_per_unit: number | null;
}

/** Scanned text long past this is a scan that went wrong, not a product label. */
const MAX_TEXT_LENGTH = 4000;

const MAX_TOKENS = 600;

/** The scanned text, cut to what fits the call's input budget beside the prompt. */
function fitText(text: string): string {
  return clipToTokens(text.slice(0, MAX_TEXT_LENGTH), PROMPT_TOKEN_BUDGET - estimateTokens(buildPrompt('')));
}

function buildPrompt(text: string): string {
  return `Analyze this product information and return ONLY a JSON object with these exact fields: name, category (one of: vegetables_fruits, dairy_eggs, meat_fish_protein, grains_bakery, fats_oils, ready_meals_leftovers, sweets_snacks, grains_pasta, legumes_beans, spices_seasonings, baking, canned_goods_jars, drinks, oils_vinegar_sauces), location (one of: fridge, freezer, pantry, longTerm), quantity (number), unit (one of: g, kg, ml, L, pieces, cups, tbsp, tsp), expiration_date (YYYY-MM-DD or null), is_open (boolean), price_per_unit (number or null). Product info: ${text}`;
}

/**
 * One call on the primary model, for every tier.
 *
 * Only Premium reaches a model at all — the paid-call guard refuses the rest —
 * and the router already owns the retry and the second model, so a ladder of
 * attempts here would only bill a failed request twice.
 */
async function complete(prompt: string): Promise<string> {
  return callOpenAI(prompt, { temperature: 0.2, maxTokens: MAX_TOKENS });
}

/**
 * Read one product out of scanned text, or null when the model answered with
 * something that is not a product object.
 *
 * Null rather than a throw for an unusable answer: the caller falls back to its
 * own keyword classification, and a model that returned prose is not an error
 * worth failing the scan over.
 */
export async function classifyProductFromText(
  text: string,
  userTier: UserTier,
): Promise<ClassifiedScanProduct | null> {
  const trimmed = (text ?? '').trim();
  if (!trimmed) return null;

  const raw = await complete(buildPrompt(fitText(trimmed)));
  const parsed = parseVisionJSON(raw);

  // `parseVisionJSON` answers with { rawText } when it could not find JSON.
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || 'rawText' in parsed) {
    return null;
  }

  return {
    name: typeof parsed.name === 'string' ? parsed.name : null,
    category: typeof parsed.category === 'string' ? parsed.category : null,
    location: typeof parsed.location === 'string' ? parsed.location : null,
    quantity: typeof parsed.quantity === 'number' ? parsed.quantity : null,
    unit: typeof parsed.unit === 'string' ? parsed.unit : null,
    expiration_date: typeof parsed.expiration_date === 'string' ? parsed.expiration_date : null,
    is_open: parsed.is_open === true,
    price_per_unit: typeof parsed.price_per_unit === 'number' ? parsed.price_per_unit : null,
  };
}
