/**
 * `meal_photo` — what the model may say about a photo of food.
 *
 * Nutrition is computed by the server from FatSecret / Open Food Facts
 * (B4.3, B4.4). The one exception is `per_100g` (Mariia, 12 Oct): the model's
 * own per-100 g estimate, used only for an item no database lookup found and
 * only after the server's plausibility check (photo/analyze.ts), shown as
 * Holo's estimate. The JSON Schema is sent to the model as a strict
 * `text.format`; the zod schema is what the server trusts, and it is
 * `.strict()` so any other key — a kcal the model volunteered on the item or
 * the meal — is a rejection, not a value.
 *
 * Verbatim from docs/holo-upgrade-v3.md B4.2, plus `name_generic` (12 Oct):
 * the closest plain everyday food, which the server looks up when `name_en`
 * finds nothing, so an unusual dish is counted as an estimate instead of
 * blocking the meal. Still a name, never a number.
 *
 * `grams_min` / `grams_max` (20 Oct): the realistic weight range around
 * `grams_estimate`. Weights only; the server turns them into the meal's kcal
 * range and recommended figure (nutrition/math.ts `portionRange`). Optional in
 * zod so a draft from before the field still parses.
 */

import { z } from 'zod';

export const MEAL_PHOTO_JSON_SCHEMA = {
  $id: 'meal_photo',
  type: 'object',
  additionalProperties: false,
  required: ['is_food', 'items'],
  properties: {
    is_food: { type: 'boolean' },
    items: {
      type: 'array',
      maxItems: 12,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'name_en', 'name_generic', 'grams_estimate', 'grams_min', 'grams_max', 'confidence', 'barcode_visible', 'matches_inventory_hint', 'per_100g'],
        properties: {
          name: { type: 'string', maxLength: 80 },
          name_en: { type: 'string', maxLength: 80 },
          name_generic: { type: 'string', maxLength: 80 },
          grams_estimate: { type: 'number', minimum: 1, maximum: 2000 },
          grams_min: { type: 'number', minimum: 1, maximum: 2000 },
          grams_max: { type: 'number', minimum: 1, maximum: 2000 },
          confidence: { type: 'string', enum: ['low', 'med', 'high'] },
          barcode_visible: { type: ['string', 'null'], pattern: '^[0-9]{8,14}$' },
          matches_inventory_hint: { type: ['string', 'null'], maxLength: 80 },
          per_100g: {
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

export const MealPhotoPer100 = z
  .object({
    kcal: z.number().min(0).max(900),
    protein_g: z.number().min(0).max(100),
    carbs_g: z.number().min(0).max(100),
    fat_g: z.number().min(0).max(100),
  })
  .strict();

export const MealPhotoItem = z
  .object({
    name: z.string().max(80),
    name_en: z.string().max(80),
    name_generic: z.string().max(80).optional(),
    grams_estimate: z.number().min(1).max(2000),
    grams_min: z.number().min(1).max(2000).optional(),
    grams_max: z.number().min(1).max(2000).optional(),
    confidence: z.enum(['low', 'med', 'high']),
    barcode_visible: z.string().regex(/^[0-9]{8,14}$/).nullable(),
    matches_inventory_hint: z.string().max(80).nullable(),
    per_100g: MealPhotoPer100.optional(),
  })
  .strict();

export const MealPhotoOutput = z
  .object({
    is_food: z.boolean(),
    items: z.array(MealPhotoItem).max(12),
  })
  .strict();

export type MealPhotoOutput = z.infer<typeof MealPhotoOutput>;
