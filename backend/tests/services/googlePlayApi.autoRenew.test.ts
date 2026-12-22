/**
 * getSubscriptionV2 reads the renewal setting from Google's own answer.
 * Google's JSON leaves a false boolean out, so a plan whose renewal was turned
 * off arrives as `autoRenewingPlan: {}` and must read as false, not unknown.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

import crypto from 'crypto';
import { getSubscriptionV2 } from '../../src/services/googlePlayApi';

const savedServiceAccount = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
const savedFetch = global.fetch;
let fetchMock: jest.Mock;
let subscriptionBody: unknown;

beforeAll(() => {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON = JSON.stringify({
    client_email: 'test@test-project.iam.gserviceaccount.com',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  });
});

afterAll(() => {
  if (savedServiceAccount === undefined) delete process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  else process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON = savedServiceAccount;
  global.fetch = savedFetch;
});

beforeEach(() => {
  fetchMock = jest.fn(async (url: string) => {
    if (String(url).startsWith('https://oauth2.googleapis.com/token')) {
      return { ok: true, status: 200, json: async () => ({ access_token: 'test-access', expires_in: 3600 }), text: async () => '' };
    }
    return { ok: true, status: 200, json: async () => subscriptionBody, text: async () => JSON.stringify(subscriptionBody) };
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

const lineItem = (extra: Record<string, unknown>) => ({
  subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
  lineItems: [{ productId: 'com.holofridge.app.premium.monthly', expiryTime: '2026-12-01T00:00:00Z', ...extra }],
});

it.each([
  ['renewal on', { autoRenewingPlan: { autoRenewEnabled: true } }, true],
  ['renewal off (false left out by Google)', { autoRenewingPlan: {} }, false],
  ['renewal off (false sent explicitly)', { autoRenewingPlan: { autoRenewEnabled: false } }, false],
  ['no auto-renewing plan', { prepaidPlan: {} }, undefined],
])('%s', async (_label, extra, expected) => {
  subscriptionBody = lineItem(extra);
  const result = await getSubscriptionV2('purchase-token-1');

  expect(result.ok).toBe(true);
  expect(result.autoRenewEnabled).toBe(expected);
});
