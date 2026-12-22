/**
 * Limit/entitlement error surfacing.
 *
 * Covers the two response shapes the backend actually sends (`error` from the
 * middlewares, `code` from the controllers), the period-correct copy, the rule
 * that decides whether a Pricing link is offered at all, and the burst window
 * that keeps a single attempt from stacking duplicate cards.
 */

const mockPlan = { id: 'premium' as string };

jest.mock('@/i18n', () => {
  const en = require('@/i18n/locales/en.json');
  const read = (key: string) =>
    key.split('.').reduce<any>((node, part) => (node == null ? undefined : node[part]), en);

  return {
    __esModule: true,
    default: {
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

jest.mock('@/store/useHoloToastStore', () => ({
  holoToast: { error: jest.fn() },
}));

jest.mock('@/navigation/navigationRef', () => ({
  navigate: jest.fn(),
}));

jest.mock('@/store/useSubscriptionStore', () => ({
  useSubscriptionStore: { getState: () => ({ planId: mockPlan.id }) },
}));

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => store.get(key) ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: jest.fn(async (key: string) => {
        store.delete(key);
      }),
    },
    __clear: () => store.clear(),
  };
});

import { holoToast } from '@/store/useHoloToastStore';
import { navigate } from '@/navigation/navigationRef';
import { parseLimitError, surfaceLimitError, resetLimitErrorThrottle } from '../limitErrorToast';

const errorToast = holoToast.error as jest.Mock;
const navigateMock = navigate as jest.Mock;
const clearStorage = (jest.requireMock('@react-native-async-storage/async-storage') as any)
  .__clear as () => void;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

// The burst window is read off Date.now(), so the clock is the only thing the
// tests have to move.
let clock = Date.parse('2026-08-20T09:00:00.000Z');
const advance = (ms: number) => {
  clock += ms;
};

/** The message + options of the single toast that was shown. */
function shownToast() {
  expect(errorToast).toHaveBeenCalledTimes(1);
  const [message, opts] = errorToast.mock.calls[0];
  return { message: message as string, opts: (opts ?? {}) as Record<string, any> };
}

beforeEach(() => {
  jest.clearAllMocks();
  clearStorage();
  resetLimitErrorThrottle();
  mockPlan.id = 'premium';
  clock = Date.parse('2026-08-20T09:00:00.000Z');
  jest.spyOn(Date, 'now').mockImplementation(() => clock);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('parseLimitError', () => {
  it('reads the code from `error` (entitlement + rate limit middlewares)', () => {
    expect(
      parseLimitError({
        success: false,
        error: 'usage_limit_reached',
        featureKey: 'scan.photo',
        limit: 80,
        used: 80,
      }),
    ).toEqual({ code: 'usage_limit_reached', featureKey: 'scan.photo' });

    expect(parseLimitError({ success: false, error: 'rate_limit_exceeded', retryAfter: 60 })).toEqual(
      { code: 'rate_limit_exceeded', featureKey: undefined },
    );
  });

  it('reads the code from `code` (controllers)', () => {
    expect(
      parseLimitError({ success: false, message: 'Premium required', code: 'PREMIUM_REQUIRED' }),
    ).toEqual({ code: 'PREMIUM_REQUIRED', featureKey: undefined });
  });

  it('accepts `feature` as the key name, as holo chat sends it', () => {
    expect(
      parseLimitError({ success: false, code: 'usage_limit_reached', feature: 'chat.premium_holo' }),
    ).toEqual({ code: 'usage_limit_reached', featureKey: 'chat.premium_holo' });
  });

  it('reads the spent period when the server names it', () => {
    expect(
      parseLimitError({
        success: false,
        error: 'usage_limit_reached',
        featureKey: 'chat.premium_holo',
        period: 'daily',
        limit: 150,
        used: 150,
      }),
    ).toEqual({ code: 'usage_limit_reached', featureKey: 'chat.premium_holo', period: 'daily' });
  });

  it('ignores a period it does not recognise, rather than trusting it into the copy', () => {
    expect(
      parseLimitError({ success: false, error: 'usage_limit_reached', period: 'weekly' }),
    ).toEqual({ code: 'usage_limit_reached', featureKey: undefined, period: undefined });
  });

  it('ignores every other failure so generic errors stay untouched', () => {
    expect(parseLimitError({ success: false, error: 'authentication_required' })).toBeNull();
    expect(parseLimitError({ success: false, message: 'Server error: 500' })).toBeNull();
    expect(parseLimitError(null)).toBeNull();
    expect(parseLimitError('rate_limit_exceeded')).toBeNull();
  });
});

describe('rate limiting', () => {
  it('asks the user to wait, with nothing to buy', () => {
    surfaceLimitError({ code: 'rate_limit_exceeded' });

    const { message, opts } = shownToast();
    expect(message).toBe('Too many requests. Try again in a minute.');
    expect(opts.onPress).toBeUndefined();
    expect(navigateMock).not.toHaveBeenCalled();
  });
});

describe('AI cost cap', () => {
  it('states the reset without an upgrade prompt, since the cap applies to premium', () => {
    surfaceLimitError({ code: 'ai_cost_cap_reached', featureKey: 'recipes.custom_manual' });

    const { message, opts } = shownToast();
    expect(message).toMatch(/^This month's AI limit is used up and renews on .+\.$/);
    expect(message).not.toMatch(/€|\d+\.\d{2}/);
    expect(opts.onPress).toBeUndefined();
  });

  it("reads the paid-call guard's own budget codes as the same cap", () => {
    expect(parseLimitError({ code: 'USER_CAP_REACHED' })?.code).toBe('ai_cost_cap_reached');
    expect(parseLimitError({ code: 'USER_EMERGENCY_CEILING' })?.code).toBe('ai_cost_cap_reached');
  });
});

describe('locked features', () => {
  it.each(['feature_locked', 'PREMIUM_REQUIRED'] as const)(
    '%s opens the premium upsell on tap',
    (code) => {
      mockPlan.id = 'free';
      surfaceLimitError({ code, featureKey: 'scan.photo' }, { userAction: true });

      const { message, opts } = shownToast();
      expect(message).toBe('This is part of Premium. Tap to see plans.');

      opts.onPress();
      expect(navigateMock).toHaveBeenCalledWith('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'scan.photo',
        requiredPlan: 'premium',
      });
    },
  );

  it.each(['feature_locked', 'PREMIUM_REQUIRED'] as const)(
    '%s stays quiet when no tap asked for it',
    (code) => {
      mockPlan.id = 'free';
      expect(surfaceLimitError({ code, featureKey: 'scan.photo' })).toBe(false);
      expect(surfaceLimitError({ code, featureKey: 'scan.photo' }, { userAction: false })).toBe(false);

      expect(errorToast).not.toHaveBeenCalled();
    },
  );

  it('still works when the server named no feature', () => {
    surfaceLimitError({ code: 'PREMIUM_REQUIRED' }, { userAction: true });

    shownToast().opts.onPress();
    expect(navigateMock).toHaveBeenCalledWith('Pricing', {
      source: 'locked_feature',
      sourceFeature: undefined,
      requiredPlan: 'premium',
    });
  });
});

describe('usage limits', () => {
  it('names the feature and the monthly reset', () => {
    surfaceLimitError({ code: 'usage_limit_reached', featureKey: 'scan.photo' });

    expect(shownToast().message).toContain(
      "You've used all photo scans for this month. Resets on the 1st.",
    );
  });

  it('offers no upgrade when no higher plan would raise the limit', () => {
    // scan.photo is premium-only, and this user is already premium.
    surfaceLimitError({ code: 'usage_limit_reached', featureKey: 'scan.photo' });

    const { message, opts } = shownToast();
    expect(opts.onPress).toBeUndefined();
    expect(message).not.toContain('Tap to see plans');
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('offers the upgrade when a higher plan raises the limit', () => {
    // standard allows 50/day here, premium 500/day.
    mockPlan.id = 'standard';
    surfaceLimitError({ code: 'usage_limit_reached', featureKey: 'shopping.add_from_recipe' });

    const { message, opts } = shownToast();
    expect(message).toContain('Tap to see plans.');

    opts.onPress();
    expect(navigateMock).toHaveBeenCalledWith('Pricing', {
      source: 'locked_feature',
      sourceFeature: 'shopping.add_from_recipe',
      requiredPlan: 'premium',
    });
  });

  it('promises tomorrow for a daily counter, not the 1st', () => {
    mockPlan.id = 'standard';
    surfaceLimitError({ code: 'usage_limit_reached', featureKey: 'shopping.add_from_recipe' });

    const { message } = shownToast();
    expect(message).toContain("Today's recipe-to-list additions are used up and renew at");
    expect(message).not.toContain('1st');
  });

  it('promises no reset for a lifetime cap', () => {
    // inventory.manual_add is a `total` cap — it never resets, so the copy must
    // not claim it does.
    mockPlan.id = 'free';
    surfaceLimitError({ code: 'usage_limit_reached', featureKey: 'inventory.manual_add' });

    const { message } = shownToast();
    expect(message).toContain("You've reached the limit for this feature.");
    expect(message).not.toMatch(/Resets/);
  });

  // chat.premium_holo carries both caps for premium (150/day inside 2000/month),
  // so which one refused the call is only knowable from the response.
  it('promises tomorrow when the server says the daily burst was the cap that went', () => {
    surfaceLimitError({
      code: 'usage_limit_reached',
      featureKey: 'chat.premium_holo',
      period: 'daily',
    });

    const { message } = shownToast();
    expect(message).toMatch(/renews? at /);
    expect(message).not.toContain('1st');
  });

  it('promises the 1st when the server says the monthly allowance went', () => {
    surfaceLimitError({
      code: 'usage_limit_reached',
      featureKey: 'chat.premium_holo',
      period: 'monthly',
    });

    expect(shownToast().message).toContain('Resets on the 1st');
  });

  it('assumes the allowance, not the burst guard, when the server says nothing', () => {
    surfaceLimitError({ code: 'usage_limit_reached', featureKey: 'chat.premium_holo' });

    expect(shownToast().message).toContain('Resets on the 1st');
  });

  it('lets the server override what the mirrored matrix would have guessed', () => {
    // The matrix would read this as the monthly allowance; the server saw the
    // daily one go, and the server is the one enforcing it.
    surfaceLimitError({
      code: 'usage_limit_reached',
      featureKey: 'recipes.ai_generate_from_products',
      period: 'daily',
    });

    expect(shownToast().message).toMatch(/renews? at /);
  });

  it('announces the monthly allowance even after the daily burst was announced', () => {
    surfaceLimitError({
      code: 'usage_limit_reached',
      featureKey: 'chat.premium_holo',
      period: 'daily',
    });
    surfaceLimitError({
      code: 'usage_limit_reached',
      featureKey: 'chat.premium_holo',
      period: 'monthly',
    });

    expect(errorToast).toHaveBeenCalledTimes(2);
    expect(errorToast.mock.calls[1][0]).toContain('Resets on the 1st');
  });

  it('falls back to copy that names no feature for an unknown key', () => {
    surfaceLimitError({ code: 'usage_limit_reached', featureKey: 'something.new' });

    const { message } = shownToast();
    expect(message).toContain("You've reached this month's limit. Resets on the 1st.");
    expect(message).not.toContain('undefined');
  });
});

describe('burst suppression', () => {
  it('shows one toast when parallel requests are refused together', () => {
    const error = { code: 'rate_limit_exceeded' } as const;

    expect(surfaceLimitError(error)).toBe(true);
    expect(surfaceLimitError(error)).toBe(false);
    expect(surfaceLimitError(error)).toBe(false);

    expect(errorToast).toHaveBeenCalledTimes(1);
  });

  it('keeps distinct refusals separate', () => {
    surfaceLimitError({ code: 'rate_limit_exceeded' });
    surfaceLimitError({ code: 'usage_limit_reached', featureKey: 'scan.photo' });

    expect(errorToast).toHaveBeenCalledTimes(2);
  });
});

describe('every refusal is announced', () => {
  const spent = { code: 'usage_limit_reached', featureKey: 'scan.photo' } as const;

  it('announces a spent limit again on every later attempt', () => {
    expect(surfaceLimitError(spent)).toBe(true);

    advance(5 * MINUTE);
    expect(surfaceLimitError(spent)).toBe(true);

    advance(3 * HOUR);
    expect(surfaceLimitError(spent)).toBe(true);

    expect(errorToast).toHaveBeenCalledTimes(3);
  });

  it('announces a background call the same way as a tap', () => {
    expect(surfaceLimitError(spent, { userAction: true })).toBe(true);

    advance(5 * MINUTE);
    expect(surfaceLimitError(spent)).toBe(true);

    expect(errorToast).toHaveBeenCalledTimes(2);
  });

  it('keeps announcing the premium upsell on every tap, with its paywall link intact', () => {
    mockPlan.id = 'free';
    const locked = { code: 'feature_locked', featureKey: 'scan.photo' } as const;

    expect(surfaceLimitError(locked, { userAction: true })).toBe(true);
    advance(5 * MINUTE);
    expect(surfaceLimitError(locked, { userAction: true })).toBe(true);

    expect(errorToast).toHaveBeenCalledTimes(2);
    const [, opts] = errorToast.mock.calls[1];
    opts.onPress();
    expect(navigateMock).toHaveBeenCalledWith('Pricing', {
      source: 'locked_feature',
      sourceFeature: 'scan.photo',
      requiredPlan: 'premium',
    });
  });

  it('announces the rate limiter, which clears within the minute', () => {
    expect(surfaceLimitError({ code: 'rate_limit_exceeded' })).toBe(true);

    advance(5 * MINUTE);
    expect(surfaceLimitError({ code: 'rate_limit_exceeded' })).toBe(true);

    expect(errorToast).toHaveBeenCalledTimes(2);
  });
});

describe('user-initiated requests', () => {
  const spent = { code: 'usage_limit_reached', featureKey: 'scan.photo' } as const;

  it('answers a tap that follows a background refusal of the same limit', () => {
    surfaceLimitError(spent);
    advance(5 * MINUTE);

    expect(surfaceLimitError(spent, { userAction: true })).toBe(true);
    expect(errorToast).toHaveBeenCalledTimes(2);
  });

  it('answers every tap, however many times the user tries', () => {
    for (let i = 0; i < 3; i++) {
      expect(surfaceLimitError(spent, { userAction: true })).toBe(true);
      advance(5 * MINUTE);
    }

    expect(errorToast).toHaveBeenCalledTimes(3);
  });

  it('answers a tap on a locked feature, so the paywall is always reachable', () => {
    mockPlan.id = 'free';
    const locked = { code: 'PREMIUM_REQUIRED', featureKey: 'scan.photo' } as const;

    expect(surfaceLimitError(locked)).toBe(false);

    expect(surfaceLimitError(locked, { userAction: true })).toBe(true);
    expect(errorToast).toHaveBeenCalledTimes(1);
  });

  it('still collapses one tap that fires several parallel requests', () => {
    expect(surfaceLimitError(spent, { userAction: true })).toBe(true);
    expect(surfaceLimitError(spent, { userAction: true })).toBe(false);

    expect(errorToast).toHaveBeenCalledTimes(1);
  });

});
