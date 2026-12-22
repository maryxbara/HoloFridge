/**
 * Which model answers which task, and how long it may take.
 *
 * The table is docs/holo-upgrade-v3.md B4.2 plus two rows this codebase needs
 * and the plan did not foresee: `legacy_text` and `legacy_vision`, which carry
 * the free-form prompts that used to go to Gemini (`callGemini`,
 * `callGeminiVision`, the `/api/gemini` proxy, `callResponsesAPI`). They are
 * routed like `chat` — same primary, same text-only fallback — so that every
 * former Gemini call site is switchable from one place without being rewritten.
 *
 * The primary is gpt-6-luna (Mariia, 10 Oct 2026), with gpt-4o-mini as the
 * second model when Luna fails. `AI_PRIMARY_MODEL`, read at call time, is the
 * rollback: `gpt-4o-mini` there takes Luna out of every path on the next request.
 * gpt-4o is retired (Mariia, 10 Oct 2026) and is not reachable under either.
 *
 * `chat_route` is the one exception to "the primary answers first": reading a
 * chat message into an intent is classification, so gpt-4o-mini does it and
 * the primary stands behind it (Mariia, 10 Oct 2026). Luna writes the answer.
 *
 * OpenAI is the only model provider and every model runs on the Global project
 * (Mariia, 12 Oct 2026). The Vertex text fallback and the EU project are gone;
 * when both OpenAI models fail the caller gets PROVIDER_UNAVAILABLE.
 */

import { logger } from '../utils/logger.js';

export type AiTask =
  | 'chat'
  | 'chat_route'
  | 'recipe_generate'
  | 'recipe_adapt'
  | 'meal_photo'
  | 'receipt_parse'
  | 'analytics_report'
  | 'inventory_nutrition'
  | 'product_names'
  | 'legacy_text'
  | 'legacy_vision';

export type PrimaryModel = 'gpt-4o-mini' | 'gpt-6-luna';

/** Models the router knows how to drive. */
export type KnownModel = PrimaryModel;

export const DEFAULT_PRIMARY_MODEL: PrimaryModel = 'gpt-6-luna';

/** Answers when the primary is Luna and Luna fails. */
export const SECOND_MODEL: PrimaryModel = 'gpt-4o-mini';

/**
 * 19 Dec 2026 (Mariia): Luna runs at effort "none" only — the cheapest, fastest mode.
 * Low, medium, high and the pro modes are switched off in code.
 */
export type ReasoningEffort = 'none';

export interface TaskConfig {
  effort: ReasoningEffort;
  timeoutMs: number;
  /** Attempts after the first, on 5xx / 429 / timeout only. */
  retries: number;
  /** Whether the payload may carry images. */
  vision: boolean;
  /** Answered by SECOND_MODEL first, with the primary behind it. Text only. */
  light?: boolean;
}

export const TASKS: Record<AiTask, TaskConfig> = {
  chat: { effort: 'none', timeoutMs: 20_000, retries: 1, vision: false },
  chat_route: { effort: 'none', timeoutMs: 20_000, retries: 1, vision: false },
  recipe_generate: { effort: 'none', timeoutMs: 30_000, retries: 1, vision: false },
  recipe_adapt: { effort: 'none', timeoutMs: 30_000, retries: 1, vision: false },
  meal_photo: { effort: 'none', timeoutMs: 25_000, retries: 1, vision: true },
  receipt_parse: { effort: 'none', timeoutMs: 30_000, retries: 1, vision: false },
  // Two sentences around numbers the app already computed; a slow answer is replaced by the fixed report.
  analytics_report: { effort: 'none', timeoutMs: 12_000, retries: 0, vision: false },
  // Names and a per-100 fallback for up to 25 fridge products; runs after the item is saved.
  inventory_nutrition: { effort: 'none', timeoutMs: 25_000, retries: 1, vision: false },
  // Up to 25 product names in the reader's language; every answer is cached, so it is light.
  product_names: { effort: 'none', timeoutMs: 15_000, retries: 1, vision: false },
  // The existing Gemini/OpenAI helpers used a 30 s client timeout; kept.
  legacy_text: { effort: 'none', timeoutMs: 30_000, retries: 1, vision: false },
  legacy_vision: { effort: 'none', timeoutMs: 30_000, retries: 1, vision: true },
};

export interface ModelCapabilities {
  /** Accepts `reasoning.effort`. Sending it to a model that does not is a 400. */
  reasoning: boolean;
  /** Accepts sampling parameters (temperature, top_p, penalties). */
  sampling: boolean;
  vision: boolean;
}

export const MODELS: Record<KnownModel, ModelCapabilities> = {
  'gpt-4o-mini': { reasoning: false, sampling: true, vision: true },
  // Capabilities follow the gpt-5 family conventions in the SDK docs. A 400 for
  // a parameter Luna rejects is answered by SECOND_MODEL, not by the user.
  'gpt-6-luna': { reasoning: true, sampling: false, vision: true },
};

export const PRIMARY_MODELS: readonly PrimaryModel[] = ['gpt-4o-mini', 'gpt-6-luna'];

let warnedAboutValue: string | undefined;

/**
 * The configured primary, validated on every read.
 *
 * An unknown value is a deploy typo, and a typo must not take chat down: it is
 * logged once and the default stands.
 */
export function configuredPrimaryModel(): PrimaryModel {
  const raw = process.env.AI_PRIMARY_MODEL?.trim();
  if (!raw) return DEFAULT_PRIMARY_MODEL;
  if ((PRIMARY_MODELS as readonly string[]).includes(raw)) return raw as PrimaryModel;

  if (warnedAboutValue !== raw) {
    warnedAboutValue = raw;
    logger.error(
      { value: raw, allowed: PRIMARY_MODELS, using: DEFAULT_PRIMARY_MODEL },
      'AI_PRIMARY_MODEL is not a known model — using the default',
    );
  }
  return DEFAULT_PRIMARY_MODEL;
}

/**
 * Chat Completions model ids the legacy direct clients remap to the primary.
 * gpt-4o is retired: it is listed so a request that still names it is answered
 * by the primary under either primary, never by gpt-4o itself.
 */
export const LEGACY_TEXT_MODELS: ReadonlySet<string> = new Set(['gpt-4o', 'gpt-4o-mini']);
