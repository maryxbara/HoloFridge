/**
 * nutrition/fatsecret.ts with an injected fetch and KV: no network, no Redis.
 * Covers the token cache and lock, error 13 refresh, error 14 Sentry signal,
 * the serving → per-100 g mapping from the documented fixtures, and the
 * transient cache (a cache hit makes no network call).
 */

import { readFileSync } from 'fs';
import path from 'path';

import {
  FatSecretError,
  findIdForBarcode,
  getAccessToken,
  getFood,
  mapFood,
  parseFoodDescription,
  searchFoods,
  tokenCacheKey,
  type FatSecretDeps,
} from '../../src/nutrition/fatsecret';
import { memoryKV } from '../../src/nutrition/kv';
import type { FatSecretConfig } from '../../src/nutrition/config';

const fixture = (name: string) => JSON.parse(readFileSync(path.join(__dirname, 'fixtures', name), 'utf8'));
const FOOD_GET = fixture('fatsecret-food-get-v4.json');
const SEARCH = fixture('fatsecret-foods-search-v3.json');

const config: FatSecretConfig = {
  clientId: 'id',
  clientSecret: 'secret',
  scopes: 'basic barcode',
  tokenUrl: 'https://oauth.example/connect/token',
  baseUrl: 'https://platform.example/rest',
  searchVersion: 'v3',
  foodGetVersion: 'v4',
  barcodeVersion: 'v1',
  region: undefined,
  persistNutrition: false,
  transientTtlSec: 900,
  timeoutMs: 1000,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function tokenResponse(token = 'tok-1', expiresIn = 86400): Response {
  return jsonResponse({ access_token: token, token_type: 'Bearer', expires_in: expiresIn, scope: 'basic barcode' });
}

function deps(fetchImpl: jest.Mock, kv = memoryKV()): FatSecretDeps & { kv: ReturnType<typeof memoryKV> } {
  return { fetch: fetchImpl as unknown as typeof fetch, kv, config, lockPollMs: 1 };
}

describe('getAccessToken', () => {
  it('posts client credentials once and serves the cache afterwards', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(tokenResponse());
    const d = deps(fetchMock);

    expect(await getAccessToken(d)).toBe('tok-1');
    expect(await getAccessToken(d)).toBe('tok-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(config.tokenUrl);
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from('id:secret').toString('base64')}`);
    expect(String(init.body)).toBe('grant_type=client_credentials&scope=basic+barcode');
    // TTL is expires_in − 600, and the lock is released.
    expect(await d.kv.pttl(tokenCacheKey(config.scopes))).toBeGreaterThan((86400 - 600 - 5) * 1000);
    expect(await d.kv.get('fs:token:lock')).toBeNull();
  });

  it('refuses without credentials and never calls the network', async () => {
    const fetchMock = jest.fn();
    await expect(getAccessToken({ ...deps(fetchMock), config: { ...config, clientId: undefined } })).rejects.toMatchObject({ kind: 'not_configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('waits for the lock holder instead of requesting a second token', async () => {
    const kv = memoryKV();
    let resolveToken: (r: Response) => void = () => undefined;
    const fetchMock = jest.fn().mockImplementationOnce(() => new Promise<Response>((resolve) => (resolveToken = resolve)));
    const d = deps(fetchMock, kv);

    const first = getAccessToken(d);
    await new Promise((r) => setTimeout(r, 5)); // first worker now holds the lock
    const second = getAccessToken(d);
    await new Promise((r) => setTimeout(r, 5));
    resolveToken(tokenResponse('tok-shared'));

    expect(await first).toBe('tok-shared');
    expect(await second).toBe('tok-shared');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refreshes itself when the lock holder disappears without writing a token', async () => {
    const kv = memoryKV();
    await kv.set('fs:token:lock', '1', { ttlSec: 1 });
    const fetchMock = jest.fn().mockResolvedValueOnce(tokenResponse('tok-after-lock'));
    const d = deps(fetchMock, kv);
    // Lock expires after 1 s; the waiter polls, sees the lock gone, fetches.
    await kv.del('fs:token:lock');
    expect(await getAccessToken(d)).toBe('tok-after-lock');
  });

  it('surfaces a refused token request as an auth error', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(new Response('nope', { status: 401 }));
    await expect(getAccessToken(deps(fetchMock))).rejects.toMatchObject({ kind: 'auth', status: 401 });
  });

  it('treats a malformed token body as upstream failure', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(jsonResponse({ nope: true }));
    await expect(getAccessToken(deps(fetchMock))).rejects.toMatchObject({ kind: 'upstream' });
  });
});

describe('API calls', () => {
  it('getFood maps the 100 g serving to per-100 g and keeps the default serving as the label', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(tokenResponse()).mockResolvedValueOnce(jsonResponse(FOOD_GET));
    const food = await getFood('1641', {}, deps(fetchMock));

    expect(food).toEqual({
      db_source: 'fatsecret',
      db_ref: '1641',
      name: 'Chicken Breast',
      brand: null,
      kcal_100g: 195,
      protein_100g: 29.6,
      carbs_100g: 0,
      fat_100g: 7.7,
      serving_g: 84,
      serving_label: '1/2 small (yield after cooking, bone removed)',
      barcode: null,
    });
    const url = new URL(fetchMock.mock.calls[1][0]);
    expect(url.pathname).toBe('/rest/food/v4');
    expect(url.searchParams.get('food_id')).toBe('1641');
    expect(url.searchParams.get('format')).toBe('json');
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe('Bearer tok-1');
  });

  it('getFood: a transient cache hit makes no network call', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(tokenResponse()).mockResolvedValueOnce(jsonResponse(FOOD_GET));
    const d = deps(fetchMock);
    await getFood('1641', {}, d);
    const again = await getFood('1641', {}, d);
    expect(again?.db_ref).toBe('1641');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('searchFoods maps every hit, scales a 30 g brand serving to per-100 g, sends region/language, and caches', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(tokenResponse()).mockResolvedValueOnce(jsonResponse(SEARCH));
    const d = deps(fetchMock);
    const hits = await searchFoods('chicken', { region: 'LT', language: 'lt', maxResults: 2 }, d);

    expect(hits.map((h) => h.db_ref)).toEqual(['1641', '50953']);
    expect(hits[1]).toMatchObject({ name: 'Whole Grain Cheerios', brand: 'General Mills', kcal_100g: 333.3, protein_100g: 10, carbs_100g: 66.7, fat_100g: 6.7, serving_g: 30 });

    const url = new URL(fetchMock.mock.calls[1][0]);
    expect(url.pathname).toBe('/rest/foods/search/v3');
    expect(url.searchParams.get('search_expression')).toBe('chicken');
    expect(url.searchParams.get('region')).toBe('LT');
    expect(url.searchParams.get('language')).toBe('lt');
    expect(url.searchParams.get('max_results')).toBe('2');

    await searchFoods('chicken', { region: 'LT', language: 'lt', maxResults: 2 }, d);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('searchFoods ignores one-character queries without a call', async () => {
    const fetchMock = jest.fn();
    expect(await searchFoods('a', {}, deps(fetchMock))).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('findIdForBarcode returns the id, and null for "0"', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce(jsonResponse({ food_id: { value: '4384' } }))
      .mockResolvedValueOnce(jsonResponse({ food_id: { value: '0' } }));
    const d = deps(fetchMock);
    expect(await findIdForBarcode('0012345678905', {}, d)).toBe('4384');
    expect(await findIdForBarcode('0012345678905', {}, d)).toBeNull();
    const url = new URL(fetchMock.mock.calls[1][0]);
    expect(url.pathname).toBe('/rest/food/barcode/find-by-id/v1');
    expect(url.searchParams.get('barcode')).toBe('0012345678905');
  });

  it('error 13 drops the token and retries once with a fresh one', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(tokenResponse('tok-old'))
      .mockResolvedValueOnce(jsonResponse({ error: { code: 13, message: 'Invalid token' } }))
      .mockResolvedValueOnce(tokenResponse('tok-new'))
      .mockResolvedValueOnce(jsonResponse(FOOD_GET));
    const d = deps(fetchMock);
    const food = await getFood('1641', {}, d);
    expect(food?.db_ref).toBe('1641');
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[3][1].headers.Authorization).toBe('Bearer tok-new');
    expect(await d.kv.get(tokenCacheKey(config.scopes))).toBe('tok-new');
  });

  it('HTTP 401 behaves like error 13', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(tokenResponse('tok-old'))
      .mockResolvedValueOnce(new Response('', { status: 401 }))
      .mockResolvedValueOnce(tokenResponse('tok-new'))
      .mockResolvedValueOnce(jsonResponse(FOOD_GET));
    expect((await getFood('1641', {}, deps(fetchMock)))?.db_ref).toBe('1641');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('error 14 (missing scope) is reported and not retried', async () => {
    const fetchMock = jest.fn().mockResolvedValueOnce(tokenResponse()).mockResolvedValueOnce(jsonResponse({ error: { code: 14, message: 'Missing scope' } }));
    await expect(getFood('1641', {}, deps(fetchMock))).rejects.toMatchObject({ kind: 'scope', code: 14 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('other API errors, 429 and 5xx are typed', async () => {
    const d = deps(
      jest
        .fn()
        .mockResolvedValueOnce(tokenResponse())
        .mockResolvedValueOnce(jsonResponse({ error: { code: 106, message: 'Invalid ID' } }))
        .mockResolvedValueOnce(new Response('', { status: 429 }))
        .mockResolvedValueOnce(new Response('', { status: 502 })),
    );
    await expect(getFood('x', {}, d)).rejects.toMatchObject({ kind: 'api', code: 106 });
    await expect(getFood('y', {}, d)).rejects.toMatchObject({ kind: 'upstream', status: 429 });
    await expect(getFood('z', {}, d)).rejects.toMatchObject({ kind: 'upstream', status: 502 });
  });

  it('a network failure is an upstream FatSecretError', async () => {
    const fetchMock = jest.fn().mockRejectedValueOnce(new Error('ECONNRESET'));
    await expect(getAccessToken(deps(fetchMock))).rejects.toBeInstanceOf(FatSecretError);
  });
});

describe('mapping edge cases', () => {
  it('a food whose only serving has no gram weight yields nulls, never zeros', () => {
    const food = mapFood({ food_id: '7', food_name: 'Mystery', servings: { serving: { serving_description: '1 piece', calories: '100' } } });
    expect(food).toMatchObject({ kcal_100g: null, protein_100g: null, carbs_100g: null, fat_100g: null, serving_g: null });
  });

  it('oz servings are converted with the fixed 28.3495 factor', () => {
    const food = mapFood({ food_id: '8', food_name: 'Oz', servings: { serving: { metric_serving_amount: '1.000', metric_serving_unit: 'oz', calories: '28.35', protein: '2.835' } } });
    expect(food?.kcal_100g).toBe(100);
    expect(food?.protein_100g).toBe(10);
  });

  it('rejects rows without id or name', () => {
    expect(mapFood({ food_name: 'x' })).toBeNull();
    expect(mapFood({ food_id: '1' })).toBeNull();
  });

  it('falls back to the legacy description line when servings are absent', () => {
    const food = mapFood({ food_id: '9', food_name: 'Legacy', food_description: 'Per 100g - Calories: 195kcal | Fat: 7.72g | Carbs: 0.00g | Protein: 29.55g' });
    expect(food).toMatchObject({ kcal_100g: 195, fat_100g: 7.7, carbs_100g: 0, protein_100g: 29.6 });
    expect(parseFoodDescription('Per 1oz - Calories: 28.35kcal | Fat: 1g')).toMatchObject({ kcal_100g: 100, fat_100g: 3.5, carbs_100g: null, protein_100g: null });
    expect(parseFoodDescription('Per 0g - Calories: 10kcal')).toBeNull();
    expect(parseFoodDescription('nothing useful')).toBeNull();
    expect(parseFoodDescription(undefined)).toBeNull();
  });
});
