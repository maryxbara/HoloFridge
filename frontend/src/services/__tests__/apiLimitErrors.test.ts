/**
 * The shared API client's handling of limit/entitlement refusals: every caller
 * gets the toast once, generic failures are left alone, and the request still
 * resolves as a normal failure so callers keep settling their loading state.
 */

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { hostUri: 'localhost:8081' } },
}));

jest.mock('@/utils/requestDeduplication', () => ({
  dedupeRequest: (_key: string, run: () => Promise<any>) => run(),
  getDedupeKey: (endpoint: string) => endpoint,
}));

jest.mock('../limitErrorToast', () => ({
  ...jest.requireActual('../limitErrorToast'),
  surfaceLimitError: jest.fn(),
}));

// Most endpoints below are AI endpoints, which the consent gate now refuses
// before they are ever sent (see services/aiConsentGate.ts). This suite is about
// what happens to a request the server answered, so consent is granted and the
// gate's own behaviour is left to its own tests.
jest.mock('../aiConsentGate', () => ({
  ...jest.requireActual('../aiConsentGate'),
  hasAiConsent: jest.fn().mockResolvedValue(true),
}));

import { apiClient } from '../api';
import { surfaceLimitError } from '../limitErrorToast';

const surfaceMock = surfaceLimitError as jest.Mock;

function respondWith(status: number, body: Record<string, unknown>) {
  (global.fetch as jest.Mock).mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText: `status ${status}`,
    headers: { get: (name: string) => (name === 'content-type' ? 'application/json' : null) },
    json: async () => body,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn();
  apiClient.clearCache();
});

it('surfaces a 429 usage limit and still resolves as a failure', async () => {
  respondWith(429, {
    success: false,
    error: 'usage_limit_reached',
    featureKey: 'scan.photo',
    limit: 80,
    used: 80,
    message: 'Usage limit reached (80/80).',
  });

  const res = await apiClient.post('/api/scan/item/photo', {}, 'token');

  expect(surfaceMock).toHaveBeenCalledWith(
    { code: 'usage_limit_reached', featureKey: 'scan.photo' },
    { userAction: false },
  );
  // The caller sees an ordinary failure, so its own error/finally path runs and
  // no spinner is left behind.
  expect(res.success).toBe(false);
  expect(res.errorCode).toBe('usage_limit_reached');
  expect(res.message).toBe('Usage limit reached (80/80).');
});

it('surfaces the codes the middlewares put in `error`', async () => {
  for (const code of ['feature_locked', 'ai_cost_cap_reached', 'rate_limit_exceeded']) {
    jest.clearAllMocks();
    respondWith(code === 'feature_locked' ? 403 : 429, { success: false, error: code });

    await apiClient.post(`/api/recipes/${code}`, {}, 'token');

    expect(surfaceMock).toHaveBeenCalledWith(
      { code, featureKey: undefined },
      { userAction: false },
    );
  }
});

it('marks a refusal as user-initiated when the call site says the tap did it', async () => {
  respondWith(429, { success: false, error: 'usage_limit_reached', featureKey: 'scan.photo' });

  await apiClient.post('/api/scan/item/photo', {}, 'token', 30000, { userAction: true });

  expect(surfaceMock).toHaveBeenCalledWith(
    { code: 'usage_limit_reached', featureKey: 'scan.photo' },
    { userAction: true },
  );
});

it('leaves `code` untouched for callers that already read it', async () => {
  respondWith(403, {
    success: false,
    code: 'PREMIUM_REQUIRED',
    upgradeRequired: true,
    message: 'Premium subscription required',
  });

  const res = await apiClient.post('/api/meal-plans/1/shopping-list', {}, 'token');

  expect(res.code).toBe('PREMIUM_REQUIRED');
  expect(res.upgradeRequired).toBe(true);
});

it('says nothing for a generic failure', async () => {
  respondWith(500, { success: false, message: 'Internal error' });

  const res = await apiClient.post('/api/recipes/generate', {}, 'token');

  expect(surfaceMock).not.toHaveBeenCalled();
  expect(res.success).toBe(false);
});

it('stays quiet on endpoints that show their own upgrade prompt', async () => {
  // HoloScreen already explains the Voice Mode paywall itself; a second toast
  // would say the same thing twice.
  respondWith(403, { success: false, code: 'PREMIUM_REQUIRED', upgradeRequired: true });

  const res = await apiClient.post('/api/voice/tts', { text: 'hi' }, 'token');

  expect(surfaceMock).not.toHaveBeenCalled();
  expect(res.code).toBe('PREMIUM_REQUIRED');
});

it('does not toast the meal plan personal-limit fallback', async () => {
  // The server handles that case by returning the base plan with a 200 and the
  // notice in the payload, so there is nothing here to duplicate.
  respondWith(200, {
    success: true,
    data: {
      mode: 'recipe_suggest',
      message_short: 'Your plan, built around what you already have. Your personal plans refresh next month.',
      cards: [{ type: 'week_plan', meals: [] }],
    },
    meta: { personalDowngrade: 'limit' },
  });

  const res = await apiClient.post('/api/holo-chat/respond', { message: 'plan my week' }, 'token');

  expect(surfaceMock).not.toHaveBeenCalled();
  expect(res.success).toBe(true);
});
