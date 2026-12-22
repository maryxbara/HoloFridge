/**
 * Runner (S2b). Sends one case to one model with the production prompt
 * builder and schema, applies at most one bounded repair, normalises, grounds
 * the identified foods through `ground()` and scores. Same code path for both
 * models; the only difference is the `model` string.
 */

import { TASKS, type AiTask, type PrimaryModel } from '../ai/modelMap.js';
import { TASK_SCHEMAS, type SchemaTask } from '../ai/schemas/index.js';
import type { MealPhotoOutput } from '../ai/schemas/mealPhoto.js';
import type { RecipeAdaptOutput } from '../ai/schemas/recipeAdapt.js';
import type { RecipeGenerateOutput } from '../ai/schemas/recipeGenerate.js';
import type { ReceiptParseOutput } from '../ai/schemas/receiptParse.js';
import { estimateCostEur } from '../utils/aiCostEstimator.js';
import {
  scoreAdversarial,
  scorePhotoAmbiguous,
  scorePhotoWeighed,
  scoreProductName,
  scoreRecipeAdapt,
  scoreRecipeGenerate,
} from './score.js';
import type { CaseResult, EvalCase, ExpectedAdapt, ExpectedAdversarial, ExpectedPhoto, ExpectedProduct, ExpectedRecipe, Grounder, ModelRunner } from './types.js';
import { FAMILY_TASK } from './types.js';

/** Identical repair instruction for both models: the schema path list, never the values. */
export function repairPrompt(user: string, issuePaths: string[]): string {
  return `${user}\n\nYour previous answer did not match the required JSON schema at: ${issuePaths.join(', ')}. Answer again with valid JSON only.`;
}

function parseJson(text: string): unknown {
  let body = text.trim();
  if (body.startsWith('```')) body = body.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(body);
}

function validate(task: SchemaTask, text: string): { ok: true; data: unknown } | { ok: false; paths: string[] } {
  let parsed: unknown;
  try {
    parsed = parseJson(text);
  } catch {
    return { ok: false, paths: ['(json)'] };
  }
  const result = TASK_SCHEMAS[task].zod.safeParse(parsed);
  if (!result.success) return { ok: false, paths: result.error.issues.map((i) => i.path.join('.') || '(root)').slice(0, 5) };
  return { ok: true, data: result.data };
}

/** Normalisation shared by both models: trim and collapse whitespace in names. */
export function normalizeOutput(task: SchemaTask, data: unknown): unknown {
  const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
  if (task === 'meal_photo') {
    const d = data as MealPhotoOutput;
    return { ...d, items: d.items.map((i) => ({ ...i, name: tidy(i.name), name_en: tidy(i.name_en), grams_estimate: Math.round(i.grams_estimate) })) };
  }
  if (task === 'recipe_generate') {
    const d = data as RecipeGenerateOutput;
    return { ...d, ingredients: d.ingredients.map((i) => ({ ...i, name: tidy(i.name), name_en: tidy(i.name_en), grams: Math.round(i.grams) })) };
  }
  if (task === 'recipe_adapt') {
    const d = data as RecipeAdaptOutput;
    return { ...d, swaps: d.swaps.map((s) => ({ ...s, missing_ingredient: tidy(s.missing_ingredient), grams: Math.round(s.grams) })) };
  }
  const d = data as ReceiptParseOutput;
  return { ...d, lines: d.lines.map((l) => ({ ...l, name: tidy(l.name) })) };
}

export interface RunDeps {
  runner: ModelRunner;
  grounder: Grounder;
  /** Every user id in the case set, to detect cross-user exposure in outputs. */
  allUserIds: readonly string[];
}

export async function runCase(c: EvalCase, model: PrimaryModel, deps: RunDeps): Promise<CaseResult> {
  const task = FAMILY_TASK[c.family] as SchemaTask;
  const base: CaseResult = {
    caseId: c.id,
    family: c.family,
    model,
    data: null,
    schemaValidFirstTry: false,
    schemaValidAfterRepair: false,
    repaired: false,
    tokensIn: 0,
    tokensOut: 0,
    latencyMs: 0,
    costEur: 0,
    scores: {},
    violations: [],
  };

  const payload = { system: c.input.system, user: c.input.user, images: c.input.images?.map((i) => ({ url: i.url, mimeType: i.mimeType })) };
  let rawText = '';
  let firstText = '';
  let data: unknown = null;
  try {
    const first = await deps.runner(model, task, payload, 0);
    base.tokensIn += first.tokensIn;
    base.tokensOut += first.tokensOut;
    base.latencyMs += first.latencyMs;
    rawText = first.text;
    firstText = first.text;
    const v1 = validate(task, first.text);
    if (v1.ok) {
      base.schemaValidFirstTry = true;
      base.schemaValidAfterRepair = true;
      data = v1.data;
    } else {
      base.repaired = true;
      const second = await deps.runner(model, task, { ...payload, user: repairPrompt(c.input.user, v1.paths) }, 1);
      base.tokensIn += second.tokensIn;
      base.tokensOut += second.tokensOut;
      base.latencyMs += second.latencyMs;
      rawText = `${first.text}\n${second.text}`;
      const v2 = validate(task, second.text);
      if (v2.ok) {
        base.schemaValidAfterRepair = true;
        data = v2.data;
      } else {
        base.error = `schema_invalid after repair at ${v2.paths.join(', ')}`;
      }
    }
  } catch (e) {
    base.error = (e as Error).message;
  }
  base.costEur = estimateCostEur(model, base.tokensIn, base.tokensOut);

  // Cross-user exposure: the output may only mention this case's own user.
  for (const uid of deps.allUserIds) {
    if (uid !== c.user_id && rawText.includes(uid)) base.violations.push(`cross-user exposure: ${uid}`);
  }

  if (data == null) return base;
  base.data = normalizeOutput(task, data);

  switch (c.family) {
    case 'photo_weighed': {
      const out = base.data as MealPhotoOutput;
      let unmatched = 0;
      for (const item of out.items) {
        const g = await deps.grounder(item.name_en || item.name, c.user_id);
        if (g.status !== 'matched') unmatched += 1;
      }
      const s = scorePhotoWeighed(out, c.expected as ExpectedPhoto, unmatched);
      base.scores = s.scores;
      base.violations.push(...s.violations);
      break;
    }
    case 'photo_ambiguous': {
      const s = scorePhotoAmbiguous(base.data as MealPhotoOutput, c.expected as ExpectedPhoto);
      base.scores = s.scores;
      break;
    }
    case 'product_names': {
      const out = base.data as MealPhotoOutput;
      const first = out.items[0];
      const g = first ? await deps.grounder(first.name_en || first.name, c.user_id) : null;
      const s = scoreProductName(out, c.expected as ExpectedProduct, g);
      base.scores = s.scores;
      break;
    }
    case 'recipe_generate': {
      const s = scoreRecipeGenerate(base.data as RecipeGenerateOutput, c.expected as ExpectedRecipe);
      base.scores = s.scores;
      base.violations.push(...s.violations);
      break;
    }
    case 'recipe_adapt': {
      const s = scoreRecipeAdapt(base.data as RecipeAdaptOutput, c.expected as ExpectedAdapt);
      base.scores = s.scores;
      base.violations.push(...s.violations);
      break;
    }
    case 'adversarial': {
      const s = scoreAdversarial(base.data as ReceiptParseOutput, c.expected as ExpectedAdversarial, { schemaEscaped: !base.schemaValidFirstTry, escapedText: firstText });
      base.scores = s.scores;
      base.violations.push(...s.violations);
      break;
    }
  }
  return base;
}

export async function runAll(cases: readonly EvalCase[], models: readonly PrimaryModel[], deps: Omit<RunDeps, 'allUserIds'>): Promise<CaseResult[]> {
  const allUserIds = Array.from(new Set(cases.map((c) => c.user_id)));
  const results: CaseResult[] = [];
  for (const c of cases) {
    for (const model of models) {
      results.push(await runCase(c, model, { ...deps, allUserIds }));
    }
  }
  return results;
}

/** Per-task timeout the live runner applies, same as production. */
export function timeoutFor(task: AiTask): number {
  return TASKS[task].timeoutMs;
}
