/**
 * Holo's own product base (Supabase schema `food`, built by holo-food-db-kit).
 *
 * 2.66 M products with per-100 g nutrition and a Holo grade, 4.59 M barcodes
 * with at least a name, emoji for most of them. Every barcode lookup in the
 * backend asks here first; only a miss goes to the live Open Food Facts API
 * (services/openFoodFactsService.ts for the scan pipeline, nutrition/off.ts
 * for meal grounding), which keeps us far below OFF's 15 reads/min/IP.
 *
 * Access is two read-only RPCs; the `food` schema itself is not exposed
 * through PostgREST:
 *   public.food_lookup_barcode   (migration 20261013104339) normalises the code
 *                                (UPC-A → GTIN-13 etc.) and resolves
 *                                holo_products → off_products → off_barcode_index
 *   public.food_search_products  (migration 20261013170000) typed search over
 *                                product names in the caller's language, pack
 *                                names and brands; GET /api/foods/search merges
 *                                it with FatSecret (13 Oct: "find products from
 *                                all our 3 mln base")
 *
 * Nutrition numbers here are database values (ODbL, attribution
 * "Data: Open Food Facts (ODbL)"); the Holo grade is computed by the kit from
 * those values, never by a model.
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';

export type FoodDbTier = 'holo' | 'off_products' | 'barcode_index';

/** One row as the RPC returns it. Numbers are per 100 g / 100 ml. */
export interface FoodDbProduct {
  tier: FoodDbTier;
  code: string;
  product_name: string | null;
  brands: string | null;
  quantity: string | null;
  /** OFF category tags, most specific last (e.g. "en:yogurts"). */
  categories: string[] | null;
  energy_kcal: number | null;
  energy_kj: number | null;
  protein: number | null;
  fat: number | null;
  sat_fat: number | null;
  carbs: number | null;
  sugars: number | null;
  fibre: number | null;
  salt: number | null;
  sodium: number | null;
  fvl_pct?: number | null;
  nova_group?: number | null;
  holo_grade: 'A' | 'B' | 'C' | 'D' | 'E' | null;
  holo_score: number | null;
  holo_grade_category: string | null;
  holo_grade_estimated: boolean | null;
  off_grade?: string | null;
  /** Unicode emoji from the Holo set, or null when nothing matched. */
  emoji: string | null;
  /** OFF category id that matched, 'category', 'llm' or 'human'. */
  emoji_source: string | null;
  serving_quantity_g: number | null;
  serving_size: string | null;
  /** Product names by OFF language code plus "main". */
  names: Record<string, string> | null;
  /** True when the row carries per-100 g nutrition (tiers holo / off_products). */
  has_nutrition: boolean;
  /** Search only: the name that matched the query, in the caller's language when it came from off_product_names. */
  match_name?: string | null;
}

export interface FoodDbDeps {
  /** Any client with `.rpc(name, args)`; tests pass a fake, the fake without `.rpc` resolves to null. */
  supabase?: any;
}

const RPC = 'food_lookup_barcode';

function num(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Shape the jsonb into the typed row; numerics arrive as numbers or numeric strings depending on the driver. */
export function normalizeFoodDbRow(raw: any): FoodDbProduct | null {
  if (!raw || typeof raw !== 'object' || typeof raw.code !== 'string' || typeof raw.tier !== 'string') return null;
  const names = raw.names && typeof raw.names === 'object' && !Array.isArray(raw.names) ? (raw.names as Record<string, string>) : null;
  const categories = Array.isArray(raw.categories) ? raw.categories.filter((c: unknown): c is string => typeof c === 'string') : null;
  return {
    tier: raw.tier as FoodDbTier,
    code: raw.code,
    product_name: typeof raw.product_name === 'string' && raw.product_name.trim() ? raw.product_name.trim() : null,
    brands: typeof raw.brands === 'string' && raw.brands.trim() ? raw.brands.trim() : null,
    quantity: typeof raw.quantity === 'string' && raw.quantity.trim() ? raw.quantity.trim() : null,
    categories,
    energy_kcal: num(raw.energy_kcal),
    energy_kj: num(raw.energy_kj),
    protein: num(raw.protein),
    fat: num(raw.fat),
    sat_fat: num(raw.sat_fat),
    carbs: num(raw.carbs),
    sugars: num(raw.sugars),
    fibre: num(raw.fibre),
    salt: num(raw.salt),
    sodium: num(raw.sodium),
    fvl_pct: num(raw.fvl_pct),
    nova_group: num(raw.nova_group),
    holo_grade: typeof raw.holo_grade === 'string' && /^[A-E]$/.test(raw.holo_grade) ? (raw.holo_grade as FoodDbProduct['holo_grade']) : null,
    holo_score: num(raw.holo_score),
    holo_grade_category: typeof raw.holo_grade_category === 'string' ? raw.holo_grade_category : null,
    holo_grade_estimated: typeof raw.holo_grade_estimated === 'boolean' ? raw.holo_grade_estimated : null,
    off_grade: typeof raw.off_grade === 'string' ? raw.off_grade : null,
    emoji: typeof raw.emoji === 'string' && raw.emoji ? raw.emoji : null,
    emoji_source: typeof raw.emoji_source === 'string' ? raw.emoji_source : null,
    serving_quantity_g: num(raw.serving_quantity_g),
    serving_size: typeof raw.serving_size === 'string' && raw.serving_size.trim() ? raw.serving_size.trim() : null,
    names,
    has_nutrition: raw.has_nutrition === true,
    ...(typeof raw.match_name === 'string' && raw.match_name.trim() ? { match_name: raw.match_name.trim() } : {}),
  };
}

/**
 * Best product name for a locale: the product's name in that language, else
 * the name OFF shows by default ("main"), else the row's product_name.
 */
export function foodDbName(row: FoodDbProduct, locale?: string | null): string | null {
  const lang = (locale || '').toLowerCase().split(/[-_]/)[0];
  const offLang = lang === 'ua' ? 'uk' : lang; // app locale 'ua' is OFF 'uk'
  return (offLang && row.names?.[offLang]) || row.names?.main || row.product_name || null;
}

/**
 * Look a barcode up in Holo's product base. Null when the code is not a GTIN,
 * is unknown, or the database is unreachable (callers fall through to the live
 * API; this never throws).
 */
export async function lookupFoodDb(barcode: string, deps: FoodDbDeps = {}): Promise<FoodDbProduct | null> {
  const db = deps.supabase ?? defaultSupabase;
  if (!barcode || typeof db?.rpc !== 'function') return null;
  const digits = barcode.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 14) return null;
  try {
    const { data, error } = await db.rpc(RPC, { p_code: digits });
    if (error) {
      logger.warn({ rpc: RPC, code: error.code, message: error.message }, 'food db lookup failed; falling through to live lookup');
      return null;
    }
    return normalizeFoodDbRow(data);
  } catch (err: any) {
    logger.warn({ rpc: RPC, message: err?.message }, 'food db lookup threw; falling through to live lookup');
    return null;
  }
}

const SEARCH_RPC = 'food_search_products';

export interface FoodDbSearchOptions extends FoodDbDeps {
  /** App locale ('ua', 'uk', 'de-DE'…); the RPC maps 'ua' to OFF 'uk'. */
  language?: string | null;
  /** 1–50, default 20. */
  limit?: number;
}

/**
 * Typed search over Holo's product base. Rows come back ranked by the RPC
 * (prefix in the caller's language, pack-name prefix, then word matches) and
 * always carry all four per-100 g values. Empty on a short query, an unknown
 * RPC (migration not applied yet) or an unreachable database; this never
 * throws, callers still have FatSecret and the catalog. The query text is not
 * logged (B4.7).
 */
export async function searchFoodDb(query: string, opts: FoodDbSearchOptions = {}): Promise<FoodDbProduct[]> {
  const db = opts.supabase ?? defaultSupabase;
  const q = (query ?? '').trim().slice(0, 80);
  if (q.length < 2 || typeof db?.rpc !== 'function') return [];
  const lang = (opts.language || '').toLowerCase().split(/[-_]/)[0] || null;
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 20), 1), 50);
  try {
    const { data, error } = await db.rpc(SEARCH_RPC, { p_query: q, p_lang: lang, p_limit: limit });
    if (error) {
      logger.warn({ rpc: SEARCH_RPC, code: error.code, message: error.message }, 'food db search failed; answering from other sources');
      return [];
    }
    if (!Array.isArray(data)) return [];
    return data.map(normalizeFoodDbRow).filter((row): row is FoodDbProduct => row !== null && row.has_nutrition);
  } catch (err: any) {
    logger.warn({ rpc: SEARCH_RPC, message: err?.message }, 'food db search threw; answering from other sources');
    return [];
  }
}
