/**
 * The privacy screen's AI answer (services/pendingAiConsent.ts): a yes given
 * before sign-in is written to the account once, after the first sign-in; a
 * failed write is retried; the account's later answer is never overwritten;
 * "Continue without AI" writes nothing.
 */

const mockMem = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  getStorage: () => ({
    getItem: async (k: string) => mockMem.get(k) ?? null,
    setItem: async (k: string, v: string) => { mockMem.set(k, v); },
    removeItem: async (k: string) => { mockMem.delete(k); },
  }),
}));
const mockAuth: { user: { id: string } | null; session: { access_token: string } | null } = { user: null, session: null };
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => mockAuth } }));
const mockCalls: string[] = [];
const mockFetchSettings = jest.fn(async () => { mockCalls.push('fetchSettings'); });
const mockSettings: { aiConsentAccepted: boolean | null } = { aiConsentAccepted: null };
const mockUpdateSettings = jest.fn((next: Partial<typeof mockSettings>) => { Object.assign(mockSettings, next); });
jest.mock('@/store/useUserStore', () => ({
  useUserStore: {
    getState: () => ({ settings: mockSettings, fetchSettings: mockFetchSettings, updateSettings: mockUpdateSettings }),
  },
}));
const mockFetchConsent = jest.fn();
const mockPostAiConsent = jest.fn();
jest.mock('@/services/consentApi', () => ({
  AI_CONSENT_VERSION: '2026-10',
  fetchConsent: (...args: unknown[]) => mockFetchConsent(...args),
  postAiConsent: (...args: unknown[]) => { mockCalls.push('postAiConsent'); return mockPostAiConsent(...args); },
}));
const mockPut = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { put: (...args: unknown[]) => mockPut(...args) } }));
jest.mock('@/navigation/navigationRef', () => ({ navigate: jest.fn(), navigationRef: { isReady: () => false } }));

import { STORAGE_KEYS } from '@/config/constants';
import {
  applyPendingAiConsent,
  readPendingAiConsent,
  rememberAiConsentAnswer as rememberNow,
  resetPendingAiConsentSession,
} from '../pendingAiConsent';

/** The answer, and the signed-out attempt it starts, settled. */
const rememberAiConsentAnswer = async (accepted: boolean) => {
  await rememberNow(accepted);
  await new Promise((r) => setTimeout(r, 0));
};

const server = (accepted: boolean | null, at: string | null = null, version: string | null = null) => ({
  ok: true,
  data: { ai: { accepted, at, version }, health: {} },
});
const signIn = () => {
  mockAuth.user = { id: 'u1' };
  mockAuth.session = { access_token: 'tok' };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockMem.clear();
  mockCalls.length = 0;
  mockAuth.user = null;
  mockAuth.session = null;
  resetPendingAiConsentSession();
  mockSettings.aiConsentAccepted = null;
  mockFetchConsent.mockResolvedValue(server(null));
  mockPostAiConsent.mockResolvedValue({ ok: true, data: {} });
  mockPut.mockResolvedValue({ success: true });
});

describe('a yes on the privacy screen', () => {
  it('is kept on the device with its time and version until there is an account', async () => {
    await rememberAiConsentAnswer(true);

    expect(await readPendingAiConsent()).toEqual({ accepted: true, at: expect.any(String), version: '2026-10' });
    expect(mockPostAiConsent).not.toHaveBeenCalled();
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('is written once after the first sign-in, however many callers ask', async () => {
    await rememberAiConsentAnswer(true);
    signIn();

    const results = await Promise.all([applyPendingAiConsent(), applyPendingAiConsent()]);
    const later = await applyPendingAiConsent();

    expect(results).toEqual([true, true]);
    expect(later).toBe(true);
    expect(mockPostAiConsent).toHaveBeenCalledTimes(1);
    expect(mockPostAiConsent).toHaveBeenCalledWith(true);
    expect(mockMem.has(STORAGE_KEYS.PENDING_AI_CONSENT)).toBe(false);
  });

  it('waits for the account settings read before writing, so the read cannot undo it', async () => {
    await rememberAiConsentAnswer(true);
    signIn();

    await applyPendingAiConsent();

    expect(mockCalls).toEqual(['fetchSettings', 'postAiConsent']);
    expect(mockSettings.aiConsentAccepted).toBe(true);
  });

  it('stays on the device when the write fails, and is written on the next attempt', async () => {
    await rememberAiConsentAnswer(true);
    signIn();
    mockPostAiConsent.mockResolvedValueOnce({ ok: false, reason: 'network' });
    mockPut.mockResolvedValueOnce({ success: false });

    expect(await applyPendingAiConsent()).toBe(false);
    expect(mockMem.has(STORAGE_KEYS.PENDING_AI_CONSENT)).toBe(true);

    expect(await applyPendingAiConsent()).toBe(true);
    expect(mockMem.has(STORAGE_KEYS.PENDING_AI_CONSENT)).toBe(false);
  });

  it('stays on the device when the account cannot be read', async () => {
    await rememberAiConsentAnswer(true);
    signIn();
    mockFetchConsent.mockResolvedValueOnce({ ok: false, reason: 'network' });

    expect(await applyPendingAiConsent()).toBe(false);
    expect(mockPostAiConsent).not.toHaveBeenCalled();
    expect(mockMem.has(STORAGE_KEYS.PENDING_AI_CONSENT)).toBe(true);
  });

  it('does not overwrite an answer the account gave after it', async () => {
    await rememberAiConsentAnswer(true);
    signIn();
    const later = new Date(Date.now() + 60_000).toISOString();
    mockFetchConsent.mockResolvedValueOnce(server(false, later, '2026-10'));

    expect(await applyPendingAiConsent()).toBe(false);
    expect(mockPostAiConsent).not.toHaveBeenCalled();
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockMem.has(STORAGE_KEYS.PENDING_AI_CONSENT)).toBe(false);
  });

  it('replaces an older no on the account', async () => {
    await rememberAiConsentAnswer(true);
    signIn();
    mockFetchConsent.mockResolvedValueOnce(server(false, '2026-01-01T00:00:00.000Z', '2026-10'));

    expect(await applyPendingAiConsent()).toBe(true);
    expect(mockPostAiConsent).toHaveBeenCalledWith(true);
  });

  it('writes nothing when the account already said yes to this version', async () => {
    await rememberAiConsentAnswer(true);
    signIn();
    mockFetchConsent.mockResolvedValueOnce(server(true, '2026-01-01T00:00:00.000Z', '2026-10'));

    expect(await applyPendingAiConsent()).toBe(true);
    expect(mockPostAiConsent).not.toHaveBeenCalled();
    expect(mockMem.has(STORAGE_KEYS.PENDING_AI_CONSENT)).toBe(false);
  });
});

describe('withdrawing in Privacy & data (setAiConsent(false))', () => {
  it('turns AI off on the device and records the no on the account', async () => {
    signIn();
    mockSettings.aiConsentAccepted = true;
    const { setAiConsent, hasAiConsent } = require('../aiConsentGate') as typeof import('../aiConsentGate');

    expect(await setAiConsent(false)).toBe(true);

    expect(mockUpdateSettings).toHaveBeenCalledWith({ aiConsentAccepted: false });
    expect(mockPostAiConsent).toHaveBeenCalledWith(false);
    expect(await hasAiConsent()).toBe(false);
  });
});

describe('"Continue without AI"', () => {
  it('keeps nothing, clears an earlier yes and never writes consent', async () => {
    await rememberAiConsentAnswer(true);
    await rememberAiConsentAnswer(false);
    signIn();

    expect(await readPendingAiConsent()).toBeNull();
    expect(await applyPendingAiConsent()).toBe(false);
    expect(mockPostAiConsent).not.toHaveBeenCalled();
    expect(mockPut).not.toHaveBeenCalled();
  });
});
