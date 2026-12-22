/* eslint-env jest */
/**
 * An expired access token is an ordinary event, and has to be handled like one.
 *
 * It is the normal state of any app resumed after an hour, so it arrives
 * constantly. The failure this pins down was that it did not look ordinary from
 * the inside: Supabase signals expiry by throwing a plain `Error`, and
 * `getClaims` only converts `AuthError` instances into a returned `error`, so
 * expiry was rethrown. It escaped the verification helper entirely, which meant
 * the negative cache never saw it and every single request with the same stale
 * token went back to Supabase — the auth storm that cache exists to prevent.
 * Production logged it as "Unexpected error during optional auth" at warn.
 *
 * The other half of the distinction matters just as much: a token we cannot
 * name as invalid must NOT be cached as invalid, or one unreachable-Supabase
 * blip would lock a perfectly good token out for the length of the negative TTL.
 */

import express from 'express';
import request from 'supertest';

const verifyToken = jest.fn();

jest.mock('../../src/config/supabase', () => ({
  supabase: { auth: { getClaims: (...args: any[]) => verifyToken(...args) } },
}));

jest.mock('../../src/utils/aiUsageContext.js', () => ({
  setAiUsageUser: jest.fn(),
}));

const warn = jest.fn();
const debug = jest.fn();
jest.mock('../../src/utils/logger.js', () => ({
  logger: { warn: (...a: any[]) => warn(...a), debug: (...a: any[]) => debug(...a) },
}));

import { authMiddleware, optionalAuthMiddleware } from '../../src/middlewares/authMiddleware';

/**
 * A syntactically real JWT with the `exp` we choose. Unsigned: nothing in these
 * paths verifies a signature before the expiry decision, which is the point.
 *
 * `jti` makes every token distinct. The verification cache is module state that
 * outlives a single `it`, and it is keyed by the token string — without a nonce,
 * two tests minting "a valid token" one second apart produce byte-identical
 * strings and the second silently reads the first one's verdict.
 */
let jti = 0;
function tokenExpiringAt(epochSeconds: number, sub = 'user-1'): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const header = b64({ alg: 'ES256', typ: 'JWT', kid: 'k1' });
  return `${header}.${b64({ sub, exp: epochSeconds, jti: `t${++jti}` })}.sig`;
}

const nowSec = () => Math.floor(Date.now() / 1000);
const expired = () => tokenExpiringAt(nowSec() - 60);
const fresh = () => tokenExpiringAt(nowSec() + 3600);

const app = express();
app.get('/strict', authMiddleware as any, (req: any, res) => res.json({ user: req.user?.id }));
app.get('/optional', optionalAuthMiddleware as any, (req: any, res) =>
  res.json({ user: req.user?.id ?? null }),
);

beforeEach(() => jest.clearAllMocks());

describe('an expired token', () => {
  it('is refused without asking Supabase at all', async () => {
    const res = await request(app).get('/strict').set('Authorization', `Bearer ${expired()}`);

    expect(res.status).toBe(401);
    expect(verifyToken).not.toHaveBeenCalled();
  });

  it('leaves an optional-auth request anonymous, and does not warn', async () => {
    const res = await request(app).get('/optional').set('Authorization', `Bearer ${expired()}`);

    expect(res.status).toBe(200);
    expect(res.body.user).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it('is still only one verdict when the same token is replayed', async () => {
    const token = expired();
    for (let i = 0; i < 5; i++) {
      await request(app).get('/optional').set('Authorization', `Bearer ${token}`);
    }

    expect(verifyToken).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('a token Supabase rejects on its own terms', () => {
  it('is refused, and the verdict is cached rather than re-asked', async () => {
    verifyToken.mockResolvedValue({ data: null, error: { message: 'bad signature' } });
    const token = fresh();

    for (let i = 0; i < 3; i++) {
      const res = await request(app).get('/strict').set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(401);
    }

    expect(verifyToken).toHaveBeenCalledTimes(1);
  });
});

describe('a verification we could not complete', () => {
  it('is not remembered as a rejection, so the token works once Supabase returns', async () => {
    const token = fresh();
    verifyToken.mockRejectedValueOnce(new Error('getaddrinfo ENOTFOUND'));

    const down = await request(app).get('/strict').set('Authorization', `Bearer ${token}`);
    expect(down.status).toBe(401);

    verifyToken.mockResolvedValueOnce({
      data: { claims: { sub: 'user-1', email: 'user-1@example.test' } },
      error: null,
    });

    const back = await request(app).get('/strict').set('Authorization', `Bearer ${token}`);
    expect(back.status).toBe(200);
    expect(back.body.user).toBe('user-1');
  });
});
