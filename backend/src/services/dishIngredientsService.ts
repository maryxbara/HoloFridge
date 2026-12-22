/**
 * "What do you want to cook?" on Shopping (N1/N2, 7 Dec 2026).
 *
 * The app answers from the recipe library first, with no model. Only when the
 * library has nothing for the dish does a Premium member reach this: one short
 * model call that lists the ingredients of that dish for the requested
 * servings. The route gates it (consent + `shopping.ai_suggestions`, Premium
 * only), and the app labels every amount from here as an estimate.
 */

import { openai } from './aiService.js';
import { getLanguageName, isSupportedLanguage } from '../utils/languageDetection.js';

export interface DishIngredient {
  name: string;
  quantity: number | null;
  unit: string | null;
  category: string;
}

export interface DishIngredientsResult {
  /** The dish as the model understood it, in the member's language. */
  title: string;
  servings: number;
  ingredients: DishIngredient[];
  /** False when the text did not name a dish (the app then shows its empty state). */
  isDish: boolean;
  modelUsed: string;
}

const VALID_CATEGORIES = [
  'vegetables_fruits', 'dairy_eggs', 'meat_fish_protein', 'grains_bakery',
  'fats_oils', 'ready_meals_leftovers', 'sweets_snacks',
  'grains_pasta', 'legumes_beans', 'spices_seasonings', 'baking',
  'canned_goods_jars', 'drinks', 'oils_vinegar_sauces',
];
const VALID_UNITS = ['g', 'kg', 'ml', 'l', 'pcs', 'tbsp', 'tsp', 'cup', 'clove', 'bunch', 'can', 'pinch'];

/** Most ingredients a dish answer carries; keeps the completion small. */
export const DISH_MAX_INGREDIENTS = 20;

function languageName(code: string): string {
  const base = String(code || 'en').toLowerCase().split(/[-_]/)[0];
  const normalized = base === 'uk' ? 'ua' : base;
  return isSupportedLanguage(normalized) ? getLanguageName(normalized) : 'English';
}

export function clampServings(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 20) : 4;
}

/** Shapes a model answer into the response, dropping anything malformed. */
export function shapeDishAnswer(raw: any, fallbackTitle: string, servings: number): Omit<DishIngredientsResult, 'modelUsed'> {
  const list = Array.isArray(raw?.ingredients) ? raw.ingredients : [];
  const seen = new Set<string>();
  const ingredients: DishIngredient[] = [];
  for (const item of list) {
    const name = String(item?.name ?? '').trim().slice(0, 80);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const q = Number(item?.quantity);
    const unit = String(item?.unit ?? '').trim().toLowerCase();
    ingredients.push({
      name,
      quantity: Number.isFinite(q) && q > 0 ? Math.round(q * 100) / 100 : null,
      unit: VALID_UNITS.includes(unit) ? unit : null,
      category: VALID_CATEGORIES.includes(item?.category) ? item.category : 'vegetables_fruits',
    });
    if (ingredients.length >= DISH_MAX_INGREDIENTS) break;
  }
  const title = String(raw?.title ?? '').trim().slice(0, 80) || fallbackTitle;
  return { title, servings, ingredients, isDish: raw?.isDish !== false && ingredients.length > 0 };
}

export async function generateDishIngredients(input: { dish: string; servings: number; language: string }): Promise<DishIngredientsResult> {
  if (!openai) throw new Error('OpenAI not available');
  const dish = input.dish.trim().slice(0, 120);
  const servings = clampServings(input.servings);
  const lang = languageName(input.language);

  const system = `You list the ingredients of a dish for a shopping list. Return ONLY valid JSON, no markdown. Write the title and every ingredient name in ${lang}; "unit" and "category" stay as the English codes given.`;
  const user = `Dish: "${dish}"
Servings: ${servings}

List the ingredients a home cook needs for this dish at ${servings} servings, with realistic amounts for that number of servings. Use the most common, classic version of the dish. Do not include water. At most ${DISH_MAX_INGREDIENTS} ingredients.
If the text is not a dish or a drink someone could cook, answer {"isDish": false, "title": "", "ingredients": []}.

Units: one of ${VALID_UNITS.join(', ')}.
Categories: one of ${VALID_CATEGORIES.join(', ')}.

JSON format:
{"isDish": true, "title": "Dish name in ${lang}", "ingredients": [{"name": "short product name in ${lang}", "quantity": 500, "unit": "g", "category": "meat_fish_protein"}]}`;

  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: 0.3,
    max_tokens: 900,
    response_format: { type: 'json_object' },
  });

  let parsed: any = {};
  try {
    parsed = JSON.parse(completion.choices[0]?.message?.content || '{}');
  } catch {
    parsed = {};
  }
  return { ...shapeDishAnswer(parsed, dish, servings), modelUsed: 'gpt-4o-mini' };
}
