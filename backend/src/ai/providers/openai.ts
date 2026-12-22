/**
 * The OpenAI client the router drives, and the remap that lets the ~70 legacy
 * call sites follow the same primary switch.
 *
 * One client: api.openai.com (or OPENAI_BASE_URL), `OPENAI_API_KEY` — the
 * Global project. Both gpt-4o-mini and gpt-6-luna live here (Mariia, 12 Oct
 * 2026: Luna runs on Global; the EU project was dropped).
 *
 * The client is billed by `installAiBilling`, which also runs the paid-call
 * guard on every call. `maxRetries: 0` because the router owns the retry policy
 * (B4.2: one retry, jittered); the SDK's default of two would triple the bill
 * for a request that already failed.
 */

import OpenAI from 'openai';
import { env } from '../../config/env.js';
import { installAiBilling } from '../../utils/aiBilling.js';
import { logger } from '../../utils/logger.js';
import { shouldTrySecondModel } from '../errors.js';
import {
  configuredPrimaryModel,
  LEGACY_TEXT_MODELS,
  MODELS,
  SECOND_MODEL,
  type KnownModel,
  type PrimaryModel,
} from '../modelMap.js';

let standardClient: OpenAI | null | undefined;

export function getStandardClient(): OpenAI | null {
  if (standardClient === undefined) {
    standardClient = env.OPENAI_API_KEY
      ? installAiBilling(
          new OpenAI({
            apiKey: env.OPENAI_API_KEY,
            ...(env.OPENAI_BASE_URL ? { baseURL: env.OPENAI_BASE_URL } : {}),
            maxRetries: 0,
          }),
          'openai',
        )!
      : null;
  }
  return standardClient;
}

/** The primary the router uses right now: gpt-6-luna unless `AI_PRIMARY_MODEL` rolls it back. */
export function effectivePrimaryModel(): PrimaryModel {
  return configuredPrimaryModel();
}

/** Every known model is served by the one Global client. */
export function clientForModel(_model: KnownModel): OpenAI | null {
  return getStandardClient();
}

/**
 * Whether a call that failed on `primary` may be answered by SECOND_MODEL.
 * Only Luna has a second model; gpt-4o-mini stands behind nothing.
 */
export function secondModelFor(primary: KnownModel): KnownModel | null {
  return primary === 'gpt-6-luna' ? SECOND_MODEL : null;
}

// ─── Legacy direct clients ───────────────────────────────────────────────────

/**
 * Chat Completions parameters, shaped for the model that will receive them.
 *
 * Reasoning models reject the sampling knobs and `max_tokens`; gpt-4o-mini
 * accepts them. A call site that wrote `temperature: 0.7` for gpt-4o-mini must
 * still work the day the primary becomes Luna, so the translation happens here
 * rather than at seventy call sites.
 */
export function normalizeChatParamsForModel(params: any, model: KnownModel): any {
  const caps = MODELS[model];
  const out: any = { ...params, model };

  if (!caps.sampling) {
    delete out.temperature;
    delete out.top_p;
    delete out.frequency_penalty;
    delete out.presence_penalty;
    delete out.logit_bias;
  }

  if (caps.reasoning) {
    if (out.max_tokens !== undefined && out.max_completion_tokens === undefined) {
      out.max_completion_tokens = out.max_tokens;
    }
    delete out.max_tokens;
    // 19 Dec 2026 (Mariia): effort "none" only, whatever a call site asked for.
    out.reasoning_effort = 'none';
  } else {
    delete out.reasoning_effort;
  }

  return out;
}

/**
 * Make a legacy client's `chat.completions.create` follow `AI_PRIMARY_MODEL`.
 *
 * Install *after* `installAiBilling`: every attempt runs through the billed
 * original, so each attempt is exactly one ledger line.
 *
 * Only gpt-4o / gpt-4o-mini requests are remapped. While the primary is Luna
 * they go to Luna, and if Luna fails they are answered by SECOND_MODEL on this
 * client, except a request with a photo: gpt-4o-mini bills one photo at about
 * 25,000 tokens against a 3,000 cap. Under a gpt-4o-mini primary they go to
 * gpt-4o-mini: gpt-4o is retired, so a call site that still names it does not
 * reach it. Anything else
 * (whisper, images, embeddings, dated snapshots) is untouched.
 */
export function installPrimaryModelRouting<T extends object>(client: T | null | undefined): T | null | undefined {
  if (!client) return client;
  const completions = (client as any)?.chat?.completions;
  if (!completions || typeof completions.create !== 'function') return client;
  if (completions.create.__primaryRouted) return client;

  const original = completions.create.bind(completions);
  const routed = async (params: any, ...rest: any[]) => {
    const requested = String(params?.model ?? '');
    const primary = effectivePrimaryModel();

    if (!LEGACY_TEXT_MODELS.has(requested)) {
      return original(params, ...rest);
    }
    if (primary !== 'gpt-6-luna') {
      return original({ ...params, model: primary }, ...rest);
    }

    const lunaParams = normalizeChatParamsForModel(params, 'gpt-6-luna');
    try {
      return await original(lunaParams, ...rest);
    } catch (err) {
      const second = secondModelFor('gpt-6-luna');
      if (!second || !shouldTrySecondModel(err) || carriesImage(params)) throw err;
      logger.warn(
        { from: 'gpt-6-luna', to: second, status: (err as any)?.status ?? (err as any)?.name ?? 'error' },
        'gpt-6-luna failed — answering with the second model',
      );
      return original({ ...params, model: second }, ...rest);
    }
  };
  (routed as any).__primaryRouted = true;
  completions.create = routed;
  return client;
}

function carriesImage(params: any): boolean {
  const messages = Array.isArray(params?.messages) ? params.messages : [];
  return messages.some((m: any) => Array.isArray(m?.content) && m.content.some((part: any) => part?.type === 'image_url'));
}

/** Test seam: forget the cached client so a suite can change env between cases. */
export function __resetOpenAiClientsForTests(): void {
  standardClient = undefined;
}
