/**
 * Billing wrappers for the model clients.
 *
 * Every paid call the backend makes goes through an OpenAI-shaped SDK client
 * (the Groq SDK mirrors it) or a raw `fetch` to a vendor endpoint. Rather than
 * add a billing line to each of the ~109 call sites — most of which have no
 * user in scope and no reason to know a ledger exists — the clients themselves
 * are wrapped once, here, and read the caller from the request context.
 *
 * Two properties this buys that per-call-site billing does not:
 *   - a new call site is billed the day it is written, with no one remembering
 *   - there is one definition of what a call costs, next to one price list
 *
 * Since the wrappers already sit on every paid call, they are also where the
 * spend guard goes: `assertPaidCallAllowed` runs before the provider is reached
 * and throws instead of calling it. Gating at the route would only protect the
 * routes somebody remembered to gate; gating here means a call site added next
 * year is gated the day it is written, by the same wrapper that bills it.
 *
 * The two halves fail in opposite directions on purpose. The guard throws — a
 * refused call is the point. The ledger write never throws into a caller and
 * never delays one: a failed write is a rounding error against the monthly cap,
 * while a failed user request is not.
 *
 * Before a user's call, the guard reserves the most that call can cost against
 * the hard monthly limit; the bill afterwards settles that reservation to the
 * real cost, and a call that throws releases it. The worst case is computed here
 * from what the request carries: its size, its images and its output ceiling.
 *
 * Ahead of the spend guard, a chat or Responses call made for a user request is
 * admitted against the action's token allowance (utils/actionTokenBudget.ts):
 * its exact input count must fit what is left of 1,500 and its completion
 * ceiling is cut to what is left of 1,500.
 */

import {
  estimateCostEur,
  estimateImageCostEur,
  estimateTranscriptionBoundEur,
  estimateTranscriptionCostEur,
  estimateTranscriptionTokenCostEur,
  estimateTtsCostEur,
  estimateVisionCostEur,
  approximateTokens,
  recordAiCost,
  recordAiSpend,
  IMAGE_INPUT_TOKENS_BOUND,
} from './aiCostEstimator.js';
import {
  getAiUsageContext,
  UNATTRIBUTED_FEATURE_KEY,
} from './aiUsageContext.js';
import { assertPaidCallAllowed } from './paidCallGuard.js';
import type { SpendReservation } from './aiSpendLedger.js';
import { admitTokenCall, type TokenAdmission } from './actionTokenBudget.js';
import { PAID_CALL_LIMITS } from '../config/costGuard.js';
import { logger } from './logger.js';

/**
 * Charge tokens to whoever the current request belongs to. `tokensCached` is the
 * part of `tokensIn` served from the provider's prompt cache, billed at its
 * cached rate. `reservation` is what the guard reserved for this call.
 */
export function billTokens(
  model: string,
  tokensIn: number,
  tokensOut: number,
  tokensCached: number = 0,
  reservation?: SpendReservation,
): void {
  const ctx = getAiUsageContext();
  const userId = ctx?.userId ?? reservation?.userId;
  // Guests and background work have no row to bill. The call still happened and
  // still cost us money, but there is no user whose cap it counts against.
  if (!userId) return;

  fireAndForget(
    recordAiCost(userId, ctx?.featureKey || UNATTRIBUTED_FEATURE_KEY, model, tokensIn, tokensOut, tokensCached, reservation),
    userId,
    model,
  );
}

/** Charge an amount already worked out in euros (images, audio). */
export function billSpend(model: string, costEur: number, reservation?: SpendReservation): void {
  const ctx = getAiUsageContext();
  const userId = ctx?.userId ?? reservation?.userId;
  if (!userId) return;
  // Nothing to record, unless a reservation is waiting to be settled.
  if (!(costEur > 0) && !reservation) return;

  fireAndForget(
    recordAiSpend(userId, ctx?.featureKey || UNATTRIBUTED_FEATURE_KEY, model, costEur > 0 ? costEur : 0, reservation),
    userId,
    model,
  );
}

/** Return a reservation untouched, for a call that failed before it cost anything. */
export function releaseReservation(model: string, reservation?: SpendReservation): void {
  if (reservation) billSpend(model, 0, reservation);
}

/**
 * For the handful of paid calls made with `fetch` rather than an SDK — Gemini,
 * and the image endpoints that are called over HTTP directly.
 *
 * These call sites must also call `guardRawCall` before the fetch; there is no
 * wrapper standing between them and the provider to do it for them.
 */
export function billRawCall(params: {
  model: string;
  tokensIn?: number;
  tokensOut?: number;
  images?: number;
  quality?: string;
  reservation?: SpendReservation;
}): void {
  if (params.images) {
    billSpend(params.model, estimateImageCostEur(params.model, params.images, params.quality), params.reservation);
    return;
  }
  billTokens(params.model, params.tokensIn ?? 0, params.tokensOut ?? 0, 0, params.reservation);
}

/** The model name Google Vision spend is filed under in the ledger. */
export const GOOGLE_VISION_MODEL = 'google-vision';

/**
 * Charge a Google Vision request.
 *
 * `features` is how many detection types the request asked for — Vision bills per
 * feature per image, so one photo sent for both text and labels is two units.
 * Vision was the last paid provider whose calls never reached the ledger: an
 * image scan looked free to the monthly cap while costing us real money.
 *
 * `features` may be 0 for a request that failed, which only settles `reservation`.
 */
export function billVisionCall(features: number = 1, reservation?: SpendReservation): void {
  billSpend(GOOGLE_VISION_MODEL, features > 0 ? estimateVisionCostEur(features) : 0, reservation);
}

function fireAndForget(
  work: Promise<{ costEur: number; withinCap: boolean }>,
  userId: string,
  model: string,
): void {
  void work
    .then(({ costEur, withinCap }) => {
      if (!withinCap) {
        logger.warn(
          { userId, model, costEur },
          'AI cost cap reached - further AI requests will be refused this month',
        );
      }
    })
    .catch((error: any) => {
      logger.warn({ userId, model, error: error?.message }, 'Could not record the cost of an AI call');
    });
}

// ─── SDK client wrapping ─────────────────────────────────────────────────────

/**
 * Replace a method on an object with a wrapped version.
 *
 * Assigns an own property that shadows the SDK's prototype method, which is why
 * the original has to be bound to its own receiver first. Silently does nothing
 * when the endpoint is absent, so the same install can run against SDKs with
 * different surfaces (Groq has no images or embeddings).
 */
function wrapMethod<T extends object>(
  owner: T | undefined,
  name: string,
  make: (original: (...args: any[]) => any) => (...args: any[]) => any,
): void {
  if (!owner) return;
  const original = (owner as any)[name];
  if (typeof original !== 'function') return;
  // Guard against installing twice on the same client.
  if ((original as any).__billed) return;

  const wrapped = make(original.bind(owner));
  (wrapped as any).__billed = true;
  (owner as any)[name] = wrapped;
}

/** Sum the text of a chat request, to estimate prompt size when usage is absent. */
function promptText(params: any): string {
  const messages = Array.isArray(params?.messages) ? params.messages : [];
  return messages
    .map((m: any) => {
      if (typeof m?.content === 'string') return m.content;
      if (Array.isArray(m?.content)) {
        return m.content.map((part: any) => part?.text ?? '').join(' ');
      }
      return '';
    })
    .join(' ');
}

/**
 * Pass a stream through untouched while watching it go by.
 *
 * A Proxy rather than an async generator so the object the caller receives is
 * still the SDK's Stream — `.controller`, `.tee()` and the rest survive. Only
 * iteration is intercepted, and only to count what came out.
 */
function billedStream(stream: any, model: string, params: any, reservation?: SpendReservation, admission?: TokenAdmission): any {
  let billed = false;

  // A stream nobody iterates is never billed, and its reservation stays counted:
  // the safe direction for a cost we cannot see.
  const bill = (tokensIn: number, tokensOut: number, tokensCached: number = 0) => {
    if (billed) return;
    billed = true;
    admission?.settle(tokensIn, tokensOut);
    billTokens(model, tokensIn, tokensOut, tokensCached, reservation);
  };

  return new Proxy(stream, {
    get(target, prop, receiver) {
      if (prop === Symbol.asyncIterator) {
        return async function* () {
          let text = '';
          let usage: any = null;

          try {
            for await (const chunk of target as AsyncIterable<any>) {
              text += chunk?.choices?.[0]?.delta?.content ?? '';
              // OpenAI sends a final usage-only chunk when asked; Groq tucks the
              // same numbers into x_groq on its last chunk.
              usage = chunk?.usage ?? chunk?.x_groq?.usage ?? usage;
              yield chunk;
            }
          } finally {
            // In `finally` so an abandoned stream — client hung up, caller broke
            // out early — still bills for the tokens already produced.
            if (usage) {
              bill(usage.prompt_tokens ?? 0, usage.completion_tokens ?? 0, usage.prompt_tokens_details?.cached_tokens ?? 0);
            } else {
              bill(approximateTokens(promptText(params)), approximateTokens(text));
            }
          }
        };
      }

      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

/**
 * Speech is billed by the minute, and a plain transcription response does not
 * say how long the audio was. `verbose_json` returns a duration; everything
 * else gets an estimate from the transcript, at roughly 150 spoken words —
 * about 900 characters — per minute.
 */
function transcriptionSeconds(response: any): number {
  const reported = Number(response?.duration);
  if (Number.isFinite(reported) && reported > 0) return reported;

  const text = typeof response === 'string' ? response : (response?.text ?? '');
  return (text.length / 900) * 60;
}

/**
 * The gpt-4o transcribe models bill audio as tokens and say how many in a
 * `usage` block of type 'tokens'; those are billed exactly. Everything else
 * (whisper-1, a response without usage) is billed by the minute.
 */
function transcriptionCostEur(model: string, response: any): number {
  const usage = response?.usage;
  if (usage?.type === 'tokens' && Number.isFinite(usage.input_tokens)) {
    const byTokens = estimateTranscriptionTokenCostEur(model, usage.input_tokens, usage.output_tokens ?? 0);
    if (byTokens !== null) return byTokens;
  }
  return estimateTranscriptionCostEur(model, transcriptionSeconds(response));
}

/**
 * Install billing on an OpenAI-shaped client, in place. Returns the same
 * client so it can be used inline at the point of construction.
 *
 * `provider` only decides whether we may ask for a usage chunk on streams:
 * OpenAI documents `stream_options.include_usage`, and asking turns a character
 * estimate into the vendor's own token count. Groq is left alone rather than
 * risk an unknown parameter on a live path; its final chunk carries usage
 * anyway.
 */
export function installAiBilling<T extends object>(
  client: T | null | undefined,
  provider: 'openai' | 'groq' = 'openai',
): T | null | undefined {
  if (!client) return client;

  const anyClient = client as any;

  wrapMethod(anyClient?.chat?.completions, 'create', (original) => async (params: any, ...rest: any[]) => {
    const wantsStream = params?.stream === true;

    const effectiveParams =
      wantsStream && provider === 'openai' && params.stream_options === undefined
        ? { ...params, stream_options: { include_usage: true } }
        : params;

    // Reasoning models take `max_completion_tokens` and reject `max_tokens`
    // (src/ai/providers/openai.ts translates for them); the ceiling applies to
    // whichever field the call carries.
    const ceilingField =
      effectiveParams?.max_completion_tokens !== undefined ? 'max_completion_tokens' : 'max_tokens';
    const admission = await admitTokenCall(anyClient, 'chat', withOutputCeiling(effectiveParams, ceilingField), ceilingField);
    const sent = admission.sent;
    const reservation = await guardOrRelease(admission, () =>
      assertPaidCallAllowed({ model: params?.model, reserveEur: tokenCallBoundEur(sent, ceilingField) }),
    );
    reportOversizedPrompt(params);

    const response = await callOrRelease(() => original(sent, ...rest), params?.model, reservation, admission);
    const model = response?.model ?? params?.model ?? 'unknown';

    if (wantsStream) return billedStream(response, model, params, reservation, admission);

    admission.settle(response?.usage?.prompt_tokens ?? 0, response?.usage?.completion_tokens ?? 0);
    billTokens(
      model,
      response?.usage?.prompt_tokens ?? 0,
      response?.usage?.completion_tokens ?? 0,
      response?.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      reservation,
    );
    return response;
  });

  // The Responses API reports the same numbers under different names.
  wrapMethod(anyClient?.responses, 'create', (original) => async (params: any, ...rest: any[]) => {
    const admission = await admitTokenCall(anyClient, 'responses', withOutputCeiling(params, 'max_output_tokens'), 'max_output_tokens');
    const sent = admission.sent;
    const reservation = await guardOrRelease(admission, () =>
      assertPaidCallAllowed({ model: params?.model, reserveEur: tokenCallBoundEur(sent, 'max_output_tokens') }),
    );
    reportOversizedPrompt(params);
    const response = await callOrRelease(() => original(sent, ...rest), params?.model, reservation, admission);
    admission.settle(response?.usage?.input_tokens ?? 0, response?.usage?.output_tokens ?? 0);
    billTokens(
      response?.model ?? params?.model ?? 'unknown',
      response?.usage?.input_tokens ?? 0,
      response?.usage?.output_tokens ?? 0,
      response?.usage?.input_tokens_details?.cached_tokens ?? 0,
      reservation,
    );
    return response;
  });

  wrapMethod(anyClient?.images, 'generate', (original) => async (params: any, ...rest: any[]) => {
    const model = params?.model ?? 'dall-e-3';
    const reservation = await assertPaidCallAllowed({
      model,
      reserveEur: estimateImageCostEur(model, Math.max(1, Number(params?.n) || 1), params?.quality),
    });
    const response = await callOrRelease(() => original(params, ...rest), model, reservation);
    const count = response?.data?.length ?? params?.n ?? 1;
    billSpend(model, estimateImageCostEur(model, count, params?.quality), reservation);
    return response;
  });

  wrapMethod(anyClient?.audio?.transcriptions, 'create', (original) => async (params: any, ...rest: any[]) => {
    const model = params?.model ?? 'whisper-1';
    const reservation = await assertPaidCallAllowed({ model, reserveEur: estimateTranscriptionBoundEur(model) });
    const response = await callOrRelease(() => original(params, ...rest), model, reservation);
    billSpend(model, transcriptionCostEur(model, response), reservation);
    return response;
  });

  wrapMethod(anyClient?.audio?.speech, 'create', (original) => async (params: any, ...rest: any[]) => {
    const model = params?.model ?? 'tts-1';
    const cost = estimateTtsCostEur(model, (params?.input ?? '').length);
    const reservation = await assertPaidCallAllowed({ model, reserveEur: cost });
    const response = await callOrRelease(() => original(params, ...rest), model, reservation);
    billSpend(model, cost, reservation);
    return response;
  });

  wrapMethod(anyClient?.embeddings, 'create', (original) => async (params: any, ...rest: any[]) => {
    const requested = params?.model ?? 'text-embedding-3-small';
    const reservation = await assertPaidCallAllowed({
      model: requested,
      reserveEur: estimateCostEur(requested, requestSize(params?.input).chars, 0),
    });
    const response = await callOrRelease(() => original(params, ...rest), requested, reservation);
    const model = response?.model ?? requested;
    billTokens(model, response?.usage?.prompt_tokens ?? 0, 0, 0, reservation);
    return response;
  });

  return client;
}

/** Make the provider call; if it throws, hand the reservation back before re-throwing. */
async function callOrRelease(
  call: () => Promise<any>,
  model: string | undefined,
  reservation: SpendReservation | undefined,
  admission?: TokenAdmission,
): Promise<any> {
  try {
    return await call();
  } catch (error) {
    releaseReservation(model ?? 'unknown', reservation);
    admission?.release(error);
    throw error;
  }
}

/** The spend guard, after the token admission: a refusal hands the tokens back. */
async function guardOrRelease<T>(admission: TokenAdmission, guard: () => Promise<T>): Promise<T> {
  try {
    return await guard();
  } catch (error) {
    admission.release(error);
    throw error;
  }
}

/**
 * UTF-8 bytes and images in a request body, without the image bytes.
 *
 * Every byte is counted as a token. A byte-level tokenizer never makes a token
 * smaller than one byte, so this is never below the provider's count.
 */
function requestSize(body: unknown): { chars: number; images: number } {
  let images = 0;
  try {
    const json = JSON.stringify(body ?? '', (_key, value) => {
      if (value && typeof value === 'object' && (value.type === 'image_url' || value.type === 'input_image')) {
        images += 1;
        return undefined;
      }
      return value;
    });
    return { chars: json ? Buffer.byteLength(json, 'utf8') : 0, images };
  } catch {
    // Unserialisable: reserve as if it were a full prompt with one image.
    return { chars: PAID_CALL_LIMITS.maxPromptTokens * 4, images: 1 };
  }
}

/**
 * The most a chat or Responses call can cost: every byte of the request as
 * an input token, each image at the largest image price, and the full output
 * ceiling the call was sent with — once per choice when it asks for several.
 */
function tokenCallBoundEur(
  sent: any,
  outputField: 'max_tokens' | 'max_completion_tokens' | 'max_output_tokens',
): number {
  const { chars, images } = requestSize(sent);
  const output = Number(sent?.[outputField]);
  const outputTokens = Number.isFinite(output) && output > 0 ? output : PAID_CALL_LIMITS.maxDeclaredOutputTokens;
  const choices = Math.max(1, Number(sent?.n) || 1);
  return estimateCostEur(sent?.model ?? 'unknown', chars + images * IMAGE_INPUT_TOKENS_BOUND, outputTokens * choices);
}

/**
 * Say something when a prompt is bigger than we intended to send.
 *
 * `PAID_CALL_LIMITS.maxPromptTokens` is a design target for how much context a
 * call should carry, and nothing was measuring it. It is reported rather than
 * enforced, deliberately: truncating a prompt in a generic wrapper that cannot see
 * what the caller was building would turn a cost problem into a wrong-answer
 * problem — a meal plan silently missing half its fridge is worse than a meal plan
 * that cost more than we budgeted for.
 *
 * So this is the instrument, not the valve. The valve is on the other side: the
 * deterministic-first router and the per-intent context builders decide how much
 * goes in. When these lines stop appearing, the context work is done; while they
 * appear, they name the model and the size that need looking at.
 */
function reportOversizedPrompt(params: any): void {
  const tokens = approximateTokens(promptText(params));
  if (tokens <= PAID_CALL_LIMITS.maxPromptTokens) return;

  logger.warn(
    { model: params?.model, approxPromptTokens: tokens, target: PAID_CALL_LIMITS.maxPromptTokens },
    'Prompt is larger than the context target — more is being sent than intended',
  );
}

/**
 * How much completion this call is allowed, and who decided.
 *
 * Two different questions wear the same units. "What should a call that never
 * thought about length be allowed?" is a safety question, and its answer is
 * deliberately low. "What does this batch need to not come back truncated?" is a
 * sizing question, and only the call site can answer it. Answering the second
 * with the first is how the week planner ended up asking for 2600 and producing
 * plans cut off mid-JSON — a clamp there did not save the money, it spent the
 * prompt and threw away the reply.
 *
 * So a declared ceiling wins over the default roof, and is itself bounded.
 */
function outputCeiling(): number {
  const declared = Number(getAiUsageContext()?.declaredOutputCeiling);
  if (!Number.isFinite(declared) || declared <= PAID_CALL_LIMITS.maxOutputTokens) {
    return PAID_CALL_LIMITS.maxOutputTokens;
  }
  return Math.min(declared, PAID_CALL_LIMITS.maxDeclaredOutputTokens);
}

/**
 * Clamp a completion length, and supply one when the caller forgot.
 *
 * Output tokens are the expensive half of a chat call — ten dollars a million on
 * gpt-4o against two and a half for input — and a request with no ceiling is a
 * request whose price is decided by the model. Most call sites already pass a
 * sensible number and are untouched; this exists for the ones that do not, and
 * for the one that passes something absurd.
 */
function withOutputCeiling(
  params: any,
  field: 'max_tokens' | 'max_completion_tokens' | 'max_output_tokens',
): any {
  const ceiling = outputCeiling();
  const requested = Number(params?.[field]);

  if (Number.isFinite(requested) && requested > 0 && requested <= ceiling) return params;

  if (Number.isFinite(requested) && requested > ceiling) {
    // Above the declared ceiling too, so the call site's own number was not
    // enough to explain this and the truncation is worth a line either way.
    logger.warn(
      { model: params?.model, requested, ceiling, declared: getAiUsageContext()?.declaredOutputCeiling },
      'Clamped a model call to the maximum output tokens',
    );
  }

  return { ...params, [field]: ceiling };
}

/** Exported for tests, which need to check the estimate without a live call. */
export const __testables = { promptText, transcriptionSeconds, estimateCostEur, withOutputCeiling, tokenCallBoundEur };
