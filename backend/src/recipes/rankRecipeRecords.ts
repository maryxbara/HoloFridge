/**
 * The four rank recipes and their four dietary-safe alternatives (docs/content/
 * rank-recipes.md, Mariia, 6 Nov 2026): one canonical record per recipe, the
 * only place their amounts, yields and nutrition sources live, as for the
 * streak recipes (`streakRecipes.ts`, whose types and nutrition this reuses).
 * The alternatives are vegan and free of the major EU allergens except the
 * sulphites in vinegar and the celery a bought stock may hold. Words in every
 * language come from `data/rankRecipes.i18n.ts`.
 *
 * Nutrition comes from the pinned source of each ingredient (a USDA row in
 * public.products, or an Open Food Facts label), read at seed time. Totals are
 * the sum of the raw ingredients: nothing is drained, so cooking changes only
 * the weight the batch is divided by. Every finished weight is an estimate.
 * Ingredient keys are `ingredient_catalog.canonical_key` where the catalog has
 * the food; the rest keep the plan's key.
 *
 * Ids are the ones in `rankRecipes.ts` (server) and
 * `frontend/src/achievements/rankRecipes.ts`; change all three together.
 */

import { RANK_TRANSLATIONS } from './data/rankRecipes.i18n.js';
import type { NutritionRef, StreakRecipe, StreakTranslations } from './streakRecipes.js';

export type RankRecipeKey = 'commis' | 'line_cook' | 'sous_chef' | 'chef_de_cuisine';

export interface RankRecipeRecord extends Omit<StreakRecipe, 'day'> {
  rank: RankRecipeKey;
}

const SALT: NutritionRef = { source: 'none', row: 'Salt', note: 'To taste; no energy, not counted.' };
const PEPPER: NutritionRef = { source: 'none', row: 'Black pepper', note: 'To taste; trace energy, not counted.' };
const OLIVE_OIL: NutritionRef = { source: 'usda', productId: '49a61931-dcb8-4738-ba64-7f3c6b3ac404', row: 'Oil, olive, salad or cooking', note: '1 cup = 216 g (USDA), 0.913 g/ml.' };
const OLIVE_OIL_DENSITY = 0.913;
const BEETROOT: NutritionRef = { source: 'usda', productId: '015661d9-fcbc-41e4-bbed-27c6c6dfa3fb', row: 'Beets, raw', note: 'Weighed raw with the skin; the peel slipped off after roasting is not subtracted.' };
const LENTILS: NutritionRef = { source: 'usda', productId: '6fb78d06-ed30-40a3-b618-e100d1611680', row: 'Lentils, mature seeds, cooked, boiled, without salt', note: 'Weighed cooked and drained; green lentils, USDA has one row for all lentils.' };
const ARUGULA: NutritionRef = { source: 'usda', productId: '235ca55c-a518-4bf4-82de-09c3d10f5668', row: 'Arugula, raw' };
const PUMPKIN_SEEDS: NutritionRef = { source: 'usda', productId: '695d9cc3-4982-4cd6-9341-e9e51679a363', row: 'Seeds, pumpkin and squash seed kernels, dried', note: 'Shelled kernels; toasting changes only the water.' };
const POTATOES: NutritionRef = { source: 'usda', productId: 'e1129da9-4242-4c9f-b5de-5cf34eca478b', row: 'Potatoes, flesh and skin, raw', note: 'Baby potatoes, weighed raw with the skin; USDA has no separate row for them.' };
const LEMON: NutritionRef = { source: 'usda', productId: '0f16725b-bdd6-4239-8d5d-e31c48b6be78', row: 'Lemons, raw, without peel', note: 'Zest, juice and wedges counted as the whole fruit without peel.' };
const GARLIC: NutritionRef = { source: 'usda', productId: 'e26d35f8-d10e-4cd1-828e-b81849288cef', row: 'Garlic, raw' };
const ROSEMARY: NutritionRef = { source: 'usda', productId: 'd868fa38-215f-4598-ac28-7449c5808e05', row: 'Rosemary, fresh' };
const BUTTER: NutritionRef = { source: 'usda', productId: '51777011-c416-4fea-9596-e982aaa881e9', row: 'Butter, without salt', note: 'Salted butter has the same energy.' };
const RICE: NutritionRef = { source: 'usda', productId: '43dd9e4c-e59c-42dc-8cd9-e22487ab8a36', row: 'Rice, white, short-grain, raw, unenriched', note: 'Arborio is a short-grain white rice; USDA has no separate row for it.' };
const MUSHROOMS: NutritionRef = { source: 'usda', productId: '81799366-ab13-42b0-ad60-53dd17a08edc', row: 'Mushrooms, white, raw', note: 'Weighed raw; the water they lose in the pan is in the finished weight.' };
const ONION: NutritionRef = { source: 'usda', productId: 'cfb5cd77-0484-4321-a9a5-b068601ed3fb', row: 'Onions, raw' };
const STOCK: NutritionRef = { source: 'usda', productId: '7f7b322b-5867-4479-bcc3-d6601a4080c5', row: 'Soup, vegetable broth, ready to serve', note: '1 carton (32 fl oz) = 926 g (USDA), 0.979 g/ml. Stock from a cube or a richer homemade stock adds 5–20 kcal per 100 ml.' };
const STOCK_DENSITY = 0.979;
const PARSLEY: NutritionRef = { source: 'usda', productId: '64555f91-7556-4a86-ad2c-742b5146bb79', row: 'Parsley, fresh' };
const PEAS: NutritionRef = { source: 'usda', productId: 'a6c8f1d0-2d33-4b39-9dbe-9ee57e9017d1', row: "Peas, green, frozen, unprepared (Includes foods for USDA's Food Distribution Program)", note: 'Weighed frozen; the cooking water blended in is not weighed.' };
const MINT: NutritionRef = { source: 'usda', productId: '3365176f-cfe9-4506-abd5-9022618f603b', row: 'Spearmint, fresh', note: 'Garden mint is spearmint.' };

export const RANK_RECIPE_RECORDS: readonly RankRecipeRecord[] = [
  {
    id: 'ef82546c-8ea5-43eb-b003-a0284fca99b4',
    rank: 'commis',
    key: 'rank_commis',
    photo: { file: 'rank_commis.jpg', storageName: 'Rank Commis Roasted Beetroot with Goat Cheese and Walnuts.jpg' },
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 45,
    yieldG: 520,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'european',
    mealType: 'lunch',
    dietType: 'vegetarian',
    difficulty: 'easy',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: ['dairy', 'tree_nuts', 'sulfites'],
    ingredients: [
      { key: 'beetroot', quantity: 400, unit: 'g', ref: BEETROOT },
      { key: 'goat_cheese', quantity: 80, unit: 'g', ref: { source: 'usda', productId: '3e9986ae-8d9e-425e-a131-a42129578858', row: 'Cheese, goat, soft type', note: 'Soft crumbly goat cheese; a semi-soft one is 364 kcal/100 g.' } },
      { key: 'mixed_salad_greens', quantity: 60, unit: 'g', ref: { source: 'usda', productId: '3a9ee85a-4641-4acb-96fd-d8add969f243', row: 'Lettuce, green leaf, raw', note: 'Mixed greens vary; green leaf lettuce is the reference (13–25 kcal/100 g across salad leaves).' } },
      { key: 'walnuts', quantity: 30, unit: 'g', ref: { source: 'usda', productId: '7d3a7eba-aee4-47df-b8a3-362129652d74', row: 'Nuts, walnuts, english' } },
      { key: 'oliveoil', quantity: 20, unit: 'ml', density: OLIVE_OIL_DENSITY, ref: OLIVE_OIL },
      { key: 'honey', quantity: 15, unit: 'g', ref: { source: 'usda', productId: 'e6b38b5e-1069-4128-b82a-ebe04d24e34f', row: 'Honey' } },
      { key: 'balsamic', quantity: 15, unit: 'ml', density: 1.078, ref: { source: 'usda', productId: 'df7d76a1-f43c-4786-bc9d-e0fbcd0bbac8', row: 'Vinegar, balsamic', note: '1 cup = 255 g (USDA), 1.078 g/ml.' } },
      { key: 'salt', quantity: null, unit: '', ref: SALT },
      { key: 'blackpepper', quantity: null, unit: '', ref: PEPPER },
    ],
  },
  {
    id: 'd99943bd-912f-40a9-ae6f-2995b5baec88',
    rank: 'line_cook',
    key: 'rank_line_cook',
    photo: { file: 'rank_line_cook.jpg', storageName: 'Rank Line Cook Lemon Garlic Chicken with Crispy Potatoes.jpg' },
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 35,
    yieldG: 900,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'european',
    mealType: 'dinner',
    dietType: null,
    difficulty: 'medium',
    isVegetarian: false,
    isGlutenFree: true,
    allergens: ['dairy'],
    ingredients: [
      { key: 'chickenthigh', quantity: 400, unit: 'g', ref: { source: 'usda', productId: 'ac00c386-7f10-4aae-9fa6-4165532a2a5a', row: 'Chicken, broilers or fryers, thigh, meat and skin, raw', note: 'Skin-on and boneless; with the bone in, about a quarter of the weight is bone. The fat that renders stays in the pan with the potatoes.' } },
      { key: 'babypotatoes', quantity: 500, unit: 'g', ref: POTATOES },
      { key: 'lemon', quantity: 100, unit: 'g', ref: LEMON },
      { key: 'garlic', quantity: 15, unit: 'g', ref: GARLIC },
      { key: 'rosemary', quantity: 3, unit: 'g', ref: ROSEMARY },
      { key: 'oliveoil', quantity: 25, unit: 'ml', density: OLIVE_OIL_DENSITY, ref: OLIVE_OIL },
      { key: 'butter', quantity: 15, unit: 'g', ref: BUTTER },
      { key: 'salt', quantity: null, unit: '', ref: SALT },
      { key: 'blackpepper', quantity: null, unit: '', ref: PEPPER },
    ],
  },
  {
    id: '7c26568a-cb22-47b2-ab45-4239648c7cab',
    rank: 'sous_chef',
    key: 'rank_sous_chef',
    photo: { file: 'rank_sous_chef.jpg', storageName: 'Rank Sous Chef Mushroom Risotto with Parmesan.jpg' },
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 30,
    yieldG: 950,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'italian',
    mealType: 'dinner',
    dietType: null,
    difficulty: 'medium',
    isVegetarian: false,
    isGlutenFree: true,
    allergens: ['dairy', 'sulfites', 'celery'],
    ingredients: [
      { key: 'arborio_rice', quantity: 160, unit: 'g', ref: RICE },
      { key: 'mushrooms', quantity: 300, unit: 'g', ref: MUSHROOMS },
      { key: 'onion', quantity: 80, unit: 'g', ref: ONION },
      { key: 'garlic', quantity: 10, unit: 'g', ref: GARLIC },
      { key: 'vegetable_stock', quantity: 900, unit: 'ml', density: STOCK_DENSITY, ref: STOCK },
      { key: 'dry_white_wine', quantity: 100, unit: 'ml', density: 0.994, ref: { source: 'usda', productId: 'bbd52f32-5b2a-46a4-889f-0a26b2acc583', row: 'Alcoholic beverage, wine, table, white', note: '5 fl oz = 147 g (USDA), 0.994 g/ml. Counted in full; part of the alcohol cooks off.' } },
      { key: 'parmesan', quantity: 40, unit: 'g', ref: { source: 'usda', productId: '4f36fb7b-4f13-4d16-a5f7-ca410ff22d83', row: 'Cheese, parmesan, hard', note: 'Grated from the block.' } },
      { key: 'butter', quantity: 25, unit: 'g', ref: BUTTER },
      { key: 'oliveoil', quantity: 15, unit: 'ml', density: OLIVE_OIL_DENSITY, ref: OLIVE_OIL },
      { key: 'parsley', quantity: 5, unit: 'g', ref: PARSLEY },
      { key: 'salt', quantity: null, unit: '', ref: SALT },
      { key: 'blackpepper', quantity: null, unit: '', ref: PEPPER },
    ],
  },
  {
    id: '899c2d10-3c86-4c53-9c13-5a7c75429cd3',
    rank: 'chef_de_cuisine',
    key: 'rank_chef_de_cuisine',
    photo: { file: 'rank_chef.jpg', storageName: 'Rank Chef de Cuisine Herb-Crusted Cod with Pea Puree.jpg' },
    servings: 2,
    prepMinutes: 15,
    cookMinutes: 25,
    yieldG: 710,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'european',
    mealType: 'dinner',
    dietType: 'pescatarian',
    difficulty: 'medium',
    isVegetarian: false,
    isGlutenFree: false,
    allergens: ['fish', 'gluten', 'dairy'],
    ingredients: [
      { key: 'cod', quantity: 320, unit: 'g', ref: { source: 'usda', productId: '7a186afa-c38c-48f4-891a-e964e7c8860a', row: 'Fish, cod, Atlantic, raw' } },
      { key: 'breadcrumbs', quantity: 30, unit: 'g', ref: { source: 'usda', productId: 'a5a96c0e-09f7-457c-bb2d-ca13539cd0fb', row: 'Bread, crumbs, dry, grated, plain' } },
      { key: 'parsley', quantity: 10, unit: 'g', ref: PARSLEY },
      { key: 'lemon', quantity: 50, unit: 'g', ref: LEMON },
      { key: 'garlic', quantity: 5, unit: 'g', ref: GARLIC },
      { key: 'butter', quantity: 40, unit: 'g', ref: { ...BUTTER, note: 'Browning drives off water only; the energy stays.' } },
      { key: 'peas', quantity: 300, unit: 'g', ref: PEAS },
      { key: 'mint', quantity: 5, unit: 'g', ref: MINT },
      { key: 'oliveoil', quantity: 15, unit: 'ml', density: OLIVE_OIL_DENSITY, ref: OLIVE_OIL },
      { key: 'salt', quantity: null, unit: '', ref: SALT },
      { key: 'blackpepper', quantity: null, unit: '', ref: PEPPER },
    ],
  },
  {
    id: '04a2647f-e5fe-4ea9-a240-fc3efc45ecb1',
    rank: 'commis',
    key: 'rank_commis_safe',
    alternativeFor: 'ef82546c-8ea5-43eb-b003-a0284fca99b4',
    photo: { file: 'rank_commis_safe.jpg', storageName: 'Rank Commis Safe Roasted Beetroot with Lentils and Orange.jpg' },
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 45,
    yieldG: 750,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'european',
    mealType: 'lunch',
    dietType: 'vegan',
    difficulty: 'easy',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: ['sulfites'],
    ingredients: [
      { key: 'beetroot', quantity: 400, unit: 'g', ref: BEETROOT },
      { key: 'lentils', quantity: 200, unit: 'g', ref: LENTILS },
      { key: 'orange', quantity: 150, unit: 'g', ref: { source: 'usda', productId: 'da9c5e5c-0890-45c0-87c8-df73b3a35b77', row: 'Oranges, raw, all commercial varieties', note: 'Peeled; the juice caught while cutting goes into the dressing.' } },
      { key: 'arugula', quantity: 50, unit: 'g', ref: ARUGULA },
      { key: 'pumpkinseeds', quantity: 20, unit: 'g', ref: PUMPKIN_SEEDS },
      { key: 'oliveoil', quantity: 20, unit: 'ml', density: OLIVE_OIL_DENSITY, ref: OLIVE_OIL },
      { key: 'redwinevinegar', quantity: 10, unit: 'ml', density: 1.01, ref: { source: 'usda', productId: '85481af6-5150-4df1-b9da-63c0e81dcd67', row: 'Vinegar, red wine', note: '1 cup = 239 g (USDA), 1.010 g/ml.' } },
      { key: 'salt', quantity: null, unit: '', ref: SALT },
      { key: 'blackpepper', quantity: null, unit: '', ref: PEPPER },
    ],
  },
  {
    id: '87483f50-1697-41a5-be73-a45df1885e71',
    rank: 'line_cook',
    key: 'rank_line_cook_safe',
    alternativeFor: 'd99943bd-912f-40a9-ae6f-2995b5baec88',
    photo: { file: 'rank_line_cook_safe.jpg', storageName: 'Rank Line Cook Safe Cauliflower Steaks with Lemon Garlic Potatoes.jpg' },
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 35,
    yieldG: 1100,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'european',
    mealType: 'dinner',
    dietType: 'vegan',
    difficulty: 'medium',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: [],
    ingredients: [
      { key: 'cauliflower', quantity: 600, unit: 'g', ref: { source: 'usda', productId: 'eb828ec8-3f0d-4858-b7d8-4d432e65fc43', row: 'Cauliflower, raw', note: 'The trimmed head; the stem holds the steaks together and is eaten.' } },
      { key: 'babypotatoes', quantity: 500, unit: 'g', ref: POTATOES },
      { key: 'lemon', quantity: 100, unit: 'g', ref: LEMON },
      { key: 'garlic', quantity: 15, unit: 'g', ref: GARLIC },
      { key: 'rosemary', quantity: 3, unit: 'g', ref: ROSEMARY },
      { key: 'paprika', quantity: 3, unit: 'g', ref: { source: 'usda', productId: 'adbc4a52-1b7f-4933-939f-37f106f7d5ea', row: 'Spices, paprika', note: 'Smoked paprika; USDA has one row for paprika.' } },
      { key: 'oliveoil', quantity: 40, unit: 'ml', density: OLIVE_OIL_DENSITY, ref: OLIVE_OIL },
      { key: 'salt', quantity: null, unit: '', ref: SALT },
      { key: 'blackpepper', quantity: null, unit: '', ref: PEPPER },
    ],
  },
  {
    id: '3c9d7b2c-87df-40d6-a7df-6fad32dc7cb1',
    rank: 'sous_chef',
    key: 'rank_sous_chef_safe',
    alternativeFor: '7c26568a-cb22-47b2-ab45-4239648c7cab',
    photo: { file: 'rank_sous_chef_safe.jpg', storageName: 'Rank Sous Chef Safe Creamy Mushroom Risotto with Lemon.jpg' },
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 30,
    yieldG: 930,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'italian',
    mealType: 'dinner',
    dietType: 'vegan',
    difficulty: 'medium',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: ['celery'],
    ingredients: [
      { key: 'arborio_rice', quantity: 160, unit: 'g', ref: RICE },
      { key: 'mushrooms', quantity: 300, unit: 'g', ref: MUSHROOMS },
      { key: 'onion', quantity: 80, unit: 'g', ref: ONION },
      { key: 'garlic', quantity: 10, unit: 'g', ref: GARLIC },
      { key: 'vegetable_stock', quantity: 1000, unit: 'ml', density: STOCK_DENSITY, ref: STOCK },
      { key: 'nutritional_yeast', quantity: 15, unit: 'g', ref: { source: 'off', barcode: '5016084170558', row: 'Marigold Engevita Nutritional Yeast Flakes (inactive dried yeast; gluten-free, no allergens or traces on the label)', per: '100g', note: 'Nutritional yeast flakes run 330–375 kcal/100 g; brands differ mostly in protein.' } },
      { key: 'lemon', quantity: 50, unit: 'g', ref: LEMON },
      { key: 'oliveoil', quantity: 35, unit: 'ml', density: OLIVE_OIL_DENSITY, ref: OLIVE_OIL },
      { key: 'parsley', quantity: 5, unit: 'g', ref: PARSLEY },
      { key: 'salt', quantity: null, unit: '', ref: SALT },
      { key: 'blackpepper', quantity: null, unit: '', ref: PEPPER },
    ],
  },
  {
    id: '129383d4-c08a-4e8f-b53e-72b69ee6099b',
    rank: 'chef_de_cuisine',
    key: 'rank_chef_de_cuisine_safe',
    alternativeFor: '899c2d10-3c86-4c53-9c13-5a7c75429cd3',
    photo: { file: 'rank_chef_safe.jpg', storageName: 'Rank Chef de Cuisine Safe Herb-Crusted Aubergine with Pea Puree.jpg' },
    servings: 2,
    prepMinutes: 15,
    cookMinutes: 35,
    yieldG: 780,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'european',
    mealType: 'dinner',
    dietType: 'vegan',
    difficulty: 'medium',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: [],
    ingredients: [
      { key: 'aubergine', quantity: 500, unit: 'g', ref: { source: 'usda', productId: 'f164397b-2997-4c1e-9775-579ee2d4bfe0', row: 'Eggplant, raw', note: 'Weighed raw; roasting drives off about a third of the weight as water.' } },
      { key: 'pumpkinseeds', quantity: 30, unit: 'g', ref: PUMPKIN_SEEDS },
      { key: 'parsley', quantity: 10, unit: 'g', ref: PARSLEY },
      { key: 'lemon', quantity: 50, unit: 'g', ref: LEMON },
      { key: 'garlic', quantity: 5, unit: 'g', ref: GARLIC },
      { key: 'oliveoil', quantity: 45, unit: 'ml', density: OLIVE_OIL_DENSITY, ref: OLIVE_OIL },
      { key: 'peas', quantity: 300, unit: 'g', ref: PEAS },
      { key: 'mint', quantity: 5, unit: 'g', ref: MINT },
      { key: 'salt', quantity: null, unit: '', ref: SALT },
      { key: 'blackpepper', quantity: null, unit: '', ref: PEPPER },
    ],
  },
];

export function loadRankTranslations(): StreakTranslations {
  return RANK_TRANSLATIONS;
}
