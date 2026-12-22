/**
 * Local nutrition source: public.ingredient_catalog rows that carry all four
 * per-100 g values. Those values were copied from USDA FoodData Central rows in
 * public.products by scripts/buildIngredientCatalog.ts; the model that wrote the
 * catalog's names and translations never supplied a number. Aliases cover the
 * 15 app languages (search_i18n, folded by utils/ingredientSearchText.ts).
 *
 * Used when FatSecret is not configured, fails or has no match:
 *   searchCatalog     typed search, ranked like search_ingredients_by_name
 *   matchCatalogName  grounding by name; whole-alias matches only, so a recipe
 *                     line is never computed from a loose substring hit
 *   getCatalogFood    re-grounding a logged item by db_ref (= canonical_key)
 *
 * The usable rows (~990) are held in memory for an hour.
 *
 * The aliases of every row (nutrition or not, ~1150) double as a small
 * dictionary: catalogEnglishTerms turns "халумі" into "halloumi" so the
 * product-base search (services/foodDbService.ts) finds the 600 halloumi
 * products that only carry English, German or French names.
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { normalizeIngredientText } from '../utils/ingredientSearchText.js';
import type { GroundedFood } from './types.js';

const COLUMNS = 'canonical_key, name_en, name_i18n, search_i18n, popularity_rank, kcal_per_100g, protein_per_100g, fat_per_100g, carbs_per_100g';
const TTL_MS = 60 * 60 * 1000;

export interface CatalogRow {
  canonical_key: string;
  name_en: string;
  name_i18n: Record<string, string> | null;
  search_i18n: Record<string, string> | null;
  popularity_rank: number | null;
  kcal_per_100g: number | string | null;
  protein_per_100g: number | string | null;
  fat_per_100g: number | string | null;
  carbs_per_100g: number | string | null;
}

interface Entry {
  key: string;
  nameEn: string;
  names: Record<string, string>;
  aliases: Record<string, string>;
  rank: number;
  per100: { kcal_100g: number; protein_100g: number; carbs_100g: number; fat_100g: number };
}

interface Index {
  at: number;
  entries: Entry[];
  byKey: Map<string, Entry>;
  byAlias: Map<string, Entry>;
  /** Per language: "paprika" is the spice in English and the vegetable in German. */
  byLangAlias: Map<string, Map<string, Entry>>;
}

/** The API returns at most 1000 rows per request, so a longer table is read in pages. */
const PAGE = 1000;

async function readAll<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[] | null> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error || !Array.isArray(data)) return null;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

let index: Index | null = null;

function num(v: number | string | null | undefined): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function toEntry(row: CatalogRow): Entry | null {
  const kcal = num(row.kcal_per_100g);
  const protein = num(row.protein_per_100g);
  const carbs = num(row.carbs_per_100g);
  const fat = num(row.fat_per_100g);
  if (kcal == null || protein == null || carbs == null || fat == null || !row.canonical_key) return null;
  return {
    key: row.canonical_key,
    nameEn: row.name_en,
    names: row.name_i18n ?? {},
    aliases: row.search_i18n ?? {},
    rank: row.popularity_rank ?? 1000,
    per100: { kcal_100g: kcal, protein_100g: protein, carbs_100g: carbs, fat_100g: fat },
  };
}

export function buildIndex(rows: readonly CatalogRow[], at: number = Date.now()): Index {
  const entries = rows
    .map(toEntry)
    .filter((e): e is Entry => e !== null)
    .sort((a, b) => a.rank - b.rank || a.key.localeCompare(b.key));
  const byKey = new Map<string, Entry>();
  const byAlias = new Map<string, Entry>();
  const byLangAlias = new Map<string, Map<string, Entry>>();
  const add = (map: Map<string, Entry>, alias: string, e: Entry) => {
    if (alias && !map.has(alias)) map.set(alias, e);
  };
  for (const e of entries) {
    byKey.set(e.key, e);
    add(byAlias, normalizeIngredientText(e.nameEn), e);
    for (const [lang, text] of Object.entries(e.aliases)) {
      if (!byLangAlias.has(lang)) byLangAlias.set(lang, new Map());
      for (const alias of String(text ?? '').split('|')) {
        add(byAlias, alias, e);
        add(byLangAlias.get(lang)!, alias, e);
      }
    }
  }
  return { at, entries, byKey, byAlias, byLangAlias };
}

async function load(db: any): Promise<Index | null> {
  if (index && Date.now() - index.at < TTL_MS) return index;
  try {
    const data = await readAll<CatalogRow>((from, to) =>
      db
        .from('ingredient_catalog')
        .select(COLUMNS)
        .not('kcal_per_100g', 'is', null)
        .not('protein_per_100g', 'is', null)
        .not('fat_per_100g', 'is', null)
        .not('carbs_per_100g', 'is', null)
        .order('canonical_key')
        .range(from, to),
    );
    if (data && data.length > 0) index = buildIndex(data);
  } catch {
    // Keep the previous index (or none): a failed read means "no catalog match", never an error.
  }
  return index;
}

interface AliasEntry {
  nameEn: string;
  aliases: Record<string, string>;
}

let aliasIndex: { at: number; entries: AliasEntry[] } | null = null;

/** Every row's aliases, nutrition or not; only names, so a separate, smaller read. */
async function loadAliases(db: any): Promise<AliasEntry[]> {
  if (aliasIndex && Date.now() - aliasIndex.at < TTL_MS) return aliasIndex.entries;
  try {
    const data = await readAll<Pick<CatalogRow, 'name_en' | 'search_i18n'>>((from, to) =>
      db.from('ingredient_catalog').select('name_en, search_i18n').order('canonical_key').range(from, to),
    );
    if (data && data.length > 0) {
      aliasIndex = {
        at: Date.now(),
        entries: data
          .filter((r) => typeof r.name_en === 'string' && r.name_en)
          .map((r) => ({ nameEn: r.name_en, aliases: r.search_i18n ?? {} })),
      };
    }
  } catch {
    // Keep the previous list (or none): no translation, the search still runs in the typed language.
  }
  return aliasIndex?.entries ?? [];
}

/** Tests only. */
export function resetCatalogCache(): void {
  index = null;
  aliasIndex = null;
}

/** The catalog stores Ukrainian under the app code 'ua'; i18n may report ISO 'uk'. */
function catalogLang(language?: string | null): string {
  const code = (language ?? '').slice(0, 2).toLowerCase();
  return code === 'uk' ? 'ua' : code || 'en';
}

function catalogFood(e: Entry, language?: string | null): GroundedFood {
  const lang = catalogLang(language);
  return {
    db_source: 'catalog',
    db_ref: e.key,
    name: (lang && e.names[lang]) || e.names.en || e.nameEn,
    brand: null,
    ...e.per100,
    serving_g: null,
    serving_label: null,
    barcode: null,
  };
}

export interface CatalogOptions {
  supabase?: any;
  language?: string | null;
}

/** Ranked typed search: whole alias, then alias prefix, then substring; the caller's language before English. */
export async function searchCatalog(q: string, max: number, opts: CatalogOptions = {}): Promise<GroundedFood[]> {
  const term = normalizeIngredientText(q);
  if (term.length < 2) return [];
  const idx = await load(opts.supabase ?? defaultSupabase);
  if (!idx) return [];
  const lang = catalogLang(opts.language);
  const scored: Array<{ e: Entry; score: number }> = [];
  for (const e of idx.entries) {
    const local = e.aliases[lang] ?? '';
    const en = e.aliases.en ?? '';
    const score =
      `|${local}|`.includes(`|${term}|`) ? 6
        : `|${en}|`.includes(`|${term}|`) ? 5
          : `|${local}`.includes(`|${term}`) ? 4
            : `|${en}`.includes(`|${term}`) ? 3
              : local.includes(term) ? 2
                : en.includes(term) ? 1
                  : 0;
    if (score > 0) scored.push({ e, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, max).map(({ e }) => catalogFood(e, lang));
}

/**
 * English search terms for a word typed in another language: the English alias
 * of every catalog row whose alias in the caller's language is the typed text
 * (first) or starts with it. At most three, none when the caller types English
 * or nothing matches. Names only, never numbers.
 */
export async function catalogEnglishTerms(q: string, opts: CatalogOptions = {}): Promise<string[]> {
  const lang = catalogLang(opts.language);
  if (lang === 'en') return [];
  const term = normalizeIngredientText(q);
  if (term.length < 2) return [];
  const entries = await loadAliases(opts.supabase ?? defaultSupabase);
  const scored: Array<{ en: string; score: number }> = [];
  for (const e of entries) {
    const local = e.aliases[lang] ?? '';
    if (!local) continue;
    const score = `|${local}|`.includes(`|${term}|`) ? 2 : `|${local}`.includes(`|${term}`) ? 1 : 0;
    if (score === 0) continue;
    const en = (e.aliases.en ?? '').split('|')[0] || normalizeIngredientText(e.nameEn);
    if (en && en !== term) scored.push({ en, score });
  }
  scored.sort((a, b) => b.score - a.score || a.en.length - b.en.length);
  return [...new Set(scored.map((s) => s.en))].slice(0, 3);
}

function variants(name: string): string[] {
  const out = [name, name.replace(/ies$/, 'y'), name.replace(/es$/, ''), name.replace(/s$/, ''), `${name}s`, `${name}es`, name.replace(/y$/, 'ies')];
  return [...new Set(out)].filter((v) => v.length >= 2);
}

/**
 * Grounding by name: a whole alias in the caller's language first, then in any
 * language, with simple plural variants; otherwise null.
 */
export async function matchCatalogName(name: string, opts: CatalogOptions = {}): Promise<GroundedFood | null> {
  const base = normalizeIngredientText(name);
  if (base.length < 2) return null;
  const idx = await load(opts.supabase ?? defaultSupabase);
  if (!idx) return null;
  const local = opts.language ? idx.byLangAlias.get(catalogLang(opts.language)) : undefined;
  if (local) {
    for (const v of variants(base)) {
      const hit = local.get(v);
      if (hit) return catalogFood(hit, opts.language);
    }
  }
  for (const v of variants(base)) {
    const hit = idx.byAlias.get(v);
    if (hit) return catalogFood(hit, opts.language);
  }
  return null;
}

export async function getCatalogFood(key: string, opts: CatalogOptions = {}): Promise<GroundedFood | null> {
  const idx = await load(opts.supabase ?? defaultSupabase);
  const hit = idx?.byKey.get(key);
  return hit ? catalogFood(hit, opts.language) : null;
}
