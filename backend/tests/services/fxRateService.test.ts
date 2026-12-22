/**
 * Tests for fxRateService — exchange rate loading, conversion, and fallback.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: {
    from: jest.fn(),
  },
}));

import { supabase } from '../../src/config/supabase';
import { getRate, convertMinor, invalidateCache } from '../../src/services/fxRateService';

const mockFrom = supabase.from as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  invalidateCache();
});

function mockFxRates(rates: Array<{ currency: string; rate: number }>) {
  mockFrom.mockReturnValue({
    select: jest.fn().mockResolvedValue({ data: rates, error: null }),
  });
}

describe('getRate', () => {
  it('returns 1 for same currency', async () => {
    mockFxRates([]);
    expect(await getRate('USD', 'USD')).toBe(1);
  });

  it('returns correct cross-rate from DB', async () => {
    mockFxRates([
      { currency: 'USD', rate: 1 },
      { currency: 'EUR', rate: 0.92 },
      { currency: 'UAH', rate: 41.5 },
    ]);

    const usdToEur = await getRate('USD', 'EUR');
    expect(usdToEur).toBeCloseTo(0.92, 2);

    // EUR to UAH = 41.5 / 0.92 ≈ 45.11
    invalidateCache();
    mockFxRates([
      { currency: 'USD', rate: 1 },
      { currency: 'EUR', rate: 0.92 },
      { currency: 'UAH', rate: 41.5 },
    ]);
    const eurToUah = await getRate('EUR', 'UAH');
    expect(eurToUah).toBeCloseTo(45.11, 1);
  });

  it('uses fallback rates when DB fails', async () => {
    mockFrom.mockReturnValue({
      select: jest.fn().mockResolvedValue({ data: null, error: { message: 'DB down' } }),
    });

    const rate = await getRate('USD', 'EUR');
    expect(rate).toBeCloseTo(0.92, 2);
  });
});

describe('convertMinor', () => {
  it('converts USD cents to EUR cents', async () => {
    mockFxRates([
      { currency: 'USD', rate: 1 },
      { currency: 'EUR', rate: 0.92 },
    ]);

    const result = await convertMinor(1000, 'USD', 'EUR'); // $10.00
    expect(result).toBe(920); // €9.20
  });

  it('returns same amount for same currency', async () => {
    mockFxRates([]);
    expect(await convertMinor(500, 'USD', 'USD')).toBe(500);
  });

  it('converts USD to RUB (0 decimal currency)', async () => {
    mockFxRates([
      { currency: 'USD', rate: 1 },
      { currency: 'RUB', rate: 96 },
    ]);

    const result = await convertMinor(100, 'USD', 'RUB'); // $1.00
    expect(result).toBe(96); // 96₽
  });
});
