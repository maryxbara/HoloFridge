/**
 * Scoped Holo chat — context sanitation.
 *
 * The recipe- and shopping-scoped chat paths take their context from the client
 * and hand it to the model. That payload is untrusted on two axes: it is a
 * prompt-injection surface, and it is unbounded token spend on a paid model.
 *
 * Everything here is an allowlist. Unknown keys are dropped, strings and arrays
 * are clamped to fixed budgets, so no caller can grow a prompt past a known
 * ceiling. Callers render the sanitized value into the USER message (never the
 * system prompt) and fit the finished block with `fitScopedContent`.
 */

import type { UserChatProfile } from "./fridgeSnapshotService.js";
import { dietPromptLabel } from "../recipes/diets.js";
import { ACTION_TOKEN_LIMITS } from "../config/costGuard.js";

/**
 * Backstop on the total serialized context of a single request. Sized above the
 * worst case the clamps below can produce (~25k for the shopping path), so it
 * only fires if those clamps are later loosened without revisiting this number.
 */
export const MAX_CONTEXT_CHARS = 32_000;

const RECIPE_TITLE_MAX = 120;
const RECIPE_INGREDIENTS_MAX = 40;
const RECIPE_INGREDIENT_MAX = 120;
const RECIPE_STEPS_MAX = 30;
const RECIPE_STEP_MAX = 400;

const LIST_ITEMS_MAX = 60;
const ITEM_NAME_MAX = 120;
const ITEM_UNIT_MAX = 40;
const ITEM_CATEGORY_MAX = 60;

const CONVERSATION_TURNS_MAX = 6;
const CONVERSATION_TURN_MAX = 300;

/**
 * The main chat's memory budget. Wider than the scoped panels' because the
 * transcript it reads is the server's own, not a client payload: a recipe the
 * user typed out, or a photo-meal card with its items, is longer than 300
 * characters and losing its tail is what turns a correction into a new request.
 * 24 turns × 800 chars is under 20k characters, inside MAX_CONTEXT_CHARS; in
 * practice the recap turns are clipped to 280 characters at the source
 * (`getEarlierTurns`), so a full budget is the current thread's own.
 *
 * The 24 covers the current thread (up to 12 turns) plus the recap of up to
 * three earlier conversations in the same chat (4 turns each) that the
 * two-week memory adds in front of it.
 */
export const MAIN_CHAT_TURN_LIMITS = { maxTurns: 24, maxChars: 800 } as const;

/**
 * How much of that memory each model call actually reads. The router only has
 * to tell a follow-up from a new request; the answer needs the last exchanges.
 * The newest two turns keep more of their text, since a card the user is
 * correcting is the one turn whose tail matters.
 */
export const ROUTER_TURN_LIMITS = { maxTurns: 4, maxChars: 240, latestChars: 500 } as const;
export const GENERATOR_TURN_LIMITS = { maxTurns: 6, maxChars: 300, latestChars: 800 } as const;

/**
 * The most one Holo model call may read and write, in tokens. Every chat,
 * router, repair and week-plan call goes through `callResponsesAPI`, which
 * holds the output to this ceiling whatever the caller asked for; the billing
 * wrapper refuses a call whose exact input count is over it.
 */
export const HOLO_CALL_TOKEN_LIMITS = ACTION_TOKEN_LIMITS;

/**
 * What the prompt builders aim for, system prompt and payload together. Below
 * the input ceiling because `estimateTokens` can read up to 1.2× under the real
 * count for the changing part of a prompt, and each message adds a few tokens.
 */
export const PROMPT_TOKEN_BUDGET = 1300;

/** How far `estimateTokens` reads under the real count at worst (short Nordic names). */
export const ESTIMATE_MAX_ERROR = 1.2;

/** What the request around a system and a user message adds to their text. */
const TWO_MESSAGE_OVERHEAD_TOKENS = 15;

/**
 * What a call with this system prompt may hold in estimated tokens, prompt and
 * payload together. When the prompt's count is exact (`measuredPromptTokens`),
 * only the payload is estimated, so it gets what is left of the input limit
 * shrunk by the worst estimate error: even then the call reads at most 1,500.
 * Otherwise `PROMPT_TOKEN_BUDGET`.
 */
export function promptTokenBudget(systemPrompt: string): number {
  if (!hasExactTokens(systemPrompt)) return PROMPT_TOKEN_BUDGET;
  const system = estimateTokens(systemPrompt);
  return system + Math.max(0, Math.floor((HOLO_CALL_TOKEN_LIMITS.input - TWO_MESSAGE_OVERHEAD_TOKENS - system) / ESTIMATE_MAX_ERROR));
}

/**
 * The most products one receipt call lists. A longer receipt keeps its first
 * lines, so the answer (one short object per product, plus the model's
 * reasoning) stays under the 1,200-token completion roof the billing wrapper
 * applies (PAID_CALL_LIMITS.maxOutputTokens). Reasoning alone ran 320–620 of
 * those on a 40-line receipt, so 18 short products fit with room to spare. The
 * Scan screen's answer also carries type and storage per product, and the
 * screen shows at most 10 items, so it asks for 10.
 */
export const RECEIPT_MAX_PRODUCTS = 18;
export const RECEIPT_SCAN_MAX_PRODUCTS = 10;

/**
 * The receipt text a receipt prompt may carry, in estimated tokens. Upper-case
 * abbreviations ("BNLS CHKN BRST", "МОЛОКО УЛЬТРАПАСТ") split into up to 1.56×
 * what `estimateTokens` reads, so 700 is at most ~1,100 real; with the rules
 * (≤ 361) the call stays inside the action's 1,500. About 40 receipt lines,
 * more than the products either call lists.
 */
export const RECEIPT_TEXT_TOKEN_BUDGET = 700;

/** Texts the provider has counted, by text. Filled by utils/actionTokenBudget.ts. */
const exactTokenCounts = new Map<string, number>();
const EXACT_TOKEN_COUNTS_MAX = 500;

/**
 * Remember the provider's own count for `text`, so `estimateTokens` returns it
 * from then on. System prompts repeat on every call, and an exact count for
 * them leaves the estimate only the part of a prompt that changes.
 */
export function rememberExactTokens(text: string, tokens: number): void {
  if (!text || !Number.isFinite(tokens) || tokens < 0) return;
  if (exactTokenCounts.size >= EXACT_TOKEN_COUNTS_MAX) {
    const oldest = exactTokenCounts.keys().next().value;
    if (oldest !== undefined) exactTokenCounts.delete(oldest);
  }
  exactTokenCounts.set(text, tokens);
}

export function hasExactTokens(text: string): boolean {
  return measuredPromptCounts.has(text) || exactTokenCounts.has(text);
}

/** Provider counts for our fixed prompts, by text. Never evicted. */
const measuredPromptCounts = new Map<string, number>();

/**
 * The provider's count for a fixed prompt, without the message around it, as
 * scripts/measure-prompt-tokens.ts reports it. The estimate reads our English
 * prompts up to ~1.4× high, which would leave a call's context too little room.
 * Keyed by the text, so an edited prompt falls back to the estimate until the
 * script is run again (or its first call counts it).
 */
export function measuredPromptTokens(text: string, tokens: number): void {
  measuredPromptCounts.set(text, tokens);
}

export function measuredPrompts(): ReadonlyMap<string, number> {
  return measuredPromptCounts;
}

/**
 * A token count without a tokenizer, fitted to what the model bills on 200
 * samples (recipes, fridge lists, app copy and our prompts, as prose, lines and
 * JSON, in all fifteen app languages): ASCII letters 0.26, spaces 0.3, digits
 * 0.7, ASCII punctuation 0.5, Cyrillic letters 0.45, other letters 1.5 (they
 * split the word around them), other symbols 1.5, emoji and anything else
 * outside the basic plane 2.5. Reads 0.63–1.2× the real count, 0.95× on
 * average; the 1.2 is short Nordic and Finnish names. Upper-case receipt text
 * reads up to 1.56×, so receipts have their own budget
 * (`RECEIPT_TEXT_TOKEN_BUDGET`). The real count wins once the provider has
 * given one (`rememberExactTokens`).
 */
export function estimateTokens(text: string): number {
  const exact = measuredPromptCounts.get(text) ?? exactTokenCounts.get(text);
  if (exact !== undefined) return exact;
  let tokens = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 128) {
      if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) tokens += 0.26;
      else if (code >= 48 && code <= 57) tokens += 0.7;
      else if (code === 32 || code === 9 || code === 10 || code === 13) tokens += 0.3;
      else tokens += 0.5;
    } else if (code >= 0x400 && code <= 0x4ff) {
      tokens += 0.45;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      tokens += 2.5;
      i++;
    } else {
      tokens += 1.5;
    }
  }
  return Math.ceil(tokens);
}

/** `text` cut to about `maxTokens` by the same estimate, with an ellipsis when cut. */
export function clipToTokens(text: string, maxTokens: number): string {
  if (estimateTokens(text) <= maxTokens) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (estimateTokens(text.slice(0, mid)) <= maxTokens - 2) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
}

export function tailTurnsForPrompt(
  turns: ReadonlyArray<SanitizedTurn> | undefined,
  limits: { maxTurns: number; maxChars: number; latestChars: number }
): SanitizedTurn[] {
  const tail = (turns ?? []).slice(-limits.maxTurns);
  return tail.map((turn, index) => {
    const max = index >= tail.length - 2 ? limits.latestChars : limits.maxChars;
    return turn.content.length > max
      ? { role: turn.role, content: `${turn.content.slice(0, max - 1).trimEnd()}…` }
      : turn;
  });
}

const PROPOSAL_ITEMS_MAX = 40;
const PROPOSAL_ACTIONS = new Set(["keep", "add", "remove", "replace"]);

export interface SanitizedRecipe {
  title: string;
  servings?: number;
  time_minutes?: number;
  calories_kcal?: number;
  ingredients: string[];
  steps: string[];
}

export interface SanitizedListItem {
  name: string;
  quantity?: number;
  unit?: string;
  category?: string;
}

export interface SanitizedTurn {
  role: "user" | "assistant";
  content: string;
}

/** How a stored answer's meal card reads in the thread (holoChatHistoryService). */
export const MEAL_CARD_NOTE = "[photo meal card:";

/** The thread's last answer showed a meal card, so a follow-up may change that meal. */
export function lastAnswerShowedMealCard(turns: ReadonlyArray<{ role: string; content: string }> | undefined): boolean {
  const lastAnswer = [...(turns ?? [])].reverse().find((t) => t.role === "assistant");
  return Boolean(lastAnswer?.content.includes(MEAL_CARD_NOTE));
}

export interface SanitizedProposalItem {
  name: string;
  action: string;
}

/** Raised when a context block is over budget even after clamping. */
export class ContextTooLargeError extends Error {
  constructor(public readonly chars: number) {
    super(`Scoped chat context is ${chars} chars, over the ${MAX_CONTEXT_CHARS} limit`);
    this.name = "ContextTooLargeError";
  }
}

function clampString(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

function positiveNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function clampStringList(value: unknown, maxItems: number, maxChars: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const entry of value) {
    const text = clampString(entry, maxChars);
    if (!text) continue;
    out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Reduce a client-supplied recipe to the six fields the recipe prompt uses.
 * Undefined optionals are dropped by `JSON.stringify`, so a sparse recipe stays
 * sparse instead of gaining empty keys the model would try to explain.
 */
export function sanitizeRecipeForPrompt(input: unknown): SanitizedRecipe {
  const recipe = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  return {
    title: clampString(recipe.title, RECIPE_TITLE_MAX) ?? "",
    servings: positiveNumber(recipe.servings),
    time_minutes: positiveNumber(recipe.time_minutes),
    calories_kcal: positiveNumber(recipe.calories_kcal),
    ingredients: clampStringList(recipe.ingredients, RECIPE_INGREDIENTS_MAX, RECIPE_INGREDIENT_MAX),
    steps: clampStringList(recipe.steps, RECIPE_STEPS_MAX, RECIPE_STEP_MAX),
  };
}

/**
 * Shared shape for the shopping list and the fridge inventory. Entries without
 * a usable name are dropped rather than sent as blanks.
 */
export function sanitizeListItems(input: unknown): SanitizedListItem[] {
  if (!Array.isArray(input)) return [];
  const out: SanitizedListItem[] = [];
  for (const entry of input) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const name = clampString(item.name, ITEM_NAME_MAX);
    if (!name) continue;
    out.push({
      name,
      quantity: positiveNumber(item.quantity),
      unit: clampString(item.unit, ITEM_UNIT_MAX),
      category: clampString(item.category, ITEM_CATEGORY_MAX),
    });
    if (out.length >= LIST_ITEMS_MAX) break;
  }
  return out;
}

/**
 * Clamp prior chat turns for the conversation_context block. Keeps the most
 * recent turns, since older ones are the first thing worth dropping.
 *
 * The defaults are the scoped panels' budget for client-sent context; the main
 * chat passes `MAIN_CHAT_TURN_LIMITS` for the transcript it reads itself.
 */
export function clampConversationTurns(
  input: unknown,
  limits: { maxTurns?: number; maxChars?: number } = {}
): SanitizedTurn[] {
  if (!Array.isArray(input)) return [];
  const maxTurns = limits.maxTurns ?? CONVERSATION_TURNS_MAX;
  const maxChars = limits.maxChars ?? CONVERSATION_TURN_MAX;
  const turns: SanitizedTurn[] = [];
  for (const entry of input) {
    if (!entry || typeof entry !== "object") continue;
    const turn = entry as Record<string, unknown>;
    const content = clampString(turn.content, maxChars);
    if (!content) continue;
    turns.push({ role: turn.role === "assistant" ? "assistant" : "user", content });
  }
  return turns.slice(-maxTurns);
}

/**
 * Names and actions of the proposal the assistant made last, so "why isn't X on
 * the list?" can be answered without the client resending the whole proposal.
 */
export function sanitizeProposalItems(input: unknown): SanitizedProposalItem[] {
  if (!Array.isArray(input)) return [];
  const out: SanitizedProposalItem[] = [];
  for (const entry of input) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const name = clampString(item.name, ITEM_NAME_MAX);
    if (!name) continue;
    const action = typeof item.action === "string" && PROPOSAL_ACTIONS.has(item.action)
      ? item.action
      : "add";
    out.push({ name, action });
    if (out.length >= PROPOSAL_ITEMS_MAX) break;
  }
  return out;
}

/**
 * Render the session memory the scoped chats send. Returns an empty string when
 * there is nothing to remember, so the block is omitted rather than shipped
 * empty — the prompts tell the model to admit it has no history in that case.
 */
export function renderConversationContext(
  turns: SanitizedTurn[],
  proposal: SanitizedProposalItem[] = []
): string {
  if (turns.length === 0 && proposal.length === 0) return "";

  const lines = ["CONVERSATION CONTEXT (earlier in this session, oldest first):"];
  // The two-week memory puts a recap of previous conversations in front of
  // the current thread; say what those bracketed openings mean so the model
  // uses them for "the one from yesterday" without taking them for the
  // current question.
  if (turns.some((turn) => turn.content.startsWith("[earlier chat"))) {
    lines.push(
      "Turns opening with [earlier chat, …] are from the user's previous conversations in this same chat over the last two weeks; use them when the user refers back, not as what is asked now."
    );
  }
  for (const turn of turns) {
    lines.push(`${turn.role}: ${turn.content}`);
  }
  if (proposal.length > 0) {
    lines.push(
      `last proposal: ${proposal.map((item) => `${item.name} (${item.action})`).join(", ")}`
    );
  }
  return lines.join("\n");
}

/**
 * The user profile as one line for the scoped prompts (recipe, shopping,
 * photo), which take plain-text blocks rather than the JSON payload the main
 * chat sends. Empty fields are left out so the model is not told "allergies:
 * none" forty times a day. Defensive about shape: tests and older callers hand
 * in partial profiles. Rendered into the USER message like every other block.
 */
export function renderUserProfileForPrompt(profile: Partial<UserChatProfile> | null | undefined): string {
  if (!profile || typeof profile !== "object") return "";
  const parts: string[] = [];
  const list = (v: unknown) =>
    Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).join(", ") : "";

  if (typeof profile.name === "string" && profile.name.trim()) parts.push(`name ${profile.name.trim()}`);
  if (typeof profile.household_size === "number" && profile.household_size > 1) {
    parts.push(`household of ${profile.household_size}`);
  }
  if (typeof profile.diet === "string" && profile.diet && profile.diet !== "none") parts.push(`diet ${dietPromptLabel(profile.diet)}`);
  const tags = list(profile.diet_tags);
  if (tags) parts.push(`diet goals ${tags}`);
  const allergies = list(profile.allergies);
  if (allergies) parts.push(`ALLERGIES ${allergies}`);
  const dislikes = list(profile.dislikes);
  if (dislikes) parts.push(`dislikes ${dislikes}`);
  const likes = list(profile.likes);
  if (likes) parts.push(`likes ${likes}`);
  if (profile.budget_level) parts.push(`budget ${profile.budget_level}`);
  if (profile.units) parts.push(`units ${profile.units}`);
  if (profile.nutrition_goal?.kcal_target) {
    const goal = profile.nutrition_goal;
    const macros = [
      goal.protein_g != null ? `protein ${goal.protein_g} g` : null,
      goal.carbs_g != null ? `carbs ${goal.carbs_g} g` : null,
      goal.fat_g != null ? `fat ${goal.fat_g} g` : null,
    ].filter(Boolean);
    parts.push(`goal ${goal.kcal_target} kcal/day${macros.length ? ` (${macros.join(", ")})` : ""}`);
  }
  if (profile.today) {
    const remaining = profile.today.kcal_remaining != null ? `, ${profile.today.kcal_remaining} kcal remaining` : "";
    parts.push(
      `today ${profile.today.meals_logged} meals logged, ${profile.today.kcal_logged} kcal${remaining} (computed by the app)`
    );
  }
  return parts.length ? `USER: ${parts.join("; ")}` : "";
}

/** Throws `ContextTooLargeError` when the rendered block is over budget. */
export function assertContextWithinBudget(block: string): string {
  if (block.length > MAX_CONTEXT_CHARS) throw new ContextTooLargeError(block.length);
  return block;
}

/**
 * Render a scoped chat's user message within `budget` (at most
 * `promptTokenBudget(systemPrompt)`) together with its system prompt. Each trim cuts one piece and returns false once it has
 * nothing left to cut; it is repeated until the message fits, then the next one
 * starts, so the order of `trims` is the order context is given up in.
 */
export function fitScopedContent(
  systemPrompt: string,
  render: () => string,
  trims: Array<() => boolean>,
  budget: number = Infinity
): string {
  const room = Math.min(budget, promptTokenBudget(systemPrompt)) - estimateTokens(systemPrompt);
  let text = render();
  for (const trim of trims) {
    while (estimateTokens(text) > room && trim()) text = render();
  }
  return assertContextWithinBudget(text);
}
