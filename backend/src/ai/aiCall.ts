/**
 * `aiCall(task, payload)` — the one door to a language model (B4.2).
 *
 * What it decides, so call sites do not:
 *   - the model: gpt-6-luna, with gpt-4o-mini answering when Luna fails;
 *     `AI_PRIMARY_MODEL=gpt-4o-mini` rolls Luna back. Light tasks (`chat_route`)
 *     run the other way round: gpt-4o-mini first, the primary behind it
 *   - the output contract: a strict JSON Schema for schema tasks, validated with
 *     zod on the way back; `json_object` for free-form JSON; plain text otherwise
 *   - time and money: one timeout per task; Luna gets one attempt and then
 *     gpt-4o-mini one, a gpt-4o-mini primary gets one jittered retry; a call
 *     with a photo gets one attempt and no second model
 *   - what Sentry hears: task, model, latency, tokens, outcome — no prompt text
 *
 * What it does not decide: whether the caller may spend. The paid-call guard runs
 * inside the billed clients on every attempt, and a refusal is re-thrown as is —
 * a verdict, not a failure, never retried and never routed around.
 *
 * OpenAI is the only model provider (Mariia, 12 Oct 2026): every model runs on
 * the Global project, and there is no third-party fallback behind gpt-4o-mini.
 * When nothing can answer, the caller gets 503 PROVIDER_UNAVAILABLE and the app
 * says "Try again in a minute."
 */

import OpenAI from 'openai';
import { PAID_CALL_LIMITS } from '../config/costGuard.js';
import { isPaidCallBlocked } from '../utils/paidCallGuard.js';
import { getAiUsageContext, UNATTRIBUTED_FEATURE_KEY, withAiUsageAttribution } from '../utils/aiUsageContext.js';
import { AiCallError, isRetryable, shouldTrySecondModel } from './errors.js';
import { MODELS, SECOND_MODEL, TASKS, type AiTask, type KnownModel } from './modelMap.js';
import { clientForModel, effectivePrimaryModel, secondModelFor } from './providers/openai.js';

export { isRetryable };
import { schemaForTask, type TaskSchema } from './schemas/index.js';
import { recordAiCall, recordFallbackUsed, type AiProviderName } from './telemetry.js';

export interface AiImage {
  /** A URL the provider can fetch — in practice a Supabase signed URL (300 s TTL). */
  url?: string;
  /** Or inline bytes. */
  base64?: string;
  mimeType?: string;
}

export interface AiCallPayload {
  system?: string;
  user: string;
  /** Only accepted by vision tasks. */
  images?: AiImage[];
  /** Free-form JSON (`json_object`). Ignored for tasks that carry a schema. */
  jsonMode?: boolean;
  /** Dropped silently for models without sampling. */
  temperature?: number;
  /** Defaults to the billing roof, PAID_CALL_LIMITS.maxOutputTokens. */
  maxOutputTokens?: number;
  /** Who to bill, when the caller knows better than the ambient request context. */
  attribution?: { userId?: string; featureKey: string };
}

export interface AiCallResult<T = unknown> {
  text: string;
  /** Validated output for schema tasks, parsed JSON for jsonMode, otherwise undefined. */
  data: T;
  model: string;
  provider: AiProviderName;
  fallbackUsed: boolean;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
  /** Part of tokensIn served from the provider's prompt cache. */
  tokensCached?: number;
  /** Part of tokensOut spent on reasoning the reply does not show. */
  tokensReasoning?: number;
}

type Sleep = (ms: number) => Promise<void>;
let sleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const RETRY_JITTER_MIN_MS = 400;
const RETRY_JITTER_MAX_MS = 1200;

export async function aiCall<T = unknown>(task: AiTask, payload: AiCallPayload): Promise<AiCallResult<T>> {
  // Attribution for the billing wrapper. A caller that states a completion
  // ceiling has considered it, so it is declared to the ledger and wins over
  // the default roof (bounded by PAID_CALL_LIMITS.maxDeclaredOutputTokens);
  // a caller that names a user or feature is more reliable than the ambient
  // request context and overrides it for the duration of the call.
  // Scripts with no context at all are left without one, as before: the guard
  // recognises "no context" as operator work and a nested store would turn it
  // into a warning per call.
  const ambient = getAiUsageContext();
  const needsAttribution =
    payload.attribution !== undefined || (ambient !== undefined && payload.maxOutputTokens !== undefined);
  if (needsAttribution) {
    return withAiUsageAttribution(
      {
        userId: payload.attribution?.userId,
        featureKey: payload.attribution?.featureKey ?? ambient?.featureKey ?? UNATTRIBUTED_FEATURE_KEY,
        declaredOutputCeiling: payload.maxOutputTokens,
      },
      () => runAiCall<T>(task, payload),
    );
  }
  return runAiCall<T>(task, payload);
}

async function runAiCall<T>(task: AiTask, payload: AiCallPayload): Promise<AiCallResult<T>> {
  const cfg = TASKS[task];
  if (!cfg) throw new AiCallError('BAD_REQUEST', task, `Unknown AI task: ${task}`);

  const hasImages = (payload.images?.length ?? 0) > 0;
  if (hasImages && !cfg.vision) {
    throw new AiCallError('BAD_REQUEST', task, `Task ${task} does not accept images`);
  }
  if (cfg.vision && !hasImages && task !== 'legacy_vision') {
    // meal_photo without a photo is a programming error, not a model call.
    throw new AiCallError('BAD_REQUEST', task, `Task ${task} requires an image`);
  }

  const schema = schemaForTask(task);
  const chosen = chooseModels(task);
  const model = chosen.model;
  // A photo action is capped at 3,000 tokens in and out. gpt-4o-mini bills one
  // photo at about 25,000, and a retry bills it again, so a photo gets one call.
  const second = hasImages ? null : chosen.second;
  const maxOutputTokens = payload.maxOutputTokens ?? PAID_CALL_LIMITS.maxOutputTokens;

  // With a second model behind it, the primary gets one attempt: the retry is
  // spent on the second model, so a failing Luna costs one extra call, not two.
  const first = await attemptModel<T>({
    task,
    model,
    payload,
    schema,
    maxOutputTokens,
    attempts: second || hasImages ? 1 : cfg.retries + 1,
    notConfiguredIsFailure: second !== null,
  });
  if (first.ok) return first.result;

  let lastError = first.error;
  let lastReason = first.reason;

  if (second && (first.notConfigured || shouldTrySecondModel(lastError))) {
    recordFallbackUsed({ task, from: model, to: second, reason: lastReason });
    const next = await attemptModel<T>({ task, model: second, payload, schema, maxOutputTokens, attempts: 1, notConfiguredIsFailure: false });
    if (next.ok) return { ...next.result, fallbackUsed: true };
    lastError = next.error;
    lastReason = next.reason;
  }

  throw new AiCallError(
    'PROVIDER_UNAVAILABLE',
    task,
    `AI provider unavailable for ${task} (${lastReason})`,
    lastError,
  );
}

// ─── Internals ───────────────────────────────────────────────────────────────

type AttemptOutcome<T> =
  | { ok: true; result: AiCallResult<T> }
  | { ok: false; error: unknown; reason: string; notConfigured?: boolean };

/**
 * Up to `attempts` calls to one model, retrying only what a retry can fix.
 * Throws what is not a provider failure (schema rejections, paid-call
 * refusals, a missing client when nothing stands behind it); returns the
 * provider failure otherwise, for the caller to route.
 */
async function attemptModel<T>(args: {
  task: AiTask;
  model: KnownModel;
  payload: AiCallPayload;
  schema: TaskSchema | undefined;
  maxOutputTokens: number;
  attempts: number;
  notConfiguredIsFailure: boolean;
}): Promise<AttemptOutcome<T>> {
  const { task, model, payload, schema, maxOutputTokens, attempts } = args;
  const cfg = TASKS[task];
  const client = clientForModel(model);
  if (!client) {
    if (args.notConfiguredIsFailure) return { ok: false, error: undefined, reason: 'not_configured', notConfigured: true };
    throw new AiCallError('NOT_CONFIGURED', task, `No OpenAI client configured for ${model}`);
  }
  const provider: AiProviderName = 'openai';

  let lastError: unknown;
  let lastReason = 'unknown';

  for (let attempt = 0; attempt < attempts; attempt++) {
    const startedAt = Date.now();
    try {
      const response = await client.responses.create(
        buildResponsesRequest({ task, model, payload, schema, maxOutputTokens }),
        { timeout: cfg.timeoutMs },
      );
      const latencyMs = Date.now() - startedAt;
      const text = (response.output_text ?? '').trim();
      const tokensIn = response.usage?.input_tokens ?? 0;
      const tokensOut = response.usage?.output_tokens ?? 0;
      const tokensCached = response.usage?.input_tokens_details?.cached_tokens ?? 0;
      const tokensReasoning = response.usage?.output_tokens_details?.reasoning_tokens ?? 0;

      let data: T;
      try {
        data = interpretOutput<T>(task, text, schema, payload.jsonMode);
      } catch (err) {
        recordAiCall({ task, model, provider, latency_ms: latencyMs, tokens_in: tokensIn, tokens_out: tokensOut, outcome: 'schema_invalid', attempt });
        throw err;
      }

      recordAiCall({ task, model, provider, latency_ms: latencyMs, tokens_in: tokensIn, tokens_out: tokensOut, outcome: 'ok', attempt });
      return {
        ok: true,
        result: { text, data, model, provider, fallbackUsed: false, latencyMs, tokensIn, tokensOut, tokensCached, tokensReasoning },
      };
    } catch (err) {
      if (err instanceof AiCallError) throw err;
      const latencyMs = Date.now() - startedAt;

      if (isPaidCallBlocked(err)) {
        recordAiCall({ task, model, provider, latency_ms: latencyMs, tokens_in: 0, tokens_out: 0, outcome: 'blocked', reason: (err as any).reason, attempt });
        throw err;
      }

      lastError = err;
      lastReason = describeError(err);
      const retryable = isRetryable(err);

      if (retryable && attempt < attempts - 1) {
        recordAiCall({ task, model, provider, latency_ms: latencyMs, tokens_in: 0, tokens_out: 0, outcome: 'retry', reason: lastReason, attempt });
        await sleep(RETRY_JITTER_MIN_MS + Math.random() * (RETRY_JITTER_MAX_MS - RETRY_JITTER_MIN_MS));
        continue;
      }

      recordAiCall({ task, model, provider, latency_ms: latencyMs, tokens_in: 0, tokens_out: 0, outcome: 'failed', reason: lastReason, attempt });
      break;
    }
  }

  return { ok: false, error: lastError, reason: lastReason };
}

function chooseModels(task: AiTask): { model: KnownModel; second: KnownModel | null } {
  const primary = effectivePrimaryModel();
  if (TASKS[task].light && primary !== SECOND_MODEL) return { model: SECOND_MODEL, second: primary };
  return { model: primary, second: secondModelFor(primary) };
}

function buildResponsesRequest(args: {
  task: AiTask;
  model: KnownModel;
  payload: AiCallPayload;
  schema: TaskSchema | undefined;
  maxOutputTokens: number;
}): OpenAI.Responses.ResponseCreateParamsNonStreaming {
  const { task, model, payload, schema, maxOutputTokens } = args;
  const caps = MODELS[model];
  const cfg = TASKS[task];

  const userContent: OpenAI.Responses.ResponseInputContent[] = [{ type: 'input_text', text: payload.user }];
  for (const image of payload.images ?? []) {
    const imageUrl = image.url ?? `data:${image.mimeType ?? 'image/jpeg'};base64,${image.base64 ?? ''}`;
    userContent.push({ type: 'input_image', detail: 'auto', image_url: imageUrl });
  }

  const input: OpenAI.Responses.ResponseInput = [];
  if (payload.system) input.push({ role: 'system', content: payload.system });
  input.push({ role: 'user', content: userContent });

  const format: OpenAI.Responses.ResponseFormatTextConfig = schema
    ? { type: 'json_schema', name: schema.name, strict: true, schema: schema.jsonSchema }
    : payload.jsonMode
      ? { type: 'json_object' }
      : { type: 'text' };

  return {
    model,
    input,
    text: { format },
    max_output_tokens: maxOutputTokens,
    ...(caps.reasoning ? { reasoning: { effort: cfg.effort } } : {}),
    ...(caps.sampling && payload.temperature !== undefined ? { temperature: payload.temperature } : {}),
  };
}

/** Parse and validate what came back, according to the task's contract. */
function interpretOutput<T>(task: AiTask, text: string, schema: TaskSchema | undefined, jsonMode?: boolean): T {
  if (schema) {
    const parsed = parseJson(task, text);
    const result = schema.zod.safeParse(parsed);
    if (!result.success) {
      // Field paths only — never the values, which may be the user's food.
      const paths = result.error.issues.map((issue) => issue.path.join('.') || '(root)').slice(0, 5);
      throw new AiCallError('SCHEMA_INVALID', task, `Model output rejected by ${schema.name} schema at ${paths.join(', ')}`);
    }
    return result.data as T;
  }
  if (jsonMode) return parseJson(task, text) as T;
  return undefined as T;
}

function parseJson(task: AiTask, text: string): unknown {
  let body = text.trim();
  if (body.startsWith('```')) {
    body = body.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new AiCallError('SCHEMA_INVALID', task, 'Model output is not valid JSON');
  }
}

function describeError(err: unknown): string {
  const status = (err as any)?.status ?? (err as any)?.statusCode;
  if (status) return `http_${status}`;
  return String((err as any)?.name ?? 'error');
}

/** Test seams: no real waiting between attempts. */
export const __testables = {
  setSleep(fn: Sleep | null): void {
    sleep = fn ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  },
  chooseModels,
  buildResponsesRequest,
};
