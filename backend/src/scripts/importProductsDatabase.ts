/**
 * ONE-TIME import: seed the `products` table from Open Food Facts +
 * USDA FoodData Central generic foods.
 *
 * ⚠️ This script is NEVER run automatically. Run it yourself once the
 * `20260727100000_create_products_table.sql` migration has been applied:
 *
 *   cd backend
 *   npm run products:import                # both sources
 *   npm run products:import -- --source=usda
 *   npm run products:import -- --source=off
 *   npm run products:import -- --dry-run   # fetch + dedupe, no DB writes
 *
 * Options:
 *   --source=all|usda|off   which sources to import (default: all)
 *   --usda-pages=N          USDA pages of 200 foods each (default: 25)
 *   --off-pages=N           OFF pages of 100 products each (default: 20)
 *   --dry-run               don't write to the database
 *
 * Required env (backend/.env):
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *   USDA_FDC_API_KEY  (free key from https://fdc.nal.usda.gov/api-key-signup.html;
 *                      falls back to DEMO_KEY with very low rate limits)
 *
 * Deduplication: rows are deduplicated by normalized name (lowercase,
 * diacritics stripped, collapsed whitespace). USDA is imported first and
 * wins on conflicts; existing rows in the table are never overwritten
 * (upsert with ignoreDuplicates).
 */

import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';

dotenv.config();

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

// OFF's CDN returns 503 for non-Mozilla user agents, so keep the Mozilla prefix.
const USER_AGENT = 'Mozilla/5.0 (Macintosh) HoloFridge/1.0 (products import script)';
const UPSERT_BATCH_SIZE = 500;

interface ProductRow {
  name: string;
  name_normalized: string;
  category: string;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
  source: 'off' | 'usda' | 'internal';
}

// --------------- CLI args ---------------

function getArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : undefined;
}

const SOURCE = (getArg('source') ?? 'all') as 'all' | 'usda' | 'off';
const USDA_PAGES = parseInt(getArg('usda-pages') ?? '25', 10);
const OFF_PAGES = parseInt(getArg('off-pages') ?? '20', 10);
const DRY_RUN = process.argv.includes('--dry-run');

// --------------- Helpers ---------------

/**
 * Must stay in sync with the normalization contract of
 * public.products.name_normalized (see migration comment).
 */
function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toNumber(value: unknown): number | null {
  const n = typeof value === 'string' ? parseFloat(value) : (value as number);
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

/**
 * Keyword-based mapping into the app's inventory categories
 * (frontend/src/config/constants.ts INVENTORY_CATEGORIES values).
 */
const CATEGORY_KEYWORDS: Array<[string, string[]]> = [
  ['dairy_eggs', ['milk', 'cheese', 'yogurt', 'yoghurt', 'butter', 'cream', 'egg', 'kefir', 'quark', 'skyr', 'curd']],
  ['meat_fish_protein', ['beef', 'pork', 'chicken', 'turkey', 'lamb', 'veal', 'fish', 'salmon', 'tuna', 'shrimp', 'ham', 'bacon', 'sausage', 'salami', 'tofu', 'tempeh', 'duck', 'cod', 'herring', 'meat']],
  ['vegetables_fruits', ['apple', 'banana', 'orange', 'berry', 'berries', 'grape', 'melon', 'peach', 'pear', 'plum', 'tomato', 'cucumber', 'carrot', 'onion', 'garlic', 'potato', 'pepper', 'cabbage', 'lettuce', 'spinach', 'broccoli', 'mushroom', 'lemon', 'lime', 'avocado', 'fruit', 'vegetable', 'salad greens', 'kale', 'zucchini', 'squash', 'pumpkin', 'mango', 'pineapple', 'kiwi', 'cherry', 'apricot']],
  ['grains_bakery', ['bread', 'bagel', 'croissant', 'bun', 'roll', 'baguette', 'toast', 'muffin', 'tortilla', 'pita']],
  ['grains_pasta', ['rice', 'pasta', 'spaghetti', 'macaroni', 'noodle', 'oat', 'cereal', 'flour', 'quinoa', 'couscous', 'bulgur', 'barley', 'buckwheat', 'grain', 'wheat', 'corn meal']],
  ['legumes_beans', ['bean', 'lentil', 'chickpea', 'pea', 'soybean', 'edamame']],
  ['fats_oils', ['oil', 'margarine', 'lard', 'shortening', 'ghee']],
  ['oils_vinegar_sauces', ['vinegar', 'sauce', 'ketchup', 'mayonnaise', 'mustard', 'dressing', 'soy sauce', 'pesto']],
  ['spices_seasonings', ['salt', 'pepper spice', 'spice', 'seasoning', 'herb', 'cinnamon', 'paprika', 'oregano', 'basil', 'thyme', 'curry powder', 'vanilla']],
  ['baking', ['sugar', 'yeast', 'baking powder', 'baking soda', 'cocoa powder', 'honey', 'syrup']],
  ['canned_goods_jars', ['canned', 'pickled', 'in brine', 'preserve', 'jam', 'marmalade']],
  ['drinks', ['juice', 'water', 'soda', 'cola', 'tea', 'coffee', 'drink', 'beverage', 'smoothie', 'lemonade']],
  ['sweets_snacks', ['chocolate', 'candy', 'cookie', 'biscuit', 'cake', 'ice cream', 'chips', 'crackers', 'snack', 'popcorn', 'pastry', 'wafer', 'gum', 'pudding']],
];

function categorize(name: string): string {
  const lower = ` ${normalizeName(name)} `;
  for (const [category, keywords] of CATEGORY_KEYWORDS) {
    for (const keyword of keywords) {
      if (lower.includes(keyword)) return category;
    }
  }
  return 'other';
}

// --------------- USDA FoodData Central ---------------

/** USDA nutrient numbers: 208 = Energy (kcal), 203 = Protein, 204 = Fat, 205 = Carbs */
function usdaNutrient(food: any, number: string): number | null {
  const nutrient = (food.foodNutrients ?? []).find(
    (n: any) => String(n.number ?? n.nutrient?.number) === number,
  );
  return toNumber(nutrient?.amount);
}

async function fetchUsdaFoods(): Promise<ProductRow[]> {
  const apiKey = process.env.USDA_FDC_API_KEY || process.env.USDA_API_KEY || 'DEMO_KEY';
  if (apiKey === 'DEMO_KEY') {
    console.warn('⚠️  USDA_FDC_API_KEY / USDA_API_KEY not set — using DEMO_KEY (heavily rate limited).');
  }

  const rows: ProductRow[] = [];

  for (let page = 1; page <= USDA_PAGES; page++) {
    const url =
      `https://api.nal.usda.gov/fdc/v1/foods/list?api_key=${encodeURIComponent(apiKey)}` +
      `&dataType=${encodeURIComponent('Foundation,SR Legacy')}&pageSize=200&pageNumber=${page}` +
      `&sortBy=fdcId&sortOrder=asc`;

    const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
    if (!response.ok) {
      console.error(`USDA page ${page} failed: ${response.status} ${response.statusText}`);
      if (response.status === 429) {
        console.error('Rate limited — waiting 60s before retrying this page…');
        await sleep(60_000);
        page--;
        continue;
      }
      break;
    }

    const foods = (await response.json()) as any[];
    if (!Array.isArray(foods) || foods.length === 0) break;

    for (const food of foods) {
      const name = String(food.description ?? '').replace(/\s+/g, ' ').trim();
      if (!name) continue;
      const kcal = usdaNutrient(food, '208');
      if (kcal === null) continue; // no energy value → not useful for calorie logging

      rows.push({
        name,
        name_normalized: normalizeName(name),
        category: categorize(name),
        kcal_per_100g: kcal,
        protein_per_100g: usdaNutrient(food, '203'),
        fat_per_100g: usdaNutrient(food, '204'),
        carbs_per_100g: usdaNutrient(food, '205'),
        source: 'usda',
      });
    }

    console.log(`USDA page ${page}/${USDA_PAGES}: ${foods.length} foods (total kept: ${rows.length})`);
    await sleep(1_000);
  }

  return rows;
}

// --------------- Open Food Facts ---------------

async function fetchOffProducts(): Promise<ProductRow[]> {
  const rows: ProductRow[] = [];

  for (let page = 1; page <= OFF_PAGES; page++) {
    const url =
      'https://world.openfoodfacts.org/cgi/search.pl?action=process&json=1' +
      '&sort_by=unique_scans_n&page_size=100' +
      `&page=${page}&fields=product_name,nutriments`;

    // OFF intermittently sheds load with 503 bursts — retry each page with
    // spaced-out attempts, and skip the page (not the whole import) if it
    // still fails.
    let response: Response | null = null;
    for (let attempt = 1; attempt <= 6; attempt++) {
      response = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
      if (response.ok) break;
      console.warn(`OFF page ${page} attempt ${attempt} failed: ${response.status} — retrying…`);
      await sleep(4_000 + Math.random() * 4_000);
    }
    if (!response || !response.ok) {
      console.error(`OFF page ${page} failed after retries: ${response?.status} ${response?.statusText} — skipping page`);
      continue;
    }

    const body: any = await response.json();
    const products: any[] = body.products ?? [];
    if (products.length === 0) break;

    for (const product of products) {
      const name = String(product.product_name ?? '').replace(/\s+/g, ' ').trim();
      if (!name || name.length < 2) continue;
      const nutriments = product.nutriments ?? {};
      const kcal = toNumber(nutriments['energy-kcal_100g']);
      if (kcal === null) continue;

      rows.push({
        name,
        name_normalized: normalizeName(name),
        category: categorize(name),
        kcal_per_100g: kcal,
        protein_per_100g: toNumber(nutriments['proteins_100g']),
        fat_per_100g: toNumber(nutriments['fat_100g']),
        carbs_per_100g: toNumber(nutriments['carbohydrates_100g']),
        source: 'off',
      });
    }

    console.log(`OFF page ${page}/${OFF_PAGES}: ${products.length} products (total kept: ${rows.length})`);
    await sleep(1_500); // be polite to the OFF API
  }

  return rows;
}

// --------------- Main ---------------

async function main() {
  console.log(`Importing products (source=${SOURCE}${DRY_RUN ? ', DRY RUN' : ''})…\n`);

  // USDA first: on duplicate normalized names USDA (curated generic foods)
  // wins over OFF (crowdsourced branded data).
  const fetched: ProductRow[] = [];
  if (SOURCE === 'all' || SOURCE === 'usda') fetched.push(...(await fetchUsdaFoods()));
  if (SOURCE === 'all' || SOURCE === 'off') fetched.push(...(await fetchOffProducts()));

  // Deduplicate by normalized name (first occurrence wins).
  const byNormalizedName = new Map<string, ProductRow>();
  for (const row of fetched) {
    if (!row.name_normalized) continue;
    if (!byNormalizedName.has(row.name_normalized)) {
      byNormalizedName.set(row.name_normalized, row);
    }
  }
  const rows = Array.from(byNormalizedName.values());

  console.log(`\nFetched ${fetched.length} rows → ${rows.length} after dedup by normalized name.`);

  if (DRY_RUN) {
    console.log('Dry run — not writing to the database. Sample:');
    console.log(rows.slice(0, 10));
    return;
  }

  let inserted = 0;
  for (let i = 0; i < rows.length; i += UPSERT_BATCH_SIZE) {
    const batch = rows.slice(i, i + UPSERT_BATCH_SIZE);
    const { error, count } = await supabase
      .from('products')
      .upsert(batch, { onConflict: 'name_normalized', ignoreDuplicates: true, count: 'exact' });

    if (error) {
      console.error(`Batch ${i / UPSERT_BATCH_SIZE + 1} failed:`, error.message);
      continue;
    }
    inserted += count ?? batch.length;
    console.log(`Upserted batch ${i / UPSERT_BATCH_SIZE + 1} (${Math.min(i + UPSERT_BATCH_SIZE, rows.length)}/${rows.length})`);
  }

  console.log(`\nDone. ${inserted} rows written to public.products.`);
}

main().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
