/**
 * One entry per schema-bound task: the JSON Schema the model is asked to obey
 * and the zod schema the server checks the answer against.
 *
 * Two representations on purpose. OpenAI's strict structured output wants JSON
 * Schema; the codebase validates with zod (R-answers GLOBAL: zod, not Ajv). A
 * test (tests/ai/schemas.test.ts) keeps the pair in step — same required keys,
 * no additional properties, and no nutrition key accepted anywhere.
 *
 * The schemas live as TypeScript constants rather than `.json` files because the
 * server runs as native ESM (`tsx src/server.ts`), where a JSON import needs an
 * import attribute that ts-jest does not carry. Same content, importable in both.
 */

import type { ZodTypeAny } from 'zod';
import type { AiTask } from '../modelMap.js';
import { MEAL_PHOTO_JSON_SCHEMA, MealPhotoOutput } from './mealPhoto.js';
import { RECIPE_GENERATE_JSON_SCHEMA, RecipeGenerateOutput } from './recipeGenerate.js';
import { RECIPE_ADAPT_JSON_SCHEMA, RecipeAdaptOutput } from './recipeAdapt.js';
import { RECEIPT_PARSE_JSON_SCHEMA, ReceiptParseOutput } from './receiptParse.js';
import { ANALYTICS_REPORT_JSON_SCHEMA, AnalyticsReportOutput } from './analyticsReport.js';
import { INVENTORY_NUTRITION_JSON_SCHEMA, InventoryNutritionOutput } from './inventoryNutrition.js';
import { PRODUCT_NAMES_JSON_SCHEMA, ProductNamesOutput } from './productNames.js';

export interface TaskSchema {
  /** Name sent as `text.format.name`; must be a-z, 0-9 or underscore. */
  name: string;
  jsonSchema: Record<string, unknown>;
  zod: ZodTypeAny;
}

export type SchemaTask = Extract<
  AiTask,
  'meal_photo' | 'recipe_generate' | 'recipe_adapt' | 'receipt_parse' | 'analytics_report' | 'inventory_nutrition' | 'product_names'
>;

export const TASK_SCHEMAS: Record<SchemaTask, TaskSchema> = {
  meal_photo: { name: 'meal_photo', jsonSchema: MEAL_PHOTO_JSON_SCHEMA, zod: MealPhotoOutput },
  recipe_generate: { name: 'recipe_generate', jsonSchema: RECIPE_GENERATE_JSON_SCHEMA, zod: RecipeGenerateOutput },
  recipe_adapt: { name: 'recipe_adapt', jsonSchema: RECIPE_ADAPT_JSON_SCHEMA, zod: RecipeAdaptOutput },
  receipt_parse: { name: 'receipt_parse', jsonSchema: RECEIPT_PARSE_JSON_SCHEMA, zod: ReceiptParseOutput },
  analytics_report: { name: 'analytics_report', jsonSchema: ANALYTICS_REPORT_JSON_SCHEMA, zod: AnalyticsReportOutput },
  inventory_nutrition: { name: 'inventory_nutrition', jsonSchema: INVENTORY_NUTRITION_JSON_SCHEMA, zod: InventoryNutritionOutput },
  product_names: { name: 'product_names', jsonSchema: PRODUCT_NAMES_JSON_SCHEMA, zod: ProductNamesOutput },
};

export function schemaForTask(task: AiTask): TaskSchema | undefined {
  return (TASK_SCHEMAS as Partial<Record<AiTask, TaskSchema>>)[task];
}

/**
 * Keys that must never appear in a model output schema. Principle 2 of the
 * plan: numbers never come from the model.
 */
export const FORBIDDEN_NUTRITION_KEYS = [
  'kcal',
  'calories',
  'kcal_100g',
  'protein',
  'protein_g',
  'carbs',
  'carbohydrates',
  'fat',
  'fats',
  'fat_g',
  'macros',
] as const;

export {
  MEAL_PHOTO_JSON_SCHEMA,
  MealPhotoOutput,
  RECIPE_GENERATE_JSON_SCHEMA,
  RecipeGenerateOutput,
  RECIPE_ADAPT_JSON_SCHEMA,
  RecipeAdaptOutput,
  RECEIPT_PARSE_JSON_SCHEMA,
  ReceiptParseOutput,
  ANALYTICS_REPORT_JSON_SCHEMA,
  AnalyticsReportOutput,
  INVENTORY_NUTRITION_JSON_SCHEMA,
  InventoryNutritionOutput,
};
