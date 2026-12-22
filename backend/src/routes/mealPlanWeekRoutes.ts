/**
 * Meal plan v2 routes (docs/holo-redesign-v4.md C8, S21). Mounted inside
 * routes/mealPlanRoutes.ts, so auth and Premium already apply.
 *
 *   POST /api/meal-plans/week            Premium + Idempotency-Key (no model call since 10 Oct:
 *        the week is picked from `recipes_core` by plan/library.ts)
 *        body { start_date?: 'YYYY-MM-DD', offset?: minutes, lang?: app language }  → 201 { plan }
 *        404 NO_INVENTORY · 503 RECIPES_UNAVAILABLE · 500 PLAN_WRITE_FAILED
 *   GET  /api/meal-plans/today?offset=&lang=   → { date, plan_id, slots: { breakfast, lunch, dinner } }
 *        (slots are null when no v2 plan covers the date)
 *   GET  /api/meal-plans/week/current?offset=&lang=   → { date, plan: { …row, meals: v2 slots } | null }
 *
 * Titles: a stored plan keeps the title it was written with, so the two GET
 * routes hand library dishes back with the title in the language the app is
 * reading in (`?lang=` first, then the saved setting, then `x-app-lang`) from
 * `recipes_core_translations`. Without that, a week planned while
 * `user_settings.language` still said `en` stayed English on a Ukrainian Home (13 Oct).
 *   POST /api/meal-plans/day             Premium + Idempotency-Key: Holo picks one date's three
 *                                        slots; replaces that date in the plan covering it, or
 *                                        starts a one-day plan (10 Oct, "Plan a new day").
 *   POST /api/meal-plans/:id/slots/:slot/log   Idempotency-Key
 *        body { date?: 'YYYY-MM-DD', offset?: minutes, portion?: 0.5|1|1.5, recipe_key? } → 201 { meal, plan_meal }
 *        404 NOT_FOUND · 422 PLAN_SLOT_UNGROUNDED | ITEM_UNMATCHED · 503 PROVIDER_UNAVAILABLE
 *
 * Nothing here changes the fridge: logging a slot writes `meals` + `meal_items`
 * only (stock stays for the "Cooked" flow). Every number is recomputed from
 * the database at log time; the stored plan carries references, not totals a
 * client would trust blindly.
 */

import { Router, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { commitIdempotent, idempotent, type IdempotentRequest } from '../actions/idempotency.js';
import { resolveHouseholdId as defaultResolveHousehold } from '../household/resolve.js';
import { PLAN_SLOTS, type PlanSlot } from '../ai/schemas/mealPlanWeek.js';
import { PORTIONS, mealTotal, roundKcal, roundMacro, servingFromRecipe, type Macros } from '../nutrition/math.js';
import { groundItems as defaultGroundItems, GroundingUnavailable, ItemUnmatched, MEAL_COLUMNS, ITEM_COLUMNS, type GroundedItem, type Item } from './mealRoutes.js';
import { MEAL_SLOTS, isPlanMeal, type PlanMeal } from '../plan/ground.js';
import { LIBRARY_COLUMNS, hasDbNutrition, pickLibraryWeek, type LibraryRecipe } from '../plan/library.js';
import { ROTATION_WINDOW_DAYS, addDays, civilToday, isCivilDate, weekDates } from '../plan/rotation.js';
import { goalFromDietType, parseGoals, type DietGoal } from '../recipes/diets.js';
import { notStreakReward } from '../recipes/streakRewards.js';
import { normalizeRecipeLanguageCode } from '../utils/languageDetection.js';

export const PLAN_COLUMNS = 'id, user_id, plan_type, start_date, end_date, meals, created_at, updated_at';
/** Library rows read per slot type: the best-rated ones with database nutrition, then the best-rated overall. */
export const LIBRARY_PAGE = 250;

export interface MealPlanWeekDeps {
  supabase?: any;
  guards?: RequestHandler[];
  groundItems?: typeof defaultGroundItems;
  resolveHouseholdId?: typeof defaultResolveHousehold;
  now?: () => Date;
}

const offsetSchema = z.coerce.number().int().min(-840).max(840).default(0);
/** The app's language code ('ua', 'de', …); unknown codes fall back to English in `normalizeRecipeLanguageCode`. */
const langSchema = z.string().trim().min(2).max(5);

const weekBody = z
  .object({
    start_date: z.string().refine(isCivilDate, 'YYYY-MM-DD').optional(),
    offset: offsetSchema.optional(),
    lang: langSchema.optional(),
  })
  .strict();

const dayBody = z
  .object({
    date: z.string().refine(isCivilDate, 'YYYY-MM-DD').optional(),
    offset: offsetSchema.optional(),
    lang: langSchema.optional(),
  })
  .strict();

const logBody = z
  .object({
    date: z.string().refine(isCivilDate, 'YYYY-MM-DD').optional(),
    offset: offsetSchema.optional(),
    portion: z.union([z.literal(0.5), z.literal(1), z.literal(1.5)]).default(1),
    /** Which dish when a day holds two snacks; the slot's first dish otherwise. */
    recipe_key: z.string().min(1).max(200).optional(),
  })
  .strict();

function isUuid(value: string): boolean {
  return /^[0-9a-f-]{36}$/i.test(value);
}

/** The v2 slots of a plan, in stored order. Legacy (v1) entries are ignored. */
export function planMeals(raw: unknown): PlanMeal[] {
  return Array.isArray(raw) ? raw.filter(isPlanMeal) : [];
}

export function slotsFor(meals: readonly PlanMeal[], date: string): Record<PlanSlot, PlanMeal | null> {
  const out: Record<PlanSlot, PlanMeal | null> = { breakfast: null, lunch: null, dinner: null };
  for (const m of meals) if (m.date === date && m.mealType !== 'snack' && out[m.mealType] === null) out[m.mealType] = m;
  return out;
}

export function createMealPlanWeekRoutes(deps: MealPlanWeekDeps = {}) {
  const router = Router();
  const db = () => deps.supabase ?? defaultSupabase;
  const now = deps.now ?? (() => new Date());
  const guards = deps.guards ?? [];
  const groundItems = deps.groundItems ?? defaultGroundItems;
  const resolveHouseholdId = deps.resolveHouseholdId ?? defaultResolveHousehold;

  /**
   * Library rows for the three slot types: database-nutrition rows first, then
   * the best-rated rest; plus snacks with database nutrition (a snack is only
   * ever added to close a gap to the kcal goal). Deduplicated.
   */
  const libraryCandidates = async (): Promise<LibraryRecipe[]> => {
    const withDbNutrition = (type: string) =>
      db().from('recipes_core').select(LIBRARY_COLUMNS).eq('meal_type', type).in('nutrition_source', ['db_computed', 'editorial']).not('kcal_per_serving', 'is', null).order('quality_score', { ascending: false }).limit(LIBRARY_PAGE);
    const pages = await Promise.all([
      ...PLAN_SLOTS.flatMap((type) => [
        withDbNutrition(type),
        db().from('recipes_core').select(LIBRARY_COLUMNS).eq('meal_type', type).order('quality_score', { ascending: false }).limit(LIBRARY_PAGE),
      ]),
      withDbNutrition('snack'),
    ]);
    const byId = new Map<string, LibraryRecipe>();
    for (const page of pages) {
      if (page.error) throw page.error;
      for (const row of (page.data ?? []) as LibraryRecipe[]) if (!byId.has(row.id) && notStreakReward(row)) byId.set(row.id, row);
    }
    return [...byId.values()];
  };

  // The language the app is showing wins (`?lang=` / body `lang`), then the saved
  // setting, then the header — the same order as /for-you. The saved setting
  // alone wrote English titles into a plan read on a Ukrainian Home (13 Oct).
  const languageFor = (requested: unknown, saved: unknown, header: unknown): string => {
    const pick = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
    return normalizeRecipeLanguageCode(pick(requested) ?? pick(saved) ?? pick(header) ?? 'en');
  };

  /** The language a GET is read in; the saved setting is only fetched when the app did not say. */
  const readingLanguage = async (req: AuthRequest): Promise<string> => {
    const requested = typeof req.query.lang === 'string' ? req.query.lang : null;
    if (requested && requested.trim()) return languageFor(requested, null, null);
    const { data: settings } = await db().from('user_settings').select('language').eq('user_id', req.user!.id).maybeSingle();
    return languageFor(null, settings?.language, req.headers['x-app-lang']);
  };

  /** Library titles in `lang` from `recipes_core_translations`, English rows included (every language has a row). */
  const titlesIn = async (ids: readonly string[], lang: string): Promise<Map<string, string>> => {
    const out = new Map<string, string>();
    if (ids.length === 0) return out;
    const { data, error } = await db().from('recipes_core_translations').select('recipe_id, title').in('recipe_id', ids).eq('language_code', lang);
    if (error) {
      logger.warn({ code: error.code }, 'meal plan titles failed');
      return out;
    }
    for (const t of (data ?? []) as { recipe_id: string; title: string | null }[]) if (t.title) out.set(t.recipe_id, t.title);
    return out;
  };

  /** Titles for a plan being written: the base `recipes_core.title` is English, so English needs no lookup. */
  const localizedTitles = async (ids: readonly string[], lang: string): Promise<Map<string, string>> => (lang === 'en' ? new Map() : titlesIn(ids, lang));

  /**
   * A stored plan keeps the title it was written with; library dishes (the ones
   * with a `recipe_id`) are handed back in the language the app is reading in.
   * A dish without a translation row, and a model-written dish, keep their title.
   */
  const localizeMeals = async (meals: readonly PlanMeal[], lang: string): Promise<PlanMeal[]> => {
    const ids = [...new Set(meals.map((m) => m.recipe_id).filter((id): id is string => typeof id === 'string' && id.length > 0))];
    if (ids.length === 0) return [...meals];
    const titles = await titlesIn(ids, lang);
    if (titles.size === 0) return [...meals];
    return meals.map((m) => {
      const title = m.recipe_id ? titles.get(m.recipe_id) : undefined;
      return title && title !== m.recipeTitle ? { ...m, recipeTitle: title } : m;
    });
  };

  type PickFailure = { status: number; code: string; message: string };
  type PickOutcome = { ok: true; meals: PlanMeal[]; candidates: number; lang: string } | ({ ok: false } & PickFailure);

  /** Loads the user's fridge, settings and rotation memory and picks library dishes for `dates`. */
  async function pickFor(userId: string, req: AuthRequest, startDate: string, dates: readonly string[], requestedLang?: string): Promise<PickOutcome> {
    const since = new Date(now().getTime() - ROTATION_WINDOW_DAYS * 86_400_000).toISOString();
    const [{ data: inv }, { data: settings }, { data: seen }, { data: nutritionGoal }] = await Promise.all([
      db().from('inventory_items').select('id, name, expiration_date').eq('user_id', userId).limit(80),
      db().from('user_settings').select('diet_type, diet_tags, allergies, disliked_ingredients, language').eq('user_id', userId).maybeSingle(),
      db().from('seen_recipes').select('recipe_key, shown_at, cooked').eq('user_id', userId).gte('shown_at', since).order('shown_at', { ascending: false }).limit(300),
      db().from('user_nutrition_goal').select('kcal_target').eq('user_id', userId).maybeSingle(),
    ]);
    const inventory = (inv ?? []).map((r: any) => ({ id: String(r.id), name: String(r.name), expiration_date: r.expiration_date ?? null }));
    if (inventory.length < 2) return { ok: false, status: 404, code: 'NO_INVENTORY', message: 'Add a few items to your fridge first.' };

    let candidates: LibraryRecipe[];
    try {
      candidates = await libraryCandidates();
    } catch (err) {
      logger.warn({ code: (err as { code?: string })?.code }, 'meal plan library read failed');
      return { ok: false, status: 503, code: 'RECIPES_UNAVAILABLE', message: 'Try again in a minute.' };
    }

    // The saved goal first, then the tags the user picked on the Recipes page.
    const goals: DietGoal[] = [];
    const saved = goalFromDietType(settings?.diet_type);
    if (saved) goals.push(saved);
    for (const g of parseGoals(settings?.diet_tags)) if (!goals.includes(g)) goals.push(g);

    const lang = languageFor(requestedLang, settings?.language, req.headers['x-app-lang']);
    const titles = await localizedTitles(candidates.map((c) => c.id), lang);
    const rawTarget = Number(nutritionGoal?.kcal_target);
    const meals = pickLibraryWeek({
      candidates,
      inventory,
      goals,
      allergens: settings?.allergies ?? [],
      dislikes: settings?.disliked_ingredients ?? [],
      seen: (seen ?? []) as { recipe_key: string; shown_at: string; cooked: boolean }[],
      startDate,
      dates,
      now: now(),
      titles,
      kcalTarget: Number.isFinite(rawTarget) && rawTarget > 0 ? rawTarget : null,
    });
    if (meals.length === 0) return { ok: false, status: 503, code: 'RECIPES_UNAVAILABLE', message: 'No recipe in the library fits right now.' };
    return { ok: true, meals, candidates: candidates.length, lang };
  }

  /** Rotation memory: each planned dish counts as shown on its day. Duplicate keys on a day are ignored. */
  async function rememberSeen(userId: string, meals: readonly PlanMeal[]): Promise<void> {
    const seenRows = meals.map((m) => ({ user_id: userId, recipe_key: m.recipeKey, shown_at: `${m.date}T12:00:00.000Z`, cooked: false }));
    const { error: seenErr } = await db().from('seen_recipes').upsert(seenRows, { onConflict: 'user_id,recipe_key,shown_at', ignoreDuplicates: true });
    if (seenErr) logger.warn({ code: seenErr.code }, 'seen_recipes plan write failed');
  }

  router.post('/week', ...guards, idempotent('plan_generate', { supabase: deps.supabase }), async (req: IdempotentRequest, res: Response) => {
    const userId = req.user!.id;
    const parsed = weekBody.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_PLAN_REQUEST', issues: parsed.error.issues.map((i) => i.path.join('.')) });
    const startDate = parsed.data.start_date ?? civilToday(now(), parsed.data.offset ?? 0);
    const endDate = addDays(startDate, 6);

    const picked = await pickFor(userId, req, startDate, weekDates(startDate), parsed.data.lang);
    if (!picked.ok) return res.status(picked.status).json({ success: false, code: picked.code, message: picked.message });
    const { meals } = picked;

    const { data: plan, error } = await db()
      .from('meal_plans')
      .insert({ user_id: userId, plan_type: 'weekly', start_date: startDate, end_date: endDate, meals, total_budget: null })
      .select(PLAN_COLUMNS)
      .single();
    if (error || !plan) {
      logger.error({ code: error?.code }, 'meal_plans.write failed');
      return res.status(500).json({ success: false, code: 'PLAN_WRITE_FAILED' });
    }

    await rememberSeen(userId, meals);

    const grounded = meals.filter((m) => m.nutrition_source === 'db').length;
    logger.info({ slots: meals.length, grounded, candidates: picked.candidates }, 'meal plan week created');
    return commitIdempotent(req, res, 201, { success: true, data: { plan } }, { supabase: deps.supabase });
  });

  /**
   * One day, re-picked (10 Oct, "Plan a new day" on the Recipes page). The date's
   * three slots are replaced in the plan that covers it; without one a one-day
   * plan is started so `/today` and `/week/current` find it.
   */
  router.post('/day', ...guards, idempotent('plan_generate', { supabase: deps.supabase }), async (req: IdempotentRequest, res: Response) => {
    const userId = req.user!.id;
    const parsed = dayBody.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_PLAN_REQUEST', issues: parsed.error.issues.map((i) => i.path.join('.')) });
    const date = parsed.data.date ?? civilToday(now(), parsed.data.offset ?? 0);

    const { plan: existing, error: readErr } = await currentPlan(userId, date);
    if (readErr) return res.status(503).json({ success: false, code: 'PLAN_UNAVAILABLE' });

    const picked = await pickFor(userId, req, existing?.start_date ?? date, [date], parsed.data.lang);
    if (!picked.ok) return res.status(picked.status).json({ success: false, code: picked.code, message: picked.message });
    const { meals } = picked;

    let plan: any = null;
    let error: any = null;
    if (existing) {
      const kept = planMeals(existing.meals).filter((m) => m.date !== date);
      ({ data: plan, error } = await db()
        .from('meal_plans')
        .update({ meals: [...kept, ...meals] })
        .eq('id', existing.id)
        .eq('user_id', userId)
        .select(PLAN_COLUMNS)
        .single());
    } else {
      ({ data: plan, error } = await db()
        .from('meal_plans')
        .insert({ user_id: userId, plan_type: 'weekly', start_date: date, end_date: date, meals, total_budget: null })
        .select(PLAN_COLUMNS)
        .single());
    }
    if (error || !plan) {
      logger.error({ code: error?.code }, 'meal_plans.write failed');
      return res.status(500).json({ success: false, code: 'PLAN_WRITE_FAILED' });
    }

    await rememberSeen(userId, meals);

    const grounded = meals.filter((m) => m.nutrition_source === 'db').length;
    logger.info({ slots: meals.length, grounded, candidates: picked.candidates, replaced: !!existing }, 'meal plan day picked');
    // The kept days were written in whatever language the plan had then; the
    // client replaces its week with this response, so they are read in today's.
    if (existing) plan = { ...plan, meals: await localizeMeals(planMeals(plan.meals), picked.lang) };
    return commitIdempotent(req, res, existing ? 200 : 201, { success: true, data: { plan, date } }, { supabase: deps.supabase });
  });

  /** The newest v2 weekly plan that covers `date`, or null. Legacy (v1) plans are skipped. */
  async function currentPlan(userId: string, date: string): Promise<{ plan: any | null; error: any | null }> {
    const { data, error } = await db()
      .from('meal_plans')
      .select(PLAN_COLUMNS)
      .eq('user_id', userId)
      .eq('plan_type', 'weekly')
      .lte('start_date', date)
      .gte('end_date', date)
      .order('created_at', { ascending: false })
      .limit(5);
    if (error) return { plan: null, error };
    return { plan: (data ?? []).find((p: any) => planMeals(p.meals).length > 0) ?? null, error: null };
  }

  router.get('/today', async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const offset = offsetSchema.safeParse(req.query.offset ?? 0);
    const date = civilToday(now(), offset.success ? offset.data : 0);
    const { plan, error } = await currentPlan(userId, date);
    if (error) {
      logger.error({ code: error.code }, 'meal_plans.read failed');
      return res.status(500).json({ success: false, code: 'PLAN_READ_FAILED' });
    }
    const meals = plan ? await localizeMeals(planMeals(plan.meals), await readingLanguage(req)) : [];
    const slots = plan ? slotsFor(meals, date) : { breakfast: null, lunch: null, dinner: null };
    return res.json({ success: true, data: { date, plan_id: plan?.id ?? null, start_date: plan?.start_date ?? null, end_date: plan?.end_date ?? null, slots } });
  });

  router.get('/week/current', async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id;
    const offset = offsetSchema.safeParse(req.query.offset ?? 0);
    const date = civilToday(now(), offset.success ? offset.data : 0);
    const { plan, error } = await currentPlan(userId, date);
    if (error) {
      logger.error({ code: error.code }, 'meal_plans.read failed');
      return res.status(500).json({ success: false, code: 'PLAN_READ_FAILED' });
    }
    const meals = plan ? await localizeMeals(planMeals(plan.meals), await readingLanguage(req)) : [];
    return res.json({ success: true, data: { date, plan: plan ? { ...plan, meals } : null } });
  });

  router.post('/:id/slots/:slot/log', idempotent('meal_create', { supabase: deps.supabase }), async (req: IdempotentRequest, res: Response) => {
    const userId = req.user!.id;
    const id = String(req.params.id);
    const slot = String(req.params.slot);
    if (!isUuid(id) || !(MEAL_SLOTS as readonly string[]).includes(slot)) return res.status(404).json({ success: false, code: 'NOT_FOUND' });
    const parsed = logBody.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_PLAN_REQUEST', issues: parsed.error.issues.map((i) => i.path.join('.')) });
    const date = parsed.data.date ?? civilToday(now(), parsed.data.offset ?? 0);

    const { data: plan, error } = await db().from('meal_plans').select(PLAN_COLUMNS).eq('id', id).eq('user_id', userId).maybeSingle();
    if (error) {
      logger.error({ code: error.code }, 'meal_plans.read failed');
      return res.status(500).json({ success: false, code: 'PLAN_READ_FAILED' });
    }
    if (!plan) return res.status(404).json({ success: false, code: 'NOT_FOUND' });
    const meals = planMeals(plan.meals);
    const recipeKey = parsed.data.recipe_key;
    const target = meals.find((m) => m.date === date && m.mealType === slot && (!recipeKey || m.recipeKey === recipeKey));
    if (!target) return res.status(404).json({ success: false, code: 'NOT_FOUND' });
    const portion = parsed.data.portion;
    if (!(PORTIONS as readonly number[]).includes(portion)) return res.status(400).json({ success: false, code: 'INVALID_PLAN_REQUEST', issues: ['portion'] });

    let grounded: GroundedItem[];
    let totals: Macros & { kcal_low?: number | null; kcal_high?: number | null };
    if (target.source === 'library') {
      // A library dish is logged the way /api/meals logs a recipe: the row's
      // per-serving database values × portion, re-read now so a row that lost
      // its grounding since the plan was written is refused, not logged.
      if (!target.recipe_id) return res.status(422).json({ success: false, code: 'PLAN_SLOT_UNGROUNDED', message: 'This dish has no database nutrition yet.' });
      const { data: rows, error: recipeErr } = await db().from('recipes_core').select(LIBRARY_COLUMNS).eq('id', target.recipe_id).limit(1);
      const row = (Array.isArray(rows) ? rows[0] : null) as LibraryRecipe | null;
      if (recipeErr || !row || !hasDbNutrition(row)) return res.status(422).json({ success: false, code: 'PLAN_SLOT_UNGROUNDED', message: 'This dish has no database nutrition yet.' });
      const perServing: Macros = {
        kcal: Number(row.kcal_per_serving),
        protein_g: Number(row.protein_g_per_serving ?? 0) || 0,
        carbs_g: Number(row.carbs_g_per_serving ?? 0) || 0,
        fat_g: Number(row.fat_g_per_serving ?? 0) || 0,
      };
      totals = servingFromRecipe(perServing, portion);
      grounded = [{ ...totals, confidence: 'high', name: row.title, grams: 1, input_amount: portion, input_unit: 'serving', conversion_source: 'db_serving', db_source: 'user', db_ref: null, inventory_item_id: null }];
    } else {
      if (target.nutrition_source !== 'db' || target.ingredients.some((i) => !i.db_source || !i.db_ref)) {
        return res.status(422).json({ success: false, code: 'PLAN_SLOT_UNGROUNDED', message: 'This dish has no database nutrition yet.' });
      }
      const items: Item[] = target.ingredients.map((i) => ({
        name: i.name,
        grams: Math.max(0.1, Math.round(i.grams * portion * 10) / 10),
        db_source: i.db_source as 'fatsecret' | 'off' | 'catalog',
        db_ref: i.db_ref as string,
        input_unit: 'g' as const,
        inventory_item_id: i.inventory_item_id ?? undefined,
        confidence: 'high' as const,
      }));
      try {
        grounded = await groundItems(items, db(), now());
      } catch (err) {
        if (err instanceof ItemUnmatched) return res.status(422).json({ success: false, code: 'ITEM_UNMATCHED', message: 'Pick a match for every item.' });
        if (err instanceof GroundingUnavailable) return res.status(503).json({ success: false, code: 'PROVIDER_UNAVAILABLE', message: 'Try again in a minute.' });
        throw err;
      }
      totals = mealTotal(grounded);
    }

    const householdId = await resolveHouseholdId(userId, db());
    const mealRow = {
      user_id: userId,
      household_id: householdId,
      slot,
      eaten_at: now().toISOString(),
      kcal: roundKcal(totals.kcal),
      protein_g: roundMacro(totals.protein_g),
      carbs_g: roundMacro(totals.carbs_g),
      fat_g: roundMacro(totals.fat_g),
      kcal_low: totals.kcal_low ?? null,
      kcal_high: totals.kcal_high ?? null,
      source: 'recipe',
      recipe_key: target.recipeKey,
    };
    const { data: meal, error: mealError } = await db().from('meals').insert(mealRow).select(MEAL_COLUMNS).single();
    if (mealError || !meal) {
      logger.error({ code: mealError?.code }, 'meals.write failed');
      return res.status(500).json({ success: false, code: 'MEAL_WRITE_FAILED' });
    }
    const itemRows = grounded.map((i) => ({
      meal_id: meal.id,
      user_id: userId,
      name: i.name,
      grams: i.grams,
      input_amount: i.input_amount,
      input_unit: i.input_unit,
      conversion_source: i.conversion_source,
      confidence: i.confidence,
      db_source: i.db_source,
      db_ref: i.db_ref,
      inventory_item_id: i.inventory_item_id,
      kcal: i.kcal,
      protein_g: i.protein_g,
      carbs_g: i.carbs_g,
      fat_g: i.fat_g,
    }));
    const { data: savedItems, error: itemsError } = await db().from('meal_items').insert(itemRows).select(ITEM_COLUMNS);
    if (itemsError) {
      logger.error({ code: itemsError.code }, 'meal_items.write failed');
      await db().from('meals').delete().eq('id', meal.id);
      return res.status(500).json({ success: false, code: 'MEAL_WRITE_FAILED' });
    }

    // Remember the tap on the plan itself so the widget shows the slot as logged.
    const updatedMeals = (Array.isArray(plan.meals) ? plan.meals : []).map((m: unknown) =>
      isPlanMeal(m) && m.date === date && m.mealType === slot && m.recipeKey === target.recipeKey ? { ...m, logged_meal_id: meal.id } : m,
    );
    const { error: planErr } = await db().from('meal_plans').update({ meals: updatedMeals, updated_at: now().toISOString() }).eq('id', id).eq('user_id', userId);
    if (planErr) logger.warn({ code: planErr.code }, 'meal_plans logged flag failed');
    const { error: cookedErr } = await db().from('seen_recipes').update({ cooked: true }).eq('user_id', userId).eq('recipe_key', target.recipeKey);
    if (cookedErr) logger.warn({ code: cookedErr.code }, 'seen_recipes cooked mark failed');

    return commitIdempotent(req, res, 201, { success: true, data: { meal: { ...meal, items: savedItems ?? [] }, plan_meal: { ...target, logged_meal_id: meal.id } } }, { supabase: deps.supabase });
  });

  return router;
}

export const mealPlanWeekRoutes = createMealPlanWeekRoutes();
