/**
 * Environment Configuration
 * Validates and exports environment variables
 */

import dotenv from 'dotenv';
import { z } from 'zod';
import path from 'path';

// Load .env from the working directory. We intentionally avoid `import.meta`
// here so this module also compiles under the CommonJS transpile that ts-jest
// uses for tests. In production, env vars come from the platform (Render),
// not from a file, and locally the process is started from the backend dir.
const envPaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'backend/.env'),
];

let envLoaded = false;
for (const envPath of envPaths) {
  const result = dotenv.config({ path: envPath, override: true });
  if (!result.error) {
    console.log(`✅ Loaded .env from: ${envPath}`);
    envLoaded = true;
    break;
  }
}

// Only worth saying where a file was expected. On Render there is no .env by
// design — see above — so warning there reports the intended setup as a problem
// on every boot, which is noise in the one log where noise is expensive.
if (!envLoaded && process.env.NODE_ENV !== 'production') {
  console.warn('⚠️ No .env file found, using environment variables');
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().default('3000'),
  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  /** Public CDN base for recipe / user images (Supabase Storage or Cloudflare R2). */
  IMAGE_CDN_BASE_URL: z.string().url().optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().optional(), // Model to use (default: gpt-4o-mini)
  OPENAI_RESPONSES_MODEL: z.string().optional(), // Model for Responses API
  OPENAI_BASE_URL: z.string().optional(), // Custom base URL if needed
  // === aiCall router (src/ai/) — Holo upgrade S2 ===
  // Which model answers chat, recipe and photo tasks. Unset = 'gpt-6-luna',
  // with gpt-4o-mini answering when Luna fails; 'gpt-4o-mini' rolls Luna back.
  // Validated and read at call time by src/ai/modelMap.ts (an unknown value
  // logs and falls back to the default rather than refusing to boot).
  AI_PRIMARY_MODEL: z.string().optional(),
  // OpenAI on the Global project is the only model provider (Mariia, 12 Oct
  // 2026). OPENAI_EU_* (EU project) and GCP_* (Vertex text fallback) were
  // removed then; GROQ_API_KEY, GEMINI_API_KEY and GEMINI_MODEL in S2.
  USDA_API_KEY: z.string().optional(), // USDA FoodData Central API key
  GOOGLE_CLOUD_PROJECT_ID: z.string().optional(),
  GOOGLE_CLOUD_KEY_FILE: z.string().optional(),
  GOOGLE_CLOUD_API_KEY: z.string().optional(), // API key for Vision API (fallback)
  GOOGLE_VISION_API_KEY: z.string().optional(), // Legacy Vision API key
  PEXELS_API_KEY: z.string().optional(), // Free Pexels API for recipe images
  // XAI_* (image generation) was removed on 12 Oct 2026. ELEVENLABS_API_KEY came
  // back on 21 Dec 2026 for speech-to-text only (Scribe); without it, OpenAI hears.
  ELEVENLABS_API_KEY: z.string().optional(),
  ELEVENLABS_STT_MODEL: z.string().optional(), // default scribe_v2
  CORS_ORIGIN: z.string().default('http://localhost:8081'),
  SENTRY_DSN: z.string().optional(),
  // AI Routing Configuration
  AI_PRIMARY: z.string().optional(), // Legacy provider-valued switch for aiRouting.ts (default: openai-mini). Model choice is AI_PRIMARY_MODEL.
  RATE_LIMIT_PER_MIN: z.string().optional(), // Rate limit per minute
  // Chat Guard Configuration
  TOPIC_GUARD_ENABLED: z.string().default('true'), // Enable topic scope guard (cooking/kitchen only)
  MODERATION_ENABLED: z.string().default('true'), // Enable content moderation
  USE_OPENAI_MODERATION: z.string().default('false'), // Use OpenAI Moderation API (requires OPENAI_API_KEY)
  REDIS_URL: z.string().optional(), // Redis URL for distributed rate limiting (production)
  // WebRTC & Voice Chat Configuration
  TURN_URLS: z.string().optional(), // Comma-separated TURN server URLs (e.g., turns:turn.example.com:5349)
  TURN_USERNAME: z.string().optional(), // TURN server username
  TURN_CREDENTIAL: z.string().optional(), // TURN server credential
  ENFORCE_HTTPS: z.string().default('false'), // Enforce HTTPS redirect in production
  TRUST_PROXY_HOPS: z.string().optional(), // Number of trusted proxy hops (Render=1, +Cloudflare LB=2). Controls req.ip trust.
  ALLOWED_ORIGIN: z.string().optional(), // Allowed origin for CORS in production (comma-separated)
  ENABLE_CLIENT_METRICS: z.string().default('false'), // Enable client-side metrics collection
  // Receipt scanning is code the app cannot reach yet, and its endpoints bill
  // Google Vision. Off unless this says otherwise. See middlewares/receiptScanGuard.ts
  RECEIPT_SCANNING_ENABLED: z.string().default('false'),
  // Recipe Image Matching Configuration
  ENVATO_API_KEY: z.string().optional(), // Envato Elements API key (optional)
  CLIP_VALIDATION_ENABLED: z.string().default('false'), // Enable CLIP vision validation for borderline cases
  IMAGE_MATCH_MIN_SCORE: z.string().default('85'), // Minimum score for auto-approval
  IMAGE_MATCH_REVIEW_THRESHOLD: z.string().default('70'), // Threshold for needs_review status
  ADMIN_USER_IDS: z.string().default(''), // Comma-separated Supabase user IDs allowed to access /api/admin
  // Static token for GET /api/ai/health/openai, which spends a real OpenAI call
  // and so is not anonymous. Optional: unset means the endpoint is admin-only,
  // never that an empty token is accepted.
  HEALTH_PROBE_TOKEN: z.string().optional(),
  // === In-App Purchase / subscription verification ===
  STRICT_RECEIPT_VALIDATION: z.string().default('false'), // If 'true', reject purchases when no store credentials are configured
  // Apple App Store Server API v2 (preferred, modern)
  APPLE_BUNDLE_ID: z.string().optional(),
  APPLE_KEY_ID: z.string().optional(),           // Key ID from App Store Connect → Users and Access → Keys
  APPLE_ISSUER_ID: z.string().optional(),        // Issuer ID from App Store Connect
  APPLE_PRIVATE_KEY: z.string().optional(),      // Contents of AuthKey_*.p8 (newlines must be preserved)
  APPLE_ENVIRONMENT: z.string().default('production'), // 'production' or 'sandbox'
  APPLE_SHARED_SECRET: z.string().optional(),    // Legacy verifyReceipt shared secret (kept for backward compat)
  // Google Play
  GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: z.string().optional(), // Full JSON of the service account
  ANDROID_PACKAGE_NAME: z.string().default('com.holofridge.app'),
  // Webhook security
  APPLE_ASN2_AUDIENCE: z.string().optional(),    // Expected audience in the signed JWS payload
  GOOGLE_RTDN_VERIFY_TOKEN: z.string().optional(), // Pre-shared token in the Pub/Sub push URL
  // === In-app feedback → Gmail ===
  // Gmail account that sends AND receives the feedback emails.
  FEEDBACK_GMAIL_USER: z.string().optional(),        // e.g. fridgeholo@gmail.com
  // Gmail App Password (16 chars, created at https://myaccount.google.com/apppasswords).
  FEEDBACK_GMAIL_APP_PASSWORD: z.string().optional(),
  // Optional override for the recipient. Defaults to FEEDBACK_GMAIL_USER (or fridgeholo@gmail.com).
  FEEDBACK_EMAIL_TO: z.string().optional(),
  // === Best Trainer bridge (backend/docs/BRIDGE_CONTRACT.md) ===
  // The shared signing keys, `keyId1:secret1,keyId2:secret2`. A key id is 3–64 of
  // `a-z0-9_-` and a secret is 32 characters or more. Two are active at once so a
  // rotation never needs a flag day; a third pair is ignored rather than accepted.
  //
  // Server-side only, and shaped in the application rather than here: an invalid
  // pair must disable the bridge, not refuse to boot the whole API. Unset means
  // every bridge route answers 503. See bridge/auth.ts.
  BRIDGE_KEYS: z.string().optional(),
  // Base URL of Best Trainer's bridge, prefix included, e.g.
  // https://besttrainer.example/api/bridge — routes are appended to it.
  BEST_TRAINER_BRIDGE_URL: z.string().url().optional(),
});

export const env = envSchema.parse(process.env);

// Startup key presence logging (no key content)
const keyStatus = {
  OPENAI_API_KEY: !!env.OPENAI_API_KEY,
  AI_PRIMARY_MODEL: env.AI_PRIMARY_MODEL ?? 'gpt-6-luna (default)',
  SENTRY_DSN: !!env.SENTRY_DSN,
  PEXELS_API_KEY: !!env.PEXELS_API_KEY,
  // Feedback is emailed and stored nowhere, so this pair missing means every
  // submission is dropped. It was missing in production and nothing said so
  // until someone noticed the mail had stopped.
  FEEDBACK_SMTP: !!env.FEEDBACK_GMAIL_USER && !!env.FEEDBACK_GMAIL_APP_PASSWORD,
};
console.log('API Keys Status:', JSON.stringify(keyStatus));
if (!keyStatus.FEEDBACK_SMTP) {
  console.error(
    '❌ FEEDBACK_GMAIL_USER / FEEDBACK_GMAIL_APP_PASSWORD are not set — user feedback cannot be delivered and is not stored anywhere.',
  );
}
