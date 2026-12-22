/**
 * Nutrition provider configuration (Holo upgrade S3, B2.2 / B2.3 / B4.3).
 *
 * Read from process.env here rather than from config/env.ts so the nutrition
 * module has no import-time dependency on the rest of the server config and the
 * variable names stay documented in one place. Names only — values are never
 * logged. Env names to add in Render (Mariia): FATSECRET_CLIENT_ID,
 * FATSECRET_CLIENT_SECRET, FATSECRET_SCOPES, OFF_USER_AGENT, OFF_BASE_URL.
 *
 * STEP 0 finding: the FatSecret REST surface at the time of writing is
 * foods.search.v3 (/rest/foods/search/v3), food.get.v4 (/rest/food/v4) and
 * food.find_id_for_barcode v1 (/rest/food/barcode/find-by-id/v1). The plan's
 * "v5" does not exist; versions are configurable so a newer one can be adopted
 * without a code change.
 */

export interface FatSecretConfig {
  clientId: string | undefined;
  clientSecret: string | undefined;
  /** Space-separated scopes requested at the token endpoint. */
  scopes: string;
  tokenUrl: string;
  baseUrl: string;
  searchVersion: string;
  foodGetVersion: string;
  barcodeVersion: string;
  /** Default FatSecret region (ISO 3166-1 alpha-2); results are filtered by it. */
  region: string | undefined;
  /**
   * FatSecret's documented storable values are food_id and serving_id only.
   * Per-100 g nutrition is persisted to foods_cache only when the account has a
   * storable-data agreement and this is 'true'. Otherwise values live in a short
   * Redis cache for request coalescing and nothing else.
   */
  persistNutrition: boolean;
  /** Seconds a FatSecret food stays in the transient Redis cache. */
  transientTtlSec: number;
  timeoutMs: number;
}

export interface OffConfig {
  baseUrl: string;
  userAgent: string;
  /** Global product reads per minute, below OFF's 15/min/IP. */
  globalPerMinute: number;
  /** Per-user OFF-triggering lookups per 10 minutes. */
  perUserPer10Min: number;
  /** Cached product rows are refetched after this many days. */
  cacheDays: number;
  timeoutMs: number;
}

function bool(value: string | undefined): boolean {
  return value === 'true' || value === '1';
}

function int(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function fatsecretConfig(): FatSecretConfig {
  return {
    clientId: process.env.FATSECRET_CLIENT_ID || undefined,
    clientSecret: process.env.FATSECRET_CLIENT_SECRET || undefined,
    scopes: (process.env.FATSECRET_SCOPES || 'basic barcode').trim(),
    tokenUrl: process.env.FATSECRET_TOKEN_URL || 'https://oauth.fatsecret.com/connect/token',
    baseUrl: (process.env.FATSECRET_BASE_URL || 'https://platform.fatsecret.com/rest').replace(/\/$/, ''),
    searchVersion: process.env.FATSECRET_SEARCH_VERSION || 'v3',
    foodGetVersion: process.env.FATSECRET_FOOD_GET_VERSION || 'v4',
    barcodeVersion: process.env.FATSECRET_BARCODE_VERSION || 'v1',
    region: process.env.FATSECRET_REGION || undefined,
    persistNutrition: bool(process.env.FATSECRET_STORABLE_NUTRITION),
    transientTtlSec: int(process.env.FATSECRET_TRANSIENT_TTL_SEC, 15 * 60),
    timeoutMs: int(process.env.FATSECRET_TIMEOUT_MS, 8000),
  };
}

export function fatsecretConfigured(): boolean {
  const c = fatsecretConfig();
  return Boolean(c.clientId && c.clientSecret);
}

export function offConfig(): OffConfig {
  return {
    baseUrl: (process.env.OFF_BASE_URL || 'https://world.openfoodfacts.org/api/v2').replace(/\/$/, ''),
    userAgent: process.env.OFF_USER_AGENT || 'HoloFridge/1.0 (contact@holofridge.app)',
    globalPerMinute: int(process.env.OFF_GLOBAL_PER_MINUTE, 12),
    perUserPer10Min: int(process.env.OFF_PER_USER_PER_10MIN, 60),
    cacheDays: int(process.env.OFF_CACHE_DAYS, 30),
    timeoutMs: int(process.env.OFF_TIMEOUT_MS, 8000),
  };
}

/** foods_cache rows older than this are refetched (B4.3 §4). */
export const FOODS_CACHE_DAYS = 30;
