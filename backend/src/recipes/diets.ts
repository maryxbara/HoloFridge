/**
 * Holo upgrade S17: diet goals (C5). Pure, no I/O.
 *
 * The UI shows goals (Balanced, High protein, Low carb, …). Only one of them
 * is persisted today — `user_settings.diet_type`, written by Profile in its
 * historical camelCase vocabulary (`glutenFree`, `sugarFree`). The rest stay
 * on the device until the S21 `diet_tags` column lands. This module maps the
 * UI goals onto what the library already carries (`recipes_core.diet_type`,
 * `tags`, `cuisine`, `protein`) and onto the model-facing DIET_TAGS enum,
 * which stays read-only in `ai/schemas/recipeGenerate.ts`.
 *
 * Mirrored by `frontend/src/recipes/diets.ts` (DIET_GOALS order and the
 * diet_type ↔ goal mapping must stay identical).
 */

import { DIET_TAGS } from '../ai/schemas/recipeGenerate.js';
import { firstAllergenConflict, firstWordConflict, recipeIngredientNames } from '../utils/allergenFilter.js';

export const DIET_GOALS = [
  // Lifestyle — the original eleven, in the order the Recipes chips show them.
  'balanced',
  'high_protein',
  'low_carb',
  'vegetarian',
  'vegan',
  'mediterranean',
  'keto',
  'pescatarian',
  'gluten_free',
  'sugar_free',
  'paleo',
  // Lifestyle — more
  'flexitarian',
  'lacto_vegetarian',
  'ovo_vegetarian',
  'whole30',
  'carnivore',
  'raw_food',
  'dairy_free',
  'lactose_free',
  'low_fat',
  'low_calorie',
  'high_fiber',
  'nordic',
  'mind',
  // Therapeutic — usually set with a doctor or dietitian
  'gaps',
  'scd',
  'low_fodmap',
  'aip',
  'dash',
  'diabetic',
  'low_glycemic',
  'low_sodium',
  'renal',
  'low_histamine',
  'low_oxalate',
  'low_purine',
  'low_fiber',
  'anti_inflammatory',
  'low_iodine',
  // Religious
  'halal',
  'kosher',
] as const;
export type DietGoal = (typeof DIET_GOALS)[number];

/** Goals that remove recipes outright; everything else only re-ranks. */
export const HARD_GOALS: ReadonlySet<DietGoal> = new Set<DietGoal>([
  'vegetarian',
  'vegan',
  'pescatarian',
  'gluten_free',
  'lacto_vegetarian',
  'ovo_vegetarian',
]);

/**
 * Spellings of a goal that cannot be derived from its key. Every goal key is
 * also accepted as-is, with `_`/`-`/space folded and with the separators
 * removed (`lowFodmap`, `low-fodmap`, `lowfodmap` → `low_fodmap`).
 */
const GOAL_ALIASES: Record<string, DietGoal> = {
  ketogenic: 'keto',
  pescetarian: 'pescatarian',
  fodmap: 'low_fodmap',
  diabetes: 'diabetic',
  diabetes_friendly: 'diabetic',
  autoimmune: 'aip',
  autoimmune_protocol: 'aip',
  kidney: 'renal',
  kidney_friendly: 'renal',
  low_salt: 'low_sodium',
  low_gi: 'low_glycemic',
  raw: 'raw_food',
  raw_vegan: 'raw_food',
  specific_carbohydrate: 'scd',
  gut_and_psychology_syndrome: 'gaps',
  heart_healthy: 'dash',
};

const GOAL_LOOKUP: Record<string, DietGoal> = (() => {
  const out: Record<string, DietGoal> = {};
  for (const g of DIET_GOALS) {
    out[g] = g;
    out[g.replace(/_/g, '')] = g;
  }
  for (const [k, g] of Object.entries(GOAL_ALIASES)) {
    out[k] = g;
    out[k.replace(/_/g, '')] = g;
  }
  return out;
})();

/** `user_settings.diet_type` → goal, or null for none / unknown values. */
export function goalFromDietType(dietType: string | null | undefined): DietGoal | null {
  if (!dietType) return null;
  const key = dietType
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  return GOAL_LOOKUP[key] ?? GOAL_LOOKUP[key.replace(/_/g, '')] ?? null;
}

/** Goal → the value Profile has always written to `diet_type`. */
export function dietTypeFromGoal(goal: DietGoal | null): string | null {
  switch (goal) {
    case 'gluten_free':
      return 'glutenFree';
    case 'sugar_free':
      return 'sugarFree';
    case 'balanced':
      return null;
    default:
      return goal;
  }
}

/**
 * One English line per goal for the prompts, so the model reads "GAPS" as a
 * rule set and not as a word. Only goals whose key is not self-explanatory
 * are listed; the others are rendered from the key.
 */
const PROMPT_HINTS: Partial<Record<DietGoal, string>> = {
  flexitarian: 'flexitarian (mostly plant-based, meat occasionally)',
  lacto_vegetarian: 'lacto-vegetarian (vegetarian with dairy, no eggs)',
  ovo_vegetarian: 'ovo-vegetarian (vegetarian with eggs, no dairy)',
  whole30: 'Whole30 (no grains, legumes, dairy, added sugar or alcohol)',
  carnivore: 'carnivore (animal foods only)',
  raw_food: 'raw food (nothing heated above about 45 °C)',
  mind: 'MIND diet (Mediterranean-DASH: leafy greens, berries, nuts, olive oil, fish, little red meat and sweets)',
  gaps: 'GAPS diet (no grains, starchy vegetables, refined sugar or lactose; bone broth, meat, fish, eggs, non-starchy vegetables, fermented foods)',
  scd: 'Specific Carbohydrate Diet (no grains, starches, lactose or sucrose; monosaccharide fruit and vegetables, meat, eggs, aged cheese, homemade yogurt)',
  low_fodmap: 'low-FODMAP (no onion, garlic, wheat, most legumes, lactose, honey or high-fructose fruit)',
  aip: 'autoimmune protocol (paleo plus no eggs, nuts, seeds, nightshades, dairy or alcohol)',
  dash: 'DASH (low sodium, rich in vegetables, fruit, whole grains, low-fat dairy and lean protein)',
  diabetic: 'diabetes-friendly (low glycemic load, controlled carbohydrates, no added sugar)',
  low_glycemic: 'low glycemic index',
  low_sodium: 'low sodium (no added salt, no salty processed foods)',
  renal: 'kidney-friendly (low sodium, potassium and phosphorus, moderate protein)',
  low_histamine: 'low histamine (no aged, fermented, cured or canned foods, no tomato, spinach, eggplant, avocado, citrus or alcohol)',
  low_oxalate: 'low oxalate (no spinach, rhubarb, beets, nuts, chocolate or soy)',
  low_purine: 'low purine (no organ meat, red meat, anchovies, sardines, shellfish or beer)',
  low_fiber: 'low fiber / low residue (refined grains, peeled cooked vegetables, no seeds, skins or whole grains)',
  anti_inflammatory: 'anti-inflammatory (oily fish, olive oil, vegetables, berries, nuts, whole grains; little processed food or added sugar)',
  low_iodine: 'low iodine (no iodised salt, seafood, seaweed, dairy or egg yolk)',
  halal: 'halal (no pork or pork derivatives, no alcohol, halal meat)',
  kosher: 'kosher (no pork or shellfish, no meat with dairy in the same dish)',
};

/**
 * How a saved `diet_type` reads inside a prompt. Known goals get their hint;
 * anything else (an older free-text value) is passed through unchanged.
 */
export function dietPromptLabel(dietType: string | null | undefined): string {
  const goal = goalFromDietType(dietType);
  if (!goal) return String(dietType ?? '').trim();
  return PROMPT_HINTS[goal] ?? goal.replace(/_/g, ' ');
}

/** Goal → model-facing tags the prompt schema already accepts. */
export function modelTagsForGoals(goals: readonly DietGoal[]): (typeof DIET_TAGS)[number][] {
  const out = new Set<(typeof DIET_TAGS)[number]>();
  for (const g of goals) {
    if (g === 'vegetarian' || g === 'pescatarian' || g === 'lacto_vegetarian' || g === 'ovo_vegetarian') out.add('vegetarian');
    if (g === 'vegan') {
      out.add('vegan');
      out.add('dairy_free');
    }
    if (g === 'high_protein' || g === 'carnivore') out.add('high_protein');
    if (g === 'low_carb' || g === 'keto' || g === 'carnivore') out.add('low_carb');
    if (g === 'gluten_free' || g === 'paleo' || g === 'whole30' || g === 'aip' || g === 'gaps' || g === 'scd') out.add('gluten_free');
    if (g === 'paleo' || g === 'whole30' || g === 'aip' || g === 'dairy_free' || g === 'lactose_free' || g === 'ovo_vegetarian') out.add('dairy_free');
  }
  return DIET_TAGS.filter((t) => out.has(t));
}

export interface DietRecipe {
  diet_type?: string | null;
  tags?: string[] | null;
  cuisine?: string | null;
  /** Grams per serving when the library knows it. */
  protein?: number | null;
  /** The ingredient rows as the library stores them; read through `recipeIngredientNames`. */
  ingredients?: unknown;
  base_ingredients?: unknown;
  /** Already-derived English ingredient names, when the caller has them. */
  ingredient_names?: readonly string[];
}

// ---------------------------------------------------------------------------
// Ingredient rules. The library labels five diets (vegetarian, vegan,
// pescatarian, gluten-free, sugar-free); every other goal is decided from the
// ingredient list. `groups` are allergen groups from utils/allergenFilter.ts
// (so "dairy" already knows about mozzarella and "coconut milk" is not milk);
// `words` are plain foods that are not allergens.
// ---------------------------------------------------------------------------

const ADDED_SUGAR = [
  'sugar', 'syrup', 'molasses', 'agave', 'maple', 'jam', 'jelly', 'marmalade', 'candy', 'candied',
  'icing', 'frosting', 'sweetened', 'marshmallow', 'nutella', 'caramel', 'toffee', 'fudge',
  'cookie', 'cola', 'lemonade', 'dulce de leche',
  'condensed milk', 'sprinkles', 'glucose', 'dextrose', 'fructose', 'sweetener',
];
const STARCHY = ['potato', 'yam', 'cassava', 'tapioca', 'parsnip', 'plantain', 'cornstarch', 'arrowroot'];
const PSEUDO_GRAINS = ['quinoa', 'millet', 'sorghum', 'teff', 'amaranth', 'cereal', 'granola', 'muesli'];
const GRAIN_GROUPS = ['gluten', 'wheat', 'corn', 'rice', 'oats', 'buckwheat'];
const CURED_MEAT = [
  'bacon', 'ham', 'salami', 'sausage', 'pepperoni', 'prosciutto', 'pancetta', 'chorizo', 'hot dog',
  'jerky', 'pastrami', 'mortadella', 'spam', 'corned beef', 'lardon', 'kielbasa', 'frankfurter',
];
const SALTY = [
  'soy sauce', 'fish sauce', 'bouillon', 'stock cube', 'miso', 'worcestershire', 'teriyaki', 'hoisin',
  'oyster sauce', 'pickle', 'pickled', 'capers', 'anchovy', 'anchovies', 'brine', 'salted', 'olives',
  'feta', 'halloumi', 'parmesan', 'blue cheese', 'cured',
];
const MEAT = [
  'meat', 'beef', 'veal', 'lamb', 'mutton', 'pork', 'chicken', 'turkey', 'duck', 'goose',
  'rabbit', 'venison', 'mince', 'minced', 'steak', 'kebab', 'schnitzel', 'cutlet', 'loin',
  'tenderloin', 'ribeye', 'sirloin', 'brisket', 'offal', 'liver', 'bone broth', 'gravy',
  ...CURED_MEAT,
];
const REFINED = ['white bread', 'white flour', 'white rice', 'margarine', 'fried', 'deep-fried'];
const DRIED_FRUIT = ['dates', 'raisins', 'raisin', 'dried fruit', 'prune', 'prunes', 'fruit juice'];
const HIGH_FIBER_FOODS = [
  'lentil', 'lentils', 'bean', 'beans', 'chickpea', 'chickpeas', 'oats', 'oatmeal', 'whole wheat',
  'wholemeal', 'whole grain', 'wholegrain', 'quinoa', 'bran', 'barley', 'brown rice', 'broccoli',
  'raspberry', 'raspberries', 'chia', 'flax', 'flaxseed', 'artichoke', 'pear', 'kale', 'cabbage',
  'avocado', 'almonds', 'edamame', 'split peas',
];

interface DietRule {
  /** Allergen groups the diet excludes (keys of `ALLERGEN_SOURCES`). */
  groups?: readonly string[];
  /** Plain foods the diet excludes. */
  words?: readonly string[];
  /** Foods the diet asks for; a recipe fits when it names at least one. */
  includes?: readonly string[];
  /** Kosher: meat and dairy do not share a dish. */
  meatAndDairy?: boolean;
  /** Vegetarian variants: the base label must already say vegetarian. */
  requiresVegetarianLabel?: boolean;
  /**
   * A recipe whose ingredients break the rule is removed, not just ranked
   * lower. Set for diets a person follows for a medical, allergy or religious
   * reason, where a non-compliant dish is noise rather than a weaker match.
   */
  strict?: boolean;
}

const DIABETIC_WORDS = [...ADDED_SUGAR, ...DRIED_FRUIT, 'white rice', 'white bread', 'white flour', 'cornflakes', 'pancake', 'waffle'];

const GOAL_RULES: Partial<Record<DietGoal, DietRule>> = {
  gluten_free: { groups: ['gluten'], strict: true },
  sugar_free: { words: [...ADDED_SUGAR, 'honey'], strict: true },
  dairy_free: { groups: ['dairy'], strict: true },
  lactose_free: { groups: ['dairy'], strict: true },
  lacto_vegetarian: { groups: ['eggs'], requiresVegetarianLabel: true, strict: true },
  ovo_vegetarian: { groups: ['dairy'], requiresVegetarianLabel: true, strict: true },
  paleo: { groups: [...GRAIN_GROUPS, 'legumes', 'dairy', 'soy', 'peanuts'], words: [...ADDED_SUGAR, ...PSEUDO_GRAINS, 'refined'], strict: true },
  whole30: { groups: [...GRAIN_GROUPS, 'legumes', 'dairy', 'soy', 'peanuts', 'alcohol'], words: [...ADDED_SUGAR, ...PSEUDO_GRAINS, 'honey'], strict: true },
  keto: {
    groups: [...GRAIN_GROUPS, 'legumes', 'bananas', 'mango', 'pineapple', 'apples', 'melon', 'stone fruit'],
    words: [...ADDED_SUGAR, ...STARCHY, ...PSEUDO_GRAINS, ...DRIED_FRUIT, 'honey', 'grape', 'grapes'],
    strict: true,
  },
  low_carb: { groups: GRAIN_GROUPS, words: [...ADDED_SUGAR, ...STARCHY, ...PSEUDO_GRAINS] },
  carnivore: { includes: [...MEAT, 'fish', 'salmon', 'tuna', 'egg', 'eggs', 'butter', 'tallow', 'lard'] },
  raw_food: { words: ['cooked', 'roasted', 'baked', 'fried', 'grilled', 'boiled', ...MEAT, 'fish', 'egg', 'eggs', 'flour', 'bread', 'pasta', 'rice'] },
  low_fat: { words: ['butter', 'lard', 'tallow', 'cream', 'ghee', 'mayonnaise', 'fried', 'deep-fried', ...CURED_MEAT] },
  high_fiber: { includes: HIGH_FIBER_FOODS },
  gaps: {
    groups: [...GRAIN_GROUPS, 'soy'],
    words: [...ADDED_SUGAR, ...STARCHY, ...PSEUDO_GRAINS, 'milk', 'cream', 'ice cream'],
    strict: true,
  },
  scd: {
    groups: [...GRAIN_GROUPS, 'soy', 'chocolate'],
    words: [...ADDED_SUGAR, ...STARCHY, ...PSEUDO_GRAINS, 'milk', 'cream', 'ice cream'],
    strict: true,
  },
  low_fodmap: {
    groups: ['alliums', 'wheat', 'gluten', 'legumes', 'apples', 'stone fruit', 'mango', 'mushrooms', 'honey'],
    words: [
      'milk', 'cream', 'yogurt', 'yoghurt', 'ricotta', 'cottage cheese', 'ice cream', 'cauliflower',
      'asparagus', 'artichoke', 'watermelon', 'pear', 'blackberry', 'blackberries', 'cashew',
      'cashews', 'pistachio', 'pistachios', 'agave', 'high fructose',
    ],
    strict: true,
  },
  aip: {
    groups: [...GRAIN_GROUPS, 'legumes', 'dairy', 'eggs', 'tree nuts', 'peanuts', 'seeds', 'nightshades', 'alcohol', 'soy', 'chocolate', 'caffeine'],
    words: [...ADDED_SUGAR, ...PSEUDO_GRAINS],
    strict: true,
  },
  dash: { words: [...CURED_MEAT, ...SALTY, ...ADDED_SUGAR] },
  diabetic: { words: DIABETIC_WORDS },
  low_glycemic: { words: DIABETIC_WORDS },
  low_sodium: { words: [...CURED_MEAT, ...SALTY] },
  renal: {
    groups: ['bananas', 'avocado', 'legumes', 'tree nuts', 'peanuts', 'dairy', 'chocolate'],
    words: ['potato', 'tomato', 'orange', 'spinach', 'bran', 'whole wheat', 'wholemeal', 'brown rice', ...DRIED_FRUIT, ...CURED_MEAT, ...SALTY],
  },
  low_histamine: { groups: ['histamine'], strict: true },
  low_oxalate: {
    words: [
      'spinach', 'rhubarb', 'beet', 'beetroot', 'chard', 'almond', 'almonds', 'cashew', 'cashews',
      'peanut', 'peanuts', 'chocolate', 'cocoa', 'soy', 'tofu', 'sweet potato', 'potato', 'okra',
      'buckwheat', 'bran', 'black tea', 'raspberry', 'raspberries', 'fig', 'figs', 'dates', 'sesame',
      'tahini', 'quinoa',
    ],
  },
  low_purine: {
    groups: ['crustaceans'],
    words: [
      'liver', 'offal', 'sweetbread', 'anchovy', 'anchovies', 'sardine', 'sardines',
      'mackerel', 'herring', 'mussel', 'mussels', 'scallop', 'scallops', 'trout', 'tuna', 'haddock',
      'beef', 'lamb', 'pork', 'venison', 'bacon', 'ham', 'game', 'beer', 'yeast extract', 'marmite',
      'gravy', 'stock cube', 'bouillon',
    ],
  },
  low_fiber: {
    groups: ['legumes', 'tree nuts', 'seeds'],
    words: [
      'whole grain', 'wholegrain', 'whole wheat', 'wholemeal', 'bran', 'brown rice', 'quinoa', 'oats',
      'oatmeal', 'granola', 'muesli', 'popcorn', 'broccoli', 'cauliflower', 'cabbage', 'kale',
      'brussels sprouts', 'corn', 'raspberry', 'raspberries', 'blackberry', 'blackberries', ...DRIED_FRUIT,
    ],
  },
  anti_inflammatory: { words: [...ADDED_SUGAR, ...CURED_MEAT, ...REFINED] },
  low_iodine: {
    groups: ['fish', 'shellfish', 'dairy', 'eggs', 'soy'],
    words: ['iodized salt', 'iodised salt', 'seaweed', 'nori', 'kelp', 'kombu', 'wakame', 'dulse', 'molasses', 'carrageenan'],
    strict: true,
  },
  halal: { groups: ['pork', 'alcohol'], strict: true },
  kosher: {
    groups: ['pork', 'shellfish'],
    words: ['rabbit', 'catfish', 'eel', 'shark', 'swordfish', 'sturgeon', 'caviar'],
    meatAndDairy: true,
    strict: true,
  },
};

function namesOf(recipe: DietRecipe): string[] {
  if (recipe.ingredient_names) return recipe.ingredient_names.map((n) => String(n).toLowerCase());
  return recipeIngredientNames(recipe);
}

/**
 * Whether the ingredient list breaks the goal's rule. `null` when the recipe
 * has no ingredient list to judge, or the goal has no ingredient rule.
 */
function ingredientsBreak(recipe: DietRecipe, goal: DietGoal, names: string[]): boolean | null {
  const rule = GOAL_RULES[goal];
  if (!rule || names.length === 0) return null;
  if (rule.includes) return firstWordConflict(names, rule.includes) === null;
  if (rule.groups && firstAllergenConflict(names, [...rule.groups])) return true;
  if (rule.words && firstWordConflict(names, rule.words)) return true;
  if (rule.meatAndDairy && firstWordConflict(names, MEAT) && firstAllergenConflict(names, ['dairy'])) return true;
  return false;
}

/** True when the goal removes recipes outright — always, or once ingredients are known. */
export function isHardGoal(goal: DietGoal, recipe?: DietRecipe): boolean {
  if (HARD_GOALS.has(goal)) return true;
  const rule = GOAL_RULES[goal];
  if (!rule?.strict) return false;
  return recipe ? namesOf(recipe).length > 0 : false;
}

const MED_CUISINES = ['mediterranean', 'greek', 'italian', 'spanish', 'turkish', 'middle eastern', 'lebanese', 'moroccan'];
const NORDIC_CUISINES = ['nordic', 'scandinavian', 'swedish', 'danish', 'norwegian', 'finnish', 'icelandic'];
const HIGH_PROTEIN_G = 25;

function norm(v: string | null | undefined): string {
  return (v ?? '').toLowerCase().replace(/[\s_]+/g, '-').trim();
}

function labels(recipe: DietRecipe): string[] {
  return [norm(recipe.diet_type), ...(recipe.tags ?? []).map((t) => norm(t))].filter(Boolean);
}

function has(list: string[], ...needles: string[]): boolean {
  return list.some((l) => needles.some((n) => l === n || l.includes(n)));
}

/** Whole-label match only, for short words that would otherwise match inside other tags ("dash" in "dashi"). */
function hasExact(list: string[], ...needles: string[]): boolean {
  return list.some((l) => needles.includes(l));
}

function cuisineIn(recipe: DietRecipe, cuisines: string[]): boolean {
  return cuisines.includes((recipe.cuisine ?? '').toLowerCase().trim());
}

/**
 * Library labels that satisfy the goals added after S17. `any` matches as a
 * substring of a label, `exact` as a whole label. Everything here is a soft
 * goal except the two vegetarian variants, so a label the base does not carry
 * only costs ranking, never the whole rail.
 */
const GOAL_LABELS: Partial<Record<DietGoal, { any?: string[]; exact?: string[]; cuisines?: string[] }>> = {
  flexitarian: { any: ['flexitarian', 'vegetarian', 'vegan', 'plant-based', 'pescatarian'] },
  lacto_vegetarian: { any: ['lacto-vegetarian', 'vegetarian', 'vegan', 'plant-based'] },
  ovo_vegetarian: { any: ['ovo-vegetarian', 'vegetarian', 'vegan', 'plant-based'] },
  whole30: { any: ['whole30', 'paleo'] },
  carnivore: { any: ['carnivore'] },
  raw_food: { any: ['raw-food', 'raw-vegan', 'no-cook'], exact: ['raw'] },
  dairy_free: { any: ['dairy-free', 'vegan', 'plant-based'] },
  lactose_free: { any: ['lactose-free', 'dairy-free', 'vegan', 'plant-based'] },
  low_fat: { any: ['low-fat'] },
  low_calorie: { any: ['low-calorie', 'low-cal'] },
  high_fiber: { any: ['high-fiber', 'high-fibre', 'whole-grain', 'wholegrain'] },
  nordic: { any: ['nordic', 'scandinavian'], cuisines: NORDIC_CUISINES },
  mind: { any: ['mind-diet', 'mediterranean'], exact: ['mind', 'dash'], cuisines: MED_CUISINES },
  gaps: { any: ['grain-free', 'scd'], exact: ['gaps'] },
  scd: { any: ['grain-free', 'scd'], exact: ['gaps'] },
  low_fodmap: { any: ['low-fodmap', 'fodmap'] },
  aip: { any: ['autoimmune'], exact: ['aip'] },
  dash: { any: ['dash-diet', 'low-sodium', 'heart-healthy'], exact: ['dash'] },
  diabetic: { any: ['diabetic', 'diabetes-friendly', 'low-glycemic', 'low-gi', 'low-sugar', 'sugar-free', 'low-carb'] },
  low_glycemic: { any: ['low-glycemic', 'low-gi', 'diabetic'] },
  low_sodium: { any: ['low-sodium', 'low-salt'], exact: ['dash'] },
  renal: { any: ['renal', 'kidney-friendly', 'low-potassium', 'low-phosphorus'] },
  low_histamine: { any: ['low-histamine'] },
  low_oxalate: { any: ['low-oxalate'] },
  low_purine: { any: ['low-purine', 'gout-friendly'] },
  low_fiber: { any: ['low-fiber', 'low-fibre', 'low-residue'] },
  anti_inflammatory: { any: ['anti-inflammatory', 'mediterranean'], cuisines: MED_CUISINES },
  low_iodine: { any: ['low-iodine'] },
  halal: { any: ['halal', 'vegetarian', 'vegan', 'plant-based', 'pescatarian'] },
  kosher: { any: ['kosher', 'vegetarian', 'vegan', 'plant-based'] },
};

/**
 * True when the recipe satisfies a single goal.
 *
 * Labels decide the five diets the base labels and anything without an
 * ingredient list. For every other goal the ingredient list decides: a recipe
 * fits when its library label says so, or when no ingredient breaks the rule.
 */
export function recipeFitsGoal(recipe: DietRecipe, goal: DietGoal): boolean {
  const byLabel = labelFitsGoal(recipe, goal);
  const rule = GOAL_RULES[goal];
  if (!rule) return byLabel;
  const broken = ingredientsBreak(recipe, goal, namesOf(recipe));
  if (broken === null) return byLabel;
  if (rule.requiresVegetarianLabel) return labelFitsGoal(recipe, 'vegetarian') && !broken;
  return byLabel || !broken;
}

/** The label-only half of `recipeFitsGoal`. */
function labelFitsGoal(recipe: DietRecipe, goal: DietGoal): boolean {
  const l = labels(recipe);
  switch (goal) {
    case 'balanced':
      return true;
    case 'vegan':
      return has(l, 'vegan', 'plant-based');
    case 'vegetarian':
      return has(l, 'vegetarian', 'vegan', 'plant-based');
    case 'pescatarian':
      return has(l, 'pescatarian', 'vegetarian', 'vegan', 'plant-based', 'seafood', 'fish');
    case 'gluten_free':
      return has(l, 'gluten-free');
    case 'sugar_free':
      return has(l, 'sugar-free', 'no-sugar', 'low-sugar');
    case 'paleo':
      return has(l, 'paleo', 'whole30');
    case 'keto':
      return has(l, 'keto', 'ketogenic');
    case 'low_carb':
      return has(l, 'low-carb', 'keto', 'ketogenic');
    case 'high_protein':
      return has(l, 'high-protein') || (typeof recipe.protein === 'number' && recipe.protein >= HIGH_PROTEIN_G);
    case 'mediterranean':
      return has(l, 'mediterranean') || cuisineIn(recipe, MED_CUISINES);
    default: {
      const spec = GOAL_LABELS[goal];
      if (!spec) return true;
      if (spec.any && has(l, ...spec.any)) return true;
      if (spec.exact && hasExact(l, ...spec.exact)) return true;
      if (spec.cuisines && cuisineIn(recipe, spec.cuisines)) return true;
      return false;
    }
  }
}

/**
 * Diet fit for a goal set: `null` when a hard goal rejects the recipe,
 * otherwise the share of soft goals satisfied (1 when there are none).
 */
export function dietFit(recipe: DietRecipe, goals: readonly DietGoal[]): number | null {
  const unique = [...new Set(goals)];
  for (const g of unique) if (isHardGoal(g, recipe) && !recipeFitsGoal(recipe, g)) return null;
  const soft = unique.filter((g) => !isHardGoal(g, recipe) && g !== 'balanced');
  if (soft.length === 0) return 1;
  const hit = soft.filter((g) => recipeFitsGoal(recipe, g)).length;
  return hit / soft.length;
}

/**
 * One saved diet applied to a library result: recipes the diet rejects are
 * dropped, the rest keep their order with the fitting ones first. Unknown or
 * empty diets return the rows untouched.
 */
export function applyDietToRecipes<T extends DietRecipe>(rows: T[], dietType: string | null | undefined): T[] {
  const goal = goalFromDietType(dietType);
  if (!goal || goal === 'balanced') return rows;
  const kept: Array<{ row: T; i: number; fit: number }> = [];
  rows.forEach((row, i) => {
    const fit = dietFit(row, [goal]);
    if (fit !== null) kept.push({ row, i, fit });
  });
  kept.sort((a, b) => b.fit - a.fit || a.i - b.i);
  return kept.map((k) => k.row);
}

/**
 * The `recipes_core.diet_type` value to filter by for a saved diet, or '' when
 * the base does not label that diet and the ingredient rules must decide.
 */
export function libraryDietLabel(dietType: string | null | undefined): string {
  switch (goalFromDietType(dietType)) {
    case 'vegetarian':
      return 'vegetarian';
    case 'vegan':
      return 'vegan';
    case 'pescatarian':
      return 'pescatarian';
    case 'gluten_free':
      return 'gluten-free';
    case 'sugar_free':
      return 'sugar-free';
    default:
      return '';
  }
}

/** Parses a goal list from query / body input, dropping unknown values. */
export function parseGoals(input: unknown): DietGoal[] {
  const raw = Array.isArray(input) ? input : typeof input === 'string' ? input.split(',') : [];
  const out: DietGoal[] = [];
  for (const v of raw) {
    const g = goalFromDietType(String(v));
    if (g && !out.includes(g)) out.push(g);
  }
  return out;
}
