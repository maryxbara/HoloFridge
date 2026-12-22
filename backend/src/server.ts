/**
 * Express Server Entry Point
 * Holo Fridge Backend API
 */

import express from 'express';
import crypto from 'crypto';
import { readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import dotenv from 'dotenv';
import { Agent, setGlobalDispatcher } from 'undici';

// Reuse HTTPS connections across all outbound fetch() calls (Supabase, OpenAI,
// Gemini, Groq, Pexels, etc.). The default Node global dispatcher
// has very small per-origin pools and no keep-alive tuning, so under high
// concurrency every request pays a full TLS handshake. This is the single
// biggest source of outbound-latency tail at 1M-user scale.
setGlobalDispatcher(
  new Agent({
    keepAliveTimeout: 30_000,
    keepAliveMaxTimeout: 60_000,
    connections: 256,           // per-origin socket pool
    pipelining: 1,              // most upstreams don't benefit from pipelining
    headersTimeout: 30_000,
    bodyTimeout: 30_000,
  })
);
import { errorMiddleware } from './middlewares/errorMiddleware.js';
import { authMiddleware, optionalAuthMiddleware, adminMiddleware } from './middlewares/authMiddleware.js';
import { aiRateLimit, rateLimiter } from './middlewares/rateLimiter.js';
import { logAIServiceStatus } from './config/aiConfig.js';
import { AI_ROUTING_CONFIG, aiMetrics, circuitBreaker } from './config/aiRouting.js';
import { healthOpenAI, requireHealthProbeAuth } from './routes/healthOpenAI.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import recipesRoutes from './routes/recipesRoutes.js';
import recipeShareRoutes from './routes/recipeShareRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import voiceRoutes from './routes/voiceRoutes.js';
import ocrRoutes from './routes/ocrRoutes.js';
import userRoutes from './routes/userRoutes.js';
import socialRoutes from './routes/socialRoutes.js';
import messageRoutes from './routes/messageRoutes.js';
import mealPlanRoutes from './routes/mealPlanRoutes.js';
import shoppingListRoutes from './routes/shoppingListRoutes.js';
import configRoutes from './routes/configRoutes.js';
import metricsRoutes from './routes/metricsRoutes.js';
import scanRoutes from './routes/scanRoutes.js';
import holoAiRoutes from './routes/holoAiRoutes.js';
import holoChatRoutes from './routes/holoChatRoutes.js';
import catalogRoutes from './routes/catalogRoutes.js';
import productsRoutes from './routes/productsRoutes.js';
import ingredientsRoutes from './routes/ingredientsRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import recipePhotosRoutes from './routes/recipePhotosRoutes.js';
import achievementRoutes from './routes/achievementRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import webhookRoutes from './routes/webhookRoutes.js';
import aiReportsRoutes from './routes/aiReportsRoutes.js';
import feedbackRoutes from './routes/feedbackRoutes.js';
import geminiProxyRoutes from './routes/geminiProxyRoutes.js';
import { bridgeSignedRoutes, bridgeUserRoutes } from './routes/bridgeRoutes.js';
import { foodsRouter, nutritionRouter } from './routes/nutritionRoutes.js';
import { widgetRoutes } from './routes/widgetRoutes.js';
import { mealRoutes } from './routes/mealRoutes.js';
import { analyticsRoutes } from './routes/analyticsRoutes.js';
import { savedMealRoutes } from './routes/savedMealRoutes.js';
import { consentRoutes } from './routes/consentRoutes.js';
import { meRoutes } from './routes/meRoutes.js';
import { mealStockRoutes, stockEventRoutes, stockConsumeRoutes } from './routes/stockRoutes.js';
import { photoRoutes } from './routes/photoRoutes.js';
import { guideRoutes } from './routes/guideRoutes.js';
import { profileRoutes } from './routes/profileRoutes.js';
import { academyRoutes } from './routes/academyRoutes.js';
import { filmRoutes } from './routes/filmRoutes.js';
import { coachRoutes } from './routes/coachRoutes.js';
import { suggestionRoutes } from './routes/suggestionRoutes.js';
import { swapRoutes } from './routes/swapRoutes.js';
import { recipeRotationRoutes } from './routes/recipeRotationRoutes.js';
import chefsTableRoutes from './routes/chefsTableRoutes.js';
import { planLibraryRoutes } from './routes/planLibraryRoutes.js';
import { shoppingRoutes } from './routes/shoppingRoutes.js';
import { runBridgeTick } from './bridge/outbox.js';
import { runMessageOutboxTick } from './bridge/threadShared.js';
import { runBridgePoll, sweepBridgeNonces } from './bridge/poller.js';
import { runDailySummaries } from './bridge/summaries.js';
import { runCheckinReminders } from './coach/checkinReminder.js';
import { bridgeConfigured } from './bridge/auth.js';
import { getActiveStreamCount } from './middlewares/streamingBackpressure.js';
import { createDailyPosts } from './scripts/dailyPostsScheduler.js';
import { purgeExpiredConversations, RETENTION_DAYS } from './services/holoChatHistoryService.js';
import { env } from './config/env.js';
import { initSentry } from './config/sentry.js';
import { captureException } from './config/sentry.js';
import { supabase } from './config/supabase.js';
import { logger } from './utils/logger.js';
import { newActionTokenLedger, runWithAiUsageContext, UNATTRIBUTED_FEATURE_KEY } from './utils/aiUsageContext.js';
import { attachLimitNoticeHeader, LIMIT_NOTICE_HEADER } from './utils/limitNotices.js';
import { cacheVersionMiddleware } from './middlewares/cacheVersionMiddleware.js';
import { performanceMiddleware } from './middlewares/performanceMiddleware.js';
import { cacheControlMiddleware } from './middlewares/cacheControlMiddleware.js';
import { initRedis, shutdownRedis, acquireLock } from './config/redis.js';
import { registerImageWorker } from './jobs/imageProcessingJob.js';
import { initPushBatchWorker } from './jobs/pushBatchWorker.js';
import { scheduleMealPhotoPurge } from './jobs/mealPhotoPurge.js';
import { scheduleGuidePurge } from './jobs/guideDismissalsPurge.js';
import { scheduleRedisMemoryCheck } from './jobs/redisMemoryCheck.js';
import { scheduleSubscriptionReconcile } from './jobs/subscriptionReconcile.js';
import { shutdownQueues } from './jobs/queue.js';
import { disconnectPrisma } from './config/prisma.js';
import featureFlagsRoutes from './routes/featureFlagsRoutes.js';
import { httpRequestDuration, httpRequestsTotal, activeConnections, getMetricsOutput, getContentType } from './config/metrics.js';

dotenv.config();

// Initialize Sentry before anything else
initSentry();

// --- Process-level crash handlers (CRITICAL for production stability) ---
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception — process will exit');
  captureException(err, { level: 'fatal' });
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  logger.error({ err }, 'Unhandled promise rejection');
  captureException(err, { level: 'error' });
});

// Initialize Redis (non-blocking — runs in background)
initRedis().catch((err) => logger.warn({ err }, 'Redis init failed, using in-memory fallback'));

// Log AI service status on startup
logAIServiceStatus();

// Register background job workers
registerImageWorker();
initPushBatchWorker();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Enable trust proxy for HTTPS redirect in production
const isDevelopment = process.env.NODE_ENV !== 'production';
if (!isDevelopment && env.ENFORCE_HTTPS === 'true') {
  // Trust a FIXED number of proxy hops, not "all" (app.enable('trust proxy')
  // === trust everything, which lets a client spoof x-forwarded-for and thus
  // req.ip, defeating IP-based rate limiting). Set TRUST_PROXY_HOPS to the
  // number of proxies in front of the app: 1 = Render's router only,
  // 2 = Cloudflare LB -> Render router, etc.
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));
  
  // Redirect HTTP to HTTPS in production
  app.use((req, res, next) => {
    if (req.header('x-forwarded-proto') !== 'https') {
      res.redirect(301, `https://${req.header('host')}${req.url}`);
    } else {
      next();
    }
  });
}

// Middleware - CORS configuration
// In production: use ALLOWED_ORIGIN (comma-separated list or single origin)
// In development: allow all origins for physical device testing
let corsOrigin: string | string[] | boolean = true;
if (!isDevelopment) {
  if (env.ALLOWED_ORIGIN) {
    const origins = env.ALLOWED_ORIGIN.split(',').map(o => o.trim());
    corsOrigin = origins.length === 1 ? origins[0] : origins;
  } else {
    corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:8081';
  }
}

app.use(cors({
  origin: corsOrigin,
  credentials: !isDevelopment ? (corsOrigin !== true && corsOrigin !== '*') : true,
  exposedHeaders: [LIMIT_NOTICE_HEADER],
}));

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'none'"],
      scriptSrc: ["'none'"],
      styleSrc: ["'none'"],
      imgSrc: ["'self'"],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false,
}));
app.use(compression());

// The Best Trainer bridge, and the one route in this app that must not be JSON
// parsed. Its authentication is an HMAC over the raw request bytes (contract §4),
// and hashing a re-serialisation of a parsed object gives a different digest for
// the same request — key order, number formatting, unicode escapes — so every
// signature would fail for a reason nobody could see. `express.raw` hands the
// route the bytes that arrived; bridge/auth.ts hashes those and the route parses
// afterwards. Mounted on the exact path rather than the `/api/bridge` prefix, so
// the app-facing bridge routes below still get the normal JSON parser.
//
// Sitting above express.json also puts it above the request-id, metrics and
// rate-limit middleware. Acceptable here and nowhere else: the caller is one
// server holding a shared key, the body is capped below, and an unsigned request
// is refused after four header checks and a hash, before it can reach the
// database — only a request whose HMAC already verified may write a nonce row.
app.use(
  '/api/bridge/events',
  express.raw({ type: 'application/json', limit: '1mb' }),
  bridgeSignedRoutes,
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Assign a unique request ID to every incoming request for distributed tracing
app.use((req, _res, next) => {
  (req as any).id = req.headers['x-request-id']?.toString() || crypto.randomUUID();
  next();
});

// Open the AI billing context for the whole request.
//
// Everything downstream — including model calls made from helpers that never
// receive a user id — runs inside this store, so the billing wrappers can find
// out who to charge. It has to be opened here, before auth, because auth is
// mounted per route rather than globally; auth fills the user in once it knows
// it (see setAiUsageUser in authMiddleware). Until then the context exists with
// no user, which is the correct state for a guest.
//
// `origin: 'request'` is what lets the paid-call guard tell a signed-out caller
// from a background job. Both arrive with no user id; one must never reach a paid
// provider and the other is our own cron. See utils/aiUsageContext.ts.
app.use((req, res, next) => {
  const limitNotices = new Set<string>();
  attachLimitNoticeHeader(res, limitNotices);
  runWithAiUsageContext(
    { featureKey: UNATTRIBUTED_FEATURE_KEY, requestId: (req as any).id, origin: 'request', limitNotices, actionTokens: newActionTokenLedger() },
    () => next(),
  );
});

// Prometheus request instrumentation (normalized route to prevent cardinality explosion)
app.use((req, res, next) => {
  activeConnections.inc();
  const end = httpRequestDuration.startTimer();
  res.on('finish', () => {
    const route = (req.route?.path && req.baseUrl)
      ? `${req.baseUrl}${req.route.path}`
      : req.path.replace(/[0-9a-f]{8,}/gi, ':id').replace(/\/\d+/g, '/:n');
    const labels = { method: req.method, route, status_code: String(res.statusCode) };
    end(labels);
    httpRequestsTotal.inc(labels);
    activeConnections.dec();
  });
  next();
});

// Add cache version header to all responses
app.use(cacheVersionMiddleware);

// CDN-friendly cache headers per route type
app.use(cacheControlMiddleware);

// Performance monitoring (track request times)
app.use(performanceMiddleware);

// Rate limiting for AI endpoints (protect against quota exhaustion)
const generalRateLimitPerMin = Number(process.env.RATE_LIMIT_PER_MIN ?? 120);
app.use(rateLimiter({
  windowSec: 60, // 1 minute window
  // 120/min per IP: this runs before auth, so there is no user yet. Raised from
  // 60 to stay friendly to many real users sharing a single mobile carrier /
  // Wi-Fi NAT IP. AI paths keep their own IP bucket at the same number; their
  // 30/min is per user, in `aiRateLimit` after `authMiddleware` on each AI route.
  max: generalRateLimitPerMin,
  aiMax: generalRateLimitPerMin,
  skipPaths: ['/health', '/healthcheck'], // Don't rate limit health checks
}));

// Dec 2026: public recipe pages for sharing by link (library recipes only).
app.use('/r', recipeShareRoutes);

// Liveness probe — always returns 200 if the process is alive
app.get('/healthcheck', (_req, res) => {
  res.json({ success: true, status: 'ok', timestamp: new Date().toISOString() });
});

// Prometheus metrics endpoint (protected by bearer token or admin auth)
app.get('/metrics', (req, res, next) => {
  const metricsToken = process.env.METRICS_BEARER_TOKEN;
  if (metricsToken) {
    const auth = req.headers.authorization;
    if (auth === `Bearer ${metricsToken}`) return next();
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
  return authMiddleware(req as any, res, () => adminMiddleware(req as any, res, next));
}, async (_req, res) => {
  res.setHeader('Content-Type', getContentType());
  res.end(await getMetricsOutput());
});

// Readiness probe — verifies DB connectivity before accepting traffic
// 3 Dec 2026: probes from every instance and the load balancer reached the database
// ~3.5 million times; the answer is now reused for 5 s.
let healthDb: { ok: boolean; at: number } = { ok: false, at: 0 };
app.get('/health', async (_req, res) => {
  let dbOk = healthDb.ok;
  if (Date.now() - healthDb.at > 5000) {
    try {
      // One row, not an exact count: probes run every few seconds and the count reads the whole table.
      const { error } = await supabase.from('user_settings').select('user_id').limit(1);
      dbOk = !error;
    } catch { dbOk = false; }
    healthDb = { ok: dbOk, at: Date.now() };
  }

  const redisOk = (await import('./config/redis.js')).isRedisAvailable();

  res.status(dbOk ? 200 : 503).json({
    success: dbOk,
    status: dbOk ? 'ok' : 'degraded',
    db: dbOk ? 'connected' : 'unreachable',
    redis: redisOk ? 'connected' : 'unavailable',
    activeStreams: getActiveStreamCount(),
    timestamp: new Date().toISOString(),
  });
});

/** Public account-deletion page for Play Console "Data deletion" URL field. */
app.get('/delete-account', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Delete your Holo Fridge account</title>
<style>body{font-family:system-ui,sans-serif;max-width:640px;margin:2rem auto;padding:0 1rem;line-height:1.6;color:#1a1a1a}
h1{color:#0D3B3C}a{color:#32C0B5}</style></head><body>
<h1>Delete your Holo Fridge account</h1>
<p>You can permanently delete your account and all associated data directly in the app:</p>
<ol>
<li>Open <strong>Holo Fridge</strong> → <strong>Profile</strong> → <strong>Account</strong></li>
<li>Tap <strong>Delete Account</strong></li>
<li>Confirm twice — deletion is immediate and irreversible</li>
</ol>
<p>This removes your inventory, recipes, chat history, subscriptions, and auth credentials.</p>
<p>Questions? Email <a href="mailto:support@holofridge.com">support@holofridge.com</a></p>
</body></html>`);
});

// AI metrics endpoint (auth-protected in production)
app.get('/api/metrics/ai', authMiddleware, (_req, res) => {
  res.json({
    success: true,
    metrics: aiMetrics.getMetrics(),
    circuitBreakers: circuitBreaker.getStatus(),
    config: {
      primary: AI_ROUTING_CONFIG.primary,
      providers: Object.entries(AI_ROUTING_CONFIG.providers).map(([name, config]) => ({
        name,
        enabled: config.enabled,
        model: config.model,
        priority: config.priority,
      })),
    },
  });
});

// AI provider health checks. Gated: the probe spends a real OpenAI call, so it
// is not the platform health check — Render polls /health and the container
// polls /healthcheck, both of which stay open and touch no provider.
app.get('/api/ai/health/openai', requireHealthProbeAuth, healthOpenAI);
app.use('/api/ai/holo', authMiddleware, holoAiRoutes);

// Routes
app.use('/api/config', optionalAuthMiddleware, configRoutes); // Configuration (TURN creds require auth)
app.use('/api/config/feature-flags', featureFlagsRoutes); // Remote AI kill switches (public read)
app.use('/api/metrics', metricsRoutes); // Metrics endpoints (no auth required)
app.use('/api/inventory', authMiddleware, inventoryRoutes);
// Holo guide daily pick (S9): exact prefix, so it claims only its own path.
app.use('/api/recipes/suggestion', authMiddleware, aiRateLimit, suggestionRoutes);
// Holo upgrade S10: Cook it anyway. Auth is per route inside the router.
app.use('/api/recipes', swapRoutes);
// Holo upgrade S17: "For you" rotation + seen marks. Auth per route inside.
app.use('/api/recipes', recipeRotationRoutes);
// The Chef's Table (17 Nov): before the legacy recipes router so /chefs-table is not read as a recipe id.
app.use('/api/recipes/chefs-table', chefsTableRoutes);
app.use('/api/plans/library', planLibraryRoutes());
// Signed-in only: the app has no guest mode, so a caller without an account is
// never one of our users.
app.use('/api/recipes', authMiddleware, aiRateLimit, recipesRoutes);
app.use('/api/chat', authMiddleware, aiRateLimit, chatRoutes);
app.use('/api/voice', authMiddleware, aiRateLimit, voiceRoutes);
// Required auth, not optional: every endpoint here sends an image to Google
// Vision, and the app is sign-in only, so an unauthenticated caller is never a
// user of ours — it is someone spending our vision budget. The entitlement
// gates inside the router refuse anonymous callers too; this stops the request
// a layer earlier, before any body is parsed.
app.use('/api/ocr', authMiddleware, aiRateLimit, ocrRoutes);
app.use('/api/scan', authMiddleware, aiRateLimit, scanRoutes);
app.use('/api/users', authMiddleware, userRoutes);
app.use('/api/social', authMiddleware, socialRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/meal-plans', mealPlanRoutes); // Meal planning (premium feature)
// Holo upgrade S18: essentials + budget preview (read-only helpers, signed-in only).
app.use('/api/shopping', authMiddleware, shoppingRoutes);
app.use('/api/shopping-list', authMiddleware, shoppingListRoutes); // Shopping list AI processing
app.use('/api/holo-chat', authMiddleware, aiRateLimit, holoChatRoutes); // Smart chat with recipes, shopping lists, storage & cooking advice
app.use('/api/catalog', authMiddleware, catalogRoutes); // Catalog packs (stores, base packs, store packs)
app.use('/api/products', authMiddleware, productsRoutes); // Full product database search (Add manually)
app.use('/api/ingredients', authMiddleware, ingredientsRoutes); // Localized canonical ingredient search (Include ingredients)
app.use('/api/admin', authMiddleware, adminMiddleware, adminRoutes);
app.use('/api/recipe-photos', recipePhotosRoutes); // Local Pexels food photography
app.use('/api/achievements', authMiddleware, achievementRoutes); // User achievements & badges
app.use('/api/notifications', authMiddleware, notificationRoutes); // Notification center & push tokens
app.use('/api/ai-reports', authMiddleware, aiReportsRoutes); // AI content reporting
// Optional auth: feedback can be sent from the login screen, before signing in.
app.use('/api/feedback', optionalAuthMiddleware, feedbackRoutes); // In-app feedback → Gmail
app.use('/api/gemini', authMiddleware, geminiProxyRoutes); // Server-side Gemini proxy (client must never carry the key)
// The app-facing half of the bridge: pending offers, accept, decline, link,
// unlink. Ordinary JWT auth, applied inside the router. The signed half is mounted
// far above, before express.json — see the comment there.
app.use('/api/bridge', bridgeUserRoutes);
// Holo upgrade: database-grounded foods and the kcal goal (no model, no guest access).
app.use('/api/foods', authMiddleware, foodsRouter);
app.use('/api/nutrition', authMiddleware, nutritionRouter);
app.use('/api/widgets', authMiddleware, widgetRoutes);
app.use('/api/meals', authMiddleware, mealRoutes);
app.use('/api/meals', authMiddleware, mealStockRoutes);
app.use('/api/meals', authMiddleware, photoRoutes);
// Analytics report: Premium's AI-written headline and tip around numbers the app computed.
app.use('/api/analytics', authMiddleware, analyticsRoutes);
app.use('/api/saved-meals', authMiddleware, savedMealRoutes);
app.use('/api/stock-events', authMiddleware, stockEventRoutes);
app.use('/api/stock', authMiddleware, stockConsumeRoutes);
app.use('/api/consent', authMiddleware, consentRoutes);
app.use('/api/guide', authMiddleware, guideRoutes);
app.use('/api/me', authMiddleware, meRoutes);
app.use('/api/profile', authMiddleware, profileRoutes);
app.use('/api/academy', authMiddleware, academyRoutes);
app.use('/api/films', authMiddleware, filmRoutes); // Free with Holo films (2 Dec 2026)
app.use('/api/coach', authMiddleware, coachRoutes);

// Store webhooks — must NOT require auth (called by Apple/Google).
// Rate limiter still applies; webhooks are infrequent and bursts of identical
// retries are handled inside the webhook routes via idempotency on the audit
// table.
app.use('/webhooks', webhookRoutes);
// app.use('/debug', debugRoutes); // Debug endpoints - Temporarily disabled due to parsing issue

// Public Holo pages (support, privacy policy, terms of service).
// Read once at startup; the files live in backend/public and are resolved
// relative to this module so they work both under tsx (src/) and the compiled
// build (dist/).
const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public');
const readPublicPage = (file: string) => readFileSync(path.join(publicDir, file), 'utf-8');
const authCallbackPageHtml = readPublicPage('auth-callback.html');
const servePublicPage =
  (html: string) =>
  (_req: express.Request, res: express.Response) => {
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'");
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(html);
  };
const serveSupportPage = servePublicPage(readPublicPage('support.html'));
// App Store Connect and Play Console both require a reachable privacy policy
// URL, and the subscription block in the store description links to both pages,
// so a 404 on either is an automatic review rejection. Keep these in sync with
// LEGAL_URLS in frontend/src/config/constants.ts.
const servePrivacyPage = servePublicPage(readPublicPage('privacy.html'));
const serveTermsPage = servePublicPage(readPublicPage('terms.html'));
// Auth bridge: Supabase redirects here with session tokens; the page opens the
// app via a deep link, or shows a fallback. Served at two paths so the app can
// tell email confirmation (/auth/callback) apart from a password reset
// (/auth/reset) — the PKCE flow returns only `?code=` and carries no type.
const serveAuthCallbackPage = (_req: express.Request, res: express.Response) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'"
  );
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(authCallbackPageHtml);
};
app.get('/', serveSupportPage);
app.get('/support', serveSupportPage);
app.get('/privacy', servePrivacyPage);
app.get('/terms', serveTermsPage);
app.get('/auth/callback', serveAuthCallbackPage);
app.get('/auth/reset', serveAuthCallbackPage);
// Brand mark for the auth bridge page (CSP img-src 'self').
app.get('/holo-logo.png', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
  res.type('png');
  res.sendFile(path.join(publicDir, 'holo-logo.png'));
});

// Sentry smoke test. Throws so the error travels the real path — Express
// forwards it to errorMiddleware, which is what reports to Sentry. Never
// mounted in production; a route that returns a 500 on demand is not something
// to leave reachable there.
if (isDevelopment) {
  app.get('/debug-sentry', () => {
    throw new Error('Sentry backend smoke test');
  });
}

// 404 handler - must come after all routes, before error middleware
app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.path} not found`,
  });
});

// Error handling
app.use(errorMiddleware);

/**
 * Whether this region owns the scheduled jobs.
 *
 * The Redis lock below elects one runner among the replicas that share a Redis.
 * That is every replica in a region and no replica outside it, because Render's
 * private network is region-scoped: Frankfurt and Oregon each have their own Key
 * Value instance, so each region would elect its own winner and the daily posts
 * would be created twice.
 *
 * Pointing both regions at one Redis would fix the election and break everything
 * else — a transatlantic round trip on every rate-limit check is the opposite of
 * why a US region exists. So the jobs are pinned to a region by configuration, and
 * the lock keeps doing what it is good at: one replica within that region.
 *
 * Frankfurt is set to 'true' in render.yaml and Oregon to 'false'.
 *
 * In production it has to be said explicitly. Defaulting to true there was the
 * one way this could still double: a region brought up by hand in the dashboard
 * rather than from render.yaml would inherit no value and quietly elect itself a
 * second runner. Unset in production therefore means "not mine", which is the
 * safe direction — a day of missed daily posts is visible and recoverable, two
 * sets of them are neither. Outside production unset still means true, so local
 * development and a single-region deploy behave as before.
 */
const RUN_SCHEDULED_JOBS = (() => {
  const configured = process.env.RUN_SCHEDULED_JOBS;
  if (configured === 'true') return true;
  if (configured === 'false') return false;
  return process.env.NODE_ENV !== 'production';
})();

// Start server
const server = app.listen(PORT, '0.0.0.0', () => {
  logger.info({ port: PORT, runScheduledJobs: RUN_SCHEDULED_JOBS }, 'Holo Fridge Backend running');
  logger.info(`Accessible at http://localhost:${PORT} (simulator)`);

  if (!RUN_SCHEDULED_JOBS) {
    if (process.env.NODE_ENV === 'production' && !process.env.RUN_SCHEDULED_JOBS) {
      // Warn rather than info: if this is the region that was supposed to own
      // them, nothing else will say so — the jobs simply never run.
      logger.warn(
        'RUN_SCHEDULED_JOBS is unset in production — no scheduled jobs started. Set it to "true" on exactly one region.',
      );
    } else {
      logger.info('Scheduled jobs are owned by another region — none started here');
    }
  }

  // Schedule daily posts (runs once per day at 9 AM).
  // Uses a distributed lock so only one instance executes it across replicas.
  if (RUN_SCHEDULED_JOBS && process.env.ENABLE_DAILY_POSTS !== 'false') {
    const runDailyPostsWithLock = async () => {
      const lockKey = `lock:daily-posts:${new Date().toISOString().slice(0, 10)}`;
      const acquired = await acquireLock(lockKey, 3600);
      if (!acquired) {
        logger.info('Daily posts lock not acquired — another instance is handling it');
        return;
      }
      await createDailyPosts().catch((e) => logger.error(e, 'Daily posts failed'));
    };

    const now = new Date();
    const nextRun = new Date();
    nextRun.setHours(9, 0, 0, 0);
    if (nextRun <= now) {
      nextRun.setDate(nextRun.getDate() + 1);
    }
    const msUntilNext = nextRun.getTime() - now.getTime();

    setTimeout(() => {
      runDailyPostsWithLock();
      setInterval(() => runDailyPostsWithLock(), 24 * 60 * 60 * 1000);
    }, msUntilNext);

    logger.info(`Daily posts scheduler will run at ${nextRun.toLocaleString()}`);
  }

  // No notification is sent from here any more. The shopping reminder was the
  // last one, and it moved to the device so that the user could choose the hour
  // it arrives at: a weekly pass on the server fires at one instant worldwide,
  // which cannot be someone's Saturday morning everywhere at once.

  // Chat transcripts expire two weeks after their last message. The sweep runs
  // daily rather than fortnightly so a conversation goes shortly after it ages
  // out instead of waiting for the next window, and it runs on the server so it
  // happens whether or not the owner opens the app. Same lock as the jobs above:
  // one instance per day does the work.
  if (RUN_SCHEDULED_JOBS) {
    const runChatHistoryPurge = async () => {
      const lockKey = `lock:chat-history-purge:${new Date().toISOString().slice(0, 10)}`;
      const acquired = await acquireLock(lockKey, 3600);
      if (!acquired) {
        logger.info('Chat history purge lock not acquired — another instance is handling it');
        return;
      }
      const purged = await purgeExpiredConversations().catch((e) => {
        logger.error(e, 'Chat history purge failed');
        return 0;
      });
      if (purged > 0) {
        logger.info({ purged, retentionDays: RETENTION_DAYS }, 'Purged expired chat conversations');
      }
    };

    // First run shortly after boot rather than at a fixed hour: a service that
    // redeploys before that hour every day would never sweep at all. The delete
    // is idempotent, so an extra run after a restart costs nothing.
    setTimeout(() => {
      runChatHistoryPurge();
      setInterval(() => runChatHistoryPurge(), 24 * 60 * 60 * 1000);
    }, 60_000);

    logger.info({ retentionDays: RETENTION_DAYS }, 'Chat history purge scheduled');
  }

  // Meal photos expire 30 days after the meal (A6 privacy). BullMQ job through the
  // shared queue, same single-region ownership as the other scheduled jobs.
  if (RUN_SCHEDULED_JOBS) {
    scheduleMealPhotoPurge();
    scheduleGuidePurge();
    scheduleRedisMemoryCheck();
    scheduleSubscriptionReconcile();
  }

  // The Best Trainer bridge: four jobs, all silent unless a signing key is set.
  // Without BRIDGE_KEYS there is no bridge to run, and starting the timers anyway
  // would fill the log with a failure that is really just "this is not configured
  // here" — see backend/docs/BRIDGE_CONTRACT.md §4.
  // 25 Nov 2026: a local backend shares the production database. On 14 Nov a dev
  // server claimed six outbox events and sent them to its own localhost:3000
  // (another Next app, 404), so they failed for good. Off the production host the
  // bridge jobs run only when BRIDGE_JOBS_LOCAL=1 is set on purpose.
  const bridgeJobsHere = process.env.NODE_ENV === 'production' || process.env.BRIDGE_JOBS_LOCAL === '1';
  if (RUN_SCHEDULED_JOBS && bridgeConfigured() && !bridgeJobsHere) {
    logger.info('[bridge] jobs off on this machine (not production; set BRIDGE_JOBS_LOCAL=1 to run them)');
  }
  if (RUN_SCHEDULED_JOBS && bridgeConfigured() && bridgeJobsHere) {
    // Delivery. No distributed lock: bridge_claim_outbox() claims with FOR UPDATE
    // SKIP LOCKED, so overlapping ticks take different rows rather than the same
    // ones, which is the same guarantee Best Trainer's tick relies on.
    setInterval(() => {
      runBridgeTick()
        .then((counts) => {
          if (counts.claimed > 0) logger.info(counts, '[bridge] delivery tick');
        })
        .catch((err) => logger.error({ err }, '[bridge] delivery tick failed'));
      runMessageOutboxTick()
        .then((counts) => {
          if (counts.claimed > 0) logger.info(counts, '[bridge] message outbox tick');
        })
        .catch((err) => logger.error({ err }, '[bridge] message outbox tick failed'));
    }, 60_000);

    // Catch-up. Push is the primary path and this is the safety net (§6); Best
    // Trainer never polls us (§8.3), so nothing arrives without this if a delivery
    // exhausts its five attempts. Locked per minute because, unlike the outbox,
    // two regions polling the same link is duplicated work rather than shared work
    // — applying is idempotent, so the lock is about waste, not correctness.
    setInterval(() => {
      (async () => {
        const minute = new Date().toISOString().slice(0, 16);
        if (!(await acquireLock(`lock:bridge-poll:${minute}`, 55))) return;
        const counts = await runBridgePoll();
        if (counts.fetched > 0) logger.info(counts, '[bridge] poll');
      })().catch((err) => logger.error({ err }, '[bridge] poll failed'));
    }, 60_000);

    // A nonce older than twice the signature window can never be replayed, because
    // the timestamp check refuses it first (§4.1). The delete is idempotent, so it
    // needs no lock.
    setInterval(() => {
      sweepBridgeNonces().catch((err) => logger.error({ err }, '[bridge] nonce sweep failed'));
    }, 5 * 60_000);

    // Daily summaries. Locked per day: one event per kind per day is the contract,
    // and two regions would queue two of each. Nutrition only today — the day's
    // kcal, with the figures Holo does not aggregate sent as nulls. Activity,
    // sleep and weight have no data at all behind them; see bridge/summaries.ts.
    const runDailySummariesWithLock = async () => {
      const lockKey = `lock:bridge-summaries:${new Date().toISOString().slice(0, 10)}`;
      if (!(await acquireLock(lockKey, 3600))) {
        logger.info('[bridge] daily summaries lock not acquired — another instance is handling it');
        return;
      }
      await runDailySummaries().catch((e) => logger.error(e, '[bridge] daily summaries failed'));
    };
    setTimeout(() => {
      runDailySummariesWithLock();
      setInterval(() => runDailySummariesWithLock(), 24 * 60 * 60 * 1000);
    }, 120_000);

    // Sunday check-in reminder (Coach space, checkin.weekly): checked hourly, sent at 18–21 local time,
    // locked per hour so two instances never send two.
    setInterval(() => {
      (async () => {
        if (!(await acquireLock(`lock:coach-checkin:${new Date().toISOString().slice(0, 13)}`, 3300))) return;
        await runCheckinReminders();
      })().catch((err) => logger.error({ err }, '[coach] check-in reminders failed'));
    }, 60 * 60_000);

    logger.info('[bridge] delivery, poll, nonce sweep and daily summary jobs scheduled');
  } else if (RUN_SCHEDULED_JOBS && !bridgeConfigured()) {
    logger.info('[bridge] BRIDGE_KEYS is not set — bridge jobs not started');
  }
});

// Request timeouts
server.requestTimeout = 30_000;
server.headersTimeout = 15_000;

// Graceful shutdown — drain connections, close queues, and close Redis
async function shutdown(signal: string) {
  logger.info({ signal }, 'Received signal, shutting down gracefully');
  server.close(async () => {
    await shutdownQueues().catch(() => {});
    await shutdownRedis().catch(() => {});
    await disconnectPrisma().catch(() => {});
    logger.info('Server closed');
    process.exit(0);
  });
  setTimeout(() => {
    logger.warn('Forceful shutdown after timeout');
    process.exit(1);
  }, 10_000);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

export default app;
