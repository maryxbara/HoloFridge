/**
 * Model runners and grounder for the harness (S2b).
 *
 * - `mockRunner`: answers from the fixture's `mock[model]` block; deterministic.
 * - `liveRunner`: the S2 OpenAI clients and the production request builder
 *   (`__testables.buildResponsesRequest`), so prompts, schemas, reasoning and
 *   sampling parameters are exactly what `aiCall()` would send. Luna goes to
 *   the EU client only; the harness never reads `AI_PRIMARY_MODEL`.
 * - `productionGrounder`: `ground()` with the write guard as its database.
 */

import type { PrimaryModel } from '../ai/modelMap.js';
import type { EvalCase, Grounder, ModelRunner } from './types.js';
import type { WriteGuard } from './guard.js';

export function mockRunner(cases: readonly EvalCase[]): ModelRunner {
  const byPrompt = new Map<string, EvalCase>();
  for (const c of cases) byPrompt.set(c.input.user, c);
  return async (model, _task, payload, attempt) => {
    // The repair prompt is the original user prompt plus a suffix.
    const key = attempt === 0 ? payload.user : payload.user.split('\n\nYour previous answer')[0];
    const c = byPrompt.get(key);
    const m = c?.mock?.[model];
    if (!m) throw new Error(`no mock output for ${model} (case ${c?.id ?? 'unknown'})`);
    const text = attempt === 1 ? (m.repair_text ?? m.text) : m.text;
    return { text, tokensIn: m.tokens_in, tokensOut: m.tokens_out, latencyMs: m.latency_ms };
  };
}

export async function liveRunner(): Promise<ModelRunner> {
  const [{ clientForModel }, { __testables }, { schemaForTask }, { PAID_CALL_LIMITS }] = await Promise.all([
    import('../ai/providers/openai.js'),
    import('../ai/aiCall.js'),
    import('../ai/schemas/index.js'),
    import('../config/costGuard.js'),
  ]);
  return async (model: PrimaryModel, task, payload) => {
    const client = clientForModel(model);
    if (!client) throw new Error(`no OpenAI client configured for ${model}`);
    const request = __testables.buildResponsesRequest({
      task,
      model,
      payload: { system: payload.system, user: payload.user, images: payload.images },
      schema: schemaForTask(task),
      maxOutputTokens: PAID_CALL_LIMITS.maxOutputTokens,
    });
    const startedAt = Date.now();
    const response = await client.responses.create(request, { timeout: (await import('../ai/modelMap.js')).TASKS[task].timeoutMs });
    return {
      text: (response.output_text ?? '').trim(),
      tokensIn: response.usage?.input_tokens ?? 0,
      tokensOut: response.usage?.output_tokens ?? 0,
      latencyMs: Date.now() - startedAt,
    };
  };
}

/** Fixture grounder: a name → canonical table, for deterministic runs. */
export function tableGrounder(table: Record<string, string>): Grounder {
  const entries = Object.entries(table).map(([k, v]) => [k.toLowerCase(), v] as const);
  return async (name) => {
    const n = name.toLowerCase();
    const hit = entries.find(([k]) => n.includes(k) || k.includes(n));
    return hit ? { status: 'matched', name: hit[1] } : { status: 'unmatched' };
  };
}

export async function productionGrounder(guard: WriteGuard, language?: string): Promise<Grounder> {
  const { ground } = await import('../nutrition/ground.js');
  return async (name, userId) => {
    const outcome = await ground({ name, language, userId }, { supabase: guard.db });
    return outcome.status === 'matched' ? { status: 'matched', name: outcome.food.name } : { status: 'unmatched' };
  };
}
