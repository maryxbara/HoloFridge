/**
 * A follow-up that changes a meal Holo just showed — "I ate half of each",
 * "without avocado", "70 % of the salad", "no yolks" — answered with a new
 * card for the changed meal.
 *
 * The router only says what changed (`meal_adjust`: which row, what share,
 * what is left of a removed part). The rows come from the stored card and the
 * change is applied in code (photo/adjust.ts) to the card's own database rows,
 * so the numbers move only by the change; a removed part is the one new
 * lookup. The result is stored as a preview, so "Log meal" confirms through
 * /photo/confirm and nothing is logged without that tap. A text model then
 * writes Holo's sentence with the finished numbers in front of it; it may
 * repeat them, never produce its own.
 */

import { callResponsesAPI } from "./openaiResponseClient.js";
import { clipToTokens, fitScopedContent, renderConversationContext, renderUserProfileForPrompt, type SanitizedTurn } from "./holoScopedContext.js";
import type { UserChatProfile } from "./fridgeSnapshotService.js";
import type { PhotoMealCard } from "./holoPhotoChatService.js";
import { ground as defaultGround, type GroundDeps } from "../nutrition/ground.js";
import { itemMacros, mealTotal, portionRange, type MealTotals } from "../nutrition/math.js";
import { applyMealAdjustments, estimateFromRows, type MealAdjustOp } from "../photo/adjust.js";
import { presetsFor } from "../photo/analyze.js";
import { newPreviewId, previewStore as defaultPreviewStore, PREVIEW_TTL_SECONDS, type PreviewItem, type PreviewStore, type StoredPreview } from "../photo/previewStore.js";

export interface MealAdjustDeps {
  ground?: typeof defaultGround;
  groundDeps?: GroundDeps;
  previewStore?: PreviewStore;
  now?: () => Date;
  /** The sentence writer; the default is the gpt-4o-mini text call. */
  write?: (params: { systemPrompt: string; userContent: string; userId: string }) => Promise<string>;
}

export interface MealAdjustAnswer {
  data: {
    mode: "inventory_help";
    message: string;
    message_short: string;
    grounding: { used_from_inventory: string[]; expiring_soon_used: string[]; missing_items: string[] };
    cards: PhotoMealCard[];
    actions: never[];
  };
  model: string;
  /** Changes that matched no row, or whose remaining part no database knew. */
  unresolved: string[];
}

export const MEAL_ADJUST_SYSTEM_PROMPT = `You are Holo, a calm kitchen assistant inside a fridge app. The user changed a meal Holo showed: ate a share of it, left something out or removed a part.
The app has already applied the change to the same database values the meal was counted from. Those are the only numbers you may state. Never estimate, round differently or add calories, grams or macros of your own. A change listed as not applied could not be made: name it, say the meal is shown without that change, and give no number for it.
An optional USER line describes who is asking; repeat its numbers only and never recite the profile. A CONVERSATION CONTEXT block, when present, holds the earlier turns.
Answer in LANGUAGE. At most two short sentences. No exclamation marks. Never use the words diagnose, treat, cure or deficiency.
Say what changed and the new total calories and protein, then answer whatever else the message asks. TOTAL is what the user ate, never call it per serving or per portion. When CHANGES says how spoons were counted as grams, say it in a few words. The card under your answer lets the user log the meal. Return plain text only, no JSON, no markdown.`;

function macrosText(t: MealTotals): string {
  return t.kcal_low != null && t.kcal_high != null && t.kcal_low !== t.kcal_high
    ? `${t.kcal} kcal (range ${t.kcal_low}–${t.kcal_high}) · protein ${t.protein_g} g · carbs ${t.carbs_g} g · fat ${t.fat_g} g`
    : `${t.kcal} kcal · protein ${t.protein_g} g · carbs ${t.carbs_g} g · fat ${t.fat_g} g`;
}

function itemLine(item: PreviewItem): string {
  if (item.db_source === "unmatched") return `- ${item.name} · ~${item.grams} g · unmatched`;
  const share = item.grams_full && item.grams_full !== item.grams ? ` · ${Math.round((item.grams / item.grams_full) * 100)} % of the dish` : "";
  const estimate = item.db_source === "ai" || item.estimate ? " · estimate" : "";
  return `- ${item.name} · ~${item.grams} g${share} · ${item.kcal} kcal · protein ${item.protein_g} g${estimate}`;
}

export function buildMealAdjustContent(params: {
  languageName: string;
  userMessage: string;
  items: PreviewItem[];
  removed: string[];
  replaced: string[];
  unresolved: string[];
  totals: MealTotals | null;
  conversationTurns: SanitizedTurn[];
  userProfile?: Partial<UserChatProfile> | null;
  /** How the app read an amount of the whole dish ("3 spoons ≈ 60 g…"). */
  notes?: string[];
}): string {
  const userLine = renderUserProfileForPrompt(params.userProfile);
  const turns = [...params.conversationTurns];
  let message = params.userMessage;
  const changes = [
    ...(params.notes ?? []).map((n) => `- whole dish · ${n}`),
    ...params.removed.map((n) => `- ${n} · left out`),
    ...params.replaced.map((n) => `- ${n} · part removed, counted as what is left`),
    ...params.unresolved.map((n) => `- ${n} · not applied`),
  ];
  const render = () => {
    const memory = renderConversationContext(turns);
    return [
      `LANGUAGE: ${params.languageName}`,
      ...(userLine ? [userLine] : []),
      "",
      ...(memory ? [memory, ""] : []),
      "MESSAGE:",
      message,
      "",
      ...(changes.length ? ["CHANGES (applied by the app):", ...changes, ""] : []),
      "MEAL NOW (computed by the app):",
      ...(params.items.length ? params.items.map(itemLine) : ["(nothing left)"]),
      "",
      params.totals ? `TOTAL: ${macrosText(params.totals)}` : "TOTAL: none",
    ].join("\n");
  };
  return fitScopedContent(MEAL_ADJUST_SYSTEM_PROMPT, render, [
    () => turns.length > 1 && Boolean(turns.shift()),
    () => {
      const clipped = clipToTokens(message, 100);
      if (clipped === message) return false;
      message = clipped;
      return true;
    },
    () => Boolean(turns.shift()),
  ]);
}

async function defaultWrite(params: { systemPrompt: string; userContent: string; userId: string }): Promise<string> {
  const raw = await callResponsesAPI({
    systemPrompt: params.systemPrompt,
    userContent: params.userContent,
    temperature: 0.3,
    maxOutputTokens: 300,
    responseFormat: "text",
    userId: params.userId,
    chatType: "main",
    intent: "MEAL_ADJUST",
  });
  return String(raw ?? "").trim();
}

/** The rows a stored card carries, or null when it carries none the app can change. */
export function cardRows(card: Record<string, any> | null | undefined): PreviewItem[] | null {
  const rows = Array.isArray(card?.items) ? (card!.items as PreviewItem[]) : [];
  const usable = rows.filter((r) => r && typeof r.name === "string" && typeof r.grams === "number" && typeof r.kcal === "number");
  return usable.length === rows.length && usable.length > 0 ? usable : null;
}

/**
 * Apply the change, look up any remaining part, store the changed meal as a
 * preview and write Holo's sentence. Null when the change touches nothing on
 * the card, so the caller answers the message the ordinary way. Throws on a
 * provider outage; never returns invented numbers.
 */
export async function respondToMealAdjust(
  params: {
    userId: string;
    userMessage: string;
    card: Record<string, any>;
    ops: MealAdjustOp[];
    language: string;
    languageName: string;
    conversationTurns: SanitizedTurn[];
    userProfile?: Partial<UserChatProfile> | null;
    /** How the app read an amount of the whole dish, for CHANGES. */
    notes?: string[];
  },
  deps: MealAdjustDeps = {},
): Promise<MealAdjustAnswer | null> {
  const rows = cardRows(params.card);
  if (!rows) return null;
  const outcome = applyMealAdjustments(rows, params.ops);
  if (outcome.changed === 0 && outcome.unresolved.length === 0) return null;

  const groundFn = deps.ground ?? defaultGround;
  const store = deps.previewStore ?? defaultPreviewStore();
  const now = deps.now ?? (() => new Date());
  const write = deps.write ?? defaultWrite;

  const items = outcome.items;
  const unresolved = [...outcome.unresolved];
  const replaced: string[] = [];
  for (const r of outcome.replacements) {
    const found = await groundFn({ name: r.name_en, userId: params.userId, language: params.language }, deps.groundDeps ?? {});
    const was = items[r.at];
    if (found.status !== "matched") {
      unresolved.push(r.name);
      continue;
    }
    const range = portionRange(r.grams, null, null, was.confidence);
    items[r.at] = {
      ...was,
      name: r.name,
      name_en: r.name_en,
      grams: r.grams,
      db_source: found.food.db_source,
      db_ref: found.food.db_ref,
      food_name: found.food.name,
      ...itemMacros(found.food, r.grams),
      presets: presetsFor(r.grams),
      grams_min: range.grams_min,
      grams_max: range.grams_max,
      grams_recommended: range.grams_recommended,
      grams_full: undefined,
      estimate: undefined,
      per_100g: undefined,
      from_label: undefined,
    };
    replaced.push(was.name);
  }

  const counted = items.filter((i) => i.db_source !== "unmatched");
  const totals = counted.length ? mealTotal(counted) : null;
  const estimate = estimateFromRows(items);
  const photoPath = typeof params.card.photo_path === "string" ? params.card.photo_path : null;

  const preview: StoredPreview = {
    preview_id: newPreviewId(),
    user_id: params.userId,
    photo_path: photoPath,
    created_at: now().toISOString(),
    model: "adjusted",
    items,
  };
  await store.save(preview);

  const content = buildMealAdjustContent({
    languageName: params.languageName,
    userMessage: params.userMessage,
    items,
    removed: outcome.removed,
    replaced,
    unresolved,
    totals,
    conversationTurns: params.conversationTurns,
    userProfile: params.userProfile,
    notes: params.notes,
  });
  const message = await write({ systemPrompt: MEAL_ADJUST_SYSTEM_PROMPT, userContent: content, userId: params.userId });
  if (!message) throw new Error("Empty meal adjust answer");

  const card: PhotoMealCard = {
    type: "photo_meal",
    preview_id: preview.preview_id,
    photo_path: photoPath,
    items,
    totals: totals
      ? { kcal: totals.kcal, protein_g: totals.protein_g, carbs_g: totals.carbs_g, fat_g: totals.fat_g }
      : { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
    kcal_low: totals?.kcal_low ?? null,
    kcal_high: totals?.kcal_high ?? null,
    range: estimate ? { kcal_min: estimate.kcal_min, kcal_max: estimate.kcal_max } : null,
    recommended: estimate?.recommended ?? null,
    is_estimate: true,
    expires_in: PREVIEW_TTL_SECONDS,
  };

  return {
    data: {
      mode: "inventory_help",
      message,
      message_short: message,
      grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
      cards: items.length ? [card] : [],
      actions: [],
    },
    model: "gpt-4o-mini",
    unresolved,
  };
}
