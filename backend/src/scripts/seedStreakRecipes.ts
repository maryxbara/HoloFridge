/**
 * Writes the sixteen streak recipes (recipes/streakRecipes.ts), or with
 * `--set ranks` the eight rank recipes (recipes/rankRecipeRecords.ts), into the
 * library: the photo and its variants, one recipes_raw and recipes_core row each
 * and fifteen translations each, all under fixed ids so the app's reward map
 * points at them before and after a re-run. Every recipe needs its own photo;
 * a missing or shared one stops the run before anything is written.
 *
 * Nutrition is computed here from the pinned source of every ingredient (USDA
 * rows in public.products, Open Food Facts labels by barcode, or a manufacturer
 * label quoted in the record when neither holds the product) and stored as
 * nutrition_source='editorial', which the recipe backfill never overwrites.
 * Nothing is written when a source is missing, a label is quoted on a
 * different basis than the recipe expects, or any language fails the same
 * check the detail page applies.
 *
 * Dry run by default. Nothing is written without `--apply`.
 *
 *   npx tsx src/scripts/seedStreakRecipes.ts                      # validate + nutrition report
 *   npx tsx src/scripts/seedStreakRecipes.ts --apply              # photos, variants, rows
 *   npx tsx src/scripts/seedStreakRecipes.ts --apply --no-images  # rows only, photos already up
 *   npx tsx src/scripts/seedStreakRecipes.ts --set ranks          # the rank recipes, same steps
 *
 * Flags: --set streak|ranks (default streak)  --apply  --no-images
 *        --report PATH (default /tmp/<set>-recipes-<ts>.json)
 */

import { createClient } from '@supabase/supabase-js';
import { createHash } from 'crypto';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { USDA_PRODUCT_COLUMNS, type UsdaProductRow } from '../nutrition/backfill.js';
import type { Per100 } from '../nutrition/math.js';
import { mapOffProduct } from '../nutrition/off.js';
import { RANK_RECIPE_RECORDS, loadRankTranslations } from '../recipes/rankRecipeRecords.js';
import { checkServable, isServable } from '../recipes/servable.js';
import {
  STREAK_RECIPES,
  loadStreakTranslations,
  refKey,
  streakNutrition,
  type StreakNutrition,
  type StreakRecipe,
  type StreakTranslations,
} from '../recipes/streakRecipes.js';
import { ensureRecipeImageVariants } from '../services/recipeImageVariants.js';

type SeedRecipe = Omit<StreakRecipe, 'day'> & { day?: number; rank?: string };

const HERE = dirname(fileURLToPath(import.meta.url));
const PHOTOS_DIR = resolve(HERE, '../../../strake recipes photos');
const BUCKET = 'Recipes Photos';
/** Long edge of the stored original; the largest variant is 1440 wide. */
const MAX_EDGE = 1600;
/** Tried in order until the stored original fits under MAX_BYTES. */
const JPEG_QUALITIES = [80, 76, 72];
const MAX_BYTES = 300 * 1024;
const argv = process.argv.slice(2);
const APPLY = argv.includes('--apply');
const NO_IMAGES = argv.includes('--no-images');
const setIdx = argv.indexOf('--set');
const SET = setIdx !== -1 ? argv[setIdx + 1] : 'streak';
if (SET !== 'streak' && SET !== 'ranks') throw new Error(`--set must be streak or ranks, not ${SET}`);
const RANKS = SET === 'ranks';
const LABEL = RANKS ? 'rank' : 'streak';
const RECIPES: readonly SeedRecipe[] = RANKS ? RANK_RECIPE_RECORDS : STREAK_RECIPES;
const OFF_USER_AGENT = `HoloFridge/1.0 (${LABEL} recipe seed)`;
const reportIdx = argv.indexOf('--report');
const REPORT = reportIdx !== -1 && argv[reportIdx + 1] ? argv[reportIdx + 1] : `/tmp/${LABEL}-recipes-${Date.now()}.json`;

/** "day 3" or "rank commis", for the log. */
function rewardLabel(recipe: SeedRecipe): string {
  return recipe.rank ? `rank ${recipe.rank}` : `day ${recipe.day}`;
}

function rewardTags(recipe: SeedRecipe): string[] {
  return recipe.rank ? ['holo-rank', `holo-rank-${recipe.rank}`] : ['holo-streak', `holo-streak-day-${recipe.day}`];
}

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Every language has the canonical lines, in order, with the canonical amounts. */
function validateTranslations(tr: StreakTranslations): string[] {
  const problems: string[] = [];
  for (const recipe of RECIPES) {
    const byLocale = tr.recipes[recipe.key];
    if (!byLocale) {
      problems.push(`${recipe.key}: no translations`);
      continue;
    }
    for (const locale of tr.locales) {
      const text = byLocale[locale];
      const at = `${recipe.key}/${locale}`;
      if (!text) {
        problems.push(`${at}: missing`);
        continue;
      }
      if (!text.title?.trim() || !text.description?.trim()) problems.push(`${at}: empty title or description`);
      if (text.ingredients.length !== recipe.ingredients.length) {
        problems.push(`${at}: ${text.ingredients.length} ingredient lines, expected ${recipe.ingredients.length}`);
      }
      recipe.ingredients.forEach((ing, i) => {
        const line = text.ingredients[i];
        if (!line || line.key !== ing.key || line.quantity !== ing.quantity || line.unit !== ing.unit || !line.name.trim()) {
          problems.push(`${at}: ingredient ${i + 1} is ${JSON.stringify(line)}, expected ${ing.key} ${ing.quantity} ${ing.unit}`);
        }
      });
      const check = checkServable({
        title: text.title,
        ingredients: text.ingredients,
        steps: text.steps.map((description, i) => ({ number: i + 1, description })),
        calories: 100,
        protein: 0,
        carbs: 0,
        fats: 0,
        prep_time_minutes: recipe.prepMinutes,
        cook_time_minutes: recipe.cookMinutes,
      });
      if (!isServable(check)) problems.push(`${at}: detail page would refuse it ${JSON.stringify(check)}`);
    }
  }
  return problems;
}

async function loadUsda(ids: string[]): Promise<Map<string, Per100 & { name: string }>> {
  const { data, error } = await supabase.from('products').select(USDA_PRODUCT_COLUMNS).eq('source', 'usda').in('id', ids);
  if (error) throw new Error(`products: ${error.message}`);
  const out = new Map<string, Per100 & { name: string }>();
  for (const row of (data ?? []) as UsdaProductRow[]) {
    if (row.kcal_per_100g == null || row.protein_per_100g == null || row.carbs_per_100g == null || row.fat_per_100g == null) continue;
    out.set(`usda:${row.id}`, {
      name: row.name,
      kcal_100g: Number(row.kcal_per_100g),
      protein_100g: Number(row.protein_per_100g),
      carbs_100g: Number(row.carbs_per_100g),
      fat_100g: Number(row.fat_per_100g),
    });
  }
  return out;
}

async function loadOff(barcode: string, per: '100g' | '100ml'): Promise<Per100 & { name: string }> {
  const url = `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=product_name,brands,nutrition_data_per,nutriments`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': OFF_USER_AGENT } });
    const body: any = res.ok ? await res.json().catch(() => null) : null;
    if (body?.status === 1 && body.product) {
      if (body.product.nutrition_data_per !== per) {
        throw new Error(`off:${barcode} is quoted per ${body.product.nutrition_data_per}, the recipe expects ${per}`);
      }
      const food = mapOffProduct(body.product, barcode);
      if (!food || food.kcal_100g == null || food.protein_100g == null || food.carbs_100g == null || food.fat_100g == null) {
        throw new Error(`off:${barcode} has no complete nutrition`);
      }
      return { name: `${food.brand ?? ''} ${food.name}`.trim(), kcal_100g: food.kcal_100g, protein_100g: food.protein_100g, carbs_100g: food.carbs_100g, fat_100g: food.fat_100g };
    }
    if (attempt >= 3) throw new Error(`off:${barcode}: HTTP ${res.status}`);
    await sleep(3000 * attempt);
  }
}

async function loadSources(): Promise<Map<string, Per100 & { name: string }>> {
  const refs = RECIPES.flatMap((r) => r.ingredients.map((i) => i.ref));
  const usdaIds = [...new Set(refs.flatMap((r) => (r.source === 'usda' ? [r.productId] : [])))];
  const sources = await loadUsda(usdaIds);
  const missing = usdaIds.filter((id) => !sources.has(`usda:${id}`));
  if (missing.length) throw new Error(`USDA rows missing or incomplete: ${missing.join(', ')}`);
  const off = new Map<string, '100g' | '100ml'>();
  for (const r of refs) if (r.source === 'off') off.set(r.barcode, r.per);
  for (const [barcode, per] of off) {
    sources.set(`off:${barcode}`, await loadOff(barcode, per));
    await sleep(1500);
  }
  return sources;
}

interface StoredPhoto {
  body: Buffer;
  source: { bytes: number; width: number; height: number };
  stored: { bytes: number; width: number; height: number; quality: number };
}

/**
 * A phone-sized copy of the photo: same picture, upright, at most MAX_EDGE on
 * the long side and under MAX_BYTES. The full-size file is never uploaded.
 */
async function storedOriginal(recipe: SeedRecipe): Promise<StoredPhoto> {
  const file = resolve(PHOTOS_DIR, recipe.photo.file);
  if (!existsSync(file)) throw new Error(`${recipe.key}: photo not found at ${file}`);
  const input = readFileSync(file);
  const meta = await sharp(input).metadata();
  const source = { bytes: input.length, width: meta.width ?? 0, height: meta.height ?? 0 };
  for (const quality of JPEG_QUALITIES) {
    const { data, info } = await sharp(input)
      .rotate()
      .resize(MAX_EDGE, MAX_EDGE, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    if (data.length < MAX_BYTES) {
      return { body: data, source, stored: { bytes: data.length, width: info.width, height: info.height, quality } };
    }
  }
  throw new Error(`${recipe.key}: ${recipe.photo.file} stays over ${MAX_BYTES / 1024} KB at quality ${JPEG_QUALITIES[JPEG_QUALITIES.length - 1]}`);
}

function photoLine(recipe: SeedRecipe, p: StoredPhoto): string {
  const kb = (n: number) => `${Math.round(n / 1024)} KB`;
  return `${recipe.photo.file.padEnd(24)} ${p.source.width}×${p.source.height} ${kb(p.source.bytes).padStart(8)}  →  ${p.stored.width}×${p.stored.height} ${kb(p.stored.bytes).padStart(6)} (q${p.stored.quality})`;
}

async function uploadPhoto(recipe: SeedRecipe, photo: StoredPhoto): Promise<string> {
  const body = photo.body;
  const key = recipe.photo.storageName;
  const { error } = await supabase.storage.from(BUCKET).upload(key, body, { contentType: 'image/jpeg', upsert: true });
  if (error) throw new Error(`${recipe.key}: upload ${key}: ${error.message}`);
  const variants = await ensureRecipeImageVariants(supabase, BUCKET, key, body, { force: true });
  if (variants.failed.length) throw new Error(`${recipe.key}: variants failed ${JSON.stringify(variants.failed)}`);
  console.log(`[${LABEL}] ${recipe.key}: photo ${key} (${Math.round(body.length / 1024)} KB), +${variants.written} variants`);
  return publicUrl(recipe);
}

function publicUrl(recipe: SeedRecipe): string {
  return supabase.storage.from(BUCKET).getPublicUrl(recipe.photo.storageName).data.publicUrl;
}

function normalizedTitle(title: string): string {
  return title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
}

function ingredientRows(recipe: SeedRecipe, lines: StreakTranslations['recipes'][string][string]['ingredients']) {
  return lines.map((line) => ({ name: line.name, unit: line.unit, quantity: line.quantity, available: false }));
}

function stepRows(steps: string[]) {
  return steps.map((description, i) => ({ number: i + 1, description }));
}

/** recipes_core.raw_recipe_id references recipes_raw, as for every library recipe. */
function rawRow(recipe: SeedRecipe, core: ReturnType<typeof coreRow>, now: string) {
  return {
    id: recipe.id,
    source_name: core.source_name,
    source_recipe_id: recipe.id,
    license_id: core.license_id,
    parser_version: '1.0',
    title: core.title,
    description: core.description,
    canonical_language: 'en',
    prep_time_minutes: core.prep_time_minutes,
    cook_time_minutes: core.cook_time_minutes,
    total_time_minutes: core.total_time_minutes,
    servings: core.servings,
    calories: core.calories,
    protein: core.protein,
    carbs: core.carbs,
    fats: core.fats,
    ingredients: core.ingredients,
    steps: core.steps,
    cuisine: core.cuisine,
    meal_type: core.meal_type,
    diet_type: core.diet_type,
    difficulty: core.difficulty,
    tags: core.tags,
    allergens: core.allergens,
    content_hash: createHash('md5').update(JSON.stringify([core.title, core.ingredients, core.steps])).digest('hex'),
    import_status: 'approved',
    is_vegan: core.is_vegan,
    is_vegetarian: core.is_vegetarian,
    is_gluten_free: core.is_gluten_free,
    is_sugar_free: core.is_sugar_free,
    updated_at: now,
  };
}

function coreRow(recipe: SeedRecipe, tr: StreakTranslations, n: StreakNutrition, imageUrl: string, now: string) {
  const en = tr.recipes[recipe.key].en;
  return {
    id: recipe.id,
    raw_recipe_id: recipe.id,
    title: en.title,
    description: en.description,
    prep_time_minutes: recipe.prepMinutes,
    cook_time_minutes: recipe.cookMinutes,
    total_time_minutes: recipe.prepMinutes + recipe.cookMinutes,
    servings: recipe.servings,
    calories: n.perServing.kcal,
    protein: Math.round(n.perServing.protein_g),
    carbs: Math.round(n.perServing.carbs_g),
    fats: Math.round(n.perServing.fat_g),
    ingredients: ingredientRows(recipe, en.ingredients),
    steps: stepRows(en.steps),
    cuisine: recipe.cuisine,
    meal_type: recipe.mealType,
    diet_type: recipe.dietType,
    difficulty: recipe.difficulty,
    tags: [...rewardTags(recipe), recipe.yieldBasis === 'sum_of_ingredients' ? 'yield-sum-of-ingredients' : 'yield-estimated'],
    allergens: recipe.allergens,
    source_name: 'holo_curated',
    license_id: 'proprietary',
    normalized_title: normalizedTitle(en.title),
    quality_score: 100,
    core_pin: false,
    // Rewards: opened by id from the streak screen, never offered by search,
    // rotation or the meal plan.
    core_exclude: true,
    image_status: 'ready',
    image_url: imageUrl,
    image_match_status: 'matched',
    image_locked: true,
    needs_image_review: false,
    is_vegan: recipe.dietType === 'vegan',
    is_vegetarian: recipe.isVegetarian,
    is_gluten_free: recipe.isGlutenFree,
    is_sugar_free: false,
    tier: 'core',
    variant_rank: 1,
    total_weight_g: recipe.yieldG,
    calories_per_100g: n.per100g.kcal,
    protein_per_100g: n.per100g.protein_g,
    carbs_per_100g: n.per100g.carbs_g,
    fats_per_100g: n.per100g.fat_g,
    kcal_per_serving: n.perServing.kcal,
    protein_g_per_serving: n.perServing.protein_g,
    carbs_g_per_serving: n.perServing.carbs_g,
    fat_g_per_serving: n.perServing.fat_g,
    nutrition_source: 'editorial',
    nutrition_computed_at: now,
    updated_at: now,
  };
}

function translationRows(recipe: SeedRecipe, tr: StreakTranslations, now: string) {
  return tr.locales.map((locale) => {
    const text = tr.recipes[recipe.key][locale];
    const original = locale === 'en';
    return {
      recipe_id: recipe.id,
      language_code: locale,
      title: text.title,
      description: text.description,
      ingredients: ingredientRows(recipe, text.ingredients),
      steps: stepRows(text.steps),
      tags: [],
      is_original: original,
      translated_by: original ? 'source' : 'editorial',
      translation_quality: original ? 100 : 80,
      translation_version: 2,
      translated_at: now,
      updated_at: now,
    };
  });
}

function printNutrition(recipe: SeedRecipe, n: StreakNutrition) {
  const f = (m: { kcal: number; protein_g: number; carbs_g: number; fat_g: number }) =>
    `${String(m.kcal).padStart(4)} kcal  P ${m.protein_g.toFixed(1).padStart(5)}  C ${m.carbs_g.toFixed(1).padStart(5)}  F ${m.fat_g.toFixed(1).padStart(5)}`;
  console.log(`\n[${LABEL}] ${rewardLabel(recipe)} ${recipe.key} — ${recipe.servings} serving(s), raw ${n.rawWeightG} g, finished ${n.yieldG} g (${recipe.yieldBasis})`);
  for (const i of n.ingredients) console.log(`           ${i.key.padEnd(13)} ${String(i.grams ?? '—').padStart(6)} g  ${f(i)}`);
  console.log(`  whole    ${f(n.total)}`);
  console.log(`  serving  ${f(n.perServing)}`);
  console.log(`  100 g    ${f(n.per100g)}`);
  if (n.perPiece) console.log(`  piece    ${f(n.perPiece)}  (1 of ${recipe.pieces!.count}, without toppings)`);
}

async function main() {
  console.log(`[${LABEL}] mode=${APPLY ? 'APPLY' : 'DRY RUN'}${NO_IMAGES ? ' no-images' : ''}`);
  const tr = RANKS ? loadRankTranslations() : loadStreakTranslations();
  const problems = validateTranslations(tr);
  if (problems.length) {
    for (const p of problems) console.error(`[${LABEL}] ${p}`);
    throw new Error(`${problems.length} translation problem(s); nothing written`);
  }
  console.log(`[${LABEL}] translations: ${RECIPES.length} recipes × ${tr.locales.length} languages, all servable`);

  const photoOwners = new Map<string, string>();
  for (const recipe of RECIPES) {
    if (!existsSync(resolve(PHOTOS_DIR, recipe.photo.file))) throw new Error(`${recipe.key}: photo not found (${recipe.photo.file})`);
    for (const name of [recipe.photo.file, recipe.photo.storageName]) {
      const owner = photoOwners.get(name);
      if (owner) throw new Error(`${recipe.key}: photo ${name} is already ${owner}'s; every recipe needs its own`);
      photoOwners.set(name, recipe.key);
    }
  }

  const photos = new Map<string, StoredPhoto>();
  if (!NO_IMAGES) {
    console.log(`[${LABEL}] photos, original → stored (long side ≤ ${MAX_EDGE} px, under ${MAX_BYTES / 1024} KB):`);
    for (const recipe of RECIPES) {
      const photo = await storedOriginal(recipe);
      photos.set(recipe.key, photo);
      console.log(`           ${photoLine(recipe, photo)}`);
    }
  }

  const sources = await loadSources();
  const report: any = { generated_at: new Date().toISOString(), sources: Object.fromEntries(sources), recipes: [] };
  const computed = RECIPES.map((recipe) => {
    const n = streakNutrition(recipe, sources);
    printNutrition(recipe, n);
    const check = checkServable({ ...tr.recipes[recipe.key].en, steps: stepRows(tr.recipes[recipe.key].en.steps), calories: n.perServing.kcal, protein: n.perServing.protein_g, carbs: n.perServing.carbs_g, fats: n.perServing.fat_g, prep_time_minutes: recipe.prepMinutes, cook_time_minutes: recipe.cookMinutes });
    if (!isServable(check)) throw new Error(`${recipe.key}: nutrition outside what the detail page serves ${JSON.stringify(check)}`);
    report.recipes.push({
      id: recipe.id,
      day: recipe.day,
      rank: recipe.rank,
      key: recipe.key,
      servings: recipe.servings,
      yield_g: recipe.yieldG,
      yield_basis: recipe.yieldBasis,
      yield_measured: recipe.yieldMeasured,
      ingredients: recipe.ingredients.map((ing, i) => ({ ...ing, ...n.ingredients[i], source_key: refKey(ing.ref) })),
      total: n.total,
      per_serving: n.perServing,
      per_100g: n.per100g,
      per_piece: n.perPiece,
      photo: photos.has(recipe.key)
        ? { file: recipe.photo.file, source: photos.get(recipe.key)!.source, stored: photos.get(recipe.key)!.stored }
        : null,
    });
    return { recipe, n };
  });
  writeFileSync(REPORT, JSON.stringify(report, null, 2));
  console.log(`\n[${LABEL}] report → ${REPORT}`);

  if (!APPLY) {
    console.log(`[${LABEL}] dry run: nothing written. Re-run with --apply.`);
    return;
  }

  const now = new Date().toISOString();
  for (const { recipe, n } of computed) {
    const imageUrl = NO_IMAGES ? publicUrl(recipe) : await uploadPhoto(recipe, photos.get(recipe.key)!);
    const core = coreRow(recipe, tr, n, imageUrl, now);
    const { error: rawError } = await supabase.from('recipes_raw').upsert(rawRow(recipe, core, now), { onConflict: 'id' });
    if (rawError) throw new Error(`${recipe.key}: recipes_raw: ${rawError.message}`);
    const { error } = await supabase.from('recipes_core').upsert(core, { onConflict: 'id' });
    if (error) throw new Error(`${recipe.key}: recipes_core: ${error.message}`);
    const { error: trError } = await supabase
      .from('recipes_core_translations')
      .upsert(translationRows(recipe, tr, now), { onConflict: 'recipe_id,language_code' });
    if (trError) throw new Error(`${recipe.key}: translations: ${trError.message}`);
    console.log(`[${LABEL}] ${recipe.key}: recipes_core ${recipe.id} + ${tr.locales.length} translations`);
  }
  console.log(`[${LABEL}] done.`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(`[${LABEL}] fatal`, error?.message || error);
    process.exit(1);
  });
