jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1234' }));
jest.mock('expo-image-manipulator', () => ({ manipulateAsync: jest.fn(async () => ({ uri: 'file://compressed.jpg' })), SaveFormat: { JPEG: 'jpeg' } }));
jest.mock('expo-file-system/legacy', () => ({ readAsStringAsync: jest.fn(async () => '') }));
jest.mock('@/services/supabase', () => ({ supabase: { storage: { from: () => ({ uploadToSignedUrl: jest.fn(async () => ({ error: null })) }) } } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 'tok' } }) } }));
jest.mock('@/store/useLanguageStore', () => ({ useLanguageStore: { getState: () => ({ language: 'ua' }) } }));
const mockPost = jest.fn();
jest.mock('@/services/api', () => ({ apiClient: { post: (...a: unknown[]) => mockPost(...a), get: jest.fn() } }));

import { analyzePhoto, confirmPhotoMeal, previewTotals, type PreviewItem } from '../photoApi';

const item = (idx: number, grams: number, kcal: number, confidence: PreviewItem['confidence'], db_source: PreviewItem['db_source'] = 'fatsecret'): PreviewItem => ({
  idx,
  name: `i${idx}`,
  name_en: `i${idx}`,
  grams,
  confidence,
  db_source,
  db_ref: db_source === 'unmatched' ? null : 'ref',
  food_name: null,
  inventory_item_id: null,
  kcal,
  protein_g: 0,
  carbs_g: 0,
  fat_g: 0,
  presets: [Math.round(grams * 0.75), grams, Math.round(grams * 1.25)],
});

beforeEach(() => mockPost.mockReset());

describe('photoApi', () => {
  it('previewTotals scales kcal with the chosen grams and shows a range only with a low-confidence item', () => {
    const items = [item(0, 100, 155, 'high'), item(1, 60, 159, 'med')];
    expect(previewTotals(items, {})).toEqual({ kcal: 314, low: null, high: null });
    expect(previewTotals(items, { 0: 50 })).toEqual({ kcal: 237, low: null, high: null });
    const withLow = [item(0, 100, 155, 'high'), item(1, 60, 159, 'low')];
    expect(previewTotals(withLow, {})).toEqual({ kcal: 314, low: 266, high: 362 });
  });

  it('ignores unmatched rows in the total', () => {
    expect(previewTotals([item(0, 200, 0, 'low', 'unmatched'), item(1, 100, 100, 'high')], {})).toEqual({ kcal: 100, low: null, high: null });
  });

  it('analyze sends the app language so item names come back in it', async () => {
    mockPost.mockResolvedValueOnce({ success: true, data: { preview_id: 'p', items: [] } });
    await analyzePhoto('u/p.jpg');
    expect(mockPost.mock.calls[0][0]).toBe('/api/meals/photo/analyze');
    expect(mockPost.mock.calls[0][1]).toEqual({ path: 'u/p.jpg', language: 'ua' });
  });

  it('analyze asks for family fridge items only when the app shows them', async () => {
    mockPost.mockResolvedValueOnce({ success: true, data: { preview_id: 'p', items: [] } });
    await analyzePhoto('u/p.jpg', { includeFamily: true });
    expect(mockPost.mock.calls[0][1]).toEqual({ path: 'u/p.jpg', language: 'ua', include_family: true });
  });

  it('maps server codes to reasons', async () => {
    for (const [code, reason] of [
      ['NOT_FOOD', 'not_food'],
      ['AI_LIMIT_REACHED', 'limit'],
      ['AI_CONSENT_REQUIRED', 'consent'],
      ['PROVIDER_UNAVAILABLE', 'provider'],
      ['feature_locked', 'locked'],
    ] as const) {
      mockPost.mockResolvedValueOnce({ success: false, code });
      const res = await analyzePhoto('u/p.jpg');
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toBe(reason);
    }
  });

  it('confirm sends the Idempotency-Key and maps PREVIEW_EXPIRED', async () => {
    mockPost.mockResolvedValueOnce({ success: false, code: 'PREVIEW_EXPIRED' });
    const res = await confirmPhotoMeal({ preview_id: 'p', slot: 'lunch', items: [{ idx: 0, grams: 100 }] }, 'key-1');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('expired');
    expect(mockPost.mock.calls[0][0]).toBe('/api/meals/photo/confirm');
    expect(mockPost.mock.calls[0][4].headers['Idempotency-Key']).toBe('key-1');
  });
});
