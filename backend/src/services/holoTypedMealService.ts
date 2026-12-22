/**
 * A meal the user typed out with amounts — "50 g oats, 1 egg, 40 g protein
 * powder, 30 g stevia, 78 ml oat milk, it was for the two of us" — answered
 * with the same card a photographed meal gets.
 *
 * The router only extracts structure (name, amount, unit, servings; see
 * `meal_log` in holoIntentRouter.ts). Everything numeric happens here: each
 * ingredient is grounded against FatSecret / Open Food Facts / the catalog
 * (`nutrition/ground.ts`), the amount is turned into grams, the macros are
 * per-100 g × grams (`nutrition/math.ts`), the total is split by servings so
 * the card shows ONE portion — what the user ate. The preview is stored like a
 * photo preview, so "Log meal" confirms through /photo/confirm and nothing is
 * logged without that tap. A text model then writes Holo's sentence with the
 * finished numbers in front of it; it may repeat them, never produce its own.
 *
 * Unit handling is deliberately plain and visible: grams are exact; ml and
 * spoon/cup measures are read at water density and marked low confidence (the
 * ±30 % band on the card says so); a count of pieces uses the database's own
 * serving weight when it has one, otherwise the everyday piece weight from
 * utils/ingredientWeight.ts (an egg is 50 g) at low confidence, otherwise the
 * row is left for the user to weigh.
 *
 * A kcal-per-100 g figure the user copied from a pack ("творог 141 ккал на
 * 100 г") replaces the database kcal for that item. It is read from the
 * user's own text by a pattern here, never by the model; protein, carbs and
 * fat stay the database's.
 */

import { callResponsesAPI } from "./openaiResponseClient.js";
import { clipToTokens, fitScopedContent, measuredPromptTokens, renderConversationContext, renderUserProfileForPrompt, type SanitizedTurn } from "./holoScopedContext.js";
import type { UserChatProfile } from "./fridgeSnapshotService.js";
import type { RouterResult, TypedMealItem } from "../types/holoIntent.js";
import type { PhotoMealCard } from "./holoPhotoChatService.js";
import { ground as defaultGround, type GroundDeps } from "../nutrition/ground.js";
import { itemMacros, mealTotal, per100gCooked, roundKcal, round2, type Confidence, type MealItemInput, type MealTotals } from "../nutrition/math.js";
import { presetsFor } from "../photo/analyze.js";
import { pieceWeightForName } from "../utils/ingredientWeight.js";
import { newPreviewId, previewStore as defaultPreviewStore, PREVIEW_TTL_SECONDS, type PreviewItem, type PreviewStore, type StoredPreview } from "../photo/previewStore.js";

export interface TypedMeal {
  items: TypedMealItem[];
  /** How many portions the amounts made; 1 when the user did not say. */
  servings: number;
  /** What the finished dish weighed, when the user said; puts the dish on a per-100 g footing. */
  cooked_weight_g?: number;
}

export const TYPED_MEAL_MAX_ITEMS = 12;

/**
 * The described meal the router extracted, validated — or null when the
 * message did not describe one. A single bad entry drops the whole meal
 * rather than computing a partial one the user would take for complete.
 */
export function typedMealFromRouter(router: Pick<RouterResult, "meal_log"> | null | undefined): TypedMeal | null {
  const log = router?.meal_log;
  if (!log || !Array.isArray(log.items) || log.items.length === 0) return null;
  if (log.items.length > TYPED_MEAL_MAX_ITEMS) return null;
  const items: TypedMealItem[] = [];
  for (const raw of log.items) {
    const name = typeof raw?.name === "string" ? raw.name.trim() : "";
    const nameEn = typeof raw?.name_en === "string" ? raw.name_en.trim() : "";
    const generic = typeof raw?.name_generic === "string" ? raw.name_generic.trim() : "";
    const amount = Number(raw?.amount);
    if (!name || !Number.isFinite(amount) || amount <= 0 || !isUnit(raw?.unit)) return null;
    items.push({ name, name_en: nameEn || name, ...(generic ? { name_generic: generic } : {}), amount, unit: raw.unit });
  }
  const servingsRaw = Number(log.servings);
  const servings = Number.isFinite(servingsRaw) && servingsRaw >= 1 && servingsRaw <= 20 ? servingsRaw : 1;
  const cookedRaw = Number(log.cooked_weight_g);
  const cooked = log.cooked_weight_g != null && Number.isFinite(cookedRaw) && cookedRaw > 0 && cookedRaw <= 100000 ? cookedRaw : null;
  return { items, servings, ...(cooked ? { cooked_weight_g: cooked } : {}) };
}

const UNITS = ["g", "ml", "pcs", "tbsp", "tsp", "cup", "slice"] as const;
function isUnit(value: unknown): value is TypedMealItem["unit"] {
  return typeof value === "string" && (UNITS as readonly string[]).includes(value);
}

/** Millilitres per spoon or cup, read at water density below. */
const ML_PER_UNIT: Record<"tbsp" | "tsp" | "cup", number> = { tbsp: 15, tsp: 5, cup: 240 };

/**
 * Grams for a typed amount, with how sure that conversion is. A piece the
 * database has no weight for falls back to the everyday weight for one of
 * `names` (English) at low confidence. Null when neither knows it, or for a
 * slice without a database weight: the user weighs it instead.
 */
export function typedAmountToGrams(
  amount: number,
  unit: TypedMealItem["unit"],
  food: { serving_g: number | null } | null,
  names: readonly string[] = []
): { grams: number; confidence: Confidence } | null {
  if (!(amount > 0) || !Number.isFinite(amount)) return null;
  if (unit === "g") return { grams: round2(amount), confidence: "high" };
  if (unit === "ml") return { grams: round2(amount), confidence: "low" };
  if (unit === "tbsp" || unit === "tsp" || unit === "cup") return { grams: round2(amount * ML_PER_UNIT[unit]), confidence: "low" };
  const perPiece = food?.serving_g;
  if (perPiece != null && perPiece > 0) return { grams: round2(amount * perPiece), confidence: "med" };
  if (unit !== "pcs") return null;
  for (const name of names) {
    const everyday = name ? pieceWeightForName(name) : null;
    if (everyday) return { grams: round2(amount * everyday), confidence: "low" };
  }
  return null;
}

const KCAL_WORD = String.raw`(?:ккал|кккал|kcal|kkal|kcals|калори\p{L}*|calories|cal)`;
const PER_100 = String.raw`(?:на|в|у|per|pro|na|w|je|pour|por|för|i|\/)?\s*100\s*(?:г|гр|грам\p{L}*|g|gr|grams?|мл|ml)(?!\p{L})`;
const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;
/** "141 ккал на 100 г", "141 kcal/100g" — and the other order, "на 100 г — 141 ккал". */
const LABEL_PATTERNS = [
  new RegExp(String.raw`${NUMBER}\s*${KCAL_WORD}\s*${PER_100}`, "giu"),
  new RegExp(String.raw`${PER_100}\s*[-–—:]?\s*${NUMBER}\s*${KCAL_WORD}(?!\p{L})`, "giu"),
];

/** Word stems of a name, short enough to match the user's inflection: "творог" → "твор" also hits "творога". */
function nameStems(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length >= 3)
    .map((w) => w.slice(0, Math.max(3, w.length - 2)));
}

/**
 * Kcal per 100 g the user copied from a pack, by item index. Each figure goes
 * to the item named closest before it in the same clause (clauses end at ";"
 * or a new line, or at the previous figure). An item given two different
 * figures gets none; figures outside 0–900 are ignored.
 */
export function labelKcalPer100(message: string, items: readonly Pick<TypedMealItem, "name" | "name_en">[]): Map<number, number> {
  const hits: Array<{ start: number; end: number; kcal: number }> = [];
  for (const re of LABEL_PATTERNS) {
    for (const m of message.matchAll(re)) {
      const kcal = Number(m[1].replace(",", "."));
      if (!(kcal > 0 && kcal <= 900) || m.index == null) continue;
      if (hits.some((h) => m.index! < h.end && h.start < m.index! + m[0].length)) continue;
      hits.push({ start: m.index, end: m.index + m[0].length, kcal });
    }
  }
  hits.sort((a, b) => a.start - b.start);

  const lower = message.toLowerCase();
  const found = new Map<number, number>();
  const conflicted = new Set<number>();
  let previousEnd = 0;
  for (const hit of hits) {
    const clauseStart = Math.max(previousEnd, lower.lastIndexOf(";", hit.start) + 1, lower.lastIndexOf("\n", hit.start) + 1);
    const window = lower.slice(clauseStart, hit.start);
    previousEnd = hit.end;
    let idx = -1;
    let at = -1;
    for (const [i, item] of items.entries()) {
      for (const stem of [...nameStems(item.name), ...nameStems(item.name_en)]) {
        for (const m of window.matchAll(new RegExp(`(?<!\\p{L})${stem}`, "gu"))) {
          if (m.index != null && m.index > at) {
            idx = i;
            at = m.index;
          }
        }
      }
    }
    if (idx < 0) continue;
    if (found.has(idx) && found.get(idx) !== hit.kcal) conflicted.add(idx);
    found.set(idx, hit.kcal);
  }
  for (const idx of conflicted) found.delete(idx);
  return found;
}

export interface TypedMealDeps {
  ground?: typeof defaultGround;
  groundDeps?: GroundDeps;
  previewStore?: PreviewStore;
  now?: () => Date;
  /** The sentence writer; the default is the gpt-4o-mini text call. */
  write?: (params: { systemPrompt: string; userContent: string; userId: string }) => Promise<string>;
}

export interface TypedMealAnswer {
  data: {
    mode: "inventory_help";
    message: string;
    message_short: string;
    grounding: { used_from_inventory: string[]; expiring_soon_used: string[]; missing_items: string[] };
    cards: PhotoMealCard[];
    actions: never[];
  };
  model: string;
  /** Items the app could not match or weigh; the card marks them too. */
  unresolved: string[];
}

const TYPED_MEAL_SYSTEM_PROMPT = `You are Holo, a calm kitchen assistant inside a fridge app. The user described what they ate or cooked, with amounts.
The app has already matched each ingredient against FatSecret and Open Food Facts and computed the nutrition of ONE PORTION from the amounts the user gave (the full recipe divided by SERVINGS). Those are the only numbers you may state. Never estimate, round differently or add calories, grams or macros of your own. An item listed as unresolved could not be matched or weighed: name it, say it is not counted yet, and give no number for it. An item marked "estimate" was counted as the closest everyday food named after it; you may say its number is an estimate. An item marked "kcal from your label" was counted with the kcal per 100 g the user gave; you may say so.
A PER 100 G COOKED line, when present, is the whole dish divided by the finished weight the user gave, computed by the app; when the message asks per 100 g, answer with that line. When it asks per 100 g and the line is absent, say you need the weight of the finished dish and ask for it.
An optional USER line describes who is asking (allergies, diet, goal and what the app has logged today). Use it to answer — whether this fits the goal, what to watch for — but repeat its numbers only, never derive new ones, and never recite the profile. A CONVERSATION CONTEXT block, when present, holds the earlier turns; read the message as part of it, and if it corrects a meal shown earlier, acknowledge that in a short clause.
Answer in LANGUAGE. At most three short sentences. No exclamation marks. Never use the words diagnose, treat, cure or deficiency.
Start with the portion's calories and protein as given (mention it is per portion when SERVINGS is more than 1), or with the per-100 g figures when that is what the message asks, then answer whatever else it asks. The card under your answer lets the user adjust amounts and log the meal; you may say so in a few words. Return plain text only, no JSON, no markdown.`;
// Provider count; update after editing the prompt (scripts/measure-prompt-tokens.ts).
measuredPromptTokens(TYPED_MEAL_SYSTEM_PROMPT, 451);

function itemLine(item: PreviewItem, typed: TypedMealItem): string {
  const typedAmount = `${typed.amount} ${typed.unit}`;
  if (item.db_source === "unmatched") return `- ${item.name} (${typedAmount}) · unresolved`;
  const estimate = item.estimate ? ` · estimate, counted as ${item.food_name}` : "";
  const label = item.from_label ? " · kcal from your label" : "";
  return `- ${item.name} (${typedAmount}) · ~${item.grams} g per portion · ${item.kcal} kcal · protein ${item.protein_g} g${estimate}${label}`;
}

export function buildTypedMealContent(params: {
  languageName: string;
  userMessage: string;
  typed: TypedMeal;
  items: PreviewItem[];
  totals: MealTotals | null;
  /** The whole dish per 100 g of its finished weight; null without one. */
  per100Cooked?: MealTotals | null;
  conversationTurns: SanitizedTurn[];
  userProfile?: Partial<UserChatProfile> | null;
}): string {
  const userLine = renderUserProfileForPrompt(params.userProfile);
  const matched = params.items.filter((i) => i.db_source !== "unmatched");
  const macrosText = (t: MealTotals) =>
    t.kcal_low != null && t.kcal_high != null && t.kcal_low !== t.kcal_high
      ? `${t.kcal} kcal (range ${t.kcal_low}–${t.kcal_high}) · protein ${t.protein_g} g · carbs ${t.carbs_g} g · fat ${t.fat_g} g`
      : `${t.kcal} kcal · protein ${t.protein_g} g · carbs ${t.carbs_g} g · fat ${t.fat_g} g`;
  const totalLine = params.totals && matched.length ? `PER PORTION: ${macrosText(params.totals)}` : "PER PORTION: none computed";
  const unresolvedNote = matched.length < params.items.length ? " · unresolved items not counted" : "";
  const per100Line = params.per100Cooked && matched.length && params.typed.cooked_weight_g
    ? `PER 100 G COOKED (whole dish ${params.typed.cooked_weight_g} g): ${macrosText(params.per100Cooked)}${unresolvedNote}`
    : null;
  const turns = [...params.conversationTurns];
  let message = params.userMessage;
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
      `SERVINGS: ${params.typed.servings}`,
      "ITEMS (as typed → one portion, computed by the app):",
      ...params.items.map((item, index) => itemLine(item, params.typed.items[index])),
      "",
      totalLine,
      ...(per100Line ? [per100Line] : []),
    ].join("\n");
  };
  return fitScopedContent(TYPED_MEAL_SYSTEM_PROMPT, render, [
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
    intent: "TYPED_MEAL",
  });
  return String(raw ?? "").trim();
}

/**
 * Ground, weigh and total the described meal, store it as a confirmable
 * preview and write Holo's sentence. Throws on a provider outage so the
 * caller can fall back to the ordinary answer; never returns invented numbers.
 */
export async function respondToTypedMeal(
  params: {
    userId: string;
    userMessage: string;
    typed: TypedMeal;
    language: string;
    languageName: string;
    conversationTurns: SanitizedTurn[];
    userProfile?: Partial<UserChatProfile> | null;
  },
  deps: TypedMealDeps = {},
): Promise<TypedMealAnswer> {
  const groundFn = deps.ground ?? defaultGround;
  const store = deps.previewStore ?? defaultPreviewStore();
  const now = deps.now ?? (() => new Date());
  const write = deps.write ?? defaultWrite;
  const { typed } = params;

  const items: PreviewItem[] = [];
  const dishItems: MealItemInput[] = [];
  const unresolved: string[] = [];
  // A follow-up ("and per 100 g?") re-sends the meal without the label text, so
  // earlier user turns are read too, newest first; the user's text only, never Holo's.
  const labels = new Map<number, number>();
  const userTexts = [params.userMessage, ...params.conversationTurns.filter((t) => t.role === "user").map((t) => t.content).reverse()];
  for (const text of userTexts) {
    for (const [i, kcal] of labelKcalPer100(text, typed.items)) if (!labels.has(i)) labels.set(i, kcal);
  }
  for (const [idx, entry] of typed.items.entries()) {
    const lookup = { userId: params.userId, language: params.language };
    let outcome = await groundFn({ name: entry.name_en || entry.name, ...lookup }, deps.groundDeps ?? {});
    let estimate = false;
    const generic = entry.name_generic ?? "";
    if (outcome.status !== "matched" && generic && generic.toLowerCase() !== (entry.name_en || entry.name).toLowerCase()) {
      const close = await groundFn({ name: generic, ...lookup }, deps.groundDeps ?? {});
      if (close.status === "matched") {
        outcome = close;
        estimate = true;
      }
    }
    const weighed = outcome.status === "matched" ? typedAmountToGrams(entry.amount, entry.unit, outcome.food, [entry.name_en, generic]) : null;
    // One portion of the recipe: the full amount divided by servings. Rounded
    // to whole grams like a photo estimate; never below 1 g so the math holds.
    const portionGrams = weighed ? Math.max(1, Math.round(weighed.grams / typed.servings)) : 0;

    if (outcome.status === "matched" && weighed) {
      const confidence: Confidence = estimate ? "low" : weighed.confidence;
      const labelKcal = labels.get(idx);
      // Kept with the preview so /photo/confirm logs the label figure, not the database one.
      const per100 = labelKcal != null
        ? { kcal_100g: labelKcal, protein_100g: outcome.food.protein_100g, carbs_100g: outcome.food.carbs_100g, fat_100g: outcome.food.fat_100g }
        : null;
      dishItems.push({ ...itemMacros(per100 ?? outcome.food, weighed.grams), confidence });
      const m = itemMacros(per100 ?? outcome.food, portionGrams);
      items.push({
        idx,
        name: entry.name,
        name_en: entry.name_en,
        grams: portionGrams,
        confidence,
        db_source: outcome.food.db_source,
        db_ref: outcome.food.db_ref,
        food_name: outcome.food.name,
        inventory_item_id: null,
        kcal: m.kcal,
        protein_g: m.protein_g,
        carbs_g: m.carbs_g,
        fat_g: m.fat_g,
        presets: presetsFor(portionGrams),
        ...(estimate ? { estimate: true } : {}),
        ...(per100 ? { from_label: true, per_100g: per100 } : {}),
      });
    } else {
      unresolved.push(entry.name);
      items.push({
        idx,
        name: entry.name,
        name_en: entry.name_en,
        grams: portionGrams,
        confidence: "low",
        db_source: "unmatched",
        db_ref: null,
        food_name: null,
        inventory_item_id: null,
        kcal: 0,
        protein_g: 0,
        carbs_g: 0,
        fat_g: 0,
        presets: presetsFor(portionGrams || 100),
      });
    }
  }

  const matched = items.filter((i) => i.db_source !== "unmatched");
  const totals = matched.length ? mealTotal(matched) : null;
  if (totals) totals.kcal = roundKcal(totals.kcal);
  // Per 100 g from the full typed amounts, not the per-portion rows, so the
  // portion rounding does not leak into a figure the user scales themselves.
  const per100Cooked = typed.cooked_weight_g && dishItems.length ? per100gCooked(mealTotal(dishItems), typed.cooked_weight_g) : null;

  const preview: StoredPreview = {
    preview_id: newPreviewId(),
    user_id: params.userId,
    photo_path: null,
    created_at: now().toISOString(),
    model: "typed",
    items,
  };
  await store.save(preview);

  const content = buildTypedMealContent({
    languageName: params.languageName,
    userMessage: params.userMessage,
    typed,
    items,
    totals,
    per100Cooked,
    conversationTurns: params.conversationTurns,
    userProfile: params.userProfile,
  });
  const message = await write({ systemPrompt: TYPED_MEAL_SYSTEM_PROMPT, userContent: content, userId: params.userId });
  if (!message) throw new Error("Empty typed meal answer");

  const card: PhotoMealCard = {
    type: "photo_meal",
    preview_id: preview.preview_id,
    photo_path: null,
    items,
    totals: totals
      ? { kcal: totals.kcal, protein_g: totals.protein_g, carbs_g: totals.carbs_g, fat_g: totals.fat_g }
      : { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
    kcal_low: totals?.kcal_low ?? null,
    kcal_high: totals?.kcal_high ?? null,
    is_estimate: true,
    expires_in: PREVIEW_TTL_SECONDS,
  };

  return {
    data: {
      mode: "inventory_help",
      message,
      message_short: message,
      grounding: { used_from_inventory: [], expiring_soon_used: [], missing_items: [] },
      cards: [card],
      actions: [],
    },
    model: "gpt-4o-mini",
    unresolved,
  };
}
