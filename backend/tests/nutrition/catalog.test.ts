/**
 * ingredient_catalog as the local nutrition source: only rows with all four
 * per-100 g values are usable, typed search ranks whole aliases first in the
 * caller's language, and name grounding accepts whole aliases only.
 */

import { catalogEnglishTerms, getCatalogFood, matchCatalogName, resetCatalogCache, searchCatalog, type CatalogRow } from '../../src/nutrition/catalog';

const ROWS: CatalogRow[] = [
  { canonical_key: 'apple', name_en: 'Apple', name_i18n: { en: 'Apple', ua: 'Яблуко' }, search_i18n: { en: 'apple', ua: 'яблуко' }, popularity_rank: 1, kcal_per_100g: null, protein_per_100g: null, fat_per_100g: null, carbs_per_100g: null },
  { canonical_key: 'apples', name_en: 'Apples', name_i18n: { en: 'Apples', ua: 'Яблука' }, search_i18n: { en: 'apples', ua: 'яблука' }, popularity_rank: 5, kcal_per_100g: '48.00', protein_per_100g: '0.27', fat_per_100g: '0.13', carbs_per_100g: '12.76' },
  { canonical_key: 'applejuice', name_en: 'Apple Juice', name_i18n: { en: 'Apple Juice', ua: 'Яблучний сік' }, search_i18n: { en: 'apple juice', ua: 'яблучнии сік' }, popularity_rank: 3, kcal_per_100g: 46, protein_per_100g: 0.1, fat_per_100g: 0.13, carbs_per_100g: 11.3 },
  { canonical_key: 'pineapple', name_en: 'Pineapple', name_i18n: { en: 'Pineapple', ua: 'Ананас' }, search_i18n: { en: 'pineapple', ua: 'ананас' }, popularity_rank: 2, kcal_per_100g: 50, protein_per_100g: 0.54, fat_per_100g: 0.12, carbs_per_100g: 13.12 },
  { canonical_key: 'oliveoil', name_en: 'Olive Oil', name_i18n: { en: 'Olive Oil' }, search_i18n: { en: 'olive oil|extra virgin olive oil' }, popularity_rank: 4, kcal_per_100g: 884, protein_per_100g: 0, fat_per_100g: 100, carbs_per_100g: 0 },
];

function fakeDb(rows: CatalogRow[] = ROWS) {
  const calls = { from: 0 };
  const b: any = {
    select: () => b,
    not: () => b,
    order: () => b,
    range: async () => ({ data: rows.filter((r) => r.kcal_per_100g != null), error: null }),
  };
  return { calls, from: () => (calls.from++, b) };
}

beforeEach(() => resetCatalogCache());

describe('searchCatalog', () => {
  it('skips rows without nutrition and ranks whole alias, then prefix, then substring', async () => {
    const items = await searchCatalog('apple', 10, { supabase: fakeDb() });
    expect(items.map((i) => i.db_ref)).toEqual(['applejuice', 'apples', 'pineapple']);
    expect(items[0]).toMatchObject({ db_source: 'catalog', kcal_100g: 46, protein_100g: 0.1, carbs_100g: 11.3, fat_100g: 0.13, serving_g: null });
  });

  it('matches the caller language and names the food in it', async () => {
    const items = await searchCatalog('Яблука', 10, { supabase: fakeDb(), language: 'ua' });
    expect(items[0]).toMatchObject({ db_ref: 'apples', name: 'Яблука', kcal_100g: 48 });
  });

  it('caps results and ignores one-letter queries', async () => {
    expect(await searchCatalog('apple', 1, { supabase: fakeDb() })).toHaveLength(1);
    expect(await searchCatalog('a', 10, { supabase: fakeDb() })).toEqual([]);
  });

  it('reads the table once and serves later calls from memory', async () => {
    const db = fakeDb();
    await searchCatalog('apple', 10, { supabase: db });
    await searchCatalog('olive', 10, { supabase: db });
    expect(db.calls.from).toBe(1);
  });

  it('answers empty instead of throwing when the table cannot be read', async () => {
    const broken = { from: () => { throw new Error('down'); } };
    expect(await searchCatalog('apple', 10, { supabase: broken })).toEqual([]);
  });
});

describe('matchCatalogName', () => {
  it('accepts a whole alias in any language, with simple plurals', async () => {
    expect((await matchCatalogName('olive oil', { supabase: fakeDb() }))?.db_ref).toBe('oliveoil');
    expect((await matchCatalogName('apple', { supabase: fakeDb() }))?.db_ref).toBe('apples');
    expect((await matchCatalogName('яблука', { supabase: fakeDb() }))?.db_ref).toBe('apples');
  });

  it('never grounds on a substring', async () => {
    expect(await matchCatalogName('oil', { supabase: fakeDb() })).toBeNull();
    expect(await matchCatalogName('apple pie', { supabase: fakeDb() })).toBeNull();
  });

  it("reads a word shared by two languages in the caller's language first", async () => {
    const rows: CatalogRow[] = [
      { canonical_key: 'bellpepper', name_en: 'Bell Pepper', name_i18n: { en: 'Bell Pepper', de: 'Paprika' }, search_i18n: { en: 'bell pepper', de: 'paprika' }, popularity_rank: 1, kcal_per_100g: 26, protein_per_100g: 0.99, fat_per_100g: 0.3, carbs_per_100g: 6.03 },
      { canonical_key: 'paprika', name_en: 'Paprika', name_i18n: { en: 'Paprika', de: 'Paprikapulver' }, search_i18n: { en: 'paprika', de: 'paprikapulver' }, popularity_rank: 2, kcal_per_100g: 282, protein_per_100g: 14.14, fat_per_100g: 12.89, carbs_per_100g: 53.99 },
    ];
    expect((await matchCatalogName('Paprika', { supabase: fakeDb(rows), language: 'de' }))?.db_ref).toBe('bellpepper');
    resetCatalogCache();
    expect((await matchCatalogName('Paprika', { supabase: fakeDb(rows), language: 'en' }))?.db_ref).toBe('paprika');
    resetCatalogCache();
    expect((await matchCatalogName('bell pepper', { supabase: fakeDb(rows), language: 'de' }))?.db_ref).toBe('bellpepper');
  });

  it('reads past the 1000 rows the API returns per request', async () => {
    const rows: CatalogRow[] = Array.from({ length: 1205 }, (_, i) => ({
      canonical_key: `food${String(i).padStart(4, '0')}`, name_en: `Food ${i}`, name_i18n: null, search_i18n: { en: `food ${i}` },
      popularity_rank: i, kcal_per_100g: 100, protein_per_100g: 1, fat_per_100g: 1, carbs_per_100g: 20,
    }));
    const ranges: Array<[number, number]> = [];
    const b: any = {
      select: () => b,
      not: () => b,
      order: () => b,
      range: async (from: number, to: number) => (ranges.push([from, to]), { data: rows.slice(from, to + 1), error: null }),
    };
    expect((await matchCatalogName('food 1204', { supabase: { from: () => b } }))?.db_ref).toBe('food1204');
    expect(ranges).toEqual([[0, 999], [1000, 1999]]);
  });
});

describe('catalogEnglishTerms', () => {
  /** Rows without nutrition count here too (halloumi has none), so this fake only filters when `.not()` was chained. */
  function aliasDb(rows: CatalogRow[] = [...ROWS, { canonical_key: 'halloumi', name_en: 'Halloumi', name_i18n: null, search_i18n: { en: 'halloumi|halloumi cheese', ua: 'халумі', de: 'halloumi' }, popularity_rank: 9, kcal_per_100g: null, protein_per_100g: null, fat_per_100g: null, carbs_per_100g: null }]) {
    const calls = { from: 0 };
    let filtered = false;
    const b: any = {
      select: () => b,
      not: () => ((filtered = true), b),
      order: () => b,
      range: async () => ({ data: filtered ? rows.filter((r) => r.kcal_per_100g != null) : rows, error: null }),
    };
    return { calls, from: () => (calls.from++, b) };
  }

  it('turns a typed word into the first English alias of the matching rows, whole alias before prefix', async () => {
    expect(await catalogEnglishTerms('халумі', { supabase: aliasDb(), language: 'uk' })).toEqual(['halloumi']);
    expect(await catalogEnglishTerms('Яблу', { supabase: aliasDb(), language: 'ua' })).toEqual(['apple', 'apples', 'apple juice']);
    expect(await catalogEnglishTerms('Яблука', { supabase: aliasDb(), language: 'ua' })).toEqual(['apples']);
    expect(await catalogEnglishTerms('Яблук', { supabase: aliasDb(), language: 'ua' })).toEqual(['apple', 'apples']);
  });

  it('is empty for English callers, short input, an unknown word or an unreadable table', async () => {
    expect(await catalogEnglishTerms('halloumi', { supabase: aliasDb(), language: 'en' })).toEqual([]);
    expect(await catalogEnglishTerms('я', { supabase: aliasDb(), language: 'ua' })).toEqual([]);
    expect(await catalogEnglishTerms('борщ', { supabase: aliasDb(), language: 'ua' })).toEqual([]);
    resetCatalogCache();
    expect(await catalogEnglishTerms('халумі', { supabase: { from: () => { throw new Error('down'); } }, language: 'ua' })).toEqual([]);
  });

  it('reads the aliases once per hour', async () => {
    const db = aliasDb();
    await catalogEnglishTerms('халумі', { supabase: db, language: 'ua' });
    await catalogEnglishTerms('фета', { supabase: db, language: 'ua' });
    expect(db.calls.from).toBe(1);
  });
});

describe('getCatalogFood', () => {
  it('re-grounds by canonical key and refuses a key without nutrition', async () => {
    expect(await getCatalogFood('oliveoil', { supabase: fakeDb() })).toMatchObject({ db_source: 'catalog', kcal_100g: 884, fat_100g: 100 });
    expect(await getCatalogFood('apple', { supabase: fakeDb() })).toBeNull();
  });
});
