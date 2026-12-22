/**
 * Tests for priceResolverService — verifies the 6-level priority chain,
 * unit normalization, and currency conversion.
 */

// Mock supabase before importing the service
jest.mock('../../src/config/supabase', () => ({
  supabase: {
    from: jest.fn(),
  },
}));

import { supabase } from '../../src/config/supabase';
import { estimateShoppingList } from '../../src/services/priceResolverService';

const mockFrom = supabase.from as jest.Mock;

function mockQuery(data: any[] | null, error: any = null) {
  return {
    select: jest.fn().mockReturnValue({
      eq: jest.fn().mockReturnValue({
        in: jest.fn().mockResolvedValue({ data, error }),
        not: jest.fn().mockReturnValue({
          limit: jest.fn().mockResolvedValue({ data, error }),
        }),
        ilike: jest.fn().mockReturnValue({
          order: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue({ data, error }),
          }),
        }),
        maybeSingle: jest.fn().mockResolvedValue({ data: data?.[0] ?? null, error }),
      }),
      not: jest.fn().mockReturnValue({
        ilike: jest.fn().mockReturnValue({
          order: jest.fn().mockReturnValue({
            limit: jest.fn().mockResolvedValue({ data, error }),
          }),
        }),
      }),
      in: jest.fn().mockResolvedValue({ data, error }),
      ilike: jest.fn().mockReturnValue({
        order: jest.fn().mockReturnValue({
          limit: jest.fn().mockResolvedValue({ data, error }),
        }),
      }),
    }),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockFrom.mockImplementation((table: string) => {
    if (table === 'product_prices') {
      return mockQuery([
        { product_key: 'tomatoes', price_minor: 250, currency_code: 'USD', unit_type: 'kg' },
        { product_key: 'milk', price_minor: 150, currency_code: 'USD', unit_type: 'liter' },
        { product_key: 'bread', price_minor: 250, currency_code: 'USD', unit_type: 'piece' },
      ]);
    }
    if (table === 'fx_rates') {
      return mockQuery([
        { currency: 'USD', rate: 1 },
        { currency: 'EUR', rate: 0.92 },
        { currency: 'UAH', rate: 41.5 },
      ]);
    }
    if (table === 'country_takeout_cost') {
      return mockQuery([{ avg_cost_per_kg_food_base: 5.5 }]);
    }
    // user_product_overrides, price_book, product_catalog — return empty
    return mockQuery([]);
  });
});

describe('estimateShoppingList', () => {
  it('returns correct total for items with country_avg prices', async () => {
    const result = await estimateShoppingList(
      [
        { name: 'Tomatoes', quantity: 2, unit: 'kg' },
        { name: 'Milk', quantity: 1, unit: 'L' },
      ],
      'US',
      'USD',
    );

    expect(result.currency).toBe('USD');
    expect(result.itemCount).toBe(2);
    expect(result.missingPriceCount).toBe(0);
    expect(result.lines).toHaveLength(2);

    // Tomatoes: 250 minor * 2 kg = 500, * 2.0 safety margin = 1000
    expect(result.lines[0].source).toBe('country_avg');
    expect(result.lines[0].lineTotalMinor).toBe(1000);

    // Milk: 150 minor * 1 L = 150, * 2.0 safety margin = 300
    expect(result.lines[1].source).toBe('country_avg');
    expect(result.lines[1].lineTotalMinor).toBe(300);

    expect(result.totalMinor).toBe(1300);
  });

  it('falls back to category_fallback for unknown products', async () => {
    mockFrom.mockImplementation((table: string) => {
      if (table === 'product_prices') return mockQuery([]);
      if (table === 'fx_rates') return mockQuery([{ currency: 'USD', rate: 1 }]);
      if (table === 'country_takeout_cost') return mockQuery([{ avg_cost_per_kg_food_base: 5.5 }]);
      return mockQuery([]);
    });

    const result = await estimateShoppingList(
      [{ name: 'Unicorn Dust', quantity: 3, unit: 'pcs' }],
      'US',
      'USD',
    );

    expect(result.lines[0].source).toBe('category_fallback');
    expect(result.lines[0].hasPriceData).toBe(false);
    expect(result.missingPriceCount).toBe(1);
    // 3 pcs → 3 * 0.2 = 0.6 kg, $5.50/kg → 550 * 0.6 = 330 minor, * 2.0 = 660
    expect(result.lines[0].lineTotalMinor).toBe(660);
  });

  it('handles unit normalization for localized units', async () => {
    const result = await estimateShoppingList(
      [{ name: 'Tomatoes', quantity: 500, unit: 'г' }], // Ukrainian grams
      'US',
      'USD',
    );

    // 500g = 0.5kg, price 250 minor/kg → 125 minor, * 2.0 = 250
    expect(result.lines[0].lineTotalMinor).toBe(250);
    expect(result.lines[0].source).toBe('country_avg');
  });

  it('handles piece-based products', async () => {
    const result = await estimateShoppingList(
      [{ name: 'Bread', quantity: 2, unit: 'pcs' }],
      'US',
      'USD',
    );

    // 250 minor/piece * 2 = 500, * 2.0 safety margin = 1000
    expect(result.lines[0].lineTotalMinor).toBe(1000);
  });

  it('uses realistic essentials pricing for shampoo instead of food/global fallback', async () => {
    const result = await estimateShoppingList(
      [{ name: 'Shampoo', quantity: 250, unit: 'ml' }],
      'US',
      'USD',
    );

    // Shampoo: $16/L → 250 ml = 0.25 L → 1600 * 0.25 = 400 minor (US mult 1.0),
    // * 2.0 safety margin = 800 ($8.00)
    expect(result.lines[0].source).toBe('essentials');
    expect(result.lines[0].hasPriceData).toBe(true);
    expect(result.lines[0].lineTotalMinor).toBe(800);
    expect(result.missingPriceCount).toBe(0);
  });

  it('matches multi-word essentials before generic ones (dish soap ≠ bar soap)', async () => {
    const result = await estimateShoppingList(
      [{ name: 'Dish Soap', quantity: 500, unit: 'ml' }],
      'US',
      'USD',
    );

    // Dish soap: $8/L → 500 ml = 0.5 L → 800 * 0.5 = 400 minor, * 2.0 = 800
    expect(result.lines[0].source).toBe('essentials');
    expect(result.lines[0].lineTotalMinor).toBe(800);
  });

  it('prices piece-based essentials realistically (toilet paper)', async () => {
    const result = await estimateShoppingList(
      [{ name: 'Toilet Paper', quantity: 1, unit: 'pcs' }],
      'US',
      'USD',
    );

    // Toilet paper: $9/piece → 900 minor, * 2.0 safety margin = 1800
    expect(result.lines[0].source).toBe('essentials');
    expect(result.lines[0].lineTotalMinor).toBe(1800);
  });

  it('makes essentials country-specific and converts to the target currency', async () => {
    const result = await estimateShoppingList(
      [{ name: 'Shampoo', quantity: 250, unit: 'ml' }],
      'DE',
      'EUR',
    );

    // 1600 * 0.25 = 400 USD-minor, * DE country mult 1.0 = 400,
    // → EUR: 4.00 * 0.92 = 3.68 → 368 minor, * 2.0 safety margin = 736
    expect(result.lines[0].source).toBe('essentials');
    expect(result.lines[0].currency).toBe('EUR');
    expect(result.lines[0].lineTotalMinor).toBe(736);
  });

  it('makes essentials country-specific (cheaper country → lower estimate)', async () => {
    // Same product/currency, different country → the country price multiplier
    // yields a lower (but still positive) estimate for the cheaper country.
    const us = await estimateShoppingList(
      [{ name: 'Shampoo', quantity: 250, unit: 'ml' }],
      'US',
      'USD',
    );
    const ua = await estimateShoppingList(
      [{ name: 'Shampoo', quantity: 250, unit: 'ml' }],
      'UA',
      'USD',
    );

    // UA: 1600 * 0.25 = 400, * 0.85 country mult = 340, * 2.0 margin = 680
    expect(ua.lines[0].lineTotalMinor).toBe(680);
    expect(us.lines[0].lineTotalMinor).toBe(800);
    expect(ua.lines[0].lineTotalMinor).toBeLessThan(us.lines[0].lineTotalMinor);
  });
});
