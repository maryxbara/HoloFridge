/**
 * "Almost used" notices: parsing the server's header, showing each notice once
 * per period, and wording it with the renewal time and never an amount.
 */

jest.mock('@/i18n', () => {
  const en = require('@/i18n/locales/en.json');
  const read = (key: string) =>
    key.split('.').reduce<any>((node, part) => (node == null ? undefined : node[part]), en);

  return {
    __esModule: true,
    default: {
      language: 'en',
      t: (key: string, opts?: any) => {
        const fallback = typeof opts === 'string' ? opts : opts?.defaultValue;
        const raw = read(key);
        let out = typeof raw === 'string' ? raw : fallback;
        if (out === undefined) return key;
        if (opts && typeof opts === 'object') {
          out = out.replace(/\{\{(\w+)\}\}/g, (_m: string, name: string) => opts[name] ?? '');
        }
        return out;
      },
    },
  };
});

const mockStorage = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((key: string) => Promise.resolve(mockStorage.get(key) ?? null)),
    setItem: jest.fn((key: string, value: string) => {
      mockStorage.set(key, value);
      return Promise.resolve();
    }),
  },
}));

jest.mock('@/store/useHoloToastStore', () => ({
  holoToast: { info: jest.fn(), error: jest.fn() },
}));

jest.mock('@/navigation/navigationRef', () => ({ navigate: jest.fn() }));
jest.mock('@/store/useSubscriptionStore', () => ({
  useSubscriptionStore: { getState: () => ({ planId: 'premium' }) },
}));

import { holoToast } from '@/store/useHoloToastStore';
import {
  NOTICE_DELAY_MS,
  parseLimitNotices,
  resetLimitNotices,
  surfaceLimitNotices,
} from '../limitNotices';
import { nextDailyRenewal, nextMonthlyRenewal } from '../limitRenewal';

const infoMock = holoToast.info as jest.Mock;
const NOW = new Date('2026-10-14T16:00:00Z');

async function surface(header: string | null, now: Date = NOW) {
  await surfaceLimitNotices(header, now);
  jest.advanceTimersByTime(NOTICE_DELAY_MS);
}

beforeEach(() => {
  jest.useFakeTimers();
  infoMock.mockClear();
  mockStorage.clear();
  resetLimitNotices();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('parseLimitNotices', () => {
  it('reads every known token and drops anything else', () => {
    expect(parseLimitNotices('budget_near, daily_near:scan.photo,daily_used:voice.add_items,junk')).toEqual([
      { kind: 'budget_near' },
      { kind: 'daily_near', featureKey: 'scan.photo' },
      { kind: 'daily_used', featureKey: 'voice.add_items' },
    ]);
    expect(parseLimitNotices(null)).toEqual([]);
  });
});

describe('renewal', () => {
  it('daily allowances renew at the next 00:00 UTC, monthly ones on the 1st', () => {
    expect(nextDailyRenewal(NOW).toISOString()).toBe('2026-10-15T00:00:00.000Z');
    expect(nextMonthlyRenewal(NOW).toISOString()).toBe('2026-11-01T00:00:00.000Z');
    expect(nextMonthlyRenewal(new Date('2026-12-31T23:59:00Z')).toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
});

describe('surfaceLimitNotices', () => {
  it('words the AI notice with the renewal date and no amount', async () => {
    await surface('budget_near');

    expect(infoMock).toHaveBeenCalledTimes(1);
    const [message, opts] = infoMock.mock.calls[0];
    expect(message).toMatch(/^This month's AI limit is almost used up and renews on .*1.*\.$/);
    expect(message).not.toMatch(/€|\d+\.\d{2}/);
    expect(opts.title).toBe('Almost at your limit');
  });

  it('names the feature and the renewal time for a daily allowance', async () => {
    await surface('daily_near:scan.photo');

    expect(infoMock.mock.calls[0][0]).toMatch(/^Today's photo scans are almost used up and renew at .+\.$/);
  });

  it('tells the user when the last one of the day was used', async () => {
    await surface('daily_used:scan.barcode');

    const [message, opts] = infoMock.mock.calls[0];
    expect(message).toMatch(/^Today's barcode scans are used up and renew at .+\.$/);
    expect(opts.title).toBe('Limit reached');
  });

  it('shows each notice once per period, even across a restart', async () => {
    await surface('budget_near');
    await surface('budget_near');
    resetLimitNotices();
    await surface('budget_near', new Date('2026-10-30T10:00:00Z'));
    expect(infoMock).toHaveBeenCalledTimes(1);

    await surface('budget_near', new Date('2026-11-20T10:00:00Z'));
    expect(infoMock).toHaveBeenCalledTimes(2);
  });

  it('a daily notice returns the next day', async () => {
    await surface('daily_near:scan.photo');
    await surface('daily_near:scan.photo');
    await surface('daily_near:scan.photo', new Date('2026-10-15T09:00:00Z'));
    expect(infoMock).toHaveBeenCalledTimes(2);
  });

  it('shows the most urgent notice first and keeps the rest for later', async () => {
    await surface('budget_near,daily_used:scan.photo');
    expect(infoMock.mock.calls[0][0]).toContain('photo scans are used up');

    await surface('budget_near,daily_used:scan.photo');
    expect(infoMock.mock.calls[1][0]).toContain("This month's AI limit");
  });

  it('waits for the action\u2019s own toast before showing', async () => {
    await surfaceLimitNotices('budget_near', NOW);
    expect(infoMock).not.toHaveBeenCalled();
    jest.advanceTimersByTime(NOTICE_DELAY_MS);
    expect(infoMock).toHaveBeenCalledTimes(1);
  });
});
