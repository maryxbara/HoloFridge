/**
 * nutrition/off.ts: field mapping from the v2 fixture, the User-Agent header,
 * the global 12/min and per-user buckets, backoff on 429/503, and the
 * off_products cache (a cache hit makes no network call).
 */

import { readFileSync } from 'fs';
import path from 'path';

import { getProductByBarcode, mapOffProduct, type OffDeps } from '../../src/nutrition/off';
import { memoryKV } from '../../src/nutrition/kv';
import type { OffConfig } from '../../src/nutrition/config';
import { FakeSupabase } from './fakeSupabase';

const FIXTURE = JSON.parse(readFileSync(path.join(__dirname, 'fixtures', 'off-product-v2.json'), 'utf8'));
const BARCODE = '4820001234565';

const config: OffConfig = {
  baseUrl: 'https://off.example/api/v2',
  userAgent: 'HoloFridge/test (contact@example.org)',
  globalPerMinute: 12,
  perUserPer10Min: 60,
  cacheDays: 30,
  timeoutMs: 1000,
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function deps(fetchImpl: jest.Mock, overrides: Partial<OffDeps> = {}) {
  const db = new FakeSupabase();
  const waits: number[] = [];
  const d: OffDeps & { db: FakeSupabase; waits: number[] } = {
    fetch: fetchImpl as unknown as typeof fetch,
    kv: memoryKV(),
    supabase: db,
    config,
    sleep: async (ms) => {
      waits.push(ms);
    },
    now: () => new Date('2026-10-06T12:00:00Z'),
    ...overrides,
    db,
    waits,
  };
  return d;
}

describe('mapOffProduct', () => {
  it('reads energy-kcal_100g, proteins_100g, carbohydrates_100g, fat_100g and the serving', () => {
    expect(mapOffProduct(FIXTURE.product, BARCODE)).toEqual({
      db_source: 'off',
      db_ref: BARCODE,
      name: 'Kefir 2.5%',
      brand: 'Yagotynske',
      kcal_100g: 53,
      protein_100g: 2.9,
      carbs_100g: 4,
      fat_100g: 2.5,
      serving_g: 250,
      serving_label: '250 ml',
      barcode: BARCODE,
    });
  });

  it('derives kcal from kJ only when kcal is absent, and leaves nulls otherwise', () => {
    expect(mapOffProduct({ product_name: 'X', nutriments: { 'energy-kj_100g': 418.4 } }, '1')?.kcal_100g).toBe(100);
    expect(mapOffProduct({ product_name: 'X', nutriments: { energy_100g: 836.8 } }, '1')?.kcal_100g).toBe(200);
    expect(mapOffProduct({ product_name: 'X', nutriments: {} }, '1')).toMatchObject({ kcal_100g: null, protein_100g: null, serving_g: null, brand: null });
  });

  it('ignores servings in units it cannot convert and rejects nameless products', () => {
    expect(mapOffProduct({ product_name: 'X', nutriments: {}, serving_quantity: 2, serving_quantity_unit: 'pcs' }, '1')?.serving_g).toBeNull();
    expect(mapOffProduct({ product_name: '  ', nutriments: {} }, '1')).toBeNull();
    expect(mapOffProduct(null, '1')).toBeNull();
  });
});

describe('getProductByBarcode', () => {
  it('fetches with the User-Agent, maps, and writes off_products', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(json(FIXTURE));
    const d = deps(fetchMock);
    const result = await getProductByBarcode(BARCODE, 'user-1', d);

    expect(result).toMatchObject({ status: 'found', via: 'network', food: { name: 'Kefir 2.5%', kcal_100g: 53 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${config.baseUrl}/product/${BARCODE}?fields=code,product_name,brands,nutriments,serving_quantity,serving_quantity_unit,serving_size`);
    expect(init.headers['User-Agent']).toBe(config.userAgent);
    expect(d.db.rows('off_products')).toHaveLength(1);
    expect(d.db.rows('off_products')[0]).toMatchObject({ barcode: BARCODE, product_name: 'Kefir 2.5%' });
  });

  it('a fresh off_products row answers without a network call', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(json(FIXTURE));
    const d = deps(fetchMock);
    await getProductByBarcode(BARCODE, 'user-1', d);
    const second = await getProductByBarcode(BARCODE, 'user-1', d);
    expect(second).toMatchObject({ status: 'found', via: 'cache', food: { kcal_100g: 53, serving_g: 250 } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a stale off_products row is refetched', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(json(FIXTURE));
    const d = deps(fetchMock);
    d.db.seed('off_products', [{ barcode: BARCODE, product_name: 'Old', brands: null, nutriments: { 'energy-kcal_100g': 1 }, fetched_at: '2026-08-01T00:00:00Z' }]);
    const result = await getProductByBarcode(BARCODE, 'user-1', d);
    expect(result).toMatchObject({ status: 'found', via: 'network' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('404 and status 0 are not_found', async () => {
    const d = deps(jest.fn().mockResolvedValueOnce(new Response('', { status: 404 })).mockResolvedValueOnce(json({ status: 0, status_verbose: 'product not found' })));
    expect(await getProductByBarcode('1', null, d)).toEqual({ status: 'not_found' });
    expect(await getProductByBarcode('2', null, d)).toEqual({ status: 'not_found' });
  });

  it('backs off 2 s then 8 s on 429/503 and gives up as upstream rate_limited', async () => {
    const fetchMock = jest.fn().mockResolvedValue(new Response('', { status: 429 }));
    const d = deps(fetchMock);
    expect(await getProductByBarcode(BARCODE, 'user-1', d)).toEqual({ status: 'rate_limited', scope: 'upstream' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(d.waits).toEqual([2000, 8000]);
  });

  it('recovers when the retry succeeds', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(new Response('', { status: 503 })).mockResolvedValueOnce(json(FIXTURE));
    const d = deps(fetchMock);
    expect(await getProductByBarcode(BARCODE, 'user-1', d)).toMatchObject({ status: 'found' });
    expect(d.waits).toEqual([2000]);
  });

  it('network errors retry and then report unavailable; other statuses are unavailable at once', async () => {
    const d1 = deps(jest.fn().mockRejectedValue(new Error('ECONNRESET')));
    expect(await getProductByBarcode(BARCODE, null, d1)).toEqual({ status: 'unavailable' });
    expect(d1.waits).toEqual([2000, 8000]);
    const d2 = deps(jest.fn().mockResolvedValueOnce(new Response('', { status: 500 })));
    expect(await getProductByBarcode(BARCODE, null, d2)).toEqual({ status: 'unavailable' });
  });

  it('the global bucket stops the 13th read in a minute before any network call', async () => {
    const fetchMock = jest.fn().mockImplementation(async (url: string) => json({ ...FIXTURE, product: { ...FIXTURE.product, product_name: url.slice(-4) } }));
    const d = deps(fetchMock);
    for (let i = 0; i < 12; i++) {
      expect((await getProductByBarcode(String(1000 + i), null, d)).status).toBe('found');
    }
    expect(await getProductByBarcode('2000', null, d)).toEqual({ status: 'rate_limited', scope: 'global' });
    expect(fetchMock).toHaveBeenCalledTimes(12);
  });

  it('the per-user bucket caps OFF-triggering lookups at 60 per 10 minutes', async () => {
    // A Response body can be read once, so build a fresh one per call.
    const fetchMock = jest.fn().mockImplementation(async () => json(FIXTURE));
    const d = deps(fetchMock, { config: { ...config, globalPerMinute: 1000, perUserPer10Min: 2 } });
    await getProductByBarcode('1', 'u', d);
    await getProductByBarcode('2', 'u', d);
    expect(await getProductByBarcode('3', 'u', d)).toEqual({ status: 'rate_limited', scope: 'user' });
    // Another user is unaffected.
    expect((await getProductByBarcode('3', 'v', d)).status).toBe('found');
  });
});
