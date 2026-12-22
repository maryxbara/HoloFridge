/**
 * OpenAI Health Check Endpoint
 * Minimal 1-token test to verify API key, billing, and model access
 */

import type { Request, Response, NextFunction } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { billRawCall } from '../utils/aiBilling.js';
import {
  adminMiddleware,
  authMiddleware,
  type AuthRequest,
} from '../middlewares/authMiddleware.js';

const OPENAI_BASE = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';

/**
 * Header the static operator token is presented in.
 *
 * Deliberately not `Authorization`: that header carries a Supabase JWT
 * everywhere else in this service, and a second meaning for it would put a
 * shared secret through code paths built to parse user sessions.
 */
const PROBE_TOKEN_HEADER = 'x-health-token';

/**
 * Whether the request carries the configured operator token.
 *
 * Absent `HEALTH_PROBE_TOKEN` there is no token path at all — an unset variable
 * must not become an empty secret that any caller can match with an empty
 * header. Compared in constant time because this is a bare shared secret with
 * no rate limit in front of it, so a length-dependent comparison would leak it
 * a byte at a time.
 */
function hasValidProbeToken(req: Request): boolean {
  const expected = process.env.HEALTH_PROBE_TOKEN?.trim();
  if (!expected) return false;

  const raw = req.get(PROBE_TOKEN_HEADER);
  if (!raw) return false;

  const presented = Buffer.from(raw.trim());
  const secret = Buffer.from(expected);
  if (presented.length !== secret.length) return false;

  return timingSafeEqual(presented, secret);
}

/**
 * Who may spend a real OpenAI call to ask whether OpenAI is up.
 *
 * The probe is genuine — it reaches the API with a live key — so anonymous
 * access made an unauthenticated stranger able to bill us, confirm the key
 * works, and read back the model and quota state from the failure copy.
 *
 * Two ways in, because the callers are two different things. An operator
 * checking production from a shell has a token; a signed-in admin has a session.
 * Both are named; nothing else gets in. With neither variable configured this
 * denies everyone, which is the right way for it to fail.
 */
export function requireHealthProbeAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  if (hasValidProbeToken(req)) return next();
  return authMiddleware(req, res, () => adminMiddleware(req, res, next));
}

/**
 * Health check for OpenAI API
 * Makes minimal 1-token request to verify:
 * - API key is valid
 * - Billing is active
 * - Model is accessible
 */
export async function healthOpenAI(req: Request, res: Response) {
  const key = process.env.OPENAI_API_KEY?.trim();
  
  if (!key) {
    return res.status(400).json({
      ok: false,
      provider: 'openai',
      status: 'missing_key',
      action: 'Set OPENAI_API_KEY in backend/.env',
      documentation: 'https://platform.openai.com/account/api-keys',
    });
  }

  try {
    const r = await fetch(`${OPENAI_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 1, // Cheapest possible probe (~$0.00015)
      }),
    });

    if (r.ok) {
      const data = await safeJson(r);
      // A one-token probe is still a billable request. Fractions of a cent, and
      // normally attributed to nobody because this is an operator endpoint —
      // recorded anyway so that "every paid call is in the ledger" has no
      // asterisk on it.
      billRawCall({
        model: OPENAI_MODEL,
        tokensIn: data?.usage?.prompt_tokens ?? 0,
        tokensOut: data?.usage?.completion_tokens ?? 0,
      });
      return res.json({ 
        ok: true, 
        provider: 'openai', 
        model: OPENAI_MODEL,
        usage: data?.usage,
        message: 'OpenAI API is working correctly',
      });
    }

    const err = await safeJson(r);
    
    // Normalize common failure modes for clear next steps
    if (r.status === 401) {
      return res.status(401).json({
        ok: false,
        provider: 'openai',
        status: 'unauthorized',
        reason: err?.error?.message || 'invalid_api_key',
        action: 'Verify OPENAI_API_KEY is correct and not restricted',
        documentation: 'https://platform.openai.com/account/api-keys',
      });
    }
    
    if (r.status === 429) {
      return res.status(429).json({
        ok: false,
        provider: 'openai',
        status: 'insufficient_quota',
        reason: err?.error?.message || 'rate_limited_or_no_credits',
        action: 'Add billing/credits at https://platform.openai.com/account/billing or lower rate; keep Gemini primary + rate limiter',
        fallback: 'System will automatically use Gemini (free) and GROQ (free) as fallbacks',
      });
    }
    
    if (r.status === 404) {
      return res.status(404).json({
        ok: false,
        provider: 'openai',
        status: 'model_not_found',
        reason: `Model "${OPENAI_MODEL}" not available to your organization`,
        action: 'Pick an available model (e.g., gpt-6-luna, gpt-4o-mini)',
        documentation: 'https://platform.openai.com/docs/models',
      });
    }
    
    if (r.status === 403) {
      return res.status(403).json({
        ok: false,
        provider: 'openai',
        status: 'forbidden',
        reason: err?.error?.message || 'access_denied',
        action: 'Check if your API key has access to this model or if your organization has restrictions',
      });
    }
    
    // Generic error
    return res.status(r.status).json({
      ok: false,
      provider: 'openai',
      status: 'error',
      httpStatus: r.status,
      reason: err?.error?.message || `HTTP ${r.status}`,
      action: 'Check model name, org access, or network connectivity',
      rawError: err,
    });
  } catch (e) {
    return res.status(500).json({
      ok: false,
      provider: 'openai',
      status: 'network_error',
      reason: (e as Error).message,
      action: 'Check outbound network connectivity, proxy settings, or TLS configuration',
    });
  }
}

/**
 * Safe JSON parser that returns null on error
 */
async function safeJson(r: globalThis.Response): Promise<any> {
  try {
    return await r.json();
  } catch {
    return null;
  }
}

