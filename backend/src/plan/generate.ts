/**
 * Meal plan v2 — generation (docs/holo-redesign-v4.md C8, S21).
 *
 * One model call writes seven days × three slots from the fridge and the
 * user's diet; the output is validated against `MealPlanWeekOutput` (no
 * nutrition keys, strict), checked for allergens and repeats, then grounded
 * (plan/ground.ts) and saved to `meal_plans.meals`. The route owns HTTP; this
 * module owns the prompt and the policy.
 *
 * The S2 `AiTask` union is closed in this session, so the call goes through
 * `legacy_text` in JSON mode and the schema is enforced here, not in aiCall.
 *
 * The week is written in two batches of days (8 Oct): 21 dishes in
 * one answer need more completion than costGuard's `maxDeclaredOutputTokens`
 * (3000) allows, so the single call was clamped and cut off mid-JSON every
 * time. The prompt now asks for compact JSON and names the batch's days (the
 * model otherwise wrote all seven); a live run used ~300 completion tokens per
 * day. The second batch sees the first batch's dishes, and only a batch that
 * fails, comes back invalid or repeats a dish is asked again.
 */

import { aiCall as defaultAiCall, type AiCallPayload, type AiCallResult } from '../ai/aiCall.js';
import { MealPlanDayOutput, MealPlanWeekOutput } from '../ai/schemas/mealPlanWeek.js';
import { AVOID_LIMIT, normalizeTitle, planRecipeKey } from './rotation.js';
import { dietPromptLabel } from '../recipes/diets.js';

export const PLAN_FEATURE_KEY = 'mealplan.week';
export const MAX_ATTEMPTS = 2;
/** Day indexes per model call; together they cover the whole week once. */
export const DAY_BATCHES: readonly (readonly number[])[] = [[0, 1, 2, 3], [4, 5, 6]];
/** Twelve dishes in compact JSON fit with room to spare; stays under costGuard.maxDeclaredOutputTokens. */
const MAX_OUTPUT_TOKENS = 2400;

export interface InventoryLine {
  id: string;
  name: string;
}

export interface PlanSettings {
  diet_type?: string | null;
  diet_tags?: string[] | null;
  allergies?: string[] | null;
  disliked?: string[] | null;
  language?: string | null;
}

export class PlanGenerationFailed extends Error {
  constructor(public readonly reason: 'invalid_output' | 'allergen' | 'repeats' | 'provider') {
    super(reason);
  }
}

export function buildWeekPrompt(inventory: readonly InventoryLine[], settings: PlanSettings, avoid: readonly string[], days: readonly number[] = [0, 1, 2, 3, 4, 5, 6]): { system: string; user: string } {
  const list = inventory.map((i) => `- ${i.name} (id ${i.id})`).join('\n');
  const constraints = [
    settings.diet_type ? `Diet: ${dietPromptLabel(settings.diet_type)}.` : '',
    settings.diet_tags?.length ? `Also aim for: ${settings.diet_tags.join(', ')}.` : '',
    settings.allergies?.length ? `Never use (allergies): ${settings.allergies.join(', ')}.` : '',
    settings.disliked?.length ? `Avoid: ${settings.disliked.join(', ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const avoidBlock = avoid.length ? `\nDo not write any of these dishes again (the user had them recently):\n${avoid.slice(0, AVOID_LIMIT).map((a) => `- ${a}`).join('\n')}\n` : '';
  const lang = settings.language && settings.language !== 'en' ? ` Dish titles and ingredient names in language "${settings.language}"; name_en always in English.` : '';
  return {
    system:
      'You plan seven days of realistic home-cooked meals (breakfast, lunch, dinner) from what the user has, for one person. ' +
      'Return strict compact JSON only (no indentation): {"days":[{"day":integer,"breakfast":SLOT,"lunch":SLOT,"dinner":SLOT}]} where SLOT = ' +
      '{"title":string,"minutes":integer,"ingredients":[{"name":string,"name_en":string,"grams":number,"inventory_item_id":string|null}]}. ' +
      `Write only ${days.length} of the 7 days: exactly ${days.length} day object(s) with day numbers ${days.join(', ')}, in that order, and nothing for any other day. Every dish title must be different across the whole week. ` +
      'Use inventory_item_id only from the list given; null for pantry staples not in the list (salt, oil, water). ' +
      'Grams per ingredient for one serving. Never write calories, nutrients or any other field.' +
      lang,
    user: `Fridge contents:\n${list}\n\n${constraints}\n${avoidBlock}\nUse mostly what is here first; a few common extra groceries are fine.\nWrite day numbers ${days.join(', ')} only.`,
  };
}

export interface GenerateWeekDeps {
  ai?: <T>(task: 'legacy_text', payload: AiCallPayload) => Promise<AiCallResult<T>>;
}

export interface GeneratedWeek {
  week: MealPlanWeekOutput;
  model: string;
}

const SLOTS = ['breakfast', 'lunch', 'dinner'] as const;

/** The asked days from one answer, one per index in order, or null when any is missing or malformed. */
export function pickBatchDays(data: unknown, days: readonly number[]): MealPlanDayOutput[] | null {
  const raw = (data as { days?: unknown } | null)?.days;
  if (!Array.isArray(raw)) return null;
  const out: MealPlanDayOutput[] = [];
  for (const d of days) {
    const hit = raw.filter((r) => (r as { day?: unknown })?.day === d);
    if (hit.length !== 1) return null;
    const parsed = MealPlanDayOutput.safeParse(hit[0]);
    if (!parsed.success) return null;
    out.push(parsed.data);
  }
  return out;
}

/** Titles in `days` that repeat an earlier dish of the week, each other, or a recent dish from history. */
export function batchRepeats(days: readonly MealPlanDayOutput[], earlier: readonly string[], avoid: readonly string[]): string[] {
  const avoidKeys = new Set(avoid.map((a) => planRecipeKey(a)));
  const seen = new Set(earlier.map(normalizeTitle));
  const out: string[] = [];
  for (const day of days) {
    for (const slot of SLOTS) {
      const title = day[slot].title;
      const key = normalizeTitle(title);
      if (seen.has(key) || avoidKeys.has(planRecipeKey(title))) out.push(title);
      seen.add(key);
    }
  }
  return out;
}

/**
 * Writes the week batch by batch (DAY_BATCHES, one after the other so each
 * batch sees the dishes already written), up to MAX_ATTEMPTS rounds; a batch
 * that fails, is invalid or repeats a dish is asked again with the offending
 * titles on the avoid list. An allergen is never retried away: that output is
 * refused outright.
 */
export async function generateWeek(inventory: readonly InventoryLine[], settings: PlanSettings, avoid: readonly string[], deps: GenerateWeekDeps = {}, userId?: string): Promise<GeneratedWeek> {
  const call = deps.ai ?? defaultAiCall;
  const parts: (MealPlanDayOutput[] | null)[] = DAY_BATCHES.map(() => null);
  const written = () => parts.flatMap((p) => p ?? []).flatMap((d) => SLOTS.map((s) => d[s].title));
  let avoidNow = [...avoid];
  let model = '';
  let last: PlanGenerationFailed['reason'] = 'provider';
  const allergens = (settings.allergies ?? []).map((a) => a.toLowerCase()).filter(Boolean);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    for (let i = 0; i < DAY_BATCHES.length; i++) {
      if (parts[i] != null) continue;
      const earlier = written();
      const prompt = buildWeekPrompt(inventory, settings, [...avoidNow, ...earlier], DAY_BATCHES[i]);
      let answer: AiCallResult<unknown>;
      try {
        answer = await call<unknown>('legacy_text', {
          system: prompt.system,
          user: prompt.user,
          jsonMode: true,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          attribution: { userId, featureKey: PLAN_FEATURE_KEY },
        });
      } catch {
        // aiCall throws on a provider error and on JSON it cannot parse alike; the batch gets another round.
        last = 'provider';
        continue;
      }
      const days = pickBatchDays(answer.data, DAY_BATCHES[i]);
      if (!days) {
        last = 'invalid_output';
        continue;
      }
      if (allergens.length) {
        for (const day of days) {
          for (const slot of SLOTS) {
            if (day[slot].ingredients.some((ing) => allergens.some((a) => ing.name_en.toLowerCase().includes(a) || ing.name.toLowerCase().includes(a)))) {
              throw new PlanGenerationFailed('allergen');
            }
          }
        }
      }
      const repeats = batchRepeats(days, earlier, avoid);
      if (repeats.length) {
        last = 'repeats';
        avoidNow = [...avoidNow, ...repeats];
        continue;
      }
      parts[i] = days;
      model = answer.model;
    }
    if (parts.every((p) => p != null)) {
      const week = MealPlanWeekOutput.safeParse({ days: (parts as MealPlanDayOutput[][]).flat() });
      if (!week.success) throw new PlanGenerationFailed('invalid_output');
      return { week: week.data, model };
    }
  }
  throw new PlanGenerationFailed(last);
}
