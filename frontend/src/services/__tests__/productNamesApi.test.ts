/**
 * A family member's stored names in the reader's language: names the
 * dictionary cannot place go to the server once, the answers land in the
 * persisted cache, and `translateProductName` falls back to them.
 */

jest.mock('@/i18n', () => ({
  __esModule: true,
  default: { t: jest.fn(), language: 'lt' },
}));

jest.mock('@/utils/productDetection', () => ({
  getCanonicalProductKey: jest.fn(() => null),
  isStorageQualifierKey: () => false,
}));

jest.mock('@/services/api', () => ({ apiClient: { post: jest.fn() } }));

jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ session: { access_token: 'tok' } }) },
}));

const mockDisk: Record<string, unknown> = {};
jest.mock('@/utils/storage', () => ({
  zustandStorage: {
    getItem: jest.fn(async (key: string) => mockDisk[key] ?? null),
    setItem: jest.fn(async (key: string, value: unknown) => {
      mockDisk[key] = value;
    }),
  },
}));

import i18n from '@/i18n';
import { apiClient } from '@/services/api';
import { PRODUCT_NAME_CACHE_LIMIT, cachedProductName, useProductNameCache } from '@/utils/productNameCache';
import { translateProductName } from '@/utils/productNameTranslation';
import { __resetAskedNames, localizeStoredNames, namesToLocalize, restoreSavedProductNames } from '../productNamesApi';

const mockT = i18n.t as jest.Mock;
const mockPost = apiClient.post as jest.Mock;

describe('saved answers', () => {
  it('come back on start, well-formed entries only, and changes are saved', async () => {
    mockDisk['holo-product-name-cache'] = { names: { lt: { 'Сир кисломолочний 9%': 'Varškė 9 %' }, en: { bad: 3 } } };
    let fresh: { api: typeof import('../productNamesApi'); cache: typeof import('@/utils/productNameCache') } | null = null;
    jest.isolateModules(() => {
      fresh = { api: require('../productNamesApi'), cache: require('@/utils/productNameCache') };
    });
    const { api, cache } = fresh!;
    await api.restoreSavedProductNames();
    expect(cache.cachedProductName('Сир кисломолочний 9%', 'lt')).toBe('Varškė 9 %');
    expect(cache.cachedProductName('bad', 'en')).toBeNull();

    cache.useProductNameCache.getState().merge('lt', { 'Домашній борщ': 'Naminiai barščiai' });
    expect((mockDisk['holo-product-name-cache'] as any).names.lt['Домашній борщ']).toBe('Naminiai barščiai');
  });
});

beforeEach(async () => {
  await restoreSavedProductNames();
  jest.clearAllMocks();
  __resetAskedNames();
  useProductNameCache.getState().reset();
  (i18n as any).language = 'lt';
  mockT.mockImplementation((key: string, options?: { defaultValue?: string }) =>
    key === 'products.apples' ? 'Obuoliai' : options?.defaultValue ?? key,
  );
});

describe('localizeStoredNames', () => {
  it('asks only for names the dictionary cannot place, once per session', async () => {
    mockPost.mockResolvedValue({ success: true, data: { names: { 'Молоко Галичина 2,5%': 'Pienas „Galičina“ 2,5 %' } } });

    await localizeStoredNames(['Apples', 'Молоко Галичина 2,5%', 'Молоко Галичина 2,5%', '', null, 'x']);
    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost.mock.calls[0][0]).toBe('/api/products/localize-names');
    expect(mockPost.mock.calls[0][1]).toEqual({ names: ['Молоко Галичина 2,5%'], language: 'lt' });

    expect(translateProductName('Молоко Галичина 2,5%')).toBe('Pienas „Galičina“ 2,5 %');
    expect(useProductNameCache.getState().version).toBeGreaterThan(0);

    await localizeStoredNames(['Молоко Галичина 2,5%', 'Домашній борщ']);
    expect(mockPost).toHaveBeenCalledTimes(2);
    expect(mockPost.mock.calls[1][1].names).toEqual(['Домашній борщ']);

    await localizeStoredNames(['Домашній борщ']);
    expect(mockPost).toHaveBeenCalledTimes(2);
  });

  it('keeps a name as stored when the server cannot place it or the call fails', async () => {
    mockPost.mockRejectedValueOnce(new Error('offline'));
    await localizeStoredNames(['Домашній борщ']);
    expect(translateProductName('Домашній борщ')).toBe('Домашній борщ');
  });

  it('keeps answers per language', async () => {
    useProductNameCache.getState().merge('en', { 'Домашній борщ': 'Homemade borscht' });
    expect(translateProductName('Домашній борщ')).toBe('Домашній борщ');
    (i18n as any).language = 'en';
    expect(translateProductName('Домашній борщ')).toBe('Homemade borscht');
    expect(namesToLocalize(['Домашній борщ'], 'en')).toEqual([]);
  });
});

describe('useProductNameCache', () => {
  it('drops the oldest answers past the limit and ignores repeats', () => {
    const many = Object.fromEntries(Array.from({ length: PRODUCT_NAME_CACHE_LIMIT + 5 }, (_, i) => [`name ${i}`, `vardas ${i}`]));
    useProductNameCache.getState().merge('lt', many);
    expect(Object.keys(useProductNameCache.getState().names.lt)).toHaveLength(PRODUCT_NAME_CACHE_LIMIT);
    expect(cachedProductName('name 0', 'lt')).toBeNull();
    expect(cachedProductName(`name ${PRODUCT_NAME_CACHE_LIMIT + 4}`, 'lt')).toBe(`vardas ${PRODUCT_NAME_CACHE_LIMIT + 4}`);

    const version = useProductNameCache.getState().version;
    useProductNameCache.getState().merge('lt', { 'name 10': 'vardas 10' });
    expect(useProductNameCache.getState().version).toBe(version);
  });
});
