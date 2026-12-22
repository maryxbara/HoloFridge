/**
 * A successful response with no body at all.
 *
 * Deleting an account (DELETE /api/users/me) answers 204, and the client used to
 * try to parse the empty body, fail, and raise "Server returned non-JSON
 * response:" with nothing after the colon. The account had in fact been deleted,
 * so the user was told the one destructive action they cannot retry had failed,
 * and was left signed in to an account that no longer existed.
 *
 * Apple checks account deletion under guideline 5.1.1(v), so this is also a
 * rejection risk and not only a bad message.
 */

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { hostUri: 'localhost:8081' } },
}));

jest.mock('@/utils/requestDeduplication', () => ({
  dedupeRequest: (_key: string, run: () => Promise<any>) => run(),
  getDedupeKey: (endpoint: string) => endpoint,
}));

import { apiClient } from '../api';

/** A response carrying no body, the way a 204 arrives: no content-type either. */
function respondEmpty(status: number, body = '') {
  (global.fetch as jest.Mock).mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    statusText: `status ${status}`,
    headers: { get: () => null },
    text: async () => body,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn();
  apiClient.clearCache();
});

describe('a 204 with no body', () => {
  it('is a success, because the status is the whole answer', async () => {
    respondEmpty(204);

    const res = await apiClient.delete('/api/users/me', 'token');

    expect(res.success).toBe(true);
  });

  it('carries no error message for the caller to show', async () => {
    respondEmpty(204);

    const res = await apiClient.delete('/api/users/me', 'token');

    expect(res.message).toBeUndefined();
  });

  it('is still a success when the body is only whitespace', async () => {
    respondEmpty(200, '\n  ');

    expect((await apiClient.delete('/api/users/me', 'token')).success).toBe(true);
  });
});

describe('a body-less failure', () => {
  it('is a failure, and says so with the status rather than throwing', async () => {
    respondEmpty(500);

    const res = await apiClient.delete('/api/users/me', 'token');

    expect(res.success).toBe(false);
    expect(res.message).toContain('500');
  });
});

describe('a body that is genuinely not JSON', () => {
  it('is still reported, so a proxy error page is not read as success', async () => {
    respondEmpty(200, '<!DOCTYPE html><html>gateway</html>');

    const res = await apiClient.delete('/api/users/me', 'token');

    expect(res.success).toBe(false);
    expect(res.message).toContain('non-JSON');
  });
});
