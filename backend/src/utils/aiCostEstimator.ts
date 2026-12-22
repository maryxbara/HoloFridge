/**
 * AI Cost Estimator
 *
 * The single price list for every paid model the backend can call, and the one
 * way a call gets written to `ai_cost_tracking`. Services must not carry their
 * own copy of a rate: a duplicated price is a price that goes stale in one
 * place and quietly under-bills forever.
 *
 * Prices are held in the vendor's own unit — US dollars, per million tokens,
 * per image, per minute of audio — because that is the number on the pricing
 * page you check them against. The euro conversion happens once, at the bottom,
 * since the spend cap is denominated in euros.
 */

// Extension included deliberately. `moduleResolution: bundler` lets TypeScript
// accept the bare specifier, but the compiled output runs as Node ESM, where a
// relative import without `.js` throws ERR_MODULE_NOT_FOUND. Nothing imported
// this module until the cost cap was wired up, so the break had never fired.
import { trackAiCost } from './userTier.js';
import { recordSpend, readSpend, settleSpend, type SpendReservation } from './aiSpendLedger.js';
import { PREMIUM_AI_CAP_EUR } from '../config/costGuard.js';

/**
 * Vendors bill in USD; the cap is in EUR. One constant, one place to revise.
 * Deliberately a fixed rate rather than a live FX lookup: an estimate accurate
 * to a few percent is enough to defend the monthly cap, and a spend ledger that
 * depends on a network call is a spend ledger that stops recording when the
 * network hiccups.
 */
const USD_TO_EUR = 0.92;

/**
 * USD per 1M tokens. Keys are matched against the model id as substrings, and
 * the LONGEST matching key wins — 'gpt-4o-mini' has to beat 'gpt-4o', which it
 * contains. The previous lookup took the first key in insertion order, so every
 * mini call was billed at the full 4o rate: sixteen times the real input price.
 *
 * `cachedInput` is what OpenAI charges for the part of a prompt served from its
 * prompt cache (`cached_tokens` in the usage block). `cacheWrite` is the GPT-6
 * family's surcharge for writing a prefix to that cache; the usage block does
 * not say which uncached tokens were written, so every uncached token of a
 * cacheable prompt (PROMPT_CACHE_MIN_TOKENS and up) is billed at the write
 * rate — up to 25 % high on input, never low. A model without these keys bills
 * every input token at `input`.
 */
type TokenPrice = { input: number; output: number; cachedInput?: number; cacheWrite?: number };

/** OpenAI caches only prompts at least this long, so shorter ones are never written. */
const PROMPT_CACHE_MIN_TOKENS = 1024;

const TOKEN_PRICES_USD_PER_1M: Record<string, TokenPrice> = {
  // ─ OpenAI ─ (pricing page, checked 14 Oct 2026)
  'gpt-4o': { input: 2.5, output: 10.0, cachedInput: 1.25 },
  'gpt-4o-mini': { input: 0.15, output: 0.6, cachedInput: 0.075 },
  // Holo upgrade S2 primary, on the Global project (B4.2).
  // Standard tier. The project must not default to fast/priority, which bills 2x these.
  'gpt-6-luna': { input: 0.1, output: 0.5, cachedInput: 0.01, cacheWrite: 0.125 },
  'gpt-4.1': { input: 2.0, output: 8.0, cachedInput: 0.5 },
  'gpt-4.1-mini': { input: 0.4, output: 1.6, cachedInput: 0.1 },
  'gpt-4.1-nano': { input: 0.1, output: 0.4, cachedInput: 0.025 },
  'gpt-4-turbo': { input: 10.0, output: 30.0 },
  'gpt-4': { input: 30.0, output: 60.0 },
  'gpt-3.5-turbo': { input: 0.5, output: 1.5 },
  o1: { input: 15.0, output: 60.0 },
  'o1-preview': { input: 15.0, output: 60.0 },
  'o1-mini': { input: 1.1, output: 4.4 },
  o3: { input: 2.0, output: 8.0 },
  'o3-mini': { input: 1.1, output: 4.4 },
  'text-embedding-3-small': { input: 0.02, output: 0 },
  'text-embedding-3-large': { input: 0.13, output: 0 },

  // ─ Google Gemini ─
  'gemini-1.5-flash': { input: 0.075, output: 0.3 },
  'gemini-1.5-pro': { input: 1.25, output: 5.0 },
  'gemini-2.0-flash': { input: 0.1, output: 0.4 },
  'gemini-2.5-flash': { input: 0.3, output: 2.5 },

  // ─ Groq ─
  'llama-3.1-8b': { input: 0.05, output: 0.08 },
  'llama3-8b': { input: 0.05, output: 0.08 },
  'llama-3.1-70b': { input: 0.59, output: 0.79 },
  'llama-3.3-70b': { input: 0.59, output: 0.79 },
  'llama3-70b': { input: 0.59, output: 0.79 },
  'mixtral-8x7b': { input: 0.24, output: 0.24 },
  'gemma2-9b': { input: 0.2, output: 0.2 },

  /**
   * Anything unrecognised. Set near the top of the range on purpose: an unknown
   * model is far more likely to be a new flagship than a new budget one, and a
   * cap that guesses high stops a runaway; a cap that guesses low does not.
   */
  default: { input: 2.5, output: 10.0 },
};

/** USD per generated image. Image models bill per picture, not per token. */
const IMAGE_PRICES_USD: Record<string, number> = {
  'dall-e-3': 0.04, // 1024x1024 standard; hd is 0.08 — see estimateImageCostEur
  'dall-e-2': 0.02,
  'gpt-image-1': 0.04,
  default: 0.04,
};

/**
 * USD per minute of audio transcribed. For the token-billed models this is
 * OpenAI's own per-minute estimate, used only when a response carries no usage
 * block (see TRANSCRIPTION_TOKEN_PRICES_USD_PER_1M).
 */
const TRANSCRIPTION_PRICES_USD_PER_MIN: Record<string, number> = {
  'whisper-1': 0.006,
  'gpt-4o-mini-transcribe': 0.003,
  'gpt-4o-transcribe': 0.006,
  'gpt-transcribe': 0.0045,
  'whisper-large-v3-turbo': 0.00067, // $0.04/hour
  'whisper-large-v3': 0.00185, // $0.111/hour
  // ElevenLabs Scribe v2/v3 batch: $0.20 per audio hour (elevenlabs.io/pricing/api, read 20 Dec 2026).
  scribe: 0.20 / 60,
  default: 0.006,
};

/** USD per 1M tokens for transcription models that report token usage (audio in, text out). */
const TRANSCRIPTION_TOKEN_PRICES_USD_PER_1M: Record<string, { input: number; output: number }> = {
  'gpt-4o-mini-transcribe': { input: 1.25, output: 5.0 },
  'gpt-4o-transcribe': { input: 2.5, output: 10.0 },
};

/**
 * The most one call to a token-billed transcription model can use: its context
 * window in and its output limit out (OpenAI model pages, checked 14 Oct 2026).
 * Audio longer than the window is refused by the provider, not billed.
 */
const TRANSCRIPTION_TOKEN_LIMITS: Record<string, { input: number; output: number }> = {
  'gpt-4o-mini-transcribe': { input: 16_000, output: 2_000 },
  'gpt-4o-transcribe': { input: 16_000, output: 2_000 },
};

/**
 * Minutes reserved for a per-minute transcription model, whose bill depends on
 * a duration nothing checks before the call. None is on a request path today.
 */
const TRANSCRIPTION_RESERVE_MINUTES = 30;

/**
 * Input tokens reserved per image in a model request. gpt-4o-mini prices one
 * high-detail image at up to 2,833 + 8 × 5,667 ≈ 48,200 tokens (eight tiles);
 * every other vision model here uses fewer.
 */
export const IMAGE_INPUT_TOKENS_BOUND = 50_000;

/** USD per 1M characters of synthesised speech. */
const TTS_PRICES_USD_PER_1M_CHARS: Record<string, number> = {
  'tts-1-hd': 30.0,
  'tts-1': 15.0,
  default: 15.0,
};

/**
 * Longest-substring match against a price table.
 *
 * Model ids arrive with suffixes the price list does not carry
 * ('gemini-1.5-flash-latest', 'llama-3.1-8b-instant', dated snapshots like
 * 'gpt-4o-2024-08-06'), so this cannot be an exact lookup. Longest match is
 * what makes the overlapping families — 4o vs 4o-mini, 8b vs 70b — resolve to
 * the right row.
 */
function priceFor<T>(table: Record<string, T>, model: string): T {
  const id = (model || '').toLowerCase();
  let bestKey = 'default';
  let bestLength = -1;

  for (const key of Object.keys(table)) {
    if (key === 'default') continue;
    if (id.includes(key) && key.length > bestLength) {
      bestKey = key;
      bestLength = key.length;
    }
  }

  return table[bestKey];
}

const usdToEur = (usd: number): number => usd * USD_TO_EUR;

/**
 * Cost in EUR of a token-billed call.
 *
 * Vision calls need no special case: the image is charged as input tokens by
 * every vendor here, and the token count the API returns already includes them.
 *
 * `tokensCached` is the part of `tokensIn` the provider served from its prompt
 * cache; it is never more than `tokensIn`.
 */
export function estimateCostEur(model: string, tokensIn: number, tokensOut: number, tokensCached: number = 0): number {
  const rates = priceFor(TOKEN_PRICES_USD_PER_1M, model);
  const input = Math.max(0, tokensIn || 0);
  const cached = Math.min(input, Math.max(0, tokensCached || 0));
  const uncachedRate = input >= PROMPT_CACHE_MIN_TOKENS ? rates.cacheWrite ?? rates.input : rates.input;
  const usd =
    ((input - cached) / 1_000_000) * uncachedRate +
    (cached / 1_000_000) * (rates.cachedInput ?? rates.input) +
    ((tokensOut || 0) / 1_000_000) * rates.output;
  return usdToEur(usd);
}

/** Cost in EUR of generating images. */
export function estimateImageCostEur(
  model: string,
  imageCount: number = 1,
  quality?: string,
): number {
  const perImage = priceFor(IMAGE_PRICES_USD, model);
  // 'hd' and the newer 'high' both mean the doubled tier on DALL·E 3.
  const hd = quality === 'hd' || quality === 'high';
  return usdToEur(perImage * (hd ? 2 : 1) * Math.max(1, imageCount));
}

/** Cost in EUR of transcribing audio, given its duration. */
export function estimateTranscriptionCostEur(model: string, seconds: number): number {
  const perMinute = priceFor(TRANSCRIPTION_PRICES_USD_PER_MIN, model);
  return usdToEur(perMinute * (Math.max(0, seconds) / 60));
}

/**
 * Cost in EUR of a token-billed transcription, or null when the model is billed
 * by the minute and the caller should use `estimateTranscriptionCostEur`.
 */
export function estimateTranscriptionTokenCostEur(model: string, tokensIn: number, tokensOut: number): number | null {
  const id = (model || '').toLowerCase();
  const key = Object.keys(TRANSCRIPTION_TOKEN_PRICES_USD_PER_1M)
    .filter((k) => id.includes(k))
    .sort((a, b) => b.length - a.length)[0];
  if (!key) return null;
  const rates = TRANSCRIPTION_TOKEN_PRICES_USD_PER_1M[key];
  return usdToEur((Math.max(0, tokensIn) / 1_000_000) * rates.input + (Math.max(0, tokensOut) / 1_000_000) * rates.output);
}

/** The most one transcription call to `model` can cost, in EUR. */
export function estimateTranscriptionBoundEur(model: string): number {
  const id = (model || '').toLowerCase();
  const key = Object.keys(TRANSCRIPTION_TOKEN_LIMITS)
    .filter((k) => id.includes(k))
    .sort((a, b) => b.length - a.length)[0];
  if (key) {
    const limits = TRANSCRIPTION_TOKEN_LIMITS[key];
    const byTokens = estimateTranscriptionTokenCostEur(model, limits.input, limits.output);
    if (byTokens !== null) return byTokens;
  }
  return estimateTranscriptionCostEur(model, TRANSCRIPTION_RESERVE_MINUTES * 60);
}

/** Cost in EUR of synthesising speech from a piece of text. */
export function estimateTtsCostEur(model: string, characters: number): number {
  const per1M = priceFor(TTS_PRICES_USD_PER_1M_CHARS, model);
  return usdToEur((Math.max(0, characters) / 1_000_000) * per1M);
}

/**
 * USD per Google Vision unit. One unit is one feature applied to one image, so a
 * request asking for both TEXT_DETECTION and LABEL_DETECTION on one photo is two.
 *
 * Google's first 1,000 units a month are free. Not modelled: a free allowance
 * spread across the whole company is worth roughly €1.40 a month and would make
 * every per-user estimate depend on what every other user did first. Billing all
 * of them is the conservative direction.
 */
const VISION_USD_PER_UNIT = 0.0015;

/**
 * Cost in EUR of a Google Vision request.
 *
 * `features` is how many detection types the request asked for. Vision is the
 * only paid provider here that is not a model, and it was the only one whose
 * calls never reached the ledger at all — an image scan looked free to the cap
 * while costing us real money.
 */
export function estimateVisionCostEur(features: number = 1): number {
  return usdToEur(VISION_USD_PER_UNIT * Math.max(1, features));
}

/**
 * Rough token count for a piece of text.
 *
 * Only for responses that arrive without a usage block — streamed replies from
 * providers that omit the final usage chunk, mainly. Four characters per token
 * is the usual English approximation; it is wrong in the third significant
 * figure, which does not matter for a spend cap but would matter if anyone ever
 * put this number on an invoice.
 */
export function approximateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

/**
 * Record an AI call's cost and report whether that took the user past the cap.
 *
 * Two writes, deliberately: `ai_cost_tracking` is the audit log — which feature,
 * which model, how many tokens — and `record_ai_spend_atomic` is the counter the
 * cap is enforced against. The counter is what a second region reads, and it is
 * what the threshold alerts fire from. See utils/aiSpendLedger.ts.
 *
 * With a `reservation` (every call the paid-call guard let through for a user),
 * the counter write settles it to this cost instead of adding a new amount.
 */
export async function recordAiCost(
  userId: string,
  featureKey: string,
  model: string,
  tokensIn: number,
  tokensOut: number,
  tokensCached: number = 0,
  reservation?: SpendReservation,
): Promise<{ costEur: number; withinCap: boolean }> {
  const costEur = estimateCostEur(model, tokensIn, tokensOut, tokensCached);
  return persist(userId, featureKey, model, costEur, tokensIn, tokensOut, reservation);
}

/**
 * Record a call whose price is not a function of tokens — an image, a minute of
 * audio — where the caller has already worked out the euros.
 */
export async function recordAiSpend(
  userId: string,
  featureKey: string,
  model: string,
  costEur: number,
  reservation?: SpendReservation,
): Promise<{ costEur: number; withinCap: boolean }> {
  return persist(userId, featureKey, model, costEur, 0, 0, reservation);
}

async function persist(
  userId: string,
  featureKey: string,
  model: string,
  costEur: number,
  tokensIn: number,
  tokensOut: number,
  reservation?: SpendReservation,
): Promise<{ costEur: number; withinCap: boolean }> {
  // In parallel because neither depends on the other and both are on the tail of
  // a request the user is waiting for. A call that cost nothing (failed, or
  // released) leaves no audit row, only the settled reservation.
  const [, snapshot] = await Promise.all([
    costEur > 0 || !reservation ? trackAiCost(userId, featureKey, costEur, model, tokensIn, tokensOut) : Promise.resolve(),
    reservation ? settleSpend(reservation, costEur) : recordSpend(userId, costEur),
  ]);

  // An unrecorded spend reads as over the cap, not under it. The warning that
  // follows is the only signal that the ledger is short.
  const withinCap = snapshot ? snapshot.userMonthEur < PREMIUM_AI_CAP_EUR : false;
  return { costEur, withinCap };
}

/**
 * Pre-flight check: does the user still have AI budget?
 *
 * Fails closed — an unreadable ledger is not an empty one.
 */
export async function canAffordAiCall(userId: string): Promise<boolean> {
  const snapshot = await readSpend(userId);
  if (!snapshot) return false;
  return snapshot.userMonthEur < PREMIUM_AI_CAP_EUR;
}
