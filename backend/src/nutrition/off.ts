/**
 * Open Food Facts client (B4.3 §2).
 *
 * - Product reads only (`GET /api/v2/product/{barcode}`); OFF search is never
 *   used — OFF asks that it is not used as search-as-you-type, so typed search
 *   goes to FatSecret.
 * - `User-Agent: ${OFF_USER_AGENT}` on every call.
 * - All reads leave from Render IPs, so a global token bucket of 12/min keeps
 *   us under OFF's 15 product reads/min/IP, plus a per-user cap of 60
 *   OFF-triggering lookups per 10 minutes.
 * - 429/503: backoff 2 s → 8 s, two retries, then the caller falls through to
 *   FatSecret.
 * - `off_products` keeps the raw ODbL row (separate table, attribution) for 30
 *   days; a cache hit makes no network call.
 * - Before any of that, Holo's own product base (schema `food`, 2.66 M products
 *   with nutrition — services/foodDbService.ts) answers most barcodes outright
 *   with no network call and no bucket spend (`via: 'holo_db'`).
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { lookupFoodDb, type FoodDbProduct } from '../services/foodDbService.js';
import { offConfig, type OffConfig } from './config.js';
import { kv as defaultKv, sleep, type KV } from './kv.js';
import { recordOffRateLimited } from './telemetry.js';
import type { Food } from './types.js';
import { roundMacro } from './math.js';

export interface OffDeps {
  fetch?: typeof fetch;
  kv?: KV;
  supabase?: any;
  config?: OffConfig;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  /** Holo product-base lookup; defaults to the RPC in foodDbService. */
  foodDb?: (barcode: string) => Promise<FoodDbProduct | null>;
}

export type OffResult =
  | { status: 'found'; food: Food; via: 'cache' | 'network' | 'holo_db' }
  | { status: 'not_found' }
  | { status: 'rate_limited'; scope: 'global' | 'user' | 'upstream' }
  | { status: 'unavailable' };

const KJ_PER_KCAL = 4.184;
const BACKOFF_MS = [2000, 8000];
const PRODUCT_FIELDS = 'code,product_name,brands,nutriments,serving_quantity,serving_quantity_unit,serving_size';

function resolve(deps: OffDeps) {
  const db = deps.supabase ?? defaultSupabase;
  return {
    config: deps.config ?? offConfig(),
    doFetch: deps.fetch ?? fetch,
    store: deps.kv ?? defaultKv(),
    db,
    wait: deps.sleep ?? sleep,
    now: deps.now ?? (() => new Date()),
    foodDb: deps.foodDb ?? ((barcode: string) => lookupFoodDb(barcode, { supabase: db })),
  };
}

/** Holo product-base row → Food. Null when the row has no name or no nutrition to compute with. */
export function mapFoodDbProduct(row: FoodDbProduct, barcode: string): Food | null {
  const name = row.product_name ?? row.names?.main ?? null;
  if (!name || !row.has_nutrition) return null;
  let kcal = row.energy_kcal;
  if (kcal == null && row.energy_kj != null) kcal = Math.round((row.energy_kj / KJ_PER_KCAL) * 10) / 10;
  const macro = (v: number | null) => (v == null ? null : roundMacro(v));
  return {
    db_source: 'off',
    db_ref: row.code,
    name,
    brand: row.brands ? row.brands.split(',')[0].trim() || null : null,
    kcal_100g: kcal,
    protein_100g: macro(row.protein),
    carbs_100g: macro(row.carbs),
    fat_100g: macro(row.fat),
    serving_g: row.serving_quantity_g != null && row.serving_quantity_g > 0 ? row.serving_quantity_g : null,
    serving_label: row.serving_size,
    barcode,
  };
}

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** OFF nutriment keys: energy-kcal_100g, proteins_100g, carbohydrates_100g, fat_100g (verified against the v2 fixture). */
export function mapOffProduct(product: any, barcode: string): Food | null {
  if (!product || typeof product !== 'object') return null;
  const nutriments = product.nutriments ?? {};
  let kcal = num(nutriments['energy-kcal_100g']);
  if (kcal == null) {
    const kj = num(nutriments['energy-kj_100g']) ?? num(nutriments['energy_100g']);
    if (kj != null) kcal = Math.round((kj / KJ_PER_KCAL) * 10) / 10;
  }
  const name = typeof product.product_name === 'string' && product.product_name.trim() ? product.product_name.trim() : null;
  if (!name) return null;

  const servingQty = num(product.serving_quantity);
  const servingUnit = typeof product.serving_quantity_unit === 'string' ? product.serving_quantity_unit.toLowerCase() : null;
  const servingOk = servingQty != null && servingQty > 0 && (servingUnit == null || servingUnit === 'g' || servingUnit === 'ml');

  const macro = (v: unknown) => {
    const n = num(v);
    return n == null ? null : roundMacro(n);
  };

  return {
    db_source: 'off',
    db_ref: barcode,
    name,
    brand: typeof product.brands === 'string' && product.brands.trim() ? product.brands.split(',')[0].trim() : null,
    kcal_100g: kcal,
    protein_100g: macro(nutriments['proteins_100g']),
    carbs_100g: macro(nutriments['carbohydrates_100g']),
    fat_100g: macro(nutriments['fat_100g']),
    serving_g: servingOk ? servingQty : null,
    serving_label: typeof product.serving_size === 'string' && product.serving_size.trim() ? product.serving_size.trim() : null,
    barcode,
  };
}

/** Global OFF read bucket for the current minute; shared with services/openFoodFactsService.ts so both paths spend one budget. */
export function offBucketKey(now: Date): string {
  return `off:bucket:${Math.floor(now.getTime() / 60_000)}`;
}
const minuteKey = offBucketKey;

function userWindowKey(userId: string, now: Date): string {
  return `off:user:${userId}:${Math.floor(now.getTime() / 600_000)}`;
}

async function readCache(db: any, barcode: string, config: OffConfig, now: Date): Promise<Food | null> {
  const { data, error } = await db.from('off_products').select('barcode, product_name, brands, nutriments, fetched_at').eq('barcode', barcode).maybeSingle();
  if (error || !data) return null;
  const fetchedAt = new Date(data.fetched_at).getTime();
  if (!Number.isFinite(fetchedAt) || now.getTime() - fetchedAt > config.cacheDays * 86_400_000) return null;
  const nutriments = data.nutriments ?? {};
  return mapOffProduct(
    {
      product_name: data.product_name,
      brands: data.brands,
      nutriments,
      serving_quantity: nutriments.__serving_quantity,
      serving_quantity_unit: nutriments.__serving_quantity_unit,
      serving_size: nutriments.__serving_size,
    },
    barcode,
  );
}

async function writeCache(db: any, product: any, barcode: string, now: Date): Promise<void> {
  // Serving fields ride inside the jsonb so the table keeps the S1 shape.
  const nutriments = {
    ...(product.nutriments ?? {}),
    __serving_quantity: product.serving_quantity ?? null,
    __serving_quantity_unit: product.serving_quantity_unit ?? null,
    __serving_size: product.serving_size ?? null,
  };
  await db.from('off_products').upsert(
    {
      barcode,
      product_name: typeof product.product_name === 'string' ? product.product_name : null,
      brands: typeof product.brands === 'string' ? product.brands : null,
      nutriments,
      fetched_at: now.toISOString(),
    },
    { onConflict: 'barcode' },
  );
}

/**
 * Product by barcode. Holo's product base first; then the 30-day cache; then
 * the global and per-user buckets; then OFF with bounded backoff.
 *
 * A product-base row without nutrition does not stop the chain: the live API
 * may have numbers added since the monthly build.
 */
export async function getProductByBarcode(barcode: string, userId: string | null | undefined, deps: OffDeps = {}): Promise<OffResult> {
  const { config, doFetch, store, db, wait, now, foodDb } = resolve(deps);

  const own = await foodDb(barcode).catch(() => null);
  if (own) {
    const food = mapFoodDbProduct(own, barcode);
    if (food) return { status: 'found', food, via: 'holo_db' };
  }

  const cached = await readCache(db, barcode, config, now());
  if (cached) return { status: 'found', food: cached, via: 'cache' };

  if (userId) {
    const userCount = await store.incr(userWindowKey(userId, now()), 600);
    if (userCount > config.perUserPer10Min) {
      recordOffRateLimited('user');
      return { status: 'rate_limited', scope: 'user' };
    }
  }
  const globalCount = await store.incr(minuteKey(now()), 60);
  if (globalCount > config.globalPerMinute) {
    recordOffRateLimited('global');
    return { status: 'rate_limited', scope: 'global' };
  }

  const url = `${config.baseUrl}/product/${encodeURIComponent(barcode)}?fields=${PRODUCT_FIELDS}`;
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), config.timeoutMs);
      try {
        res = await doFetch(url, { headers: { 'User-Agent': config.userAgent, Accept: 'application/json' }, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    } catch {
      if (attempt < BACKOFF_MS.length) {
        await wait(BACKOFF_MS[attempt]);
        continue;
      }
      return { status: 'unavailable' };
    }

    if (res.status === 429 || res.status === 503) {
      recordOffRateLimited('upstream', res.status);
      if (attempt < BACKOFF_MS.length) {
        await wait(BACKOFF_MS[attempt]);
        continue;
      }
      return { status: 'rate_limited', scope: 'upstream' };
    }
    if (res.status === 404) return { status: 'not_found' };
    if (!res.ok) return { status: 'unavailable' };

    const json: any = await res.json().catch(() => null);
    if (!json || json.status === 0 || !json.product) return { status: 'not_found' };

    const food = mapOffProduct(json.product, barcode);
    if (!food) return { status: 'not_found' };
    await writeCache(db, json.product, barcode, now()).catch(() => undefined);
    return { status: 'found', food, via: 'network' };
  }
}
