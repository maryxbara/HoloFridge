/**
 * `inventory_nutrition` — what the model may say about products in the fridge
 * that no nutrition database found by the name the user typed.
 *
 * Names first: `name_en` (the same product in plain English) and
 * `name_generic` (the closest everyday food) are looked up in the databases by
 * the server (nutrition/enrich.ts). `per_100` is the model's own figure for the
 * product, used only when both lookups find nothing and the server's
 * plausibility check passes, and shown as Holo's estimate (Mariia, 20 Oct
 * 2026: "database; if no product in database — model, with our limits").
 * `identifiable` false means the name does not say what the product is
 * ("sauce", "snack", a bare brand); the server then stores no values at all.
 *
 * The zod schema is `.strict()`, so a nutrient anywhere outside `per_100` is a
 * rejection, not a value.
 */

import { z } from 'zod';

export const INVENTORY_NUTRITION_MAX_ITEMS = 25;

export const INVENTORY_NUTRITION_JSON_SCHEMA = {
  $id: 'inventory_nutrition',
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      maxItems: INVENTORY_NUTRITION_MAX_ITEMS,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['idx', 'identifiable', 'name_en', 'name_generic', 'basis', 'per_100'],
        properties: {
          idx: { type: 'integer', minimum: 0, maximum: INVENTORY_NUTRITION_MAX_ITEMS - 1 },
          identifiable: { type: 'boolean' },
          name_en: { type: 'string', maxLength: 80 },
          name_generic: { type: 'string', maxLength: 80 },
          basis: { type: 'string', enum: ['g', 'ml'] },
          per_100: {
            type: 'object',
            additionalProperties: false,
            required: ['kcal', 'protein_g', 'carbs_g', 'fat_g'],
            properties: {
              kcal: { type: 'number', minimum: 0, maximum: 900 },
              protein_g: { type: 'number', minimum: 0, maximum: 100 },
              carbs_g: { type: 'number', minimum: 0, maximum: 100 },
              fat_g: { type: 'number', minimum: 0, maximum: 100 },
            },
          },
        },
      },
    },
  },
} as const;

export const InventoryNutritionPer100 = z
  .object({
    kcal: z.number().min(0).max(900),
    protein_g: z.number().min(0).max(100),
    carbs_g: z.number().min(0).max(100),
    fat_g: z.number().min(0).max(100),
  })
  .strict();

export const InventoryNutritionItem = z
  .object({
    idx: z.number().int().min(0).max(INVENTORY_NUTRITION_MAX_ITEMS - 1),
    identifiable: z.boolean(),
    name_en: z.string().max(80),
    name_generic: z.string().max(80),
    basis: z.enum(['g', 'ml']),
    per_100: InventoryNutritionPer100,
  })
  .strict();

export const InventoryNutritionOutput = z
  .object({
    items: z.array(InventoryNutritionItem).max(INVENTORY_NUTRITION_MAX_ITEMS),
  })
  .strict();

export type InventoryNutritionOutput = z.infer<typeof InventoryNutritionOutput>;
