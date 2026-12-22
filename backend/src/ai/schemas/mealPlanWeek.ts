/**
 * `meal_plan_week` — seven days × breakfast / lunch / dinner, written from the
 * user's inventory and diet (docs/holo-redesign-v4.md C8, S21).
 *
 * Grams per ingredient, never calories: every slot is grounded against the
 * nutrition database afterwards (plan/ground.ts) and a slot the database cannot
 * ground shows "—". The schema has no kcal / macro field by construction and
 * the zod output is `.strict()`, so a model that adds one fails validation.
 *
 * Not registered in `ai/schemas/index.ts` (the S2 `AiTask` union is closed in
 * this session); plan/generate.ts calls `aiCall('legacy_text', { jsonMode })`
 * and validates with `MealPlanWeekOutput` itself.
 */

import { z } from 'zod';

export const PLAN_SLOTS = ['breakfast', 'lunch', 'dinner'] as const;
export type PlanSlot = (typeof PLAN_SLOTS)[number];
export const PLAN_DAYS = 7;

export const MEAL_PLAN_WEEK_JSON_SCHEMA = {
  $id: 'meal_plan_week',
  type: 'object',
  additionalProperties: false,
  required: ['days'],
  properties: {
    days: {
      type: 'array',
      minItems: PLAN_DAYS,
      maxItems: PLAN_DAYS,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['day', 'breakfast', 'lunch', 'dinner'],
        properties: {
          day: { type: 'integer', minimum: 0, maximum: PLAN_DAYS - 1 },
          breakfast: { $ref: '#/$defs/slot' },
          lunch: { $ref: '#/$defs/slot' },
          dinner: { $ref: '#/$defs/slot' },
        },
      },
    },
  },
  $defs: {
    slot: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'minutes', 'ingredients'],
      properties: {
        title: { type: 'string', maxLength: 90 },
        minutes: { type: 'integer', minimum: 5, maximum: 180 },
        ingredients: {
          type: 'array',
          minItems: 1,
          maxItems: 12,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['name', 'name_en', 'grams', 'inventory_item_id'],
            properties: {
              name: { type: 'string', maxLength: 80 },
              name_en: { type: 'string', maxLength: 80 },
              grams: { type: 'number', minimum: 1, maximum: 2000 },
              inventory_item_id: { type: ['string', 'null'] },
            },
          },
        },
      },
    },
  },
} as const;

export const MealPlanIngredient = z
  .object({
    name: z.string().trim().min(1).max(80),
    name_en: z.string().trim().min(1).max(80),
    grams: z.number().min(1).max(2000),
    inventory_item_id: z.string().nullable(),
  })
  .strict();

export const MealPlanSlotOutput = z
  .object({
    title: z.string().trim().min(1).max(90),
    minutes: z.number().int().min(5).max(180),
    ingredients: z.array(MealPlanIngredient).min(1).max(12),
  })
  .strict();

export const MealPlanDayOutput = z
  .object({
    day: z.number().int().min(0).max(PLAN_DAYS - 1),
    breakfast: MealPlanSlotOutput,
    lunch: MealPlanSlotOutput,
    dinner: MealPlanSlotOutput,
  })
  .strict();

export const MealPlanWeekOutput = z
  .object({
    days: z.array(MealPlanDayOutput).length(PLAN_DAYS),
  })
  .strict();

export type MealPlanIngredient = z.infer<typeof MealPlanIngredient>;
export type MealPlanSlotOutput = z.infer<typeof MealPlanSlotOutput>;
export type MealPlanDayOutput = z.infer<typeof MealPlanDayOutput>;
export type MealPlanWeekOutput = z.infer<typeof MealPlanWeekOutput>;
