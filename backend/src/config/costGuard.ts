/**
 * Every number that decides what a paid external call may cost us.
 *
 * One file on purpose. The spend ceiling, the alert thresholds, the company-wide
 * emergency limits and the physical maximums used to live in five services and a
 * middleware, which meant a limit could be raised in one place and left alone in
 * the other four. Nothing here reads a database: these are business decisions,
 * they change by deploy, and a guard that needs a network call to find out what
 * it is guarding is a guard that stops guarding when the network hiccups.
 *
 * Providers bill in USD; every figure below is EUR, converted once in
 * utils/aiCostEstimator.ts.
 */

/** Plans allowed to reach a paid provider at all. Everything else is €0 for us. */
export const PAID_AI_PLANS = ['premium'] as const;

// ─── Per-user monthly spend ──────────────────────────────────────────────────

/**
 * The month's AI budget: once a Premium user's spend reaches it, no new paid call
 * starts. Every quota stays as it is; this is what keeps all of them together
 * under the hard limit below.
 */
export const PREMIUM_AI_CAP_EUR = 1.95;

/**
 * Past this, Holo tells the user the month's AI limit is almost used and when it
 * renews (Mariia, 14 Oct 2026). The notice names no amount; see
 * utils/limitNotices.ts.
 */
export const PREMIUM_AI_WARN_EUR = 1.85;

/**
 * The most one Premium user can cost us in a month, in any case: €2.00 (Mariia,
 * 14 Oct 2026).
 *
 * Enforced, not estimated. Every paid call reserves its worst-case cost against
 * this figure in the database before it starts (`reserve_ai_spend`), and is
 * refused if the reservation would not fit. Calls already in flight, a second
 * region and a Redis outage therefore cannot push a month past it. The worst
 * cases are bounded by the provider: the output ceilings in PAID_CALL_LIMITS,
 * the prompt size, and the transcription model's token window. A total above it
 * means one of those bounds was wrong, which is a page, not a paywall.
 */
export const PREMIUM_AI_EMERGENCY_CEILING_EUR = 2.0;

/**
 * Where we want to hear about a user's spend on the way up.
 *
 * 1.0 is included deliberately: the moment a cap is reached is the single most
 * useful line in the log, because it is the only one that tells us the ceiling
 * is doing work rather than sitting unused.
 */
export const SPEND_ALERT_THRESHOLDS = [0.5, 0.75, 0.9, 1.0] as const;

// ─── Company-wide emergency limits ───────────────────────────────────────────

/**
 * Total spend across every user, per day and per month.
 *
 * Per-user caps stop one account. They do nothing about ten thousand accounts
 * created in an afternoon, or a loop in a background job that bills every user
 * a little. These are the numbers that turn a runaway invoice into an outage,
 * which is the trade we want: an hour of refused AI is recoverable, a €40,000
 * provider bill is not.
 *
 * Sized for roughly 750 Premium users at the per-user limit (€2.00), with
 * headroom; real users sit far below it, so this covers several times more.
 * Raise by env when the subscriber count justifies it — the default must always
 * be a number we could pay by mistake, not one we could not.
 */
export const GLOBAL_AI_DAILY_LIMIT_EUR = numberFromEnv('GLOBAL_AI_DAILY_LIMIT_EUR', 75);
export const GLOBAL_AI_MONTHLY_LIMIT_EUR = numberFromEnv('GLOBAL_AI_MONTHLY_LIMIT_EUR', 1500);

// ─── Physical limits on paid work ────────────────────────────────────────────

/**
 * Hard technical maximums, which exist because a monetary cap alone is a cap
 * that has already been exceeded by the time it fires. A ten-minute recording
 * costs sixty times a ten-second one and there is no legitimate reason to send
 * it: the app records dictation, not podcasts.
 */
export const PAID_CALL_LIMITS = {
  /** Longest recording we will transcribe. Dictation, not audiobooks. */
  audioMaxSeconds: 60,
  /** Ceiling on the base64 payload, checked before anything is decoded. */
  audioMaxBase64Bytes: 8 * 1024 * 1024,
  /** Decoded image bytes. Google Vision itself refuses above 20MB. */
  imageMaxDecodedBytes: 6 * 1024 * 1024,
  imageMaxBase64Bytes: 9 * 1024 * 1024,
  /** Images one request may carry. Multi-scan is the only caller above 1. */
  imagesPerRequest: 4,
  /**
   * Attempts per paid provider call, the first included. A retry doubles the
   * bill for a call that already failed, so exactly one is allowed and only
   * for a failure that a retry can plausibly fix. Enforced by
   * `retryWithBackoff` in services/aiService.ts, which used to allow four.
   */
  maxAttemptsPerPaidCall: 2,
  /**
   * The context size a call is meant to stay inside, in tokens.
   *
   * Reported, not enforced — see `reportOversizedPrompt` in utils/aiBilling.ts for
   * why trimming a prompt from inside the billing wrapper would trade a cost
   * problem for a wrong-answer one. The enforcement is upstream, in what the
   * context builders choose to include.
   */
  maxPromptTokens: 6000,
  /**
   * Completion size for a call that did not choose one.
   *
   * This is the roof over the wide surface: ~109 call sites reach a paid model,
   * most through helpers that never thought about completion length, and a
   * request with no ceiling is a request whose price the model decides.
   */
  maxOutputTokens: 1200,
  /**
   * The roof over a call site that did choose, via `callResponsesAPI`.
   *
   * Clamping a deliberate, written-down ceiling does not save money — it buys a
   * truncated answer at almost full price, since the prompt is billed either
   * way. That is what was happening to the week planner: it asks for 2600 to fit
   * a batch of six recipes, got 1200, and produced plans cut off mid-JSON.
   *
   * So a caller that states its own number is trusted with it, up to here. This
   * is deliberately close to the roof above: it is headroom for a batch, not an
   * invitation, and a call site that needs more than this should be asking for
   * fewer things per call instead. Never above ACTION_TOKEN_LIMITS.output.
   */
  maxDeclaredOutputTokens: 1500,
  /** Characters of a single user message we will forward to a model. */
  maxUserMessageChars: 2000,
  /**
   * What a paid call reserves against the hard limit when its caller did not say
   * what it could cost. Above any single call the app makes today.
   */
  defaultReservationEur: 0.05,
} as const;

/**
 * The most one user action may send to the models and get back, in tokens,
 * across every call it makes: a photo, its sentence and any retry share them.
 * Enforced on the provider's exact count by utils/actionTokenBudget.ts, before
 * the call is made. A chat message holds each of its calls to it instead
 * (`countTokensPerCall`), and so does each recipe in a translation batch.
 */
export const ACTION_TOKEN_LIMITS = { input: 1500, output: 1500 } as const;

/**
 * Requests per window on the paid-AI surface, on top of the general HTTP
 * limiter. Tighter than the chat limits because these cost money per call
 * rather than per CPU-second.
 */
export const PAID_AI_RATE_LIMITS = {
  perMinute: 12,
  perHour: 120,
  perDay: 600,
} as const;

/** How long a completed expensive operation is remembered, for deduplication. */
export const IDEMPOTENCY_TTL_SECONDS = 15 * 60;

// ─── Production route kill switches ──────────────────────────────────────────

/**
 * Voice features Holo does not use.
 *
 * Holo never speaks: voice is a microphone feeding speech-to-text and nothing
 * else. Text-to-speech and the realtime session are the two most expensive
 * things in the codebase per minute of use, and no screen calls either of them.
 * The code stays — it is good code and the product may want it back — but in
 * production the routes answer 404 rather than a provider.
 *
 * Set VOICE_TTS_ENABLED / VOICE_REALTIME_ENABLED to 'true' to bring one back,
 * which is a deliberate act with a name in the deploy log.
 */
export const VOICE_TTS_ENABLED = process.env.VOICE_TTS_ENABLED === 'true';
export const VOICE_REALTIME_ENABLED = process.env.VOICE_REALTIME_ENABLED === 'true';

/**
 * Drawing a recipe image with a model.
 *
 * Recipe photography comes from our own library, and no screen in the app asks
 * for a generated one — the two endpoints that do are reachable only by calling
 * the API directly. They are also the single most expensive request we can
 * serve: one HD image is €0.074, which is most of a tenth of a Premium user's
 * whole monthly budget in one call.
 *
 * Off, therefore. The generation code and the ingestion pipeline behind it are
 * untouched and still run from the CLI, which is where new library photography
 * is actually made.
 */
export const RECIPE_IMAGE_GENERATION_ENABLED =
  process.env.RECIPE_IMAGE_GENERATION_ENABLED === 'true';

function numberFromEnv(name: string, fallback: number): number {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
