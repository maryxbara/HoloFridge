/**
 * A product photo's price is read off the shelf tag in local money. It used to
 * be shown, and saved to the fridge, with a hard-coded "$" in front.
 */

const mockPost = jest.fn();
const mockSettings: { units: string; currency?: { code: string } } = { units: 'metric' };

jest.mock('@/services/api', () => ({ apiClient: { post: (...args: unknown[]) => mockPost(...args) } }));
jest.mock('@/services/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'signed-in' } } }) } },
}));
jest.mock('@/store/useLanguageStore', () => ({ useLanguageStore: { getState: () => ({ language: 'pl' }) } }));
jest.mock('@/store/useUserStore', () => ({ useUserStore: { getState: () => ({ settings: mockSettings }) } }));

import { productDetectionService } from '@/services/productDetectionService';

const IMAGE = 'data:image/jpeg;base64,AAAA';

const photoWithPrice = (price: number | null) =>
  mockPost.mockResolvedValue({
    success: true,
    data: { status: 'ok', drafts: [{ name: 'Masło', quantity: 1, unit: 'pcs', price_per_unit: price }] },
  });

beforeEach(() => {
  mockPost.mockReset();
  delete mockSettings.currency;
});

describe('product photo price', () => {
  it.each([
    ['PLN', '7.49 zł'],
    ['EUR', '7.49€'],
    ['UAH', '7.49₴'],
    ['GBP', '£7.49'],
  ])('is shown in the user currency (%s)', async (code, expected) => {
    mockSettings.currency = { code };
    photoWithPrice(7.49);

    const result = await productDetectionService.scanItems(IMAGE, 'product');

    expect(result.items[0].estimated_price).toBe(expected);
  });

  it('falls back to euro, like the item screen, when no currency is set', async () => {
    photoWithPrice(7.49);
    const result = await productDetectionService.scanItems(IMAGE, 'product');
    expect(result.items[0].estimated_price).toBe('7.49€');
  });

  it('stays empty when the photo shows no price', async () => {
    mockSettings.currency = { code: 'PLN' };
    photoWithPrice(null);
    const result = await productDetectionService.scanItems(IMAGE, 'product');
    expect(result.items[0].estimated_price).toBe('');
  });
});
