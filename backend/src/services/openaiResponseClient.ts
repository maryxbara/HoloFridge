/**
 * The Holo chat services' one way to a model.
 *
 * Eight services (`holoResponseGenerator`, `holoSentenceWriter`,
 * `holoIntentRouter`, the recipe/shopping chats, the week planner, repair) call
 * `callResponsesAPI` with a system prompt, a user turn and a stated completion
 * ceiling. Since Holo upgrade S2 it is an adapter over `src/ai/aiCall.ts` with
 * task `chat`: the model comes from `AI_PRIMARY_MODEL`, the call carries the
 * chat timeout (20 s) and one jittered retry, and gpt-4o-mini answers when Luna
 * is down. The `holo_llm_usage` line is still written here, with the model
 * that actually answered.
 *
 * `openaiClient` is kept for the two call sites that stream or need the raw SDK
 * (routes/holoAiRoutes.ts, services/holoAiService.ts). It is billed, and it
 * follows the same primary switch through `installPrimaryModelRouting`.
 */

import OpenAI from "openai";
import { env } from "../config/env.js";
import { logLlmUsage, type HoloChatType } from "../utils/llmUsageLog.js";
import { installAiBilling } from "../utils/aiBilling.js";
import { aiCall } from "../ai/aiCall.js";
import { installPrimaryModelRouting } from "../ai/providers/openai.js";
import { logger } from "../utils/logger.js";
import { estimateTokens, HOLO_CALL_TOKEN_LIMITS } from "./holoScopedContext.js";

export const openaiClient = installPrimaryModelRouting(
  installAiBilling(
    new OpenAI({
      apiKey: env.OPENAI_API_KEY
    }),
    'openai',
  ),
)!;

/**
 * One chat-task model call with a declared completion ceiling.
 *
 * `maxOutputTokens` is required: an implicit default let call sites drift into
 * paying for headroom nobody had chosen. Each caller states its own ceiling,
 * and because they state it, it is passed to the billing guard as a declared
 * ceiling rather than left to meet the default roof.
 *
 * The model is the primary (`AI_PRIMARY_MODEL`); callers do not choose it. The
 * one exception is the intent router, which passes `task: "chat_route"` and is
 * answered by gpt-4o-mini with the primary behind it.
 *
 * Retries and fallback live in the router. A refusal from the paid-call guard
 * (`PaidCallBlockedError`) and a router error (`AiCallError`) both propagate
 * unchanged, as the provider's own errors did before.
 */
export async function callResponsesAPI(params: {
  systemPrompt: string;
  userContent: string;
  temperature?: number;
  maxOutputTokens: number;
  /**
   * Defaults to JSON mode. Callers that want a bare sentence ask for "text",
   * so the model is not forced to wrap it in an object.
   */
  responseFormat?: "json_object" | "text";
  /** Cost attribution for the `holo_llm_usage` line. */
  userId: string;
  chatType: HoloChatType;
  intent: string;
  /**
   * Which entitlement this call is spent against, for the AI budget ledger.
   * Defaults to the chat type and intent, which is enough to attribute a cost
   * even where no single feature key fits.
   */
  featureKey?: string;
  /** `chat_route` for intent classification, which runs on gpt-4o-mini. */
  task?: "chat" | "chat_route";
}): Promise<string> {
  // The builders fit their prompts to PROMPT_TOKEN_BUDGET; this line is how a
  // builder that stopped doing so shows up in the logs.
  const inputEstimate = estimateTokens(params.systemPrompt) + estimateTokens(params.userContent);
  if (inputEstimate > HOLO_CALL_TOKEN_LIMITS.input) {
    logger.warn(
      { event: "holo_prompt_over_limit", chatType: params.chatType, intent: params.intent, estimate: inputEstimate },
      "holo_prompt_over_limit"
    );
  }

  const result = await aiCall(params.task ?? "chat", {
    system: params.systemPrompt,
    user: params.userContent,
    jsonMode: (params.responseFormat ?? "json_object") === "json_object",
    temperature: params.temperature ?? 0.2,
    maxOutputTokens: Math.min(params.maxOutputTokens, HOLO_CALL_TOKEN_LIMITS.output),
    attribution: {
      userId: params.userId,
      featureKey: params.featureKey ?? `${params.chatType}:${params.intent}`,
    },
  });

  logLlmUsage({
    userId: params.userId,
    chatType: params.chatType,
    intent: params.intent,
    model: result.model,
    prompt_tokens: result.tokensIn,
    completion_tokens: result.tokensOut,
    cached_tokens: result.tokensCached ?? 0,
    ...(result.tokensReasoning ? { reasoning_tokens: result.tokensReasoning } : {}),
    latency_ms: result.latencyMs,
  });

  return result.text;
}
