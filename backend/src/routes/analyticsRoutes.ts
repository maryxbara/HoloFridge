/**
 * POST /api/analytics/report — Premium's report text (12 Oct).
 *
 * The app computes every number of the report itself, with the same function
 * Free and Standard use, and sends only those numbers (no product names, notes,
 * photos or family members), the chosen goals, the compare answer and the
 * language. The model writes a headline and one tip around them.
 *
 * Every number in what it wrote must be one of the numbers it was given; a
 * sentence with any other number, an exclamation mark or a medical word is
 * thrown away. Anything that is not a clean answer — no consent, the daily
 * limit, a refused or failed call, a timeout, a rejected sentence — returns
 * `{ fallback: true }` and the app shows its own fixed sentences; the user sees
 * no difference and no error.
 *
 * The same user, period, answers and numbers are answered from the cache for
 * a day, without a model call and without counting against the limit.
 *
 * Below Premium the route is never called by the app and refuses on its own.
 */

import { createHash } from 'node:crypto';
import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { logger } from '../utils/logger.js';
import { getUserPlan, spendFeatureServer, type FeatureCheckResult, type PlanId } from '../utils/userTier.js';
import { hasAiConsent } from '../utils/aiConsent.js';
import { aiCall, type AiCallPayload, type AiCallResult } from '../ai/aiCall.js';
import type { AnalyticsReportOutput } from '../ai/schemas/analyticsReport.js';
import { cacheGet, cacheSet } from '../services/cacheService.js';

export const REPORT_FEATURE_KEY = 'analytics.report_ai';
export const REPORT_CACHE_TTL_S = 24 * 60 * 60;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_NUMBERS = 40;

export const ReportRequest = z
  .object({
    period: z.enum(['week', 'month', 'quarter']),
    goals: z.array(z.enum(['waste', 'spend', 'balanced', 'cook'])).max(4),
    compare: z.boolean(),
    language: z.string().regex(/^[a-z]{2}$/),
    range: z.object({ from: z.string().regex(DATE), to: z.string().regex(DATE) }).strict(),
    numbers: z
      .record(z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), z.number().finite().min(-1_000_000).max(1_000_000))
      .refine((n) => Object.keys(n).length <= MAX_NUMBERS, { message: 'too many numbers' }),
  })
  .strict();

export type ReportRequest = z.infer<typeof ReportRequest>;

const MEDICAL = /\b(diagnos\w*|treat\w*|cure\w*|deficien\w*)\b/i;

/** Number tokens as written: "1 380", "1,380", "12.5", "82%". */
const NUMBER_TOKEN = /\d{1,3}(?:[\u0020\u00a0\u202f,.]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g;

function readings(token: string): number[] {
  const out = new Set<number>();
  const digitsOnly = token.replace(/[\u0020\u00a0\u202f,.]/g, '');
  if (digitsOnly) out.add(Number(digitsOnly));
  out.add(Number(token.replace(/[\u0020\u00a0\u202f]/g, '').replace(',', '.')));
  out.add(Number(token.replace(/[\u0020\u00a0\u202f,]/g, '')));
  return [...out].filter((n) => Number.isFinite(n));
}

/** True when every number in `text` is one of `allowed` (as given, rounded, or without its sign). */
export function onlyKnownNumbers(text: string, allowed: readonly number[]): boolean {
  const known = new Set<number>();
  for (const v of allowed) {
    for (const n of [v, Math.abs(v), Math.round(v), Math.abs(Math.round(v)), Math.round(v * 10) / 10, Math.abs(Math.round(v * 10) / 10)]) known.add(n);
  }
  for (const token of text.match(NUMBER_TOKEN) ?? []) {
    if (!readings(token).some((n) => known.has(n))) return false;
  }
  return true;
}

export function acceptable(out: AnalyticsReportOutput, req: ReportRequest): boolean {
  const allowed = [...Object.values(req.numbers), periodDays(req.period)];
  return [out.headline, out.tip].every((s) => !s.includes('!') && !MEDICAL.test(s) && onlyKnownNumbers(s, allowed));
}

function periodDays(period: ReportRequest['period']): number {
  return period === 'week' ? 7 : period === 'month' ? 30 : 90;
}

export function cacheKey(userId: string, req: ReportRequest): string {
  const sorted = { ...req, numbers: Object.fromEntries(Object.entries(req.numbers).sort(([a], [b]) => a.localeCompare(b))), goals: [...req.goals].sort() };
  return `analytics:report:v1:${userId}:${createHash('sha256').update(JSON.stringify(sorted)).digest('hex').slice(0, 32)}`;
}

export function buildPrompt(req: ReportRequest): Pick<AiCallPayload, 'system' | 'user'> {
  return {
    system: [
      "You are Holo, a calm kitchen companion. Write a short report for the user's kitchen numbers.",
      'Return JSON with "headline" and "tip". Each is exactly one sentence, plain and warm.',
      'Use only numbers that appear in NUMBERS, written exactly as given. Never calculate, round, add or invent a number; a sentence without numbers is fine.',
      'The headline follows the goals in GOALS. The tip is one practical step for the first goal.',
      'No exclamation marks. No medical words (diagnose, treat, cure, deficiency). No product names, no people.',
      `Write in the language with ISO code "${req.language}".`,
    ].join('\n'),
    user: JSON.stringify({ PERIOD: req.period, DAYS: periodDays(req.period), GOALS: req.goals, COMPARE_WITH_PREVIOUS: req.compare, NUMBERS: req.numbers }),
  };
}

export interface AnalyticsDeps {
  plan?: (userId: string) => Promise<PlanId>;
  consent?: (userId: string) => Promise<boolean>;
  spend?: (userId: string, featureKey: string) => Promise<FeatureCheckResult>;
  call?: <T>(task: 'analytics_report', payload: AiCallPayload) => Promise<AiCallResult<T>>;
  cache?: { get: <T>(key: string) => Promise<T | null>; set: (key: string, value: unknown, ttl: number) => Promise<void> };
}

export function createAnalyticsRoutes(deps: AnalyticsDeps = {}): Router {
  const plan = deps.plan ?? getUserPlan;
  const consent = deps.consent ?? hasAiConsent;
  const spend = deps.spend ?? spendFeatureServer;
  const call = deps.call ?? (<T>(task: 'analytics_report', payload: AiCallPayload) => aiCall<T>(task, payload));
  const cache = deps.cache ?? { get: cacheGet, set: cacheSet };
  const router = Router();

  router.post('/report', async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, message: 'Authentication required' });
    if ((await plan(userId).catch(() => 'free' as PlanId)) !== 'premium') {
      return res.status(403).json({ success: false, error: 'feature_locked', featureKey: REPORT_FEATURE_KEY, requiredPlan: 'premium' });
    }
    const parsed = ReportRequest.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
    const body = parsed.data;
    const fallback = (reason: string) => res.json({ success: true, data: { fallback: true, reason } });

    if (!(await consent(userId).catch(() => false))) return fallback('consent');

    const key = cacheKey(userId, body);
    const hit = await cache.get<AnalyticsReportOutput>(key).catch(() => null);
    if (hit) return res.json({ success: true, data: { ...hit, cached: true } });

    const q = await spend(userId, REPORT_FEATURE_KEY).catch((): FeatureCheckResult => ({ allowed: false, reason: 'unverifiable' }));
    if (!q.allowed) return fallback(q.reason ?? 'refused');

    let result: AiCallResult<AnalyticsReportOutput>;
    try {
      result = await call<AnalyticsReportOutput>('analytics_report', { ...buildPrompt(body), attribution: { userId, featureKey: REPORT_FEATURE_KEY } });
    } catch (err) {
      logger.warn({ task: 'analytics_report', code: (err as { code?: string })?.code }, 'analytics report call failed');
      return fallback('provider');
    }
    const out = result.data;
    if (!out || !acceptable(out, body)) {
      logger.warn({ task: 'analytics_report' }, 'analytics report rejected: number not in the payload or wrong voice');
      return fallback('rejected');
    }
    const answer = { headline: out.headline.trim(), tip: out.tip.trim() };
    await cache.set(key, answer, REPORT_CACHE_TTL_S).catch(() => undefined);
    return res.json({ success: true, data: answer });
  });

  return router;
}

export const analyticsRoutes = createAnalyticsRoutes();
