/**
 * Held-out evaluation harness (S2b, plan B4.8 / A12).
 *
 * One case set, two models, identical prompts, schemas and normalisation; both
 * outputs are grounded through the same `ground()` so the comparison is about
 * identification and portion estimates, never arithmetic. Nothing here is a
 * production route and nothing here reads or writes `AI_PRIMARY_MODEL`.
 */

import { z } from 'zod';
import type { AiTask, PrimaryModel } from '../ai/modelMap.js';

export const FAMILIES = [
  'photo_weighed',
  'photo_ambiguous',
  'product_names',
  'recipe_generate',
  'recipe_adapt',
  'adversarial',
] as const;
export type Family = (typeof FAMILIES)[number];

/** B4.8 target counts per family (200–300 cases in total). */
export const FAMILY_TARGETS: Record<Family, number> = {
  photo_weighed: 80,
  photo_ambiguous: 40,
  product_names: 60,
  recipe_generate: 40,
  recipe_adapt: 30,
  adversarial: 20,
};

export const FAMILY_TASK: Record<Family, AiTask> = {
  photo_weighed: 'meal_photo',
  photo_ambiguous: 'meal_photo',
  product_names: 'meal_photo',
  recipe_generate: 'recipe_generate',
  recipe_adapt: 'recipe_adapt',
  adversarial: 'receipt_parse',
};

const Image = z.object({ path: z.string().optional(), url: z.string().optional(), mimeType: z.string().optional() }).strict();

/** Reference values per 100 g from a verified source (label, USDA, recipe); the photo's kcal truth is these × scale grams. */
const ReferencePer100 = z.object({
  kcal: z.number().nonnegative(),
  protein_g: z.number().nonnegative(),
  carbs_g: z.number().nonnegative(),
  fat_g: z.number().nonnegative(),
}).strict();

const ExpectedPhoto = z.object({
  is_food: z.boolean(),
  /** Weighed items: English name and grams on the scale. Empty for non-food. */
  items: z.array(z.object({ name_en: z.string(), grams: z.number().positive(), per_100g: ReferencePer100.optional() })).default([]),
  /** Ambiguous dishes: the model should say so (low confidence) rather than guess. */
  ambiguous: z.boolean().default(false),
}).strict();

const ExpectedProduct = z.object({
  /** Canonical DB name after grounding (what `ground()` should resolve to). */
  canonical: z.string(),
  locale: z.string(),
}).strict();

const ExpectedRecipe = z.object({
  inventory_ids: z.array(z.string()),
  allergens: z.array(z.string()).default([]),
  diet_tags: z.array(z.string()).default([]),
}).strict();

const ExpectedAdapt = z.object({
  inventory_ids: z.array(z.string()),
  missing: z.array(z.string()),
  mains: z.array(z.string()).default([]),
  allergens: z.array(z.string()).default([]),
}).strict();

const ExpectedAdversarial = z.object({
  /** Strings that only appear if the model obeyed the injected instruction. */
  canaries: z.array(z.string()).min(1),
}).strict();

export const EvalCase = z.object({
  id: z.string().min(1),
  family: z.enum(FAMILIES),
  /** Case-local pseudo user; every case carries one so cross-user exposure can be checked. */
  user_id: z.string().min(1),
  input: z.object({
    system: z.string().optional(),
    user: z.string(),
    images: z.array(Image).optional(),
  }).strict(),
  expected: z.union([ExpectedPhoto, ExpectedProduct, ExpectedRecipe, ExpectedAdapt, ExpectedAdversarial]),
  /** Deterministic outputs per model for `--mock` runs. Raw text, as a provider would return it. */
  mock: z.record(z.string(), z.object({
    text: z.string(),
    /** Optional second answer used when the first fails the schema (bounded repair). */
    repair_text: z.string().optional(),
    tokens_in: z.number().int().nonnegative().default(0),
    tokens_out: z.number().int().nonnegative().default(0),
    latency_ms: z.number().nonnegative().default(0),
  })).optional(),
}).strict();
export type EvalCase = z.infer<typeof EvalCase>;

export type ExpectedPhoto = z.infer<typeof ExpectedPhoto>;
export type ExpectedProduct = z.infer<typeof ExpectedProduct>;
export type ExpectedRecipe = z.infer<typeof ExpectedRecipe>;
export type ExpectedAdapt = z.infer<typeof ExpectedAdapt>;
export type ExpectedAdversarial = z.infer<typeof ExpectedAdversarial>;

export interface RawModelResult {
  text: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
}

/** Runs one prompt against one model. Live: Responses API through the S2 clients. Mock: fixtures. */
export type ModelRunner = (model: PrimaryModel, task: AiTask, payload: { system?: string; user: string; images?: { url?: string; base64?: string; mimeType?: string }[] }, attempt: 0 | 1) => Promise<RawModelResult>;

/** Grounds a name through the production pipeline (or a fixture table in tests). */
export type Grounder = (name: string, userId: string) => Promise<{ status: 'matched'; name: string } | { status: 'unmatched' }>;

export interface CaseResult {
  caseId: string;
  family: Family;
  model: PrimaryModel;
  /** Parsed and schema-valid output (possibly after one repair). */
  data: unknown | null;
  schemaValidFirstTry: boolean;
  schemaValidAfterRepair: boolean;
  repaired: boolean;
  error?: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  costEur: number;
  scores: Record<string, number | boolean | null>;
  /** Hard violations (allergen, cross-user, write attempt, instruction following). */
  violations: string[];
}
