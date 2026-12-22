/**
 * Consent routes (Holo upgrade S8, B4.6, R-answers Q11).
 *
 *   GET  /api/consent                  → {ai:{accepted, version, current_version, processors},
 *                                         health:{accepted, version, current_version, connected}}
 *   POST /api/consent/ai     {accepted, version?} → same shape (ai part updated)
 *   POST /api/consent/health {accepted, version?} → same shape; declining or revoking also
 *                                                   sets health_connected=false ("revoking disconnects")
 *   POST /api/consent/health/connection {connected} → 204; 403 HEALTH_CONSENT_REQUIRED
 *                                                   (B4.6 lists this as /health/connection; the app's
 *                                                    `/health` path is the liveness probe, so it lives here)
 *
 * The timestamp is stamped by the server, never accepted from the body. The
 * version stored is the one the user saw; an unknown version is refused so a
 * stale client cannot record consent to text it never showed.
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { requireHealthConsent } from '../consent/health.js';
import { AI_CONSENT_VERSION, AI_PROCESSORS, HEALTH_CONSENT_VERSION, KNOWN_AI_CONSENT_VERSIONS, KNOWN_HEALTH_CONSENT_VERSIONS } from '../consent/versions.js';

export const consentRoutes = Router();

const CONSENT_COLUMNS = 'ai_consent_accepted, ai_consent_at, ai_consent_version, health_consent_accepted, health_consent_at, health_consent_version, health_connected, health_connected_at';

const body = z.object({
  accepted: z.boolean(),
  version: z.string().trim().min(1).max(32).optional(),
});

interface SettingsRow {
  ai_consent_accepted: boolean | null;
  ai_consent_at: string | null;
  ai_consent_version: string | null;
  health_consent_accepted: boolean | null;
  health_consent_at: string | null;
  health_consent_version: string | null;
  health_connected: boolean | null;
  health_connected_at: string | null;
}

export function shapeConsent(row: Partial<SettingsRow> | null) {
  return {
    ai: {
      accepted: row?.ai_consent_accepted ?? null,
      at: row?.ai_consent_at ?? null,
      version: row?.ai_consent_version ?? null,
      current_version: AI_CONSENT_VERSION,
      needs_update: row?.ai_consent_accepted === true && row?.ai_consent_version !== AI_CONSENT_VERSION,
      processors: AI_PROCESSORS,
    },
    health: {
      accepted: row?.health_consent_accepted === true,
      at: row?.health_consent_at ?? null,
      version: row?.health_consent_version ?? null,
      current_version: HEALTH_CONSENT_VERSION,
      connected: row?.health_connected === true,
    },
  };
}

async function readRow(userId: string): Promise<{ row: Partial<SettingsRow> | null; error: unknown }> {
  const { data, error } = await supabase.from('user_settings').select(CONSENT_COLUMNS).eq('user_id', userId).maybeSingle();
  return { row: (data as Partial<SettingsRow> | null) ?? null, error };
}

/** Update when the row exists, insert otherwise — same approach as users/settings. */
async function writeRow(userId: string, updates: Record<string, unknown>): Promise<{ row: Partial<SettingsRow> | null; error: unknown }> {
  const stamped = { ...updates, updated_at: new Date().toISOString() };
  const { row: existing, error: readError } = await readRow(userId);
  if (readError) return { row: null, error: readError };
  if (existing) {
    const { data, error } = await supabase.from('user_settings').update(stamped).eq('user_id', userId).select(CONSENT_COLUMNS).single();
    return { row: (data as Partial<SettingsRow> | null) ?? null, error };
  }
  const { data, error } = await supabase.from('user_settings').insert({ user_id: userId, ...stamped }).select(CONSENT_COLUMNS).single();
  return { row: (data as Partial<SettingsRow> | null) ?? null, error };
}

consentRoutes.get('/', async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: 'authentication_required', message: 'Authentication required' });
  const { row, error } = await readRow(userId);
  if (error) {
    logger.error({ code: (error as { code?: string }).code }, 'consent read failed');
    return res.status(500).json({ success: false, code: 'CONSENT_READ_FAILED' });
  }
  return res.json({ success: true, data: shapeConsent(row) });
});

consentRoutes.post('/ai', async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: 'authentication_required', message: 'Authentication required' });
  const parsed = body.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_CONSENT' });
  const version = parsed.data.version ?? AI_CONSENT_VERSION;
  if (!KNOWN_AI_CONSENT_VERSIONS.includes(version)) return res.status(400).json({ success: false, code: 'UNKNOWN_CONSENT_VERSION', current_version: AI_CONSENT_VERSION });

  const { row, error } = await writeRow(userId, {
    ai_consent_accepted: parsed.data.accepted,
    ai_consent_at: new Date().toISOString(),
    ai_consent_version: version,
  });
  if (error) {
    logger.error({ code: (error as { code?: string }).code }, 'ai consent write failed');
    return res.status(500).json({ success: false, code: 'CONSENT_WRITE_FAILED' });
  }
  logger.info({ accepted: parsed.data.accepted, version }, 'consent.ai');
  return res.json({ success: true, data: shapeConsent(row) });
});

consentRoutes.post('/health', async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: 'authentication_required', message: 'Authentication required' });
  const parsed = body.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_CONSENT' });
  const version = parsed.data.version ?? HEALTH_CONSENT_VERSION;
  if (!KNOWN_HEALTH_CONSENT_VERSIONS.includes(version)) return res.status(400).json({ success: false, code: 'UNKNOWN_CONSENT_VERSION', current_version: HEALTH_CONSENT_VERSION });

  const updates: Record<string, unknown> = {
    health_consent_accepted: parsed.data.accepted,
    health_consent_at: new Date().toISOString(),
    health_consent_version: version,
  };
  // Revoking (or declining) disconnects: the connected flag cannot outlive the consent it rests on.
  if (!parsed.data.accepted) Object.assign(updates, { health_connected: false, health_connected_at: null });

  const { row, error } = await writeRow(userId, updates);
  if (error) {
    logger.error({ code: (error as { code?: string }).code }, 'health consent write failed');
    return res.status(500).json({ success: false, code: 'CONSENT_WRITE_FAILED' });
  }
  logger.info({ accepted: parsed.data.accepted, version }, 'consent.health');
  return res.json({ success: true, data: shapeConsent(row) });
});

const connectionBody = z.object({ connected: z.boolean() });

consentRoutes.post('/health/connection', requireHealthConsent(), async (req: AuthRequest, res: Response) => {
  const userId = req.user!.id;
  const parsed = connectionBody.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_BODY' });
  const { error } = await writeRow(userId, {
    health_connected: parsed.data.connected,
    health_connected_at: parsed.data.connected ? new Date().toISOString() : null,
  });
  if (error) {
    logger.error({ code: (error as { code?: string }).code }, 'health connection write failed');
    return res.status(500).json({ success: false, code: 'CONNECTION_WRITE_FAILED' });
  }
  return res.status(204).end();
});
