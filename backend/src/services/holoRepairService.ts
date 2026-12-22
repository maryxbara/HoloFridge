/**
 * Holo Repair Service
 * Attempts to repair invalid JSON responses from the generator
 */

import { callResponsesAPI } from "./openaiResponseClient.js";
import { clipToTokens, estimateTokens, PROMPT_TOKEN_BUDGET } from "./holoScopedContext.js";

/**
 * The broken answer, cut so the payload it travels in fits the budget next to
 * the repair prompt. Measured escaped, as sent: a reply that ran to the output
 * ceiling cannot travel whole, so its tail goes and the repair keeps the rest.
 */
function fitBrokenOutput(invalidOutput: string, systemPrompt: string, payload: (output: string) => string): string {
  const room = PROMPT_TOKEN_BUDGET - estimateTokens(systemPrompt);
  const fits = (length: number) => estimateTokens(payload(`${invalidOutput.slice(0, length)}…`)) <= room;
  if (estimateTokens(payload(invalidOutput)) <= room) return invalidOutput;
  let lo = 0;
  let hi = invalidOutput.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(mid)) lo = mid;
    else hi = mid - 1;
  }
  return `${invalidOutput.slice(0, lo)}…`;
}

const REPAIR_SYSTEM_PROMPT = `Fix the JSON to satisfy the HoloChatResponseSchema.
Do not change the meaning, only fix structure, types, and required fields.
Return JSON only.
Ensure all human-readable strings remain in <LANG>. Do not mix languages.

CRITICAL mode values (use EXACTLY these strings):
- "recipe_suggest" (NOT "recipe" or "recipes")
- "shopping_list" (NOT "shopping")
- "storage_advice" (NOT "storage")
- "cooking_howto" (NOT "howto" or "cooking")
- "inventory_help" (NOT "inventory")

message_short: 1-2 sentences, max 280 characters, never cut a sentence mid-word.

Schema summary:
{
  "mode": "recipe_suggest|shopping_list|storage_advice|cooking_howto|inventory_help",
  "message_short": "1-2 sentences, max 280 characters, never cut a sentence mid-word",
  "grounding": { "used_from_inventory": [], "expiring_soon_used": [], "missing_items": [] },
  "cards": [],
  "actions": []
}

Card types:
- recipe: { type, title, time_min, difficulty, why_this, ingredients_have, ingredients_need_to_buy, steps_short, tips }
  ingredients_have/ingredients_need_to_buy are strings ending with the amount in
  parentheses, e.g. "Eggs (3)", "Flour (250 g)". Keep any amounts already present;
  never invent one for an ingredient that has none.
- shopping_list: { type, title, groups: [{ group, items: [{ name, qty?, note? }] }], budget_tip? }
- storage: { type, product, best_place("fridge"|"freezer"|"pantry"|"counter"|"room_temperature"), container, do, avoid, estimated_life, based_on_user_state? }
- howto: { type, title, time_min, steps_short, seasoning_options, common_mistakes, equipment_used }
- inventory_help: { type, title, steps_short, detected_intent? }

difficulty must be one of: "beginner", "intermediate", "pro".

Return valid JSON only.`;

/**
 * Scoped-chat repair prompts — the recipe and shopping panels.
 *
 * Separate from the prompt above, which describes HoloChatResponseSchema: aimed
 * at a scoped answer it would faithfully rewrite the card into mode/cards/actions
 * and fail validation a second time. One static prompt per scope rather than one
 * assembled per request, so both stay cache-stable like the prompts they repair.
 */
const RECIPE_SCOPED_REPAIR_PROMPT = `The assistant answered a question about a single recipe but returned output the app cannot read. Rewrite it as valid JSON in the required shape.

RULES:
- Keep the meaning, the facts and the wording of the original answer. Fix only structure, types and field names. Never invent content the original does not contain; if it carries no answer at all, write a short one from the question alone.
- Return JSON only — no prose, no explanation, no code fences.
- Every human-readable string must be in <LANG>. Do not mix languages.
- "title" is required. Every other field is optional: omit it rather than sending an empty string or an empty array.
- "bullets" and "steps" hold at most 6 short strings each.

REQUIRED SHAPE:
{
  "title": "2-5 word heading for the answer",
  "intro": "optional single short sentence",
  "bullets": ["optional short items, up to 6"],
  "steps": ["optional short how-to steps, up to 6"],
  "note": "optional short closing hint"
}

If the original output refused the question as unrelated to the recipe, return exactly: {"off_topic": true}`;

const SHOPPING_SCOPED_REPAIR_PROMPT = `The assistant answered a question about a shopping list but returned output the app cannot read. Rewrite it as valid JSON in the required shape.

RULES:
- Keep the meaning, the facts and the wording of the original answer. Fix only structure, types and field names. Never invent content the original does not contain; if it carries no answer at all, write a short one from the question alone.
- Return JSON only — no prose, no explanation, no code fences.
- Every human-readable string must be in <LANG>. Do not mix languages.
- "title" is required. Every other field is optional: omit it rather than sending an empty string or an empty array.
- "bullets" and "steps" hold at most 6 short strings each.
- Include "proposed_list" only if the original output actually proposed list changes. Keep each item name exactly as the original wrote it. "quantity" is a number, "unit" is one of "pieces", "kg", "L", and "action" is one of "keep", "add", "remove", "replace" — those three are English machine codes, never translated.

REQUIRED SHAPE:
{
  "title": "2-5 word heading for the answer",
  "intro": "optional single short sentence",
  "bullets": ["optional short items, up to 6"],
  "steps": ["optional short how-to steps, up to 6"],
  "note": "optional short closing hint",
  "proposed_list": {
    "summary": "one short sentence describing the proposal",
    "items": [{ "name": "...", "quantity": 1, "unit": "pieces", "category": "...", "action": "add", "replaces": "...", "reason": "..." }]
  }
}

If the original output refused the question as unrelated to shopping, return exactly: {"off_topic": true}`;

/**
 * One repair attempt for a scoped-chat answer.
 *
 * Reports its own scope as the chat type so the retry lands on the panel that
 * caused it in `holo_llm_usage` rather than inflating the main chat's cost.
 */
export async function repairScopedOnce(params: {
  scope: "recipe" | "shopping";
  invalid_output: string;
  userQuestion: string;
  language?: string;
  /** Ceiling of the call being repaired: the fixed JSON is the same size. */
  maxOutputTokens: number;
  userId: string;
  intent: string;
}): Promise<string> {
  const languageCodeFull = (params.language || "en").trim().toLowerCase();
  const languageCode = languageCodeFull.split(/[-_]/)[0] || "en";
  const prompt =
    params.scope === "recipe" ? RECIPE_SCOPED_REPAIR_PROMPT : SHOPPING_SCOPED_REPAIR_PROMPT;
  const systemPrompt = prompt.replace("<LANG>", languageCode);
  const question = clipToTokens(params.userQuestion, 100);
  const payload = (invalidOutput: string) =>
    JSON.stringify({
      question,
      invalid_output: invalidOutput,
      language: languageCode,
      instruction: "Fix this into the required JSON shape. Return valid JSON only."
    });

  return await callResponsesAPI({
    systemPrompt,
    userContent: payload(fitBrokenOutput(params.invalid_output, systemPrompt, payload)),
    temperature: 0.0,
    maxOutputTokens: params.maxOutputTokens,
    userId: params.userId,
    chatType: params.scope,
    intent: params.intent
  });
}

/**
 * Attempt to repair invalid JSON output
 */
export async function repairOnce(params: {
  invalid_output: string;
  required_mode?: string;
  language?: string;
  /** Ceiling of the call being repaired: the fixed JSON is the same size. */
  maxOutputTokens: number;
  userId: string;
  intent: string;
}): Promise<string> {
  const languageCodeFull = (params.language || "en").trim().toLowerCase();
  const languageCode = languageCodeFull.split(/[-_]/)[0] || "en";
  const systemPrompt = REPAIR_SYSTEM_PROMPT.replace("<LANG>", languageCode);
  const payload = (invalidOutput: string) =>
    JSON.stringify({
      invalid_output: invalidOutput,
      required_mode: params.required_mode ?? null,
      language: languageCode,
      instruction: "Fix this JSON to match the schema. Return valid JSON only."
    });

  return await callResponsesAPI({
    systemPrompt,
    userContent: payload(fitBrokenOutput(params.invalid_output, systemPrompt, payload)),
    temperature: 0.0,
    maxOutputTokens: params.maxOutputTokens,
    userId: params.userId,
    chatType: "main",
    intent: params.intent
  });
}

