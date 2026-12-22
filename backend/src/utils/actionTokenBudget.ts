/**
 * The token allowance of one user action, enforced on the provider's own count.
 *
 * Every model call goes through the billing wrapper (utils/aiBilling.ts), and
 * the wrapper asks here before it sends anything. The call's input is counted
 * exactly by the provider (`responses.inputTokens.count`, which bills nothing)
 * and the call is refused when that does not fit what is left of
 * ACTION_TOKEN_LIMITS.input; its completion ceiling is cut to what is left of
 * ACTION_TOKEN_LIMITS.output. What the call really used is settled after it.
 *
 * Only user requests are held to it. Jobs and scripts carry no allowance and
 * keep the plain output roof.
 *
 * The count is a round trip (~0.3 s). It is skipped only for a request whose
 * size in bytes already proves that it fits: a byte-level tokenizer never makes
 * a token smaller than a byte. A local estimate is not enough to decide — a
 * user can paste text that tokenizes several times denser than any estimate.
 */

import { ACTION_TOKEN_LIMITS } from '../config/costGuard.js';
import { estimateTokens, hasExactTokens, rememberExactTokens } from '../services/holoScopedContext.js';
import { getAiUsageContext } from './aiUsageContext.js';
import { isPaidCallBlocked, PaidCallBlockedError } from './paidCallGuard.js';
import { logger } from './logger.js';

type OutputField = 'max_tokens' | 'max_completion_tokens' | 'max_output_tokens';

/** A completion shorter than this cannot carry an answer. */
const MIN_OUTPUT_TOKENS = 64;
/** A request no bigger than this, in bytes, is admitted on its size alone. */
const SMALL_REQUEST_BYTES = 400;
const COUNT_TIMEOUT_MS = 5_000;
/**
 * What the provider counts for a system message with no text: the request's
 * own 3 tokens and the message's 4. Taken off a system prompt's count before
 * it is remembered, so the remembered number is the text alone.
 */
const SYSTEM_MESSAGE_OVERHEAD = 7;
/** System prompts shorter than this are not worth a count of their own. */
const REMEMBER_MIN_CHARS = 200;
/**
 * Used only when the count itself fails: the estimate, with room for text that
 * tokenizes denser than it assumes, and the per-message tokens on top. A photo
 * cannot be sized without the count and is refused.
 */
const FALLBACK_ESTIMATE_FACTOR = 1.5;
const FALLBACK_TOKENS_PER_MESSAGE = 8;

export interface TokenAdmission {
  /** The request to send, its completion ceiling cut to what the action has left. */
  sent: any;
  /** Record what the call really used. */
  settle(tokensIn: number, tokensOut: number): void;
  /** The call failed; hand the allowance back if the provider never ran it. */
  release(error?: unknown): void;
}

/** What the current action may still send and get back, in tokens. */
export function actionTokensLeft(): { input: number; output: number } {
  const ledger = getAiUsageContext()?.actionTokens;
  if (!ledger || ledger.perCall) return { ...ACTION_TOKEN_LIMITS };
  return {
    input: Math.max(0, ACTION_TOKEN_LIMITS.input - ledger.input),
    output: Math.max(0, ACTION_TOKEN_LIMITS.output - ledger.output),
  };
}

/**
 * Admit a chat or Responses call against the action's allowance, or throw
 * `PaidCallBlockedError('action_token_limit')` without calling the provider.
 */
export async function admitTokenCall(
  client: any,
  kind: 'chat' | 'responses',
  params: any,
  outputField: OutputField,
): Promise<TokenAdmission> {
  const ctx = getAiUsageContext();
  if (ctx?.origin !== 'request') return { sent: params, settle() {}, release() {} };

  const left = actionTokensLeft();
  const choices = Math.max(1, Number(params?.n) || 1);
  const requested = Number(params?.[outputField]);
  const output = Math.floor(Math.min(Number.isFinite(requested) && requested > 0 ? requested : left.output, left.output / choices));
  if (output < MIN_OUTPUT_TOKENS) refuse('output', MIN_OUTPUT_TOKENS, left.output, ctx.featureKey);

  const body = countBody(kind, params);
  const input = await inputTokens(client, body, left.input);
  if (input > left.input) refuse('input', input, left.input, ctx.featureKey);

  const ledger = ctx.actionTokens;
  const shared = ledger !== undefined && !ledger.perCall;
  if (shared) {
    ledger.input += input;
    ledger.output += output * choices;
  }

  let open = true;
  return {
    sent: output === requested ? params : { ...params, [outputField]: output },
    settle(tokensIn, tokensOut) {
      if (!open) return;
      open = false;
      if (tokensIn > input) {
        logger.warn({ featureKey: ctx.featureKey, counted: input, billed: tokensIn }, 'A model call billed more input than was counted');
      }
      // Without a usage block the reservation stands: the safe direction.
      if (!shared || !(tokensIn > 0)) return;
      ledger.input += tokensIn - input;
      ledger.output += Math.max(0, tokensOut) - output * choices;
    },
    release(error) {
      if (!open) return;
      open = false;
      // A provider that answered with an error status ran nothing it bills. A
      // timeout or a dropped connection may have, so its tokens stay counted.
      const status = Number((error as any)?.status ?? NaN);
      if (shared && (isPaidCallBlocked(error) || (status >= 400 && status < 600))) {
        ledger.input -= input;
        ledger.output -= output * choices;
      }
    },
  };
}

function refuse(what: 'input' | 'output', needed: number, left: number, featureKey?: string): never {
  logger.warn({ event: 'action_token_limit', what, needed, left, featureKey }, 'Refused a model call over the action token limit');
  throw new PaidCallBlockedError(
    'action_token_limit',
    `This call needs ${needed} ${what} tokens and the action has ${left} left`,
    featureKey,
  );
}

async function inputTokens(client: any, body: any, room: number): Promise<number> {
  const { bytes, images } = sizeOf(body);
  if (images === 0 && bytes <= Math.min(room, SMALL_REQUEST_BYTES)) return bytes;

  if (typeof client?.responses?.inputTokens?.count === 'function') {
    try {
      const [counted] = await Promise.all([
        client.responses.inputTokens.count(body, { timeout: COUNT_TIMEOUT_MS, maxRetries: 0 }),
        rememberSystemPrompt(client, body),
      ]);
      const tokens = Number(counted?.input_tokens);
      if (Number.isFinite(tokens) && tokens >= 0) return tokens;
    } catch (error: any) {
      logger.warn({ status: error?.status, error: error?.message }, 'Input token count failed, sizing the call by estimate');
    }
  }
  if (images > 0) return Number.POSITIVE_INFINITY;
  return fallbackInputTokens(body);
}

/**
 * Count the request's system prompt on its own, once, so the prompt builders'
 * `estimateTokens` has its exact size from then on. Never fails the call.
 */
async function rememberSystemPrompt(client: any, body: any): Promise<void> {
  const system =
    typeof body?.instructions === 'string'
      ? body.instructions
      : (Array.isArray(body?.input) ? body.input : []).find(
          (m: any) => (m?.role === 'system' || m?.role === 'developer') && typeof m?.content === 'string',
        )?.content;
  if (typeof system !== 'string' || system.length < REMEMBER_MIN_CHARS || hasExactTokens(system)) return;
  try {
    const counted = await client.responses.inputTokens.count(
      { model: body.model, input: [{ role: 'system', content: system }] },
      { timeout: COUNT_TIMEOUT_MS, maxRetries: 0 },
    );
    const tokens = Number(counted?.input_tokens) - SYSTEM_MESSAGE_OVERHEAD;
    if (Number.isFinite(tokens) && tokens > 0) rememberExactTokens(system, tokens);
  } catch {
    // The estimate stands for this prompt until a later call counts it.
  }
}

function fallbackInputTokens(body: any): number {
  const messages = Array.isArray(body?.input) ? body.input : [{ content: body?.input ?? '' }];
  let tokens = estimateTokens(String(body?.instructions ?? '')) * FALLBACK_ESTIMATE_FACTOR;
  for (const message of messages) {
    tokens += estimateTokens(messageText(message)) * FALLBACK_ESTIMATE_FACTOR + FALLBACK_TOKENS_PER_MESSAGE;
  }
  if (body?.text?.format) tokens += estimateTokens(JSON.stringify(body.text.format)) * FALLBACK_ESTIMATE_FACTOR;
  if (Array.isArray(body?.tools)) tokens += estimateTokens(JSON.stringify(body.tools)) * FALLBACK_ESTIMATE_FACTOR;
  return Math.ceil(tokens);
}

function messageText(message: any): string {
  if (typeof message?.content === 'string') return message.content;
  if (Array.isArray(message?.content)) return message.content.map((part: any) => part?.text ?? '').join(' ');
  return '';
}

/** UTF-8 bytes of the request without its images, and how many images it carries. */
function sizeOf(body: any): { bytes: number; images: number } {
  let images = 0;
  const json = JSON.stringify(body ?? '', (key, value) => {
    if (key === 'model') return undefined;
    if (value && typeof value === 'object' && (value.type === 'input_image' || value.type === 'image_url')) {
      images += 1;
      return undefined;
    }
    return value;
  });
  return { bytes: json ? Buffer.byteLength(json, 'utf8') : 0, images };
}

const RESPONSES_COUNT_FIELDS = [
  'model', 'input', 'instructions', 'text', 'tools', 'tool_choice', 'reasoning',
  'previous_response_id', 'conversation', 'truncation', 'parallel_tool_calls',
] as const;

/** The count endpoint's body for the request about to be sent. */
function countBody(kind: 'chat' | 'responses', params: any): any {
  if (kind === 'responses') {
    const body: Record<string, unknown> = {};
    for (const field of RESPONSES_COUNT_FIELDS) {
      if (params?.[field] !== undefined) body[field] = params[field];
    }
    return body;
  }

  const body: Record<string, unknown> = {
    model: params?.model,
    input: (Array.isArray(params?.messages) ? params.messages : []).map(chatMessageAsInput),
  };
  const format = params?.response_format;
  if (format?.type === 'json_object') body.text = { format: { type: 'json_object' } };
  if (format?.type === 'json_schema' && format.json_schema) {
    body.text = {
      format: {
        type: 'json_schema',
        name: format.json_schema.name,
        schema: format.json_schema.schema,
        strict: format.json_schema.strict ?? false,
      },
    };
  }
  if (Array.isArray(params?.tools) && params.tools.length > 0) {
    body.tools = params.tools
      .filter((tool: any) => tool?.type === 'function' && tool.function)
      .map((tool: any) => ({
        type: 'function',
        name: tool.function.name,
        description: tool.function.description,
        parameters: tool.function.parameters ?? {},
        strict: tool.function.strict ?? false,
      }));
  }
  return body;
}

function chatMessageAsInput(message: any): any {
  const role = ['system', 'developer', 'user', 'assistant'].includes(message?.role) ? message.role : 'user';
  const content = message?.content;
  if (typeof content === 'string') return { role, content };
  if (!Array.isArray(content)) {
    return { role, content: message?.tool_calls ? JSON.stringify(message.tool_calls) : String(content ?? '') };
  }
  if (role === 'assistant') return { role, content: content.map((part: any) => part?.text ?? '').join('\n') };
  return {
    role,
    content: content.map((part: any) => {
      if (part?.type === 'image_url') {
        const image = typeof part.image_url === 'string' ? { url: part.image_url } : part.image_url ?? {};
        return { type: 'input_image', image_url: image.url, detail: image.detail ?? 'auto' };
      }
      return { type: 'input_text', text: String(part?.text ?? '') };
    }),
  };
}
