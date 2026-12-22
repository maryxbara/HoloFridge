/**
 * Tests for the Apple IAP receipt/notification decoding + config gating.
 *
 * Getting this wrong = granting or revoking the wrong subscription. We don't
 * hit Apple's network here; we test the pure decode logic and the config gate
 * that protects the network call.
 */

// The logger pulls in config/env.ts (which uses import.meta and isn't compiled
// by the test tsconfig); stub it so only the pure decode logic loads.
jest.mock('../../src/config/env', () => ({ env: {} }));

// Stubbed so the retry tests can assert on what a failed lookup reports.
jest.mock('../../src/utils/logger', () => ({
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

import crypto from 'crypto';
import {
  isAppleAppStoreApiConfigured,
  decodeAppleNotification,
  getAppleSubscriptionStatus,
  getAppleTransaction,
} from '../../src/services/appleAppStoreApi';
import { logger } from '../../src/utils/logger';

function b64url(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj))
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

/** Build a fake JWS (header.payload.signature) — only the payload is decoded. */
function fakeJws(payload: unknown): string {
  return `${b64url({ alg: 'ES256' })}.${b64url(payload)}.fakesignature`;
}

const APPLE_ENV_KEYS = [
  'APPLE_KEY_ID',
  'APPLE_ISSUER_ID',
  'APPLE_BUNDLE_ID',
  'APPLE_PRIVATE_KEY',
] as const;

describe('isAppleAppStoreApiConfigured', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of APPLE_ENV_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of APPLE_ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it('is false when credentials are missing', () => {
    expect(isAppleAppStoreApiConfigured()).toBe(false);
  });

  it('is false when only some credentials are set', () => {
    process.env.APPLE_KEY_ID = 'key';
    process.env.APPLE_ISSUER_ID = 'iss';
    expect(isAppleAppStoreApiConfigured()).toBe(false);
  });

  it('is true once all four credentials are present', () => {
    process.env.APPLE_KEY_ID = 'key';
    process.env.APPLE_ISSUER_ID = 'iss';
    process.env.APPLE_BUNDLE_ID = 'com.holofridge.app';
    process.env.APPLE_PRIVATE_KEY = '-----BEGIN PRIVATE KEY-----\\nx\\n-----END PRIVATE KEY-----';
    expect(isAppleAppStoreApiConfigured()).toBe(true);
  });
});

describe('decodeAppleNotification', () => {
  it('decodes the notification and the embedded transaction', () => {
    const transaction = {
      transactionId: 'tx-123',
      originalTransactionId: 'otx-123',
      productId: 'premium_monthly',
      bundleId: 'com.holofridge.app',
      expiresDate: 1893456000000,
    };
    const signedPayload = fakeJws({
      notificationType: 'DID_RENEW',
      notificationUUID: 'uuid-1',
      data: {
        bundleId: 'com.holofridge.app',
        environment: 'Production',
        signedTransactionInfo: fakeJws(transaction),
      },
    });

    const { notification, transaction: decoded } = decodeAppleNotification(signedPayload);
    expect(notification?.notificationType).toBe('DID_RENEW');
    expect(decoded?.transactionId).toBe('tx-123');
    expect(decoded?.productId).toBe('premium_monthly');
    expect(decoded?.expiresDate).toBe(1893456000000);
  });

  it('returns nulls for a malformed payload instead of throwing', () => {
    const result = decodeAppleNotification('not-a-jws');
    expect(result.notification).toBeNull();
    expect(result.transaction).toBeNull();
  });

  it('returns a null transaction when no signedTransactionInfo is present', () => {
    const signedPayload = fakeJws({ notificationType: 'TEST', data: {} });
    const { notification, transaction } = decodeAppleNotification(signedPayload);
    expect(notification?.notificationType).toBe('TEST');
    expect(transaction).toBeNull();
  });
});

describe('getAppleTransaction', () => {
  it('short-circuits (no network) when the API is not configured', async () => {
    const saved: Record<string, string | undefined> = {};
    for (const k of APPLE_ENV_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }

    const result = await getAppleTransaction('tx-123');
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/not configured/i);

    for (const k of APPLE_ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  /**
   * Apple's Server API is eventually consistent, so a lookup right after
   * purchase can 404 before the transaction exists on their side. These cover
   * the backoff: which statuses earn another ask, which must not, and that a
   * final failure is loud instead of silent.
   *
   * No test waits for real time — the backoff runs on fake timers.
   */
  describe('retry on eventual consistency', () => {
    const BUNDLE_ID = 'com.holofridge.app';
    /** 1s + 2s + 4s, the whole backoff window the service can spend. */
    const TOTAL_BACKOFF_MS = 7000;

    const savedEnv: Record<string, string | undefined> = {};
    let fetchMock: jest.Mock;

    beforeEach(() => {
      for (const k of [...APPLE_ENV_KEYS, 'APPLE_ENVIRONMENT'] as const) {
        savedEnv[k] = process.env[k];
      }

      // A real P-256 key: buildAppleJwt signs for real, so a broken key would
      // fail the lookup before the retry logic is ever reached.
      const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      process.env.APPLE_KEY_ID = 'test-key-id';
      process.env.APPLE_ISSUER_ID = 'test-issuer-id';
      process.env.APPLE_BUNDLE_ID = BUNDLE_ID;
      process.env.APPLE_PRIVATE_KEY = privateKey
        .export({ type: 'pkcs8', format: 'pem' })
        .toString();
      // Production, so the sandbox cross-environment fallback stays in play.
      delete process.env.APPLE_ENVIRONMENT;

      fetchMock = jest.fn();
      global.fetch = fetchMock as unknown as typeof fetch;

      jest.useFakeTimers();
      (logger.warn as jest.Mock).mockClear();
      (logger.error as jest.Mock).mockClear();
    });

    afterEach(() => {
      jest.useRealTimers();
      for (const k of [...APPLE_ENV_KEYS, 'APPLE_ENVIRONMENT'] as const) {
        if (savedEnv[k] === undefined) delete process.env[k];
        else process.env[k] = savedEnv[k];
      }
    });

    function okResponse(payload: unknown) {
      return {
        ok: true,
        status: 200,
        json: async () => payload,
        text: async () => JSON.stringify(payload),
      };
    }

    function errorResponse(status: number, body: string) {
      return {
        ok: false,
        status,
        json: async () => JSON.parse(body),
        text: async () => body,
      };
    }

    function transactionResponse() {
      return okResponse({
        signedTransactionInfo: fakeJws({
          transactionId: 'tx-123',
          originalTransactionId: 'otx-123',
          productId: 'premium_monthly',
          bundleId: BUNDLE_ID,
          expiresDate: 1893456000000,
        }),
      });
    }

    /** Start the lookup, then let the entire backoff elapse instantly. */
    async function lookupThroughBackoff(transactionId: string) {
      const pending = getAppleTransaction(transactionId);
      await jest.advanceTimersByTimeAsync(TOTAL_BACKOFF_MS);
      return pending;
    }

    it('returns success when the transaction shows up on the second attempt', async () => {
      fetchMock
        .mockResolvedValueOnce(errorResponse(404, 'not found')) // attempt 1, production
        .mockResolvedValueOnce(errorResponse(404, 'not found')) // attempt 1, sandbox
        .mockResolvedValueOnce(transactionResponse()); // attempt 2, production

      const result = await lookupThroughBackoff('tx-123');

      expect(result.ok).toBe(true);
      expect(result.isActive).toBe(true);
      expect(result.productId).toBe('premium_monthly');
      expect(result.originalTransactionId).toBe('otx-123');
      expect(fetchMock).toHaveBeenCalledTimes(3);
      // One warn for the single retry it needed, and nothing logged as an error.
      expect(logger.warn).toHaveBeenCalledTimes(1);
      expect(logger.error).not.toHaveBeenCalled();
    });

    it('gives up after four attempts and logs the failure once', async () => {
      fetchMock.mockResolvedValue(errorResponse(404, 'transaction not found'));

      const result = await lookupThroughBackoff('tx-missing');

      expect(result.ok).toBe(false);
      expect(result.isActive).toBe(false);
      expect(result.error).toContain('404');
      // Four passes, each production then sandbox.
      expect(fetchMock).toHaveBeenCalledTimes(8);
      expect(logger.warn).toHaveBeenCalledTimes(3);
      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ status: 404, body: expect.stringContaining('not found') }),
        expect.any(String),
      );
    });

    it('does not retry a 403, because a bad key is not a propagation delay', async () => {
      fetchMock.mockResolvedValue(errorResponse(403, 'invalid signature'));

      const result = await lookupThroughBackoff('tx-123');

      expect(result.ok).toBe(false);
      expect(result.error).toContain('403');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(logger.warn).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledTimes(1);
    });

    /**
     * Before the app is live, production rejects the credential outright while
     * sandbox accepts it. That 401 means "wrong host", so the pass falls back
     * to sandbox exactly once rather than reporting a credential failure.
     */
    it('falls back to sandbox when production 401s pre-launch', async () => {
      fetchMock
        .mockResolvedValueOnce(errorResponse(401, '')) // production, app not live yet
        .mockResolvedValueOnce(transactionResponse()); // sandbox

      const result = await lookupThroughBackoff('tx-123');

      expect(result.ok).toBe(true);
      expect(result.isActive).toBe(true);
      expect(result.productId).toBe('premium_monthly');
      expect(result.originalTransactionId).toBe('otx-123');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[1][0]).toContain('api.storekit-sandbox.itunes.apple.com');
      expect(logger.warn).not.toHaveBeenCalled();
      expect(logger.error).not.toHaveBeenCalled();
    });

    /** The fallback is one extra host, not a licence to loop on a bad key. */
    it('does not retry when both environments 401', async () => {
      fetchMock.mockResolvedValue(errorResponse(401, ''));

      const result = await lookupThroughBackoff('tx-123');

      expect(result.ok).toBe(false);
      expect(result.error).toContain('401');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(logger.warn).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledTimes(1);
    });

    it('reports the sandbox 403 rather than hiding it behind the production 404', async () => {
      fetchMock
        .mockResolvedValueOnce(errorResponse(404, 'not found'))
        .mockResolvedValueOnce(errorResponse(403, 'invalid signature'));

      const result = await lookupThroughBackoff('tx-123');

      expect(result.ok).toBe(false);
      expect(result.error).toContain('403');
      expect(result.error).not.toContain('404');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(logger.warn).not.toHaveBeenCalled();
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ status: 403 }),
        expect.any(String),
      );
    });
  });
});

/**
 * Get All Subscription Statuses: the answer for a whole subscription, which is
 * what tells a renewed subscription from an expired one when all we hold is
 * the original transaction id, and the only trusted source of a grace end.
 */
describe('getAppleSubscriptionStatus', () => {
  const BUNDLE_ID = 'com.holofridge.app';
  const ORIGINAL = '2000000123456789';
  const savedEnv: Record<string, string | undefined> = {};
  let fetchMock: jest.Mock;

  beforeEach(() => {
    for (const k of [...APPLE_ENV_KEYS, 'APPLE_ENVIRONMENT'] as const) savedEnv[k] = process.env[k];
    const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    process.env.APPLE_KEY_ID = 'test-key-id';
    process.env.APPLE_ISSUER_ID = 'test-issuer-id';
    process.env.APPLE_BUNDLE_ID = BUNDLE_ID;
    process.env.APPLE_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    delete process.env.APPLE_ENVIRONMENT;
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    for (const k of [...APPLE_ENV_KEYS, 'APPLE_ENVIRONMENT'] as const) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
  });

  const respond = (status: number, payload: unknown) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
  });

  async function lookup() {
    const pending = getAppleSubscriptionStatus(ORIGINAL);
    await jest.advanceTimersByTimeAsync(7000);
    return pending;
  }

  it('reports the latest transaction and the grace end for the subscription asked about', async () => {
    fetchMock.mockResolvedValueOnce(respond(200, {
      bundleId: BUNDLE_ID,
      data: [{
        lastTransactions: [
          { originalTransactionId: 'someone-else', status: 1 },
          {
            originalTransactionId: ORIGINAL,
            status: 4,
            signedTransactionInfo: fakeJws({ originalTransactionId: ORIGINAL, productId: 'com.holofridge.app.premium.monthly', expiresDate: 1893456000000 }),
            signedRenewalInfo: fakeJws({ originalTransactionId: ORIGINAL, gracePeriodExpiresDate: 1893800000000 }),
          },
        ],
      }],
    }));

    const result = await lookup();

    expect(fetchMock.mock.calls[0][0]).toBe(`https://api.storekit.itunes.apple.com/inApps/v1/subscriptions/${ORIGINAL}`);
    expect(result).toEqual(expect.objectContaining({
      ok: true,
      status: 4,
      productId: 'com.holofridge.app.premium.monthly',
      expiryMs: 1893456000000,
      gracePeriodExpiresMs: 1893800000000,
    }));
  });

  it.each([
    [0, 0],
    [1, 1],
    [undefined, undefined],
  ])('reports the renewal info autoRenewStatus %s', async (autoRenewStatus, expected) => {
    fetchMock.mockResolvedValueOnce(respond(200, {
      bundleId: BUNDLE_ID,
      data: [{
        lastTransactions: [{
          originalTransactionId: ORIGINAL,
          status: 1,
          signedTransactionInfo: fakeJws({ originalTransactionId: ORIGINAL, productId: 'com.holofridge.app.premium.monthly', expiresDate: 1893456000000 }),
          signedRenewalInfo: fakeJws({ originalTransactionId: ORIGINAL, autoRenewStatus }),
        }],
      }],
    }));

    const result = await lookup();

    expect(result.ok).toBe(true);
    expect(result.autoRenewStatus).toBe(expected);
  });

  it('falls back to sandbox like the transaction lookup does', async () => {
    fetchMock
      .mockResolvedValueOnce(respond(404, {}))
      .mockResolvedValueOnce(respond(200, { data: [{ lastTransactions: [{ originalTransactionId: ORIGINAL, status: 2 }] }] }));

    const result = await lookup();

    expect(fetchMock.mock.calls[1][0]).toContain('api.storekit-sandbox.itunes.apple.com/inApps/v1/subscriptions/');
    expect(result).toEqual(expect.objectContaining({ ok: true, status: 2 }));
  });

  it('says not found only when Apple has no such subscription in either environment', async () => {
    fetchMock.mockResolvedValue(respond(404, { errorCode: 4040010 }));

    const result = await lookup();

    expect(result.ok).toBe(false);
    expect(result.notFound).toBe(true);
  });

  it('does not call a key problem "not found"', async () => {
    fetchMock.mockResolvedValue(respond(403, {}));

    const result = await lookup();

    expect(result.ok).toBe(false);
    expect(result.notFound).toBe(false);
  });

  it.each([
    ['a 5xx on every attempt', () => fetchMock.mockResolvedValue(respond(503, {}))],
    ['a network failure on every attempt', () => fetchMock.mockRejectedValue(new TypeError('fetch failed'))],
  ])('calls %s unreachable', async (_label, arrange) => {
    arrange();

    const result = await lookup();

    expect(result.ok).toBe(false);
    expect(result.unreachable).toBe(true);
  });

  it.each([404, 401, 403])('does not call a %i unreachable: asking again gets the same answer', async (status) => {
    fetchMock.mockResolvedValue(respond(status, {}));

    const result = await lookup();

    expect(result.unreachable).toBe(false);
  });

  it('refuses an answer for another app', async () => {
    fetchMock.mockResolvedValueOnce(respond(200, { bundleId: 'com.other.app', data: [] }));

    const result = await lookup();

    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/bundle id mismatch/i);
  });
});
