/**
 * `recipe_generate` — a recipe written from the user's inventory.
 *
 * Grams per ingredient, never calories: per-serving nutrition is computed from
 * the database after grounding. Verbatim from docs/holo-upgrade-v3.md B4.2.
 */

import { z } from 'zod';

export const DIET_TAGS = ['vegetarian', 'vegan', 'high_protein', 'low_carb', 'gluten_free', 'dairy_free'] as const;

export const RECIPE_GENERATE_JSON_SCHEMA = {
  $id: 'recipe_generate',
  type: 'object',
  additionalProperties: false,
  required: ['title', 'cuisine', 'servings', 'minutes', 'ingredients', 'steps', 'diet_tags'],
  properties: {
    title: { type: 'string', maxLength: 90 },
    cuisine: { type: 'string', maxLength: 30 },
    servings: { type: 'integer', minimum: 1, maximum: 8 },
    minutes: { type: 'integer', minimum: 5, maximum: 240 },
    ingredients: {
      type: 'array',
      minItems: 2,
      maxItems: 20,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'name_en', 'grams', 'inventory_item_id', 'is_main'],
        properties: {
          name: { type: 'string' },
          name_en: { type: 'string' },
          grams: { type: 'number', minimum: 1, maximum: 3000 },
          inventory_item_id: { type: ['string', 'null'] },
          is_main: { type: 'boolean' },
        },
      },
    },
    steps: { type: 'array', minItems: 1, maxItems: 15, items: { type: 'string', maxLength: 300 } },
    diet_tags: { type: 'array', items: { type: 'string', enum: [...DIET_TAGS] } },
  },
} as const;

export const RecipeGenerateIngredient = z
  .object({
    name: z.string(),
    name_en: z.string(),
    grams: z.number().min(1).max(3000),
    inventory_item_id: z.string().nullable(),
    is_main: z.boolean(),
  })
  .strict();

export const RecipeGenerateOutput = z
  .object({
    title: z.string().max(90),
    cuisine: z.string().max(30),
    servings: z.number().int().min(1).max(8),
    minutes: z.number().int().min(5).max(240),
    ingredients: z.array(RecipeGenerateIngredient).min(2).max(20),
    steps: z.array(z.string().max(300)).min(1).max(15),
    diet_tags: z.array(z.enum(DIET_TAGS)),
  })
  .strict();

export type RecipeGenerateOutput = z.infer<typeof RecipeGenerateOutput>;
