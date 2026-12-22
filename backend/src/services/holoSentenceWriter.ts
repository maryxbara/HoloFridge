/**
 * Intro sentence for the database fast path.
 *
 * On that path the recipe card is assembled in code from database rows, so the
 * model's only job is one conversational sentence. It deliberately does NOT use
 * the generator's system prompt: that prompt requires a full recipe card, which
 * costs several hundred output tokens the fast path throws away — and if the
 * ceiling cuts the card off, the invalid JSON discards the sentence with it.
 *
 * Plain text in, plain text out. No JSON, no card, no mode.
 */

import { callResponsesAPI } from "./openaiResponseClient.js";
import { measuredPromptTokens } from "./holoScopedContext.js";

/** Schema ceiling for `message_short`. */
const MESSAGE_SHORT_MAX = 280;

/**
 * Generous next to a ~25-word sentence (30-60 tokens in practice). This is a
 * backstop against a runaway reply, not the thing that ends the sentence — the
 * prompt is what makes the model stop.
 */
const SENTENCE_MAX_OUTPUT_TOKENS = 200;

const SENTENCE_WRITER_PROMPT = `You write the single introductory sentence that HOLO, the assistant inside the HOLO FRIDGE app, says when it presents a recipe to the user.

The recipe is already chosen and its card is already built. You are not writing the card.

RULES:
1. Reply with ONE sentence and nothing else. No JSON, no object, no quotes around it, no markdown, no list, no preamble, no explanation.
2. Maximum ~25 words. Stop when the sentence is done.
3. Write it in the target language named below, and in that language only.
4. Introduce exactly the recipe given to you. Never suggest a different dish.
5. Never mention an ingredient that is not in the ingredient list given to you.
6. Do not repeat a long title verbatim — refer to the dish naturally, the way a person would.
7. Be warm and practical. Do not invent nutrition facts, cooking times or steps.`;
// Provider count; update after editing the prompt (scripts/measure-prompt-tokens.ts).
measuredPromptTokens(SENTENCE_WRITER_PROMPT, 191);

/** Cut to a length the schema accepts, on a word boundary so nothing ends mid-word. */
export function clampSentence(text: string, max: number): string {
  const trimmed = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (trimmed.length <= max) return trimmed;
  const cut = trimmed.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim();
}

/**
 * Ask for the intro sentence. Returns the sentence, or an empty string when the
 * model gave nothing usable — the caller keeps its own fallback for that.
 */
export async function writeRecipeIntroSentence(params: {
  title: string;
  ingredients: string[];
  /** Display name, resolved by the caller like the scoped chats do. */
  languageName: string;
  userId: string;
  intent: string;
}): Promise<string> {
  // Same shape as the scoped-context prompts: labeled data blocks in the user
  // message, never in the system prompt.
  const userContent = [
    `LANGUAGE: ${params.languageName}`,
    "",
    "RECIPE TITLE:",
    params.title,
    "",
    "INGREDIENTS:",
    params.ingredients.join(", "),
    "",
    `Write the one-sentence introduction in ${params.languageName} now.`,
  ].join("\n");

  const raw = await callResponsesAPI({
    systemPrompt: SENTENCE_WRITER_PROMPT,
    userContent,
    temperature: 0.4,
    maxOutputTokens: SENTENCE_MAX_OUTPUT_TOKENS,
    responseFormat: "text",
    userId: params.userId,
    chatType: "main",
    intent: params.intent,
  });

  return clampSentence(raw, MESSAGE_SHORT_MAX);
}
