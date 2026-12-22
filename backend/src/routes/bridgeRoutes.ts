/**
 * The Holo side of the bridge, as HTTP.
 *
 * Two routers, because the two halves authenticate in completely different ways
 * and must not share a body parser:
 *
 *   `bridgeSignedRoutes`  POST /api/bridge/events
 *     Machine to machine. Authenticated by HMAC over the raw bytes (§4), so it is
 *     mounted with `express.raw` and reads `req.bridgeBody`. It answers the
 *     contract's shapes — `EventAck`, `{error, detail}` — not the app's envelope.
 *
 *   `bridgeUserRoutes`    GET /api/bridge/pending, POST accept|decline|link|unlink
 *     The app. Authenticated by the user's Supabase JWT like every other route,
 *     parsed by the global `express.json`, and answering `{success, ...}` like the
 *     rest of the API.
 *
 * The route name matters and is not the one the brief asked for. Best Trainer's
 * delivery worker appends `/events` to `HOLO_BRIDGE_URL` and signs that exact
 * path (`eventsEndpoint` in its `src/lib/bridge/worker.ts`), and contract §6 says
 * the same normatively. A `/plan-available` endpoint would never be called: every
 * delivery would 404, retry four times and mark the plan failed, while the client
 * saw nothing.
 *
 * There is deliberately no `GET /api/bridge/events`. Contract §8.3: Best Trainer
 * never polls Holo. The catch-up runs the other way, in ./bridge/poller.ts.
 */

import { libraryRef } from '../coach/plan.js';
import { Router, type Response } from 'express';
import { authMiddleware, type AuthRequest } from '../middlewares/authMiddleware.js';
import { logger } from '../utils/logger.js';
import { challengeView } from '../bridge/goalChallenge.js';
import { verifyBridgeSignature, type VerifiedBridgeRequest } from '../bridge/auth.js';
import {
  Event,
  EventBatch,
  MAX_BATCH,
  TrainerCode,
  type BridgeErrorCode,
  type Event as BridgeEvent,
  type Scope,
} from '../bridge/contract.js';
import { applyEvent } from '../bridge/inbound.js';
import { acceptPlan, declinePlan, type PendingPlan } from '../bridge/materialise.js';
import {
  COACH_SCOPES,
  DEFERRED_SCOPES,
  GRANTABLE_SCOPES,
  activeLink,
  changeableScopes,
  checkScopes,
  createLink,
  readActiveLink,
  revokeLink,
  updateLinkScopes,
} from '../bridge/links.js';
import { isCoachTester } from '../coach/testers.js';
import { supabase } from '../config/supabase.js';
import {
  getThreadForUser,
  markThreadRead,
  performCardAction,
  sendThreadText,
} from '../bridge/threadApi.js';
import { createUploadTarget, isAttachmentMime } from '../bridge/attachments.js';
import { MAX_ATTACHMENT_BYTES } from '../bridge/contract.js';
import { ClientAction } from '../bridge/contract.js';

/* ══════════════════════════════════════════════════════════════════════════
 * Signed: POST /api/bridge/events
 * ═════════════════════════════════════════════════════════════════════════ */

export const bridgeSignedRoutes = Router();

const bridgeError = (res: Response, status: number, error: BridgeErrorCode, detail: string | null) =>
  res.status(status).json({ error, detail });

/**
 * Where a batch of events arrives.
 *
 * Accepts either a §6 `EventBatch` or a single event on its own, because the
 * contract describes the batch and Best Trainer's own endpoint accepts both — a
 * receiver that took only one of the two would be the narrower side for no reason.
 *
 * Answers `EventAck` in both cases: `acked` is what stuck, `rejected` carries a
 * reason per event and means "do not retry this unchanged". A partial batch is
 * normal, and acknowledging is not agreeing — a `plan.published` in `acked` means
 * Holo has the offer, not that the client took it.
 *
 * 202, not 200: the offer is stored and the client has been told, and what happens
 * next is theirs.
 */
bridgeSignedRoutes.post('/', verifyBridgeSignature, async (req: VerifiedBridgeRequest, res) => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(req.bridgeBody || '');
  } catch {
    return bridgeError(res, 400, 'schema_invalid', 'body is not JSON');
  }

  // A batch first, then a bare event. Both are closed schemas, so nothing that
  // parses as one could have been meant as the other.
  let events: BridgeEvent[];
  const batch = EventBatch.safeParse(parsed);
  if (batch.success) {
    events = batch.data.events;
  } else {
    const single = Event.safeParse(parsed);
    if (!single.success) {
      const where = single.error.issues
        .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
        .slice(0, 5)
        .join('; ');
      return bridgeError(res, 400, 'schema_invalid', where.slice(0, 400));
    }
    events = [single.data];
  }

  if (events.length > MAX_BATCH) {
    return bridgeError(res, 400, 'schema_invalid', `at most ${MAX_BATCH} events per batch`);
  }

  const acked: string[] = [];
  const rejected: Array<{ event_id: string; reason: string }> = [];

  // Applied in sequence order, and each effect idempotent (§6).
  for (const event of [...events].sort((a, b) => a.sequence - b.sequence)) {
    try {
      const result = await applyEvent(event);
      if (result.applied) acked.push(event.event_id);
      else rejected.push({ event_id: event.event_id, reason: result.reason.slice(0, 200) });
    } catch (err) {
      logger.error({ err, eventId: event.event_id }, '[bridge] event threw while being applied');
      // Left out of both lists: `rejected` would tell the sender to stop, and this
      // is ours to fix. An unacknowledged event is delivered again, which is what
      // at-least-once is for.
    }
  }

  return res.status(202).json({ acked, rejected });
});

/* ══════════════════════════════════════════════════════════════════════════
 * User: /api/bridge/pending | accept | decline | link | unlink
 * ═════════════════════════════════════════════════════════════════════════ */

export const bridgeUserRoutes = Router();

bridgeUserRoutes.use(authMiddleware);

const fail = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ success: false, code, message });

/** The counts the card and the detail screen show: what is in this plan. */
function summarise(envelope: PendingPlan['envelope']) {
  const days = envelope.days.length;
  const items = envelope.days.flatMap((d) => d.items);

  if (envelope.type === 'meal') {
    // Items sharing a slot on a day are one meal (§1.2), so meals are counted as
    // distinct day-and-slot pairs rather than as items.
    const meals = new Set(
      envelope.days.flatMap((d) =>
        d.items.filter((i) => i.kind === 'food').map((i) => `${d.id}:${i.nutrition.meal ?? 'snack'}`),
      ),
    );
    return { days, meals: meals.size, foods: items.filter((i) => i.kind === 'food').length };
  }
  return { days, exercises: items.filter((i) => i.kind === 'exercise').length };
}

/**
 * The offers still waiting.
 *
 * Metadata only: what the plan is, who it is from, and how much of it there is.
 * The envelope itself is not in this response — a list screen does not need a
 * client's whole plan, and the detail route below serves the one they open.
 */
bridgeUserRoutes.get('/pending', async (req: AuthRequest, res) => {
  const userId = req.user!.id;

  const [link, { data, error }] = await Promise.all([
    activeLink(userId),
    supabase
      .from('pending_plans')
      .select('id, envelope, bt_plan_version, received_at')
      .eq('user_id', userId)
      .eq('status', 'pending')
      .order('received_at', { ascending: false }),
  ]);

  if (error) {
    logger.error({ err: error, userId }, '[bridge] could not list pending plans');
    return fail(res, 500, 'pending_failed', 'Could not load your plans');
  }

  const plans = (data ?? []).map((row) => {
    const envelope = row.envelope as PendingPlan['envelope'];
    return {
      id: row.id,
      planType: envelope.type,
      title: envelope.title,
      // The name the link response carried, or null when the other side predates
      // contract 1.1; the app says "your trainer" when this is absent.
      trainerName: link?.trainer_name ?? null,
      version: row.bt_plan_version,
      receivedAt: row.received_at,
      includes: summarise(envelope),
    };
  });

  return res.json({ success: true, plans });
});

/**
 * One offer, in enough detail to show it: the days, their titles, and each day's
 * items as the trainer sent them. Still an offer — reading it writes nothing.
 */
bridgeUserRoutes.get('/pending/:planId', async (req: AuthRequest, res) => {
  const userId = req.user!.id;

  const [link, { data, error }] = await Promise.all([
    activeLink(userId),
    supabase
      .from('pending_plans')
      .select('id, envelope, bt_plan_version, received_at, status')
      .eq('user_id', userId)
      .eq('id', req.params.planId)
      .maybeSingle(),
  ]);

  if (error) {
    logger.error({ err: error, userId }, '[bridge] could not read pending plan');
    return fail(res, 500, 'pending_failed', 'Could not load this plan');
  }
  if (!data) return fail(res, 404, 'not_found', 'That plan is not here');

  const envelope = data.envelope as PendingPlan['envelope'];
  return res.json({
    success: true,
    plan: {
      id: data.id,
      planType: envelope.type,
      title: envelope.title,
      trainerName: link?.trainer_name ?? null,
      version: data.bt_plan_version,
      status: data.status,
      receivedAt: data.received_at,
      includes: summarise(envelope),
      targets: envelope.targets,
      days: envelope.days.map((day) => ({
        id: day.id,
        title: day.title,
        items: day.items.map((item) => ({
          id: item.id,
          kind: item.kind,
          title: item.snapshot.title,
          equipment: item.snapshot.equipment,
          // The trainer's own text and numbers. Only a public Legram library id
          // (ex_001…) is passed on (3 Dec 2026), for the exercise's photos and its
          // name in the user's language; any other ref_id stays on the server.
          ...(item.kind === 'exercise' && libraryRef(item.ref_id) ? { ref: libraryRef(item.ref_id) } : {}),
          instructions: item.snapshot.instructions,
          prescription: item.prescription,
          nutrition: item.nutrition,
        })),
      })),
    },
  });
});

bridgeUserRoutes.post('/accept', async (req: AuthRequest, res) => {
  const planId = typeof req.body?.planId === 'string' ? req.body.planId : null;
  if (!planId) return fail(res, 400, 'bad_request', 'planId is required');

  const result = await acceptPlan(req.user!.id, planId);
  if (!result.ok) return fail(res, result.status, result.code, result.detail);
  return res.json({ success: true, planId: result.plan.id, status: 'accepted' });
});

bridgeUserRoutes.post('/decline', async (req: AuthRequest, res) => {
  const planId = typeof req.body?.planId === 'string' ? req.body.planId : null;
  if (!planId) return fail(res, 400, 'bad_request', 'planId is required');

  // The client's words, or null. Holo does not offer a menu of reasons that reads
  // like a diagnosis (§2.2), so this is free text or nothing.
  const reason = typeof req.body?.reason === 'string' ? req.body.reason : null;

  const result = await declinePlan(req.user!.id, planId, reason);
  if (!result.ok) return fail(res, result.status, result.code, result.detail);
  return res.json({ success: true, planId: result.plan.id, status: 'declined' });
});

/**
 * What may be granted right now: the coach scopes join only while coach_space is
 * on or the user is a coach tester, and a flag row that is missing or
 * unreadable counts as off.
 */
export async function grantableScopes(userId?: string): Promise<readonly Scope[]> {
  if (isCoachTester(userId)) return [...GRANTABLE_SCOPES, ...COACH_SCOPES];
  try {
    const { data } = await supabase.from('feature_flags').select('enabled').eq('key', 'coach_space').maybeSingle();
    return data?.enabled === true ? [...GRANTABLE_SCOPES, ...COACH_SCOPES] : GRANTABLE_SCOPES;
  } catch {
    return GRANTABLE_SCOPES;
  }
}

/** What the Trainer screen shows: the live link, and which scopes it may offer. */
bridgeUserRoutes.get('/link', async (req: AuthRequest, res) => {
  const read = await readActiveLink(req.user!.id);
  // A failed read must not look like "no trainer": the app keeps what it knows.
  if (!read.ok) return fail(res, 503, 'link_unreadable', 'Could not read the trainer link');
  const link = read.link;
  const grantable = await grantableScopes(req.user!.id);
  return res.json({
    success: true,
    link: link
      ? {
          trainerCode: link.trainer_code,
          trainerName: link.trainer_name,
          scopesGranted: link.scopes_granted,
          linkedAt: link.linked_at,
        }
      : null,
    grantable,
    // Real scopes in the contract that Holo has no data behind yet. The app shows
    // them disabled rather than hiding them, so the client can see what the bridge
    // is capable of and what it is not doing.
    deferred: DEFERRED_SCOPES.filter((s) => !grantable.includes(s)),
  });
});

bridgeUserRoutes.post('/link', async (req: AuthRequest, res) => {
  const code = TrainerCode.safeParse(req.body?.trainerCode);
  if (!code.success) {
    return fail(res, 400, 'bad_trainer_code', 'A trainer code is 4–16 letters and numbers');
  }

  const scopes = checkScopes(req.body?.scopes, await grantableScopes(req.user!.id));
  if (!scopes.ok) {
    // An unknown or unavailable scope fails the whole grant rather than being
    // filtered down to the parts that are allowed (§2.3).
    const status = scopes.reason === 'empty' ? 400 : 422;
    return fail(res, status, scopes.reason, scopes.detail);
  }

  const result = await createLink({
    userId: req.user!.id,
    trainerCode: code.data,
    scopes: scopes.scopes,
  });
  if (!result.ok) return fail(res, result.status, result.code, result.detail);

  return res.json({
    success: true,
    link: {
      trainerCode: result.link.trainer_code,
      trainerName: result.link.trainer_name,
      scopesGranted: result.link.scopes_granted,
      linkedAt: result.link.linked_at,
    },
  });
});

bridgeUserRoutes.post('/unlink', async (req: AuthRequest, res) => {
  const deleteMessages = req.body?.deleteMessages === true;
  const result = await revokeLink(req.user!.id, deleteMessages);
  if (!result.ok) return fail(res, result.status, result.code, result.detail);
  return res.json({ success: true });
});

bridgeUserRoutes.patch('/link/scopes', async (req: AuthRequest, res) => {
  const [grantable, link] = await Promise.all([grantableScopes(req.user!.id), activeLink(req.user!.id)]);
  const scopes = checkScopes(req.body?.scopes, changeableScopes(grantable, link?.scopes_granted ?? []));
  if (!scopes.ok) {
    const status = scopes.reason === 'empty' ? 400 : 422;
    return fail(res, status, scopes.reason, scopes.detail);
  }
  const result = await updateLinkScopes(req.user!.id, scopes.scopes);
  if (!result.ok) return fail(res, result.status, result.code, result.detail);
  return res.json({
    success: true,
    link: {
      trainerCode: result.link.trainer_code,
      trainerName: result.link.trainer_name,
      scopesGranted: result.link.scopes_granted,
      linkedAt: result.link.linked_at,
    },
  });
});

bridgeUserRoutes.get('/thread', async (req: AuthRequest, res) => {
  const thread = await getThreadForUser(req.user!.id);
  if (!thread) return fail(res, 500, 'thread_failed', 'Could not load the thread');
  return res.json({ success: true, ...thread });
});

bridgeUserRoutes.post('/thread/send', async (req: AuthRequest, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text : '';
  const replyTo = typeof req.body?.replyToBtId === 'string' && req.body.replyToBtId.length <= 64
    ? req.body.replyToBtId
    : null;
  const result = await sendThreadText(req.user!.id, text, replyTo, req.body?.attachments ?? null);
  if (!result.ok) return fail(res, result.status, result.code, result.detail);
  return res.json({ success: true, message: result.message });
});

/** Dec 2026: a one-time upload target for a photo or PDF the client attaches. */
bridgeUserRoutes.post('/thread/upload-url', async (req: AuthRequest, res) => {
  const mime = req.body?.mime;
  const size = Number(req.body?.size);
  if (!isAttachmentMime(mime)) return fail(res, 400, 'bad_attachment', 'Only photos and PDF files');
  if (!Number.isFinite(size) || size <= 0 || size > MAX_ATTACHMENT_BYTES) return fail(res, 400, 'bad_attachment', 'File is too large (20 MB max)');
  const target = await createUploadTarget(req.user!.id, mime);
  if (!target) return fail(res, 500, 'upload_failed', 'Could not prepare the upload');
  return res.json({ success: true, ...target });
});

bridgeUserRoutes.post('/thread/read', async (req: AuthRequest, res) => {
  const ids = Array.isArray(req.body?.messageIds)
    ? req.body.messageIds.filter((v: unknown) => typeof v === 'string')
    : undefined;
  const result = await markThreadRead(req.user!.id, ids);
  if (!result.ok) return fail(res, result.status, result.code, result.detail);
  return res.json({ success: true, marked: result.marked });
});

bridgeUserRoutes.post('/thread/card-action', async (req: AuthRequest, res) => {
  const messageId = typeof req.body?.messageId === 'string' ? req.body.messageId : null;
  const action = ClientAction.safeParse(req.body?.action);
  if (!messageId || !action.success) {
    return fail(res, 400, 'bad_request', 'messageId and action are required');
  }
  const rawDetail = req.body?.detail;
  const detail = rawDetail && typeof rawDetail === 'object'
    ? {
        day: typeof rawDetail.day === 'string' ? rawDetail.day : null,
        meal: ['breakfast', 'lunch', 'dinner', 'snack'].includes(rawDetail.meal)
          ? rawDetail.meal
          : null,
        itemName: typeof rawDetail.itemName === 'string' ? rawDetail.itemName : null,
        itemNames: Array.isArray(rawDetail.itemNames)
          ? rawDetail.itemNames
            .filter((n: unknown): n is string => typeof n === 'string' && n.trim().length > 0 && n.length <= 120)
            .slice(0, 50)
          : null,
        days: Array.isArray(rawDetail.days)
          ? rawDetail.days
            .filter((d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))
            .slice(0, 14)
          : null,
      }
    : null;

  const result = await performCardAction(req.user!.id, messageId, action.data, detail);
  if (!result.ok) return fail(res, result.status, result.code, result.detail);
  return res.json({ success: true });
});

/**
 * The open LEGRAM macro challenge for the Today kcal page: numbers, day dots and
 * streak from the client's own journal. Ends finished challenges on the way.
 * `today` and `offset` (minutes west of UTC) are the phone's, as on /api/meals/week.
 */
bridgeUserRoutes.get('/challenge', async (req: AuthRequest, res) => {
  const today = typeof req.query.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.today)
    ? req.query.today
    : new Date().toISOString().slice(0, 10);
  const offsetRaw = Number(req.query.offset ?? 0);
  const offset = Number.isFinite(offsetRaw) ? Math.max(-840, Math.min(840, offsetRaw)) : 0;
  try {
    const challenge = await challengeView(req.user!.id, today, offset);
    return res.json({ success: true, data: { challenge } });
  } catch (err) {
    logger.error({ err }, '[bridge] challenge read failed');
    return fail(res, 500, 'challenge_failed', 'Could not read the challenge');
  }
});

export default bridgeUserRoutes;
