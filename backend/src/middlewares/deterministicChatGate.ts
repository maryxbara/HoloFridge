/**
 * Answer the legacy chat endpoint without a model, for everyone who is not Premium.
 *
 * `POST /api/chat` and `/api/chat/stream` were the largest hole in the "Free and
 * Standard cost us nothing" rule. The route carried the spend cap and nothing
 * else, and the cap is a Premium ceiling — so a free account passed it untouched
 * and `chatService` routed it to gpt-4o-mini, while a signed-out caller got Groq.
 * Both are real invoices from plans that pay us nothing, on the app's chattiest
 * endpoint, with no quota above them.
 *
 * The fix is not a paywall. `holoBasicChatService` is a complete deterministic
 * assistant — it answers from the user's own fridge, recipes and shopping list,
 * scoring intents against patterns in the database — and it makes no model call of
 * any kind. So a free user's chat still works, still knows what is in their
 * fridge, and costs us a few Postgres queries. What they no longer get is a
 * generative answer to "explain the Maillard reaction", which is what Premium is.
 *
 * Signed-out callers get a fixed sign-in prompt: there is no fridge to answer from
 * without an account, and the app has no guest entry point anyway.
 */

import type { Response, NextFunction } from 'express';
import type { AuthRequest } from './authMiddleware.js';
import { getUserPlan } from '../utils/userTier.js';
import { handleMessage } from '../services/holoBasicChatService.js';
import { logDeterministicAnswer } from '../utils/llmUsageLog.js';
import { logger } from '../utils/logger.js';

/**
 * What a signed-out caller gets. English only, and that is deliberate: the app
 * cannot reach this — there is no guest mode in the UI — so it is an answer for
 * scripts and stale builds, not a screen anyone will read in their own language.
 */
const SIGN_IN_REPLY = 'Please sign in so Holo can see your fridge and help with your food.';

export function deterministicChatGate() {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    const userId = req.user?.id;
    const startedAt = Date.now();

    if (!userId) return respond(req, res, SIGN_IN_REPLY, startedAt);

    let plan: string;
    try {
      plan = await getUserPlan(userId);
    } catch (err) {
      // A plan that cannot be read must not become a model call. The
      // deterministic answer is the safe direction: it costs nothing and it is
      // still a useful reply, so failing closed here is invisible to the user.
      logger.warn({ err, userId }, 'Chat plan lookup failed — answering deterministically');
      plan = 'free';
    }

    if (plan === 'premium') return next();

    try {
      const language = resolveLanguage(req);
      const reply = await handleMessage({
        userId,
        locale: language,
        message: String(req.body?.message ?? '').trim(),
      });

      // Emits the same line a Premium deterministic answer does, with
      // `model: 'none'`, so the GPT-avoidance rate counts these too.
      logDeterministicAnswer({
        userId,
        chatType: 'main',
        intent: reply.debug?.intentKey ?? 'legacy_chat',
        latency_ms: Date.now() - startedAt,
      });

      return respond(req, res, reply.text, startedAt, reply);
    } catch (err) {
      logger.error({ err, userId }, 'Deterministic chat answer failed');
      return res.status(503).json({
        success: false,
        message: 'Holo could not answer just now. Please try again in a moment.',
      });
    }
  };
}

/**
 * Answer in whichever shape the caller asked for.
 *
 * Both doors reach this: `/api/chat` with `stream: true` in the body, and
 * `/api/chat/stream`. The event names and payload keys match what the controller
 * writes, because the client parses one format and does not know a second exists.
 */
function respond(
  req: AuthRequest,
  res: Response,
  text: string,
  startedAt: number,
  reply?: { quick_replies?: string[]; cards?: unknown[]; items?: unknown[] },
): void {
  const responseTime = Date.now() - startedAt;
  const wantsStream = req.path.endsWith('/stream') || req.body?.stream === true;

  if (!wantsStream) {
    res.json({
      success: true,
      data: {
        response: text,
        responseTime,
        ...(reply?.quick_replies?.length ? { quick_replies: reply.quick_replies } : {}),
        ...(reply?.cards?.length ? { cards: reply.cards } : {}),
        ...(reply?.items?.length ? { items: reply.items } : {}),
      },
    });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  // Sent whole rather than word by word. There is no model to wait for, so
  // simulating a typing delay would only make a fast answer feel slow.
  res.write('event: message\n');
  res.write(`data: ${JSON.stringify({ chunk: text, done: false })}\n\n`);
  res.write('event: done\n');
  res.write(`data: ${JSON.stringify({ done: true, responseTime })}\n\n`);
  res.end();
}

function resolveLanguage(req: AuthRequest): string {
  const fromBody = req.body?.language;
  const fromHeader = req.headers['x-app-lang'];
  return String(fromBody || fromHeader || 'en')
    .split(/[-_]/)[0]
    .toLowerCase();
}
