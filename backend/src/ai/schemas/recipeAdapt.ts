/**
 * `recipe_adapt` — "Cook it anyway": swaps for missing ingredients, drawn only
 * from inventory ids the server offered. S10 rejects any id it did not send.
 * Verbatim from docs/holo-upgrade-v3.md B4.2.
 */

import { z } from 'zod';

export const RECIPE_ADAPT_JSON_SCHEMA = {
  $id: 'recipe_adapt',
  type: 'object',
  additionalProperties: false,
  required: ['swaps', 'steps', 'unresolved'],
  properties: {
    swaps: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['missing_ingredient', 'inventory_item_id', 'grams', 'effect_note'],
        properties: {
          missing_ingredient: { type: 'string', maxLength: 80 },
          inventory_item_id: { type: 'string' },
          grams: { type: 'number', minimum: 1, maximum: 3000 },
          effect_note: { type: 'string', maxLength: 80 },
        },
      },
    },
    steps: { type: 'array', minItems: 1, maxItems: 15, items: { type: 'string', maxLength: 300 } },
    unresolved: { type: 'array', items: { type: 'string', maxLength: 80 } },
  },
} as const;

export const RecipeAdaptSwap = z
  .object({
    missing_ingredient: z.string().max(80),
    inventory_item_id: z.string(),
    grams: z.number().min(1).max(3000),
    effect_note: z.string().max(80),
  })
  .strict();

export const RecipeAdaptOutput = z
  .object({
    swaps: z.array(RecipeAdaptSwap).max(3),
    steps: z.array(z.string().max(300)).min(1).max(15),
    unresolved: z.array(z.string().max(80)),
  })
  .strict();

export type RecipeAdaptOutput = z.infer<typeof RecipeAdaptOutput>;
