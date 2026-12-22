/**
 * Grounding: a name or a barcode → a database food with per-100 g values (B4.3 §1).
 *
 * Lookup order per item:
 *   barcode → foods_cache → off_products / OFF → FatSecret find_id_for_barcode → food.get
 *   name    → foods_cache by normalised name → FatSecret foods.search → food.get
 *             → ingredient_catalog whole-alias match (catalog.ts) when
 *               FatSecret is off, fails or finds nothing
 *             → Holo product base (food_search_products, ~2.66 M rows) last,
 *               using the caller's language plus catalog aliases so a typed
 *               "халумі" still hits the English/German/French pack names
 * No match → `unmatched` (the UI forces the user to pick). Nothing here ever
 * invents a value: a food without kcal in the database stays unmatched.
 *
 * foods_cache holds per-100 g values only and is refetched after 30 days. OFF
 * rows are always cached (ODbL, attributed). FatSecret rows are cached only
 * when FATSECRET_STORABLE_NUTRITION=true (see config.ts).
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { foodDbName, searchFoodDb, type FoodDbProduct, type FoodDbSearchOptions } from '../services/foodDbService.js';
import { normalizeBarcode } from './barcode.js';
import { per100Consistent } from './math.js';
import * as catalog from './catalog.js';
import { FOODS_CACHE_DAYS, fatsecretConfig, fatsecretConfigured } from './config.js';
import * as fatsecret from './fatsecret.js';
import * as off from './off.js';
import { recordFatSecretFailure, recordGroundOutcome } from './telemetry.js';
import { isGrounded, type DbSource, type Food, type GroundOutcome, type GroundRequest, type GroundedFood } from './types.js';

export interface GroundDeps {
  supabase?: any;
  fatsecret?: Pick<typeof fatsecret, 'searchFoods' | 'getFood' | 'findIdForBarcode'>;
  fatsecretDeps?: fatsecret.FatSecretDeps;
  off?: Pick<typeof off, 'getProductByBarcode'>;
  offDeps?: off.OffDeps;
  catalog?: Pick<typeof catalog, 'matchCatalogName' | 'catalogEnglishTerms'>;
  /** Typed search over Holo's product base; tests stub this. */
  foodDbSearch?: (query: string, opts?: FoodDbSearchOptions) => Promise<FoodDbProduct[]>;
  fatsecretEnabled?: boolean;
  persistFatSecret?: boolean;
  now?: () => Date;
}

function resolve(deps: GroundDeps) {
  return {
    db: deps.supabase ?? defaultSupabase,
    fs: deps.fatsecret ?? fatsecret,
    fsDeps: deps.fatsecretDeps ?? {},
    offClient: deps.off ?? off,
    offDeps: deps.offDeps ?? {},
    catalogClient: deps.catalog ?? catalog,
    foodDbSearch: deps.foodDbSearch ?? searchFoodDb,
    fsEnabled: deps.fatsecretEnabled ?? fatsecretConfigured(),
    persistFs: deps.persistFatSecret ?? fatsecretConfig().persistNutrition,
    now: deps.now ?? (() => new Date()),
  };
}

/** Lower-case, trimmed, single-spaced, diacritics kept (FatSecret handles them per region). */
export function normalizeName(name: string): string {
  return name.toLowerCase().replace(/\s+/g, ' ').trim();
}

interface CacheRow {
  db_source: DbSource;
  db_ref: string;
  name: string;
  kcal_100g: number | null;
  protein_100g: number | null;
  carbs_100g: number | null;
  fat_100g: number | null;
  serving_g: number | null;
  fetched_at: string;
}

function rowToFood(row: CacheRow, barcode: string | null): Food {
  return {
    db_source: row.db_source,
    db_ref: row.db_ref,
    name: row.name,
    brand: null,
    kcal_100g: row.kcal_100g == null ? null : Number(row.kcal_100g),
    protein_100g: row.protein_100g == null ? null : Number(row.protein_100g),
    carbs_100g: row.carbs_100g == null ? null : Number(row.carbs_100g),
    fat_100g: row.fat_100g == null ? null : Number(row.fat_100g),
    serving_g: row.serving_g == null ? null : Number(row.serving_g),
    serving_label: null,
    barcode,
  };
}

function fresh(row: CacheRow, now: Date): boolean {
  const t = new Date(row.fetched_at).getTime();
  return Number.isFinite(t) && now.getTime() - t <= FOODS_CACHE_DAYS * 86_400_000;
}

export async function readFoodsCache(db: any, source: DbSource, ref: string, now: Date): Promise<Food | null> {
  const { data, error } = await db
    .from('foods_cache')
    .select('db_source, db_ref, name, kcal_100g, protein_100g, carbs_100g, fat_100g, serving_g, fetched_at')
    .eq('db_source', source)
    .eq('db_ref', ref)
    .maybeSingle();
  if (error || !data || !fresh(data as CacheRow, now)) return null;
  return rowToFood(data as CacheRow, source === 'off' ? ref : null);
}

export async function readFoodsCacheByName(db: any, name: string, now: Date): Promise<Food | null> {
  const { data, error } = await db
    .from('foods_cache')
    .select('db_source, db_ref, name, kcal_100g, protein_100g, carbs_100g, fat_100g, serving_g, fetched_at')
    .ilike('name', name)
    .order('fetched_at', { ascending: false })
    .limit(1);
  const row = (data as CacheRow[] | null)?.[0];
  if (error || !row || !fresh(row, now)) return null;
  return rowToFood(row, null);
}

export async function writeFoodsCache(db: any, food: Food, now: Date): Promise<void> {
  await db.from('foods_cache').upsert(
    {
      db_source: food.db_source,
      db_ref: food.db_ref,
      name: food.name,
      kcal_100g: food.kcal_100g,
      protein_100g: food.protein_100g,
      carbs_100g: food.carbs_100g,
      fat_100g: food.fat_100g,
      serving_g: food.serving_g,
      fetched_at: now.toISOString(),
    },
    { onConflict: 'db_source,db_ref' },
  );
}

function matched(food: GroundedFood, via: Extract<GroundOutcome, { status: 'matched' }>['via']): GroundOutcome {
  recordGroundOutcome('matched', via);
  return { status: 'matched', food, via };
}

function unmatched(reason: Extract<GroundOutcome, { status: 'unmatched' }>['reason']): GroundOutcome {
  recordGroundOutcome('unmatched', null, reason);
  return { status: 'unmatched', reason };
}

export async function groundByBarcode(req: GroundRequest, deps: GroundDeps = {}): Promise<GroundOutcome> {
  const { db, fs, fsDeps, offClient, offDeps, fsEnabled, persistFs, now } = resolve(deps);
  const code = normalizeBarcode(req.barcode);
  if (!code) return unmatched('no_match');

  const cached = await readFoodsCache(db, 'off', code.raw, now());
  if (isGrounded(cached)) return matched(cached, 'cache');

  let softReason: Extract<GroundOutcome, { status: 'unmatched' }>['reason'] = 'no_match';
  const offResult = await offClient.getProductByBarcode(code.raw, req.userId, offDeps);
  if (offResult.status === 'found') {
    if (isGrounded(offResult.food)) {
      if (offResult.via === 'network') await writeFoodsCache(db, offResult.food, now()).catch(() => undefined);
      return matched(offResult.food, offResult.via === 'network' ? 'off' : offResult.via);
    }
    softReason = 'no_nutrition';
  } else if (offResult.status === 'rate_limited') {
    softReason = 'rate_limited';
  } else if (offResult.status === 'unavailable') {
    softReason = 'provider_unavailable';
  }

  if (!fsEnabled) return unmatched(softReason);

  try {
    const cachedFs = persistFs ? await findCachedFatSecretForBarcode(db, code.gtin13, now()) : null;
    if (cachedFs) return matched(cachedFs, 'cache');

    const id = await fs.findIdForBarcode(code.gtin13, { region: req.region, language: req.language }, fsDeps);
    if (!id) return unmatched(softReason);
    const food = await fs.getFood(id, { region: req.region, language: req.language }, fsDeps);
    if (!isGrounded(food)) return unmatched(food ? 'no_nutrition' : softReason);
    const withBarcode: GroundedFood = { ...food, barcode: code.raw };
    if (persistFs) {
      await writeFoodsCache(db, withBarcode, now()).catch(() => undefined);
      const link: Food = { ...withBarcode, db_ref: `gtin:${code.gtin13}`, name: food.db_ref, kcal_100g: null, protein_100g: null, carbs_100g: null, fat_100g: null, serving_g: null };
      await writeFoodsCache(db, link, now()).catch(() => undefined);
    }
    return matched(withBarcode, 'fatsecret');
  } catch (err) {
    if (err instanceof fatsecret.FatSecretError && err.kind === 'not_configured') return unmatched(softReason);
    recordFatSecretFailure('ground_barcode', err instanceof fatsecret.FatSecretError ? err.kind : 'unknown', err instanceof fatsecret.FatSecretError ? err.code ?? null : null);
    return unmatched('provider_unavailable');
  }
}

/**
 * With storable nutrition enabled the FatSecret row for a barcode is cached under
 * `fatsecret:<food_id>`; the barcode → id link lives in a second row keyed
 * `fatsecret:gtin:<gtin13>` whose name is the food id (food_id is storable).
 */
async function findCachedFatSecretForBarcode(db: any, gtin13: string, now: Date): Promise<GroundedFood | null> {
  const link = await readFoodsCache(db, 'fatsecret', `gtin:${gtin13}`, now);
  if (!link) return null;
  const food = await readFoodsCache(db, 'fatsecret', link.name, now);
  return isGrounded(food) ? food : null;
}

/** Words that mark a lighter variant than the plain food the user named. */
const LIGHTER_MARKERS = [
  'light', 'lite', 'fat free', 'fat-free', 'nonfat', 'non-fat', 'low fat', 'low-fat', 'reduced fat', 'reduced-fat',
  'skim', 'skimmed', 'diet', 'sugar free', 'sugar-free', 'no sugar', 'zero', '0%', 'unsweetened', 'low calorie', 'low-calorie',
];

/** Sugar substitutes: sold by weight as near-zero blends, so a sugar-based hit is the wrong food. */
const SWEETENER_MARKERS = ['stevia', 'erythritol', 'xylitol', 'sucralose', 'aspartame', 'saccharin', 'monk fruit', 'allulose', 'sweetener'];

function isSweetenerQuery(q: string): boolean {
  return SWEETENER_MARKERS.some((m) => q.includes(m)) && !/\bsugar\b/.test(q.replace(/sugar[\s-]free/g, ''));
}

function tokens(name: string): string[] {
  return normalizeName(name).split(/[\s,()/]+/).filter(Boolean);
}

/**
 * Which of the search hits stands for the food the user named.
 *
 * The first hit with values used to win, so "whipped cream" could land on a
 * fat-free aerosol topping one tap and real cream the next. Hits are scored by
 * how much of the query their name covers, then penalised for extra words
 * (more specific variants), for lighter/diet markers the query did not ask
 * for, for being a brand rather than a generic, and for kcal that disagree
 * with the hit's own macros (a kJ figure filed as kcal, a missing fat). Ties go
 * to the hit whose kcal per 100 g sits closest to the tied hits' median, then
 * to the provider's order: neither the richest nor the leanest variant
 * (Mariia, 20 Oct: no systematic over- or underestimate).
 * A sweetener the user named is the exception: hits lose a point per 100 kcal
 * and ties go to the lighter one, so "stevia" is not counted as a sugar blend
 * unless the query says sugar; polyols disagree with Atwater by design, so the
 * macro check is skipped for them. Hits without usable values are never picked.
 */
export const INCONSISTENT_HIT_PENALTY = 4;

export function pickSearchHit(query: string, hits: readonly Food[]): GroundedFood | null {
  const grounded = hits.filter(isGrounded);
  if (grounded.length === 0) return null;
  const q = normalizeName(query);
  const queryTokens = new Set(tokens(q));
  const queryIsLighter = LIGHTER_MARKERS.some((m) => q.includes(m));
  const sweetener = isSweetenerQuery(q);

  const score = (food: GroundedFood): number => {
    const n = normalizeName(food.name);
    const hitTokens = tokens(n);
    const overlap = hitTokens.filter((t) => queryTokens.has(t)).length;
    const coverage = queryTokens.size ? overlap / queryTokens.size : 0;
    const extra = hitTokens.length - overlap;
    let s = coverage * 10 - extra * 0.5;
    if (sweetener) s -= food.kcal_100g / 100;
    else if (!queryIsLighter && LIGHTER_MARKERS.some((m) => n.includes(m))) s -= 5;
    if (food.brand) s -= 2;
    if (!sweetener && !per100Consistent(food)) s -= INCONSISTENT_HIT_PENALTY;
    return s;
  };

  const scored = grounded.map((food, order) => ({ food, order, score: score(food) }));
  const best = Math.max(...scored.map((h) => h.score));
  const tied = scored.filter((h) => h.score === best);
  if (sweetener) return tied.sort((a, b) => a.food.kcal_100g - b.food.kcal_100g || a.order - b.order)[0].food;
  const kcals = tied.map((h) => h.food.kcal_100g).sort((a, b) => a - b);
  const mid = kcals.length / 2;
  const median = kcals.length % 2 ? kcals[Math.floor(mid)] : (kcals[mid - 1] + kcals[mid]) / 2;
  return tied.sort((a, b) => Math.abs(a.food.kcal_100g - median) - Math.abs(b.food.kcal_100g - median) || a.order - b.order)[0].food;
}

/**
 * Holo's product base for a typed or identified name. Most of the 2.66 M
 * products carry English / German / French pack names, so a short list in the
 * caller's language is filled from the catalog's English aliases. The name
 * the user sees is the matched locale name when the RPC returned one.
 */
async function foodFromHoloDb(
  name: string,
  language: string | null | undefined,
  db: any,
  foodDbSearch: (query: string, opts?: FoodDbSearchOptions) => Promise<FoodDbProduct[]>,
  catalogClient: Pick<typeof catalog, 'matchCatalogName' | 'catalogEnglishTerms'>,
): Promise<GroundedFood | null> {
  let rows: FoodDbProduct[] = await foodDbSearch(name, { language, limit: 8, supabase: db }).catch(() => []);
  if (rows.length < 4 && language && typeof catalogClient.catalogEnglishTerms === 'function') {
    const terms = await catalogClient.catalogEnglishTerms(name, { supabase: db, language }).catch(() => []);
    for (const term of terms) {
      const more = await foodDbSearch(term, { language: 'en', limit: 8, supabase: db }).catch(() => []);
      for (const row of more) if (!rows.some((r) => r.code === row.code)) rows.push(row);
      if (rows.length >= 8) break;
    }
  }
  const foods: GroundedFood[] = [];
  for (const row of rows) {
    const food = off.mapFoodDbProduct(row, row.code);
    if (!isGrounded(food)) continue;
    const localeName = row.match_name || foodDbName(row, language);
    foods.push(localeName ? { ...food, name: localeName } : food);
  }
  return pickSearchHit(name, foods);
}

export async function groundByName(req: GroundRequest, deps: GroundDeps = {}): Promise<GroundOutcome> {
  const { db, fs, fsDeps, fsEnabled, persistFs, now, catalogClient, foodDbSearch } = resolve(deps);
  const name = req.name ? normalizeName(req.name) : '';
  if (name.length < 2) return unmatched('no_match');

  const cached = await readFoodsCacheByName(db, name, now());
  if (isGrounded(cached)) return matched(cached, 'cache');

  // The catalog is a whole-alias match on generic foods, so when it knows the
  // name it beats a fuzzy pick among branded packs (raw shrimp for "fried
  // shrimp", a light dressing for a cream sauce) and costs no product search.
  const orCatalogThenHolo = async (reason: Extract<GroundOutcome, { status: 'unmatched' }>['reason']): Promise<GroundOutcome> => {
    const local = await catalogClient.matchCatalogName(name, { supabase: db, language: req.language }).catch(() => null);
    if (local) return matched(local, 'catalog');
    const holo = await foodFromHoloDb(name, req.language, db, foodDbSearch, catalogClient);
    return holo ? matched(holo, 'holo_db') : unmatched(reason);
  };

  if (!fsEnabled) return orCatalogThenHolo('provider_unavailable');

  try {
    const hits = await fs.searchFoods(name, { region: req.region, language: req.language, maxResults: 5 }, fsDeps);
    if (hits.length === 0) return orCatalogThenHolo('no_match');

    let food: Food | null = pickSearchHit(name, hits);
    if (!food) {
      // Search gave ids without usable servings (basic scope); one food.get resolves it.
      food = await fs.getFood(hits[0].db_ref, { region: req.region, language: req.language }, fsDeps);
    }
    if (!isGrounded(food)) return orCatalogThenHolo('no_nutrition');
    if (persistFs) await writeFoodsCache(db, food, now()).catch(() => undefined);
    return matched(food, 'fatsecret');
  } catch (err) {
    // The catalog answers, but the failure is recorded: a silent fallback hid error 21 for days.
    recordFatSecretFailure('ground_name', err instanceof fatsecret.FatSecretError ? err.kind : 'unknown', err instanceof fatsecret.FatSecretError ? err.code ?? null : null);
    return orCatalogThenHolo('provider_unavailable');
  }
}

/** Barcode first when present, then name. */
export async function ground(req: GroundRequest, deps: GroundDeps = {}): Promise<GroundOutcome> {
  if (req.barcode) {
    const byBarcode = await groundByBarcode(req, deps);
    if (byBarcode.status === 'matched') return byBarcode;
    if (!req.name) return byBarcode;
  }
  return groundByName(req, deps);
}
