/**
 * A chat turn that carries a photo (mockup `chat-04-dieting-photo`): the user
 * attached a picture from the composer and asked something about it.
 *
 * Two steps, one rule. The photo goes through the same pipeline as the photo
 * screen (`photo/pipeline.ts`: own path, consent, Premium quota, grounded items
 * with server-computed nutrition, 15-minute preview). Only then does a text
 * model write Holo's sentence, and it is handed the finished numbers — it may
 * repeat them, never produce its own (B4.3). The reply carries a `photo_meal`
 * card with the preview so "Log meal" confirms through /photo/confirm exactly
 * as the photo screen does; nothing is logged without that tap.
 *
 * "Not food" is an answer here, not an error: Holo says what it could not see.
 * Every other refusal (consent, plan, quota, provider) keeps the status and
 * body the photo route uses, because the app already knows how to read them.
 */

import { callResponsesAPI } from "./openaiResponseClient.js";
import {
  clipToTokens,
  estimateTokens,
  fitScopedContent,
  measuredPromptTokens,
  renderConversationContext,
  renderUserProfileForPrompt,
  type SanitizedTurn,
} from "./holoScopedContext.js";
import { photoLanguage } from "../photo/analyze.js";
import type { SupportedLanguageCode } from "../utils/languageDetection.js";
import type { UserChatProfile } from "./fridgeSnapshotService.js";
import { analyzeMealPhoto, type PhotoPipelineDeps } from "../photo/pipeline.js";
import { previewStore as defaultPreviewStore, type PreviewItem } from "../photo/previewStore.js";
import { mealTotal, type MealTotals } from "../nutrition/math.js";
import { applyMealAdjustments, estimateFromRows, wholeDishOps } from "../photo/adjust.js";
import { actionTokensLeft } from "../utils/actionTokenBudget.js";

export interface PhotoMealCard {
  type: "photo_meal";
  preview_id: string;
  /** Null when the meal was typed, not photographed (holoTypedMealService). */
  photo_path: string | null;
  items: PreviewItem[];
  totals: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  kcal_low: number | null;
  kcal_high: number | null;
  /** Photo cards: the realistic kcal range and the recommended figure, as POST /photo/analyze returns them. */
  range?: { kcal_min: number; kcal_max: number } | null;
  recommended?: { kcal: number; protein_g: number; carbs_g: number; fat_g: number } | null;
  is_estimate: true;
  expires_in: number;
}

export interface PhotoChatResult {
  data?: {
    mode: "inventory_help";
    message: string;
    grounding: { used_from_inventory: string[]; expiring_soon_used: string[]; missing_items: string[] };
    cards: PhotoMealCard[];
    actions: never[];
  };
  model: string;
  refusal?: { status: number; body: Record<string, unknown> };
}

export interface PhotoChatDeps extends PhotoPipelineDeps {
  /** The sentence writer; the default is the gpt-4o-mini text call. */
  write?: (params: { systemPrompt: string; userContent: string; userId: string }) => Promise<string>;
}

const PHOTO_CHAT_SYSTEM_PROMPT = `You are Holo, a calm kitchen assistant inside a fridge app. The user sent a photo of food and a question about it.
The server has already recognised the items on the photo and computed their nutrition from FatSecret and Open Food Facts. Those are the only numbers you may state. Never estimate, round differently or add calories, grams or macros of your own. If an item is listed as unmatched, say it still needs a match and give no number for it. An item marked "estimate" was counted as the closest everyday food named after it; you may say its number is an estimate. An item marked "Holo's own estimate" is not in any food database; its number is an estimate, say so.
An optional USER line describes who is asking (allergies, diet, goal and what the app has logged today). Use it to answer the question — whether this fits the goal, what to watch for — but repeat its numbers only, never derive new ones, and never recite the profile. A CONVERSATION CONTEXT block, when present, holds the earlier turns of this chat; read the question as part of it.
Answer in LANGUAGE. At most three short sentences. No exclamation marks. Never use the words diagnose, treat, cure or deficiency.
If ITEMS is empty, say you could not make out any food on the photo and ask for a clearer picture of the plate.
Otherwise start by saying what you see and the total calories, then answer the QUESTION. Return plain text only, no JSON, no markdown.`;
// Provider count; update after editing the prompt (scripts/measure-prompt-tokens.ts).
measuredPromptTokens(PHOTO_CHAT_SYSTEM_PROMPT, 314);

/** Holo's answer: three short sentences, plus reasoning that ran up to 150 in Ukrainian. */
const PHOTO_SENTENCE_MAX_OUTPUT = 300;

/**
 * `estimateTokens` can read up to 1.2× under the real count, and the two
 * messages add a few tokens, so the sentence keeps this share of what is left.
 */
const PHOTO_SENTENCE_BUDGET_SHARE = 0.8;

/**
 * The sentence said without a model call when the photo call left too little
 * of the action's tokens for one: what is on the photo and the total.
 */
const PHOTO_SENTENCE_COPY: Record<SupportedLanguageCode, { seen: string; seenNoKcal: string; empty: string }> = {
  en: { seen: "On the photo: {items}, {kcal} kcal in total.", seenNoKcal: "On the photo: {items}.", empty: "I could not make out any food on this photo, try a clearer picture of the plate." },
  ua: { seen: "На фото: {items}, разом {kcal} ккал.", seenNoKcal: "На фото: {items}.", empty: "Не вдалося розгледіти їжу на фото, спробуйте чіткіший знімок тарілки." },
  ru: { seen: "На фото: {items}, всего {kcal} ккал.", seenNoKcal: "На фото: {items}.", empty: "Не удалось разглядеть еду на фото, попробуйте более чёткий снимок тарелки." },
  lt: { seen: "Nuotraukoje: {items}, iš viso {kcal} kcal.", seenNoKcal: "Nuotraukoje: {items}.", empty: "Nepavyko įžiūrėti maisto nuotraukoje, pabandykite aiškesnę lėkštės nuotrauką." },
  pl: { seen: "Na zdjęciu: {items}, razem {kcal} kcal.", seenNoKcal: "Na zdjęciu: {items}.", empty: "Nie udało się rozpoznać jedzenia na zdjęciu, spróbuj wyraźniejszego zdjęcia talerza." },
  de: { seen: "Auf dem Foto: {items}, insgesamt {kcal} kcal.", seenNoKcal: "Auf dem Foto: {items}.", empty: "Auf dem Foto konnte ich kein Essen erkennen, versuch ein schärferes Bild vom Teller." },
  ro: { seen: "În fotografie: {items}, în total {kcal} kcal.", seenNoKcal: "În fotografie: {items}.", empty: "Nu am putut distinge mâncare în fotografie, încearcă o imagine mai clară a farfuriei." },
  it: { seen: "Nella foto: {items}, in totale {kcal} kcal.", seenNoKcal: "Nella foto: {items}.", empty: "Non riesco a distinguere cibo nella foto, prova con un'immagine più nitida del piatto." },
  fr: { seen: "Sur la photo : {items}, {kcal} kcal au total.", seenNoKcal: "Sur la photo : {items}.", empty: "Je n'arrive pas à distinguer de nourriture sur cette photo, essaie une image plus nette de l'assiette." },
  es: { seen: "En la foto: {items}, {kcal} kcal en total.", seenNoKcal: "En la foto: {items}.", empty: "No pude distinguir comida en la foto, prueba con una imagen más nítida del plato." },
  nl: { seen: "Op de foto: {items}, samen {kcal} kcal.", seenNoKcal: "Op de foto: {items}.", empty: "Ik kon geen eten op de foto herkennen, probeer een scherpere foto van het bord." },
  sv: { seen: "På bilden: {items}, totalt {kcal} kcal.", seenNoKcal: "På bilden: {items}.", empty: "Jag kunde inte urskilja någon mat på bilden, prova en skarpare bild av tallriken." },
  da: { seen: "På billedet: {items}, i alt {kcal} kcal.", seenNoKcal: "På billedet: {items}.", empty: "Jeg kunne ikke se noget mad på billedet, prøv et skarpere billede af tallerkenen." },
  fi: { seen: "Kuvassa: {items}, yhteensä {kcal} kcal.", seenNoKcal: "Kuvassa: {items}.", empty: "En erottanut kuvasta ruokaa, kokeile tarkempaa kuvaa lautasesta." },
  pt: { seen: "Na foto: {items}, {kcal} kcal no total.", seenNoKcal: "Na foto: {items}.", empty: "Não consegui distinguir comida na foto, tenta uma imagem mais nítida do prato." },
};

export function photoSentenceWithoutModel(language: string, items: PreviewItem[], totals: MealTotals | null): string {
  const copy = PHOTO_SENTENCE_COPY[photoLanguage(language)];
  if (items.length === 0) return copy.empty;
  const names = items.map((item) => item.name).join(", ");
  const kcal = totals && items.some((item) => item.db_source !== "unmatched") ? Math.round(totals.kcal) : 0;
  return (kcal > 0 ? copy.seen : copy.seenNoKcal).replace("{items}", names).replace("{kcal}", String(kcal));
}

function itemLine(item: PreviewItem): string {
  if (item.db_source === "unmatched") return `- ${item.name} · ~${item.grams} g · unmatched`;
  if (item.db_source === "ai") return `- ${item.name} · ~${item.grams} g · ${item.kcal} kcal · Holo's own estimate, no database match`;
  if (item.estimate) return `- ${item.name} · ~${item.grams} g · ${item.kcal} kcal · estimate, counted as ${item.food_name}`;
  return `- ${item.name} · ~${item.grams} g · ${item.kcal} kcal`;
}

export function buildPhotoChatContent(params: {
  languageName: string;
  userMessage: string;
  items: PreviewItem[];
  totals: MealTotals | null;
  conversationTurns: SanitizedTurn[];
  userProfile?: Partial<UserChatProfile> | null;
  /** Estimated tokens for the system prompt and this content together; PROMPT_TOKEN_BUDGET when absent. */
  budget?: number;
  /** The share of every item the user said they ate, already applied to ITEMS. */
  eatenSharePct?: number | null;
  /** How a spoon amount became that share ("3 spoons ≈ 60 g…"). */
  eatenNote?: string | null;
}): string {
  const userLine = renderUserProfileForPrompt(params.userProfile);
  const matched = params.items.filter((i) => i.db_source !== "unmatched");
  const totalLine = params.totals && matched.length
    ? params.totals.kcal_low != null && params.totals.kcal_high != null && params.totals.kcal_low !== params.totals.kcal_high
      ? `TOTAL: ${params.totals.kcal} kcal (range ${params.totals.kcal_low}–${params.totals.kcal_high}) · protein ${params.totals.protein_g} g · carbs ${params.totals.carbs_g} g · fat ${params.totals.fat_g} g`
      : `TOTAL: ${params.totals.kcal} kcal · protein ${params.totals.protein_g} g · carbs ${params.totals.carbs_g} g · fat ${params.totals.fat_g} g`
    : "TOTAL: none";
  const turns = [...params.conversationTurns];
  let question = params.userMessage;
  const render = () => {
    const memory = renderConversationContext(turns);
    return [
      `LANGUAGE: ${params.languageName}`,
      ...(userLine ? [userLine] : []),
      "",
      ...(memory ? [memory, ""] : []),
      "QUESTION:",
      question,
      "",
      ...(params.eatenSharePct != null ? [`EATEN SHARE: ${params.eatenSharePct} % of every item${params.eatenNote ? ` (${params.eatenNote})` : ""}, already applied by the app`, ""] : []),
      "ITEMS:",
      ...(params.items.length ? params.items.map(itemLine) : ["(empty)"]),
      "",
      totalLine,
    ].join("\n");
  };
  return fitScopedContent(PHOTO_CHAT_SYSTEM_PROMPT, render, [
    () => turns.length > 1 && Boolean(turns.shift()),
    () => {
      const clipped = clipToTokens(question, 100);
      if (clipped === question) return false;
      question = clipped;
      return true;
    },
    () => Boolean(turns.shift()),
  ], params.budget);
}

async function defaultWrite(params: { systemPrompt: string; userContent: string; userId: string }): Promise<string> {
  const raw = await callResponsesAPI({
    systemPrompt: params.systemPrompt,
    userContent: params.userContent,
    temperature: 0.3,
    maxOutputTokens: PHOTO_SENTENCE_MAX_OUTPUT,
    responseFormat: "text",
    userId: params.userId,
    chatType: "main",
    intent: "PHOTO_CHAT",
  });
  return String(raw ?? "").trim();
}

export async function respondToPhotoChat(
  params: {
    userId: string;
    imagePath: string;
    userMessage: string;
    language: string;
    languageName: string;
    conversationTurns: SanitizedTurn[];
    /** Who is asking, when the controller could read it. Rendered as the USER line. */
    userProfile?: Partial<UserChatProfile> | null;
  },
  deps: PhotoChatDeps = {},
): Promise<PhotoChatResult> {
  const write = deps.write ?? defaultWrite;
  const analyzed = await analyzeMealPhoto({ userId: params.userId, path: params.imagePath, language: params.language }, deps);

  if (analyzed.status === "refused" && analyzed.body.code !== "NOT_FOOD") {
    return { model: "none", refusal: { status: analyzed.http, body: analyzed.body } };
  }

  let items = analyzed.status === "ok" ? analyzed.preview.items : [];
  let totals: MealTotals | null = analyzed.status === "ok" ? analyzed.totals : null;
  let estimate = analyzed.status === "ok" ? analyzed.estimate : null;

  // "I ate 50 % of each dish", "how much if I ate 3 spoons of this" sent with
  // the photo: the whole meal is counted first, then that share of every row is
  // applied in code and stored in the same preview, so "Log meal" logs what was
  // eaten. Only an amount of the whole dish is applied here; "70 % of the
  // salad" works as the next message (meal_adjust).
  const whole = analyzed.status === "ok" && items.length > 0 ? wholeDishOps(params.userMessage, items) : null;
  let sharePct: number | null = null;
  if (analyzed.status === "ok" && whole) {
    const adjusted = applyMealAdjustments(items, whole.ops);
    if (adjusted.changed > 0 && adjusted.items.length > 0) {
      const fullGrams = items.reduce((sum, i) => sum + i.grams, 0);
      items = adjusted.items;
      const counted = items.filter((i) => i.db_source !== "unmatched");
      totals = counted.length ? mealTotal(counted) : null;
      estimate = estimateFromRows(items);
      sharePct = fullGrams > 0 ? Math.round((items.reduce((sum, i) => sum + i.grams, 0) / fullGrams) * 100) : null;
      await (deps.previewStore ?? defaultPreviewStore()).save({ ...analyzed.preview, items });
    }
  }

  // The sentence gets what the photo call left of the action's tokens. When
  // even the shortest prompt does not fit, Holo says what it sees without a
  // second call.
  const left = actionTokensLeft();
  const budget = left.output >= PHOTO_SENTENCE_MAX_OUTPUT ? Math.floor(left.input * PHOTO_SENTENCE_BUDGET_SHARE) : 0;
  const content = buildPhotoChatContent({
    languageName: params.languageName,
    userMessage: params.userMessage,
    items,
    totals,
    conversationTurns: params.conversationTurns,
    userProfile: params.userProfile,
    budget,
    eatenSharePct: sharePct,
    eatenNote: sharePct != null ? whole?.said : null,
  });
  const fits = estimateTokens(PHOTO_CHAT_SYSTEM_PROMPT) + estimateTokens(content) <= budget;
  const written = fits ? await write({ systemPrompt: PHOTO_CHAT_SYSTEM_PROMPT, userContent: content, userId: params.userId }) : "";
  const message = written || photoSentenceWithoutModel(params.language, items, totals);

  const cards: PhotoMealCard[] =
    analyzed.status === "ok"
      ? [
          {
            type: "photo_meal",
            preview_id: analyzed.preview.preview_id,
            photo_path: analyzed.preview.photo_path,
            items,
            totals: totals
              ? { kcal: totals.kcal, protein_g: totals.protein_g, carbs_g: totals.carbs_g, fat_g: totals.fat_g }
              : { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
            kcal_low: totals?.kcal_low ?? null,
            kcal_high: totals?.kcal_high ?? null,
            range: estimate ? { kcal_min: estimate.kcal_min, kcal_max: estimate.kcal_max } : null,
            recommended: estimate?.recommended ?? null,
            is_estimate: true,
            expires_in: analyzed.expires_in,
          },
        ]
      : [];

  return {
    data: {
      mode: "inventory_help",
      message,
      grounding: {
        used_from_inventory: items.filter((i) => i.inventory_item_id).map((i) => i.name),
        expiring_soon_used: [],
        missing_items: [],
      },
      cards,
      actions: [],
    },
    model: analyzed.status === "ok" ? analyzed.preview.model : "gpt-4o-mini",
  };
}
