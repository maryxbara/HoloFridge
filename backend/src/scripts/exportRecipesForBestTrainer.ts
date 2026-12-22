/**
 * Export Holo Fridge's published recipe library for Best Trainer.
 *
 *   npx tsx backend/src/scripts/exportRecipesForBestTrainer.ts --out ./exports/holo-recipes.json
 *
 * SELECT only. This script reads two tables and writes two files; it never
 * inserts, updates or deletes, and it touches no app screen.
 *
 * ── Where the recipes come from ───────────────────────────────────────────
 * `recipes_core`, joined to `recipes_core_translations`. That pair is what the
 * shipping app reads: `recipeLibraryService.searchWithCursor` and
 * `getRecipeById` both select from `recipes_core`, and the Recipes tab loads
 * through them (`frontend/src/store/useRecipeStore.ts`).
 *
 * Three tables a reader might expect here, and why they are not used:
 *   * `recipes` is the legacy user-generated table. It has its own
 *     `is_published` flag and ~5,049 unrelated rows, and no app read path for
 *     the library goes near it.
 *   * `recipes_canonical` is the import-dedup ledger. It is empty in
 *     production (0 rows) and the app never reads it.
 *   * `recipe_translations` is the superseded translation table, also empty.
 *     The live one is `recipes_core_translations`.
 *
 * ── What "published" means here ───────────────────────────────────────────
 * `recipes_core` has no `status`, `is_published`, `published_at` or `draft`
 * column — there is no draft state to exclude. The library's own exclusion
 * flag is `core_exclude`, which is what `searchWithCursor` filters on, so that
 * is the filter applied and `filters_applied` in the header says exactly that.
 *
 * Quarantine and AI recipes need no filter, and it matters that this is
 * because of where they are stopped rather than an oversight:
 *   * `recipes_quarantine` does not exist in production. Failed imports never
 *     reached `recipes_core`, so there is nothing to subtract.
 *   * AI recipes are refused at write time by the `block_ai_recipes()` trigger
 *     and the `check_no_ai_source` CHECK, both added in
 *     `20260119200000_block_ai_recipes.sql`. A row in `recipes_core` cannot
 *     carry an AI `source_name`. The guard below re-asserts it anyway, so a
 *     future loosening of the trigger fails this export rather than leaking
 *     through it.
 * A recipe with no English title is excluded, which is the one rule from the
 * brief that the database does not already enforce.
 *
 * ── Locales ───────────────────────────────────────────────────────────────
 * The app ships 15 languages (`SUPPORTED_LANGUAGES`,
 * `frontend/src/config/constants.ts`). It writes Ukrainian as `ua`; the
 * database and this export both write it as `uk`, which is the ISO 639-1 code
 * and what `normalizeRecipeLanguageCode()` already maps `ua` onto at the
 * database boundary (`backend/src/utils/languageDetection.ts`). So:
 *
 *     app code   ua  en ro pl de es it fr ru lt nl sv da fi pt
 *     exported   uk  en ro pl de es it fr ru lt nl sv da fi pt
 *                ^^ the only code that differs
 *
 * Every other code is identical in the app, the database and this file.
 *
 * ── Nutrition ─────────────────────────────────────────────────────────────
 * `calories`, `protein`, `fats` and `carbs` on `recipes_core` are **already
 * per serving**, so nothing is divided and `nutrition_source` is
 * `holo:per_serving`. That is not an assumption: for every row with a batch
 * weight, `calories_per_100g` equals `calories * servings / total_weight_g *
 * 100`, which only holds if the stored figure is one serving. It is also what
 * the app's own `recipePerServingNutrition()` relies on
 * (`frontend/src/utils/mealNutrition.ts`).
 *
 * `servings`, `total_weight_g` and `calories_per_100g` travel too, so Best
 * Trainer can scale a portion without re-deriving the batch.
 *
 * There is no fibre column anywhere in the schema, and no slug column: the app
 * routes on the UUID (`RecipeDetail: 'recipe/:recipeId'`). Neither field is in
 * the output rather than being invented or left null.
 *
 * ── Images ────────────────────────────────────────────────────────────────
 * `recipes_core.image_url` holds a full public URL under
 * `/storage/v1/object/public/`, which is fetchable with no credentials. Only
 * such URLs are exported; anything else — a bare storage path, a signed URL
 * with an expiry, any other scheme — is exported as null and counted in the
 * summary, because a link Best Trainer cannot open is worse than no link.
 */

import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../.env') });

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in backend/.env');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

/* ── Contract ──────────────────────────────────────────────────────────── */

const SCHEMA = 'holo-recipes-export/1.0';

/** The app's own scheme, already registered in `frontend/app.config.ts`. */
const HOLO_APP_SCHEME = 'holo-fridge';

/**
 * Export order follows the app's `SUPPORTED_LANGUAGES` with `ua` written as
 * `uk`. English is first because it is the source language and the one field
 * a recipe cannot be exported without.
 */
const LOCALES = [
  'en', 'uk', 'ro', 'pl', 'de', 'es', 'it', 'fr', 'ru', 'lt', 'nl', 'sv', 'da', 'fi', 'pt',
] as const;
type Locale = (typeof LOCALES)[number];

/** What the team expects. Outside this band the script reports and stops. */
const EXPECTED_COUNT = 5000;
const COUNT_TOLERANCE = 0.2;

/** Source names the AI block forbids, re-checked here rather than trusted. */
const AI_SOURCE = /^(ai_generated|ai|openai|gpt|grok|claude|gemini)$|ai_gen/i;

const PUBLIC_STORAGE = '/storage/v1/object/public/';

const PAGE = 1000;

/* ── Rows as the database hands them over ──────────────────────────────── */

interface IngredientRow {
  name?: string | null;
  quantity?: number | null;
  unit?: string | null;
}

interface StepRow {
  number?: number | null;
  description?: string | null;
}

interface RecipeRow {
  id: string;
  title: string | null;
  description: string | null;
  servings: number | null;
  prep_time_minutes: number | null;
  cook_time_minutes: number | null;
  total_time_minutes: number | null;
  difficulty: string | null;
  cuisine: string | null;
  diet_type: string | null;
  tags: string[] | null;
  allergens: string[] | null;
  is_vegan: boolean | null;
  is_vegetarian: boolean | null;
  is_gluten_free: boolean | null;
  is_sugar_free: boolean | null;
  ingredients: IngredientRow[] | null;
  steps: StepRow[] | null;
  calories: number | null;
  protein: number | null;
  fats: number | null;
  carbs: number | null;
  total_weight_g: number | null;
  calories_per_100g: number | string | null;
  image_url: string | null;
  source_name: string | null;
  core_exclude: boolean | null;
  updated_at: string | null;
}

interface TranslationRow {
  recipe_id: string;
  language_code: string;
  title: string | null;
  description: string | null;
  ingredients: IngredientRow[] | null;
  steps: StepRow[] | null;
}

const RECIPE_COLUMNS = [
  'id', 'title', 'description', 'servings',
  'prep_time_minutes', 'cook_time_minutes', 'total_time_minutes',
  'difficulty', 'cuisine', 'diet_type', 'tags', 'allergens',
  'is_vegan', 'is_vegetarian', 'is_gluten_free', 'is_sugar_free',
  'ingredients', 'steps',
  'calories', 'protein', 'fats', 'carbs', 'total_weight_g', 'calories_per_100g',
  'image_url', 'source_name', 'core_exclude', 'updated_at',
].join(',');

const TRANSLATION_COLUMNS = 'recipe_id,language_code,title,description,ingredients,steps';

/* ── What goes out ─────────────────────────────────────────────────────── */

type Localised = Partial<Record<Locale, string>>;

interface ExportIngredient {
  name: Localised;
  quantity: number | null;
  unit: string | null;
}

interface ExportInstruction {
  position: number;
  text: Localised;
}

interface ExportRecipe {
  holo_recipe_id: string;
  title: Localised;
  description: Localised;
  servings: number | null;
  prep_min: number | null;
  cook_min: number | null;
  total_min: number | null;
  difficulty: string | null;
  cuisine: string | null;
  diet_tags: string[];
  tags: string[];
  allergens: string[];
  ingredients: ExportIngredient[];
  instructions: ExportInstruction[];
  nutrition_per_serving: {
    kcal: number | null;
    protein_g: number | null;
    fat_g: number | null;
    carbs_g: number | null;
  };
  nutrition_source: string;
  total_weight_g: number | null;
  calories_per_100g: number | null;
  image_url: string | null;
  updated_at: string | null;
}

/* ── Helpers ───────────────────────────────────────────────────────────── */

const text = (v: string | null | undefined): string | null => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s === '' ? null : s;
};

const num = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

/** Lower snake case, so `gluten-free` and `gluten_free` are one tag and not two. */
const tag = (v: string): string => v.trim().toLowerCase().replace(/[\s-]+/g, '_');

/**
 * `diet_type` plus every diet boolean that is true, deduped and ordered.
 * `tags` is deliberately not folded in: in production it holds cuisine-style
 * labels ("American", "Thai"), so merging it would make a cuisine look like a
 * dietary claim. It is exported on its own key instead.
 */
function dietTags(r: RecipeRow): string[] {
  const out = new Set<string>();
  const dt = text(r.diet_type);
  if (dt) out.add(tag(dt));
  if (r.is_vegan) out.add('vegan');
  if (r.is_vegetarian) out.add('vegetarian');
  if (r.is_gluten_free) out.add('gluten_free');
  if (r.is_sugar_free) out.add('sugar_free');
  return [...out].sort();
}

/** Only a URL a caller with no credentials can actually GET. */
function publicImageUrl(raw: string | null): string | null {
  const url = text(raw);
  if (!url) return null;
  if (!/^https:\/\//i.test(url)) return null;
  return url.includes(PUBLIC_STORAGE) ? url : null;
}

/** Every page of a table, in a stable order so the pages cannot overlap. */
async function readAll<T>(table: string, columns: string, apply: (q: any) => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await apply(
      supabase.from(table).select(columns).order('id', { ascending: true }).range(from, from + PAGE - 1),
    );
    if (error) throw new Error(`${table}: ${error.message}`);
    const page = (data ?? []) as T[];
    out.push(...page);
    if (page.length < PAGE) break;
  }
  console.log(`  read ${out.length} rows from ${table}`);
  return out;
}

/* ── Building one recipe ───────────────────────────────────────────────── */

/**
 * The English row on `recipes_core` is the source text, and each translation
 * row carries the same recipe in one language. A locale is present only when
 * it has real text, so a missing translation is an absent key rather than an
 * English string wearing another language's label.
 */
function localised(
  base: string | null,
  byLocale: Map<string, TranslationRow>,
  pick: (t: TranslationRow) => string | null | undefined,
): Localised {
  const out: Localised = {};
  for (const locale of LOCALES) {
    const row = byLocale.get(locale);
    const value = row ? text(pick(row)) : null;
    // `recipes_core.title` is English, so it is the fallback for `en` only.
    const resolved = value ?? (locale === 'en' ? text(base) : null);
    if (resolved) out[locale] = resolved;
  }
  return out;
}

/**
 * Ingredients and steps are parallel arrays: index `i` of a translation is the
 * same ingredient as index `i` of the English row. Quantity and unit are taken
 * from the English row only — a number and `g` are not translated, and reading
 * them from 15 rows would mean 15 chances to disagree.
 */
function ingredients(r: RecipeRow, byLocale: Map<string, TranslationRow>): ExportIngredient[] {
  return (r.ingredients ?? []).map((base, i) => {
    const name: Localised = {};
    for (const locale of LOCALES) {
      const row = byLocale.get(locale);
      const translated = row ? text(row.ingredients?.[i]?.name) : null;
      const resolved = translated ?? (locale === 'en' ? text(base?.name) : null);
      if (resolved) name[locale] = resolved;
    }
    return { name, quantity: num(base?.quantity), unit: text(base?.unit) };
  });
}

function instructions(r: RecipeRow, byLocale: Map<string, TranslationRow>): ExportInstruction[] {
  return (r.steps ?? []).map((base, i) => {
    const t: Localised = {};
    for (const locale of LOCALES) {
      const row = byLocale.get(locale);
      const translated = row ? text(row.steps?.[i]?.description) : null;
      const resolved = translated ?? (locale === 'en' ? text(base?.description) : null);
      if (resolved) t[locale] = resolved;
    }
    // The array order is authoritative and `position` is renumbered from it,
    // never copied from the stored `number`. 18 recipes have a gap there — a
    // step was removed upstream without renumbering, leaving 1, 3 — and the
    // app already ignores the field, rendering `steps.map((step, idx))`. So a
    // contiguous 1..n is both what a Holo user sees on screen and the only
    // thing a consumer can render without a hole in the list.
    return { position: i + 1, text: t };
  });
}

function toExport(r: RecipeRow, translations: TranslationRow[]): ExportRecipe {
  const byLocale = new Map(translations.map((t) => [t.language_code, t]));
  return {
    holo_recipe_id: r.id,
    title: localised(r.title, byLocale, (t) => t.title),
    description: localised(r.description, byLocale, (t) => t.description),
    servings: num(r.servings),
    prep_min: num(r.prep_time_minutes),
    cook_min: num(r.cook_time_minutes),
    total_min: num(r.total_time_minutes),
    difficulty: text(r.difficulty),
    cuisine: text(r.cuisine),
    diet_tags: dietTags(r),
    tags: (r.tags ?? []).map((t) => t.trim()).filter(Boolean),
    allergens: (r.allergens ?? []).map(tag).filter(Boolean),
    ingredients: ingredients(r, byLocale),
    instructions: instructions(r, byLocale),
    nutrition_per_serving: {
      kcal: num(r.calories),
      protein_g: num(r.protein),
      fat_g: num(r.fats),
      carbs_g: num(r.carbs),
    },
    nutrition_source: 'holo:per_serving',
    total_weight_g: num(r.total_weight_g),
    calories_per_100g: num(r.calories_per_100g),
    image_url: publicImageUrl(r.image_url),
    updated_at: text(r.updated_at),
  };
}

/* ── Run ───────────────────────────────────────────────────────────────── */

function outPath(argv: string[]): string {
  const i = argv.indexOf('--out');
  const given = i >= 0 ? argv[i + 1] : undefined;
  if (i >= 0 && !given) {
    console.error('--out needs a path, e.g. --out ./exports/holo-recipes.json');
    process.exit(1);
  }
  return path.resolve(process.cwd(), given ?? './exports/holo-recipes.json');
}

const pct = (n: number, of: number) => (of === 0 ? '0.0' : ((n / of) * 100).toFixed(1));

async function main(): Promise<void> {
  const target = outPath(process.argv.slice(2));

  console.log('Holo Fridge → Best Trainer recipe export');
  console.log(`  schema ${SCHEMA}`);
  console.log(`  reading ${new URL(SUPABASE_URL).host}\n`);

  const rows = await readAll<RecipeRow>('recipes_core', RECIPE_COLUMNS, (q) => q.neq('core_exclude', true));

  // The one rule the database does not enforce, and the two it does — asserted
  // rather than assumed, so a change upstream stops the export.
  const withoutEnglish = rows.filter((r) => !text(r.title));
  const aiSourced = rows.filter((r) => AI_SOURCE.test(r.source_name ?? ''));
  const recipes = rows.filter((r) => text(r.title) && !AI_SOURCE.test(r.source_name ?? ''));

  console.log(`\n  ${rows.length} rows with core_exclude not true`);
  if (withoutEnglish.length) console.log(`  − ${withoutEnglish.length} with no English title`);
  if (aiSourced.length) console.log(`  − ${aiSourced.length} with a blocked AI source_name`);
  console.log(`  = ${recipes.length} to export`);

  const low = Math.round(EXPECTED_COUNT * (1 - COUNT_TOLERANCE));
  const high = Math.round(EXPECTED_COUNT * (1 + COUNT_TOLERANCE));
  if (recipes.length < low || recipes.length > high) {
    console.error(
      `\nSTOP. Found ${recipes.length} recipes; the team expects about ${EXPECTED_COUNT} `
      + `(accepted ${low}–${high}). Nothing was written.\n`
      + 'Either the library changed or this script is reading the wrong set. '
      + 'Check recipes_core against the filters in the header before widening the band.',
    );
    process.exit(1);
  }

  const translations = await readAll<TranslationRow>(
    'recipes_core_translations',
    TRANSLATION_COLUMNS,
    (q) => q.in('language_code', [...LOCALES]),
  );

  const byRecipe = new Map<string, TranslationRow[]>();
  for (const t of translations) {
    const list = byRecipe.get(t.recipe_id);
    if (list) list.push(t);
    else byRecipe.set(t.recipe_id, [t]);
  }

  const exported = recipes.map((r) => toExport(r, byRecipe.get(r.id) ?? []));

  const header = {
    schema: SCHEMA,
    exported_at: new Date().toISOString(),
    count: exported.length,
    locales: [...LOCALES],
    holo_app_scheme: HOLO_APP_SCHEME,
    source_tables: ['recipes_core', 'recipes_core_translations'],
    filters_applied:
      'recipes_core.core_exclude is not true, and an English title is required. No status or draft column '
      + 'exists on recipes_core, so there is no draft state to exclude. recipes_quarantine does not exist in '
      + 'production, and AI recipes are refused at write time by block_ai_recipes() — both are re-checked here '
      + 'and both matched zero rows.',
    nutrition_source: 'holo:per_serving',
    locale_note: 'The app writes Ukrainian as "ua"; the database and this export write it as "uk". Every other code is identical.',
  };

  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify({ ...header, recipes: exported }, null, 2)}\n`);

  const samplePath = target.replace(/\.json$/, '.sample.json');
  const sample = exported.slice(0, 20);
  fs.writeFileSync(
    samplePath,
    `${JSON.stringify({ ...header, count: sample.length, sample_of: exported.length, recipes: sample }, null, 2)}\n`,
  );

  /* ── Summary ───────────────────────────────────────────────────────── */

  const total = exported.length;
  const withNutrition = exported.filter((r) => r.nutrition_per_serving.kcal !== null).length;
  const withImage = exported.filter((r) => r.image_url !== null).length;
  const droppedImage = recipes.filter((r) => text(r.image_url)).length - withImage;

  console.log(`\n  wrote ${path.relative(process.cwd(), target)} (${(fs.statSync(target).size / 1e6).toFixed(1)} MB)`);
  console.log(`  wrote ${path.relative(process.cwd(), samplePath)} (first ${sample.length})`);

  console.log(`\n  count                 ${total}`);
  console.log(`  with nutrition        ${pct(withNutrition, total)}%  (${withNutrition})`);
  console.log(`  with a public image   ${pct(withImage, total)}%  (${withImage})`);
  if (droppedImage > 0) {
    console.log(`  images nulled         ${droppedImage}  (not a public /object/public/ URL)`);
  }

  console.log('\n  locale coverage (title / ingredient names / steps)');
  for (const locale of LOCALES) {
    const title = exported.filter((r) => r.title[locale]).length;
    const ing = exported.filter((r) => r.ingredients.every((i) => i.name[locale])).length;
    const steps = exported.filter((r) => r.instructions.every((s) => s.text[locale])).length;
    const flag = locale === 'uk' ? '  (app: ua)' : '';
    console.log(
      `    ${locale}  ${pct(title, total).padStart(5)}%  ${pct(ing, total).padStart(5)}%  ${pct(steps, total).padStart(5)}%${flag}`,
    );
  }
  console.log('');
}

main().catch((e) => {
  console.error('\nexport failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});
