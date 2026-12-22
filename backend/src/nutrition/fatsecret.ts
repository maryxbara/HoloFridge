/**
 * FatSecret Platform API client (B4.3 §3).
 *
 * - OAuth 2.0 client credentials. The token is cached under
 *   `fs:token:<scopeHash>` with TTL `expires_in − 600` and refreshed under a
 *   10 s NX lock (`fs:token:lock`) so a cold cache on ten replicas means one
 *   token request, not ten. Waiters poll the cache while the lock is held.
 * - foods.search (v3 by default), food.get (v4 by default) and
 *   food.find_id_for_barcode (v1). Versions are configurable (config.ts).
 * - Error 13 (invalid token) → drop the cached token and retry once.
 *   Error 14 (missing scope) → Sentry `fatsecret.scope_missing`, no retry.
 * - Per-100 g values are derived from the serving the database reports in
 *   grams; a response without a gram-based serving yields nulls, never zeros.
 * - FatSecret's storable values are food_id and serving_id. Nutrition is held
 *   only in a short transient cache unless FATSECRET_STORABLE_NUTRITION=true.
 *
 * Every function takes optional deps so tests inject fetch and a KV without
 * touching the network or Redis.
 */

import { createHash } from 'crypto';
import { fatsecretConfig, type FatSecretConfig } from './config.js';
import { kv as defaultKv, sleep, type KV } from './kv.js';
import { recordScopeMissing, recordTokenRefresh } from './telemetry.js';
import type { Food } from './types.js';
import { roundMacro } from './math.js';

export interface FatSecretDeps {
  fetch?: typeof fetch;
  kv?: KV;
  config?: FatSecretConfig;
  /** Lock wait in ms between polls while another worker refreshes the token. */
  lockPollMs?: number;
}

export class FatSecretError extends Error {
  constructor(
    message: string,
    public readonly kind: 'not_configured' | 'auth' | 'scope' | 'upstream' | 'timeout' | 'api',
    public readonly code?: number,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'FatSecretError';
  }
}

const TOKEN_LOCK_KEY = 'fs:token:lock';
const TOKEN_LOCK_TTL_SEC = 10;
const TOKEN_SKEW_SEC = 600;
const LOCK_WAIT_MAX_MS = 5000;
const OZ_IN_G = 28.3495;

function scopeHash(scopes: string): string {
  return createHash('sha256').update(scopes.split(/\s+/).filter(Boolean).sort().join(' ')).digest('hex').slice(0, 16);
}

export function tokenCacheKey(scopes: string): string {
  return `fs:token:${scopeHash(scopes)}`;
}

function resolve(deps: FatSecretDeps) {
  const config = deps.config ?? fatsecretConfig();
  const doFetch = deps.fetch ?? fetch;
  const store = deps.kv ?? defaultKv();
  return { config, doFetch, store, lockPollMs: deps.lockPollMs ?? 100 };
}

async function fetchWithTimeout(doFetch: typeof fetch, url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await doFetch(url, { ...init, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') throw new FatSecretError('FatSecret request timed out', 'timeout');
    throw new FatSecretError('FatSecret unreachable', 'upstream');
  } finally {
    clearTimeout(timer);
  }
}

async function requestToken(config: FatSecretConfig, doFetch: typeof fetch): Promise<{ token: string; expiresIn: number }> {
  const started = Date.now();
  const basic = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64');
  const body = new URLSearchParams({ grant_type: 'client_credentials', scope: config.scopes }).toString();
  const res = await fetchWithTimeout(
    doFetch,
    config.tokenUrl,
    {
      method: 'POST',
      headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    },
    config.timeoutMs,
  );
  if (!res.ok) {
    recordTokenRefresh('failed', Date.now() - started);
    throw new FatSecretError('FatSecret token request refused', res.status === 401 ? 'auth' : 'upstream', undefined, res.status);
  }
  const json: any = await res.json().catch(() => null);
  const token = typeof json?.access_token === 'string' ? json.access_token : null;
  if (!token) {
    recordTokenRefresh('failed', Date.now() - started);
    throw new FatSecretError('FatSecret token response malformed', 'upstream');
  }
  recordTokenRefresh('ok', Date.now() - started);
  const expiresIn = Number(json.expires_in);
  return { token, expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 86400 };
}

/**
 * The cached token, refreshed under lock when missing.
 * Never logs or returns anything but the token itself to the caller.
 */
export async function getAccessToken(deps: FatSecretDeps = {}): Promise<string> {
  const { config, doFetch, store, lockPollMs } = resolve(deps);
  if (!config.clientId || !config.clientSecret) {
    throw new FatSecretError('FatSecret is not configured', 'not_configured');
  }
  const key = tokenCacheKey(config.scopes);

  const cached = await store.get(key);
  if (cached) return cached;

  const acquired = await store.set(TOKEN_LOCK_KEY, '1', { ttlSec: TOKEN_LOCK_TTL_SEC, nx: true });
  if (!acquired) {
    const deadline = Date.now() + LOCK_WAIT_MAX_MS;
    while (Date.now() < deadline) {
      await sleep(lockPollMs);
      const refreshed = await store.get(key);
      if (refreshed) return refreshed;
      const lockLeft = await store.pttl(TOKEN_LOCK_KEY);
      if (lockLeft < 0) break; // holder gave up; refresh ourselves
    }
  }

  try {
    const { token, expiresIn } = await requestToken(config, doFetch);
    const ttl = Math.max(60, expiresIn - TOKEN_SKEW_SEC);
    await store.set(key, token, { ttlSec: ttl });
    return token;
  } finally {
    if (acquired) await store.del(TOKEN_LOCK_KEY);
  }
}

export async function invalidateToken(deps: FatSecretDeps = {}): Promise<void> {
  const { config, store } = resolve(deps);
  await store.del(tokenCacheKey(config.scopes));
}

/** One API call with auth retry on error 13 / HTTP 401. */
async function apiGet(method: string, path: string, params: Record<string, string | number | undefined>, deps: FatSecretDeps, retried = false): Promise<any> {
  const { config, doFetch } = resolve(deps);
  const token = await getAccessToken(deps);
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  qs.set('format', 'json');
  const url = `${config.baseUrl}/${path}?${qs.toString()}`;

  const res = await fetchWithTimeout(doFetch, url, { headers: { Authorization: `Bearer ${token}` } }, config.timeoutMs);
  if (res.status === 401 && !retried) {
    await invalidateToken(deps);
    return apiGet(method, path, params, deps, true);
  }
  if (res.status === 429) throw new FatSecretError('FatSecret rate limited', 'upstream', undefined, 429);
  if (!res.ok) throw new FatSecretError('FatSecret upstream error', 'upstream', undefined, res.status);

  const json: any = await res.json().catch(() => null);
  if (json && typeof json === 'object' && json.error) {
    const code = Number(json.error.code);
    if (code === 13 && !retried) {
      await invalidateToken(deps);
      return apiGet(method, path, params, deps, true);
    }
    if (code === 14) {
      recordScopeMissing(method);
      throw new FatSecretError('FatSecret scope missing', 'scope', code);
    }
    throw new FatSecretError(`FatSecret error ${code}`, 'api', code);
  }
  return json;
}

// ─── Response mapping ────────────────────────────────────────────────────────

interface RawServing {
  serving_id?: string;
  serving_description?: string;
  metric_serving_amount?: string;
  metric_serving_unit?: string;
  is_default?: string;
  calories?: string;
  carbohydrate?: string;
  protein?: string;
  fat?: string;
}

interface RawFood {
  food_id?: string;
  food_name?: string;
  brand_name?: string;
  food_type?: string;
  food_description?: string;
  servings?: { serving?: RawServing | RawServing[] };
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asArray<T>(value: T | T[] | undefined | null): T[] {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

/** Grams in a serving when the database states it in g, ml (density 1 assumed as OFF does) or oz. */
function servingGrams(s: RawServing): number | null {
  const amount = num(s.metric_serving_amount);
  if (amount == null || amount <= 0) return null;
  const unit = (s.metric_serving_unit || '').toLowerCase();
  if (unit === 'g' || unit === 'ml') return amount;
  if (unit === 'oz') return amount * OZ_IN_G;
  return null;
}

/** Per-100 g macros from one serving; null when the serving has no gram weight. */
function per100FromServing(s: RawServing): Pick<Food, 'kcal_100g' | 'protein_100g' | 'carbs_100g' | 'fat_100g'> | null {
  const grams = servingGrams(s);
  if (grams == null) return null;
  const f = 100 / grams;
  const scale = (v: number | null) => (v == null ? null : roundMacro(v * f));
  const kcal = num(s.calories);
  return {
    kcal_100g: kcal == null ? null : Math.round(kcal * f * 10) / 10,
    protein_100g: scale(num(s.protein)),
    carbs_100g: scale(num(s.carbohydrate)),
    fat_100g: scale(num(s.fat)),
  };
}

/**
 * Legacy foods.search (v1/v2) description line, used when servings are absent:
 * "Per 100g - Calories: 195kcal | Fat: 7.72g | Carbs: 0.00g | Protein: 29.55g"
 */
export function parseFoodDescription(description: string | undefined): Pick<Food, 'kcal_100g' | 'protein_100g' | 'carbs_100g' | 'fat_100g'> | null {
  if (!description) return null;
  const per = /Per\s+([\d.]+)\s*(g|ml|oz)?/i.exec(description);
  const kcal = /Calories:\s*([\d.]+)\s*kcal/i.exec(description);
  const fat = /Fat:\s*([\d.]+)\s*g/i.exec(description);
  const carbs = /Carbs:\s*([\d.]+)\s*g/i.exec(description);
  const protein = /Protein:\s*([\d.]+)\s*g/i.exec(description);
  if (!per || !kcal) return null;
  let amount = Number(per[1]);
  const unit = (per[2] || 'g').toLowerCase();
  if (unit === 'oz') amount *= OZ_IN_G;
  if (!(amount > 0)) return null;
  const f = 100 / amount;
  const scale = (m: RegExpExecArray | null) => (m ? roundMacro(Number(m[1]) * f) : null);
  return {
    kcal_100g: Math.round(Number(kcal[1]) * f * 10) / 10,
    protein_100g: scale(protein),
    carbs_100g: scale(carbs),
    fat_100g: scale(fat),
  };
}

export function mapFood(raw: RawFood, barcode: string | null = null): Food | null {
  const id = raw.food_id != null ? String(raw.food_id) : null;
  if (!id || !raw.food_name) return null;

  const servings = asArray(raw.servings?.serving);
  const gramServings = servings.filter((s) => servingGrams(s) != null);
  const hundred = gramServings.find((s) => servingGrams(s) === 100);
  const defaultServing = gramServings.find((s) => s.is_default === '1') ?? gramServings[0] ?? null;
  const basis = hundred ?? defaultServing;

  const per100 = basis ? per100FromServing(basis) : parseFoodDescription(raw.food_description);
  const servingForLabel = defaultServing && servingGrams(defaultServing) !== 100 ? defaultServing : gramServings.find((s) => servingGrams(s) !== 100) ?? null;

  return {
    db_source: 'fatsecret',
    db_ref: id,
    name: raw.food_name,
    brand: raw.brand_name ?? null,
    kcal_100g: per100?.kcal_100g ?? null,
    protein_100g: per100?.protein_100g ?? null,
    carbs_100g: per100?.carbs_100g ?? null,
    fat_100g: per100?.fat_100g ?? null,
    serving_g: servingForLabel ? servingGrams(servingForLabel) : null,
    serving_label: servingForLabel?.serving_description ?? null,
    barcode,
  };
}

// ─── Public operations ───────────────────────────────────────────────────────

export interface SearchOptions {
  region?: string | null;
  language?: string | null;
  maxResults?: number;
}

function searchCacheKey(q: string, opts: SearchOptions, version: string): string {
  const h = createHash('sha256').update(`${version}|${q.toLowerCase()}|${opts.region ?? ''}|${opts.language ?? ''}|${opts.maxResults ?? ''}`).digest('hex').slice(0, 24);
  return `fs:search:${h}`;
}

/** foods.search — typed search. Transient cache so search-as-you-type coalesces. */
export async function searchFoods(query: string, opts: SearchOptions = {}, deps: FatSecretDeps = {}): Promise<Food[]> {
  const { config, store } = resolve(deps);
  const q = query.trim();
  if (q.length < 2) return [];
  const max = Math.min(Math.max(opts.maxResults ?? 20, 1), 50);
  const region = opts.region ?? config.region;
  const key = searchCacheKey(q, { ...opts, region, maxResults: max }, config.searchVersion);

  const cached = await store.get(key);
  if (cached) return JSON.parse(cached) as Food[];

  const json = await apiGet(
    `foods.search.${config.searchVersion}`,
    `foods/search/${config.searchVersion}`,
    {
      search_expression: q,
      max_results: max,
      region: region ?? undefined,
      language: region ? opts.language ?? undefined : undefined,
      flag_default_serving: 'true',
    },
    deps,
  );
  const rawFoods: RawFood[] = asArray(json?.foods_search?.results?.food ?? json?.foods?.food);
  const foods = rawFoods.map((f) => mapFood(f)).filter((f): f is Food => f !== null);
  await store.set(key, JSON.stringify(foods), { ttlSec: config.transientTtlSec });
  return foods;
}

/** food.get — one food with servings. Transient cache keyed by id. */
export async function getFood(foodId: string, opts: Pick<SearchOptions, 'region' | 'language'> = {}, deps: FatSecretDeps = {}): Promise<Food | null> {
  const { config, store } = resolve(deps);
  const region = opts.region ?? config.region;
  const key = `fs:food:${config.foodGetVersion}:${foodId}:${region ?? ''}:${opts.language ?? ''}`;
  const cached = await store.get(key);
  if (cached) return JSON.parse(cached) as Food;

  const json = await apiGet(
    `food.get.${config.foodGetVersion}`,
    `food/${config.foodGetVersion}`,
    { food_id: foodId, region: region ?? undefined, language: region ? opts.language ?? undefined : undefined },
    deps,
  );
  const food = json?.food ? mapFood(json.food as RawFood) : null;
  if (food) await store.set(key, JSON.stringify(food), { ttlSec: config.transientTtlSec });
  return food;
}

/** food.find_id_for_barcode — GTIN-13 → food_id, or null when FatSecret has none. */
export async function findIdForBarcode(gtin13: string, opts: Pick<SearchOptions, 'region' | 'language'> = {}, deps: FatSecretDeps = {}): Promise<string | null> {
  const { config } = resolve(deps);
  const region = opts.region ?? config.region;
  const json = await apiGet(
    'food.find_id_for_barcode',
    `food/barcode/find-by-id/${config.barcodeVersion}`,
    { barcode: gtin13, region: region ?? undefined, language: region ? opts.language ?? undefined : undefined },
    deps,
  );
  const value = json?.food_id?.value ?? json?.food_id;
  const id = value != null ? String(value) : null;
  if (!id || id === '0') return null;
  return id;
}
