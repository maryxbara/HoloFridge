/**
 * The survey's two calls: a fresh (uncached) renewal read, and one write with
 * an Idempotency-Key that never sends a comment with a skip.
 */

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockAuth: { session: { access_token: string } | null } = { session: { access_token: 'token' } };

jest.mock('@/services/api', () => ({
  apiClient: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
  },
}));
jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: { getState: () => mockAuth },
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000000' }));

import { fetchSurveySubscription, submitCancellationFeedback } from '../cancellationSurveyService';

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.session = { access_token: 'token' };
});

describe('fetchSurveySubscription', () => {
  it('reads /api/me/subscription without the response cache', async () => {
    mockGet.mockResolvedValue({ success: true, data: { active: true, autoRenew: false, productId: 'p', currentPeriodEnd: 'e', feedbackThisPeriod: false } });

    const result = await fetchSurveySubscription();

    expect(mockGet).toHaveBeenCalledWith('/api/me/subscription', 'token', false, 10000);
    expect(result).toEqual({ active: true, autoRenew: false, productId: 'p', currentPeriodEnd: 'e', feedbackThisPeriod: false });
  });

  it('keeps an unreported renewal as null, not false', async () => {
    mockGet.mockResolvedValue({ success: true, data: { active: true, productId: 'p', currentPeriodEnd: 'e', feedbackThisPeriod: false } });
    expect((await fetchSurveySubscription())!.autoRenew).toBeNull();
  });

  it('is null signed out, on failure and on a throw', async () => {
    mockAuth.session = null;
    expect(await fetchSurveySubscription()).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();

    mockAuth.session = { access_token: 'token' };
    mockGet.mockResolvedValueOnce({ success: false });
    expect(await fetchSurveySubscription()).toBeNull();
    mockGet.mockRejectedValueOnce(new Error('offline'));
    expect(await fetchSurveySubscription()).toBeNull();
  });
});

describe('submitCancellationFeedback', () => {
  it('posts reason, source and trimmed comment with an Idempotency-Key', async () => {
    mockPost.mockResolvedValue({ success: true });

    expect(await submitCancellationFeedback({ reason: 'other', source: 'in_app', comment: '  slow scanning  ' })).toBe(true);
    expect(mockPost).toHaveBeenCalledWith(
      '/api/me/cancellation-feedback',
      { reason: 'other', source: 'in_app', comment: 'slow scanning' },
      'token',
      15000,
      { userAction: true, headers: { 'Idempotency-Key': 'cancel-00000000-0000-4000-8000-000000000000' } },
    );
  });

  it('never sends a comment with a skip', async () => {
    mockPost.mockResolvedValue({ success: true });
    await submitCancellationFeedback({ reason: 'skipped', source: 'store_settings', comment: 'x' });
    expect(mockPost.mock.calls[0][1]).toEqual({ reason: 'skipped', source: 'store_settings' });
  });

  it('is false signed out or on failure, without throwing', async () => {
    mockAuth.session = null;
    expect(await submitCancellationFeedback({ reason: 'too_expensive', source: 'in_app' })).toBe(false);
    mockAuth.session = { access_token: 'token' };
    mockPost.mockRejectedValueOnce(new Error('offline'));
    expect(await submitCancellationFeedback({ reason: 'too_expensive', source: 'in_app' })).toBe(false);
  });
});
