/**
 * The eight streak recipes and their eight dietary-safe alternatives (Mariia,
 * 20 Oct 2026): one canonical record per recipe, the only place their amounts,
 * yields and nutrition sources live. The alternatives are vegan and free of the
 * EU allergens, for users whose diet or allergies rule out the reward itself.
 * Every language reads its words from `data/streakRecipes.i18n.ts` and its
 * numbers from here, so kcal and macros cannot differ between languages.
 *
 * Nutrition comes from the pinned source of each ingredient (a USDA row in
 * public.products, or an Open Food Facts label), read at seed time and never
 * written here, and goes through nutrition/math.ts. The one exception is a
 * product neither database holds (day 3's grain-free bread): its manufacturer's
 * published label is quoted with its link and the date it was read. Totals are the sum of the
 * raw ingredients: no step drains fat or liquid, so cooking changes only the
 * weight the batch is divided by. The finished weight is an estimate for every
 * recipe (none was weighed), so per-100 g figures are labelled as estimated.
 *
 * Brand-dependent items (protein powder, the syrups, the stevia sweetener) are
 * pinned to one labelled product each, sold in Europe, and the allergens follow
 * those labels (the whey carries soy lecithin, the chocolate syrup sulphites).
 * A different product changes the figures; `note` says by roughly how much.
 */

import { STREAK_TRANSLATIONS } from './data/streakRecipes.i18n.js';
import { itemMacros, recipePerServing, roundKcal, roundMacro, type Macros, type Per100 } from '../nutrition/math.js';

export type NutritionRef =
  | { source: 'usda'; productId: string; row: string; note?: string }
  | {
      source: 'off'; barcode: string; row: string; per: '100g' | '100ml'; note?: string;
      /** The label's carbohydrate is polyol (erythritol), counted at 0 kcal under EU rules. */
      carbsArePolyols?: true;
    }
  | {
      /**
       * A manufacturer's published label, for a product neither USDA nor Open
       * Food Facts holds. The values are copied from `url` as read on `checked`
       * and are the only nutrition figures written in this file.
       */
      source: 'label'; id: string; row: string; url: string; checked: string; per100: Per100; note?: string;
    }
  | { source: 'zero'; row: string; note: string }
  | { source: 'none'; row: string; note: string };

export interface StreakIngredient {
  key: string;
  /** As written in the recipe; null for "to taste". */
  quantity: number | null;
  unit: 'g' | 'ml' | '';
  /** g per ml for liquids, from the USDA household measure of the same food. */
  density?: number;
  ref: NutritionRef;
}

export interface StreakRecipe {
  id: string;
  day: number;
  key: string;
  /** Photo in `strake recipes photos/` and its name in the Recipes Photos bucket. */
  photo: { file: string; storageName: string };
  servings: number;
  prepMinutes: number;
  cookMinutes: number;
  /** Shown alongside the method, in its own words; not part of the times. */
  restNote?: string;
  /** Finished, edible weight of the whole batch. */
  yieldG: number;
  yieldBasis: 'estimated_after_cooking' | 'sum_of_ingredients';
  yieldMeasured: false;
  cuisine: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'dessert' | 'snack';
  dietType: 'vegan' | 'vegetarian' | 'pescatarian' | null;
  /** Id of the reward recipe this one replaces when its diet or allergens do not fit. */
  alternativeFor?: string;
  difficulty: 'easy' | 'medium';
  isVegetarian: boolean;
  isGlutenFree: boolean;
  /** Same vocabulary as recipes_core.allergens. */
  allergens: string[];
  /** Pieces the batch makes, for a per-piece figure without toppings. */
  pieces?: { count: number; toppingKeys: string[] };
  ingredients: StreakIngredient[];
}

const BREAD: NutritionRef = { source: 'usda', productId: 'f2a37a3d-3e54-4007-8138-9563a91072d4', row: 'Bread, whole-wheat, commercially prepared', note: 'Weighed before toasting; toasting only drives off water.' };
const EGG: NutritionRef = { source: 'usda', productId: '6471167c-5753-4fc8-ae68-d14d38666842', row: 'Egg, whole, raw, fresh' };
const FETA: NutritionRef = { source: 'usda', productId: 'efa3a4dc-1ead-480e-bee9-bdcb7a15371d', row: 'Cheese, feta' };
const LETTUCE: NutritionRef = { source: 'usda', productId: '3a9ee85a-4641-4acb-96fd-d8add969f243', row: 'Lettuce, green leaf, raw' };
const GREEK_YOGURT: NutritionRef = { source: 'usda', productId: '1ef6f2c9-dd47-4c87-8f56-e36eec17125b', row: 'Yogurt, Greek, plain, lowfat', note: 'Fat level not given; 2 % Greek yogurt assumed.' };
const BERRIES: NutritionRef = { source: 'usda', productId: '766f9f33-1e9b-43bf-9db4-24fcb859e94d', row: 'Blueberries, raw', note: 'Mixed berries vary; blueberries are the reference (raspberries 52, strawberries 32 kcal/100 g).' };
const WHEY_NOTE = 'Whey powders run 360–410 kcal and 65–85 g protein per 100 g; isolates sit at the lean end. Whey contains milk; this one also soy lecithin.';
const TVOROG: NutritionRef = { source: 'off', barcode: '4600605029312', row: 'Prostokvashino Творог 5%', per: '100g', note: 'Tvorog / cottage cheese 5 % fat, from a product label; brands differ by a few grams of protein.' };
const FLOUR: NutritionRef = { source: 'usda', productId: '7b8eab71-eda1-4ce0-b77a-3ae3430c85cb', row: 'Wheat flour, white, all-purpose, enriched, bleached' };
const STEVIA_BULK: NutritionRef = { source: 'off', barcode: '9342985000585', row: 'Natvia (erythritol, steviol glycosides)', per: '100g', carbsArePolyols: true, note: '0 kcal; the 99.4 g carbohydrate on the label is erythritol, so carbs rise while energy does not. Blends with maltodextrin or sugar carry real kcal.' };

const AVOCADO: NutritionRef = { source: 'usda', productId: 'a1a52954-1acd-4431-8ff4-5293a695e90a', row: 'Avocados, raw, all commercial varieties' };
const WHITE_BEANS: NutritionRef = { source: 'usda', productId: '1d2b28bb-2840-4d0d-97b5-e0de16645e16', row: 'Beans, white, mature seeds, cooked, boiled, without salt', note: 'Weighed cooked and drained.' };
const TOMATO: NutritionRef = { source: 'usda', productId: '1364464f-c4e2-4cf1-a0d9-c2f2bb50eaa2', row: 'Tomatoes, red, ripe, raw, year round average' };
const OLIVE_OIL: NutritionRef = { source: 'usda', productId: '49a61931-dcb8-4738-ba64-7f3c6b3ac404', row: 'Oil, olive, salad or cooking' };
const CHIA: NutritionRef = { source: 'usda', productId: 'ac77fe94-f5ca-40ea-b7a8-f6024b049ba2', row: 'Seeds, chia seeds, dried' };
const COCOA: NutritionRef = { source: 'usda', productId: 'd5c7b452-bf96-4aaf-a872-605496cd34df', row: 'Cocoa, dry powder, unsweetened', note: 'Some cocoa is packed where milk is handled; check the label for traces.' };
const COCONUT_DRINK: NutritionRef = { source: 'off', barcode: '5060100601885', row: 'Koko Dairy Free Unsweetened Coconut (no allergens or traces on the label)', per: '100ml', note: 'Unsweetened coconut drinks run 14–25 kcal/100 ml; rice-based coconut blends carry more carbohydrate.' };
const LENTILS: NutritionRef = { source: 'usda', productId: '6fb78d06-ed30-40a3-b618-e100d1611680', row: 'Lentils, mature seeds, cooked, boiled, without salt', note: 'Weighed cooked and drained.' };
const ONION: NutritionRef = { source: 'usda', productId: 'cfb5cd77-0484-4321-a9a5-b068601ed3fb', row: 'Onions, raw' };
const PUMPKIN: NutritionRef = { source: 'usda', productId: 'ffe9fc14-62a8-4828-8828-3d3ecd626f03', row: 'Pumpkin, raw', note: 'Edible flesh, weighed after removing seeds.' };
const CHICKPEA_FLOUR: NutritionRef = { source: 'usda', productId: 'd58b6692-20a7-4774-b39b-97a544c2b196', row: 'Chickpea flour (besan)', note: 'Often milled alongside wheat; choose one labelled gluten-free if needed.' };
const FLAXSEED: NutritionRef = { source: 'usda', productId: '7a1276d8-fc93-4b52-b829-99d0c93f779b', row: 'Seeds, flaxseed', note: 'Ground and whole flaxseed have the same values per gram.' };
const WATER: NutritionRef = { source: 'zero', row: 'Water', note: 'No energy.' };

export const STREAK_RECIPES: readonly StreakRecipe[] = [
  {
    id: '4eb35f5b-9156-4e43-86f2-cf23fe445955',
    day: 3,
    key: 'streak_3',
    photo: { file: 'Avocado_toast_with_salmon_egg_4K_20261020115134.jpg', storageName: 'Streak 03 Avocado Salmon Toast with Poached Eggs.jpg' },
    servings: 1,
    prepMinutes: 10,
    cookMinutes: 5,
    yieldG: 315,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'breakfast',
    dietType: 'pescatarian',
    difficulty: 'easy',
    isVegetarian: false,
    isGlutenFree: false,
    allergens: ['gluten', 'fish', 'eggs', 'dairy'],
    ingredients: [
      { key: 'bread', quantity: 80, unit: 'g', ref: BREAD },
      { key: 'avocado', quantity: 55, unit: 'g', ref: { source: 'usda', productId: 'a1a52954-1acd-4431-8ff4-5293a695e90a', row: 'Avocados, raw, all commercial varieties' } },
      { key: 'salmon', quantity: 60, unit: 'g', ref: { source: 'usda', productId: '8aa071a3-7fb7-4746-a92c-8a29aaf9826d', row: 'Fish, salmon, Atlantic, farmed, raw', note: 'Light salting adds sodium, not energy.' } },
      { key: 'eggs', quantity: 100, unit: 'g', ref: EGG },
      { key: 'feta', quantity: 15, unit: 'g', ref: FETA },
      { key: 'greens', quantity: 15, unit: 'g', ref: LETTUCE },
    ],
  },
  {
    id: '5f0e828c-205c-49c4-a7c6-98cb61d30936',
    day: 7,
    key: 'streak_7',
    photo: { file: 'Chocolate_protein_chia_pudding_r…_4K_20261020114938.jpg', storageName: 'Streak 07 Chocolate Protein Chia Pudding with Coconut and Berries.jpg' },
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 0,
    restNote: 'Chill 3–4 hours or overnight.',
    yieldG: 435,
    yieldBasis: 'sum_of_ingredients',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'breakfast',
    dietType: 'vegetarian',
    difficulty: 'easy',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: ['dairy', 'soy', 'sulfites'],
    ingredients: [
      { key: 'chia', quantity: 60, unit: 'g', ref: { source: 'usda', productId: 'ac77fe94-f5ca-40ea-b7a8-f6024b049ba2', row: 'Seeds, chia seeds, dried' } },
      { key: 'coconut', quantity: 220, unit: 'ml', density: 1, ref: { source: 'off', barcode: '5453007100948', row: 'Alpro Coconut No Sugars', per: '100ml' } },
      { key: 'protein_choc', quantity: 45, unit: 'g', ref: { source: 'off', barcode: '5055534302682', row: 'Myprotein Impact Whey Protein, Chocolate Smooth', per: '100g', note: WHEY_NOTE } },
      { key: 'berries', quantity: 80, unit: 'g', ref: BERRIES },
      { key: 'syrup_choc', quantity: 30, unit: 'g', ref: { source: 'off', barcode: '5600961114195', row: 'Prozis Zero Chocolate Flavoured Syrup', per: '100g', note: 'Low-calorie chocolate syrups run 0–45 kcal/100 g. This one contains sulphites.' } },
    ],
  },
  {
    id: 'e601c184-59e4-475a-ae56-cf7fe988ccbb',
    day: 14,
    key: 'streak_14',
    photo: { file: 'Shrimp_tofu_spring_rolls_4K_20261020114935.jpg', storageName: 'Streak 14 Shrimp Tofu Spring Rolls with Orange Peanut Sauce.jpg' },
    servings: 2,
    prepMinutes: 20,
    cookMinutes: 7,
    yieldG: 466,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'vietnamese',
    mealType: 'lunch',
    dietType: 'pescatarian',
    difficulty: 'medium',
    isVegetarian: false,
    isGlutenFree: true,
    allergens: ['shellfish', 'soy', 'peanuts'],
    ingredients: [
      { key: 'ricepaper', quantity: 36, unit: 'g', ref: { source: 'off', barcode: '4335619113480', row: 'Vitasia Rice Paper', per: '100g', note: 'Weighed dry; the water it takes up when softened adds weight, not energy.' } },
      { key: 'shrimp', quantity: 100, unit: 'g', ref: { source: 'usda', productId: '7665ef5b-708b-4edd-9d19-8043b51ff8be', row: 'Crustaceans, shrimp, cooked' } },
      { key: 'tofu', quantity: 80, unit: 'g', ref: { source: 'usda', productId: '7f844b54-25c2-43ac-ab6c-8d5c3fe112c1', row: 'Tofu, firm, prepared with calcium sulfate and magnesium chloride (nigari)' } },
      { key: 'lettuce', quantity: 40, unit: 'g', ref: LETTUCE },
      { key: 'carrots', quantity: 60, unit: 'g', ref: { source: 'usda', productId: '2732e3ab-185d-4bc6-8a74-08af9427f960', row: 'Carrots, raw' } },
      { key: 'orange', quantity: 70, unit: 'ml', density: 1.048, ref: { source: 'usda', productId: '55548910-163a-4362-b735-21c48d5781e1', row: "Orange juice, raw (Includes foods for USDA's Food Distribution Program)", note: '1 cup = 248 g (USDA), 1.048 g/ml.' } },
      { key: 'peanut', quantity: 20, unit: 'g', ref: { source: 'usda', productId: 'c4282c40-3290-4e76-95fc-ab9037aaeee1', row: "Peanut butter, smooth style, with salt (Includes foods for USDA's Food Distribution Program)" } },
    ],
  },
  {
    id: '109d49d7-b9ff-463e-b06a-0bf231c27b04',
    day: 30,
    key: 'streak_30',
    photo: { file: 'Mushroom_toast_with_cheese_spread_4K_20261020114928.jpg', storageName: 'Streak 30 Creamy Mushroom Toast with Greek Yogurt and Cheese.jpg' },
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 12,
    yieldG: 320,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'breakfast',
    dietType: 'vegetarian',
    difficulty: 'easy',
    isVegetarian: true,
    isGlutenFree: false,
    allergens: ['gluten', 'dairy'],
    ingredients: [
      { key: 'bread', quantity: 80, unit: 'g', ref: BREAD },
      { key: 'mushrooms', quantity: 150, unit: 'g', ref: { source: 'usda', productId: '81799366-ab13-42b0-ad60-53dd17a08edc', row: 'Mushrooms, white, raw', note: 'Weighed raw; the water they lose in the pan is in the finished weight.' } },
      { key: 'greek', quantity: 60, unit: 'g', ref: GREEK_YOGURT },
      { key: 'philadelphia', quantity: 40, unit: 'g', ref: { source: 'off', barcode: '7622300719302', row: 'Philadelphia Light', per: '100g' } },
      { key: 'mozzarella', quantity: 30, unit: 'g', ref: { source: 'usda', productId: '4d51f7b9-fbfd-400f-9fb3-b79538bb305d', row: 'Cheese, mozzarella, part skim milk' } },
      { key: 'feta', quantity: 20, unit: 'g', ref: FETA },
    ],
  },
  {
    id: '18aa356f-0ffb-4d8b-9ac5-2611ed9116e7',
    day: 60,
    key: 'streak_60',
    photo: { file: 'Baking_stuffed_pumpkin_with_meat_4K_20261020114925.jpg', storageName: 'Streak 60 Oven Baked Stuffed Pumpkin with Minced Meat and Dutch Cheese.jpg' },
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 60,
    yieldG: 920,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'dinner',
    dietType: null,
    difficulty: 'medium',
    isVegetarian: false,
    isGlutenFree: true,
    allergens: ['dairy'],
    ingredients: [
      { key: 'pumpkin', quantity: 650, unit: 'g', ref: { source: 'usda', productId: 'ffe9fc14-62a8-4828-8828-3d3ecd626f03', row: 'Pumpkin, raw', note: 'Edible flesh, weighed after removing seeds.' } },
      { key: 'turkey', quantity: 250, unit: 'g', ref: { source: 'usda', productId: 'd003977b-6aee-4780-bc21-6b53a11cd078', row: 'Turkey, ground, 93% lean, 7% fat, raw', note: 'Minced meat standardised as 7 % turkey; the fat stays in the filling. Another mince changes every figure.' } },
      { key: 'onion', quantity: 100, unit: 'g', ref: { source: 'usda', productId: 'cfb5cd77-0484-4321-a9a5-b068601ed3fb', row: 'Onions, raw' } },
      { key: 'dutchcheese', quantity: 100, unit: 'g', ref: { source: 'usda', productId: '84fa4d54-585c-439f-991d-92695ac00015', row: 'Cheese, gouda', note: 'Dutch cheese taken as Gouda (Edam differs by 1 kcal/100 g).' } },
      { key: 'seasoning', quantity: null, unit: '', ref: { source: 'none', row: 'Salt, pepper, herbs', note: 'To taste; trace energy, not counted.' } },
    ],
  },
  {
    id: '74231a12-d400-4b29-929a-0d78d790681f',
    day: 90,
    key: 'streak_90',
    photo: { file: 'Protein_oat_pancake_with_berries_4K_20261020114918.jpg', storageName: 'Streak 90 Protein Oat Pancake with Cottage Cheese Yogurt and Berries.jpg' },
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 10,
    yieldG: 405,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'breakfast',
    dietType: 'vegetarian',
    difficulty: 'easy',
    isVegetarian: true,
    isGlutenFree: false,
    allergens: ['eggs', 'dairy', 'gluten', 'soy'],
    ingredients: [
      { key: 'oats', quantity: 50, unit: 'g', ref: { source: 'usda', productId: '57d188c4-0dfa-4d92-bfc1-19b9e3a0de9b', row: 'Cereals, oats, regular and quick, not fortified, dry', note: 'Oats are often processed with wheat; use certified gluten-free oats if needed.' } },
      { key: 'protein', quantity: 40, unit: 'g', ref: { source: 'off', barcode: '5055534302903', row: 'Myprotein Impact Whey, Unflavoured', per: '100g', note: WHEY_NOTE } },
      { key: 'egg', quantity: 50, unit: 'g', ref: EGG },
      { key: 'milk', quantity: 75, unit: 'ml', density: 1.031, ref: { source: 'usda', productId: 'c05ac40d-2fcb-4b42-b75d-d87acbd94c1c', row: 'Milk, reduced fat, fluid, 2% milkfat, with added vitamin A and vitamin D', note: 'Fat level not given; 2 % milk assumed. 1 cup = 244 g (USDA), 1.031 g/ml.' } },
      { key: 'curd', quantity: 100, unit: 'g', ref: TVOROG },
      { key: 'greek', quantity: 50, unit: 'g', ref: GREEK_YOGURT },
      { key: 'berries', quantity: 70, unit: 'g', ref: BERRIES },
    ],
  },
  {
    id: '6f2be7a5-aee1-4c7b-b347-657ded3dea12',
    day: 180,
    key: 'streak_180',
    photo: { file: 'Cottage_cheese_casserole_with_ra…_4K_20261020114905.jpg', storageName: 'Streak 180 Cottage Cheese Casserole with Stevia and Raisins.jpg' },
    servings: 6,
    prepMinutes: 15,
    cookMinutes: 45,
    yieldG: 650,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'ukrainian',
    mealType: 'dessert',
    dietType: 'vegetarian',
    difficulty: 'easy',
    isVegetarian: true,
    isGlutenFree: false,
    allergens: ['dairy', 'eggs', 'gluten'],
    ingredients: [
      { key: 'curd', quantity: 500, unit: 'g', ref: TVOROG },
      { key: 'eggs', quantity: 100, unit: 'g', ref: EGG },
      { key: 'flour', quantity: 55, unit: 'g', ref: FLOUR },
      { key: 'raisins', quantity: 60, unit: 'g', ref: { source: 'usda', productId: '1ed08177-3684-4943-b30b-0156fa392453', row: "Raisins, dark, seedless (Includes foods for USDA's Food Distribution Program)" } },
      { key: 'stevia25', quantity: 25, unit: 'g', ref: STEVIA_BULK },
    ],
  },
  {
    id: '200dbf2a-302a-4f95-9e93-0ee65c2bb21b',
    day: 365,
    key: 'streak_365',
    photo: { file: 'Homemade_Syrniki,_Berries_&_Syrup_4K_20261020114915.jpg', storageName: 'Streak 365 Homemade Syrniki with Berries and Sugar Free Syrup.jpg' },
    servings: 3,
    prepMinutes: 15,
    cookMinutes: 15,
    yieldG: 600,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'ukrainian',
    mealType: 'breakfast',
    dietType: 'vegetarian',
    difficulty: 'medium',
    isVegetarian: true,
    isGlutenFree: false,
    allergens: ['dairy', 'eggs', 'gluten'],
    pieces: { count: 9, toppingKeys: ['berries', 'syrup'] },
    ingredients: [
      { key: 'curd', quantity: 360, unit: 'g', ref: TVOROG },
      { key: 'egg', quantity: 50, unit: 'g', ref: EGG },
      { key: 'flour', quantity: 55, unit: 'g', ref: FLOUR },
      { key: 'stevia45', quantity: 45, unit: 'g', ref: STEVIA_BULK },
      { key: 'berries', quantity: 90, unit: 'g', ref: BERRIES },
      { key: 'syrup', quantity: 45, unit: 'g', ref: { source: 'off', barcode: '7090017542085', row: 'Sukrin Syrup Maple (corn fibre, sorbitol, erythritol, steviol glycosides)', per: '100g', note: 'Stevia syrups run 0–150 kcal/100 g depending on the fibre or polyol base; this fibre syrup is at the top of that range.' } },
    ],
  },

  // Dietary-safe alternatives (Holo_Dietary_Safe_Streak_Recipes_15_Languages.json).
  // Where the file's finished weight was above the raw ingredients (days 7, 90
  // and 365) or the batch is not cooked (days 7 and 14), the raw sum is used.
  {
    id: 'e96bade0-94a4-4759-bcc4-715d8ffe2a6c',
    day: 3,
    key: 'streak_3_dietary_safe',
    alternativeFor: '4eb35f5b-9156-4e43-86f2-cf23fe445955',
    photo: { file: 'Avocado_and_white_beans_meal_4K_20261020134046.jpg', storageName: 'Streak 03 Safe Smashed Avocado and White Beans with Roasted Tomatoes.jpg' },
    servings: 1,
    prepMinutes: 10,
    cookMinutes: 15,
    yieldG: 300,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'breakfast',
    dietType: 'vegan',
    difficulty: 'easy',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: [],
    ingredients: [
      {
        key: 'grainfree_bread',
        quantity: 60,
        unit: 'g',
        ref: {
          source: 'label',
          id: 'uncle-fred-paleo-loaf',
          row: 'Uncle Fred Bakery The Paleo Loaf (sweet potato, flaxseed, tapioca, coconut flour, cassava, pea protein, yeast, psyllium, salt)',
          url: 'https://unclefredbakery.com/the-paleo-loaf',
          checked: '2026-10-20',
          per100: { kcal_100g: 171.5, protein_100g: 6.3, carbs_100g: 21.3, fat_100g: 5.3 },
          note: 'Grain-free breads run 170–260 kcal/100 g, so the brand moves the figures most. This one is made from gluten-free ingredients but not certified, and is baked where gluten, nuts, sesame and soy are handled; check the label for traces.',
        },
      },
      { key: 'white_beans', quantity: 80, unit: 'g', ref: WHITE_BEANS },
      { key: 'avocado', quantity: 50, unit: 'g', ref: AVOCADO },
      { key: 'tomato', quantity: 100, unit: 'g', ref: { source: 'usda', productId: '1364464f-c4e2-4cf1-a0d9-c2f2bb50eaa2', row: 'Tomatoes, red, ripe, raw, year round average', note: 'Cherry tomatoes; USDA has no separate row for them.' } },
      { key: 'lemon', quantity: 10, unit: 'g', ref: { source: 'usda', productId: '6f3e1e53-f978-49a2-acaf-117225cb04ac', row: 'Lemon juice, raw' } },
      { key: 'olive_oil', quantity: 5, unit: 'g', ref: OLIVE_OIL },
      { key: 'parsley', quantity: 5, unit: 'g', ref: { source: 'usda', productId: '64555f91-7556-4a86-ad2c-742b5146bb79', row: 'Parsley, fresh' } },
      { key: 'seasoning', quantity: null, unit: '', ref: { source: 'none', row: 'Salt, black pepper', note: 'To taste; trace energy, not counted.' } },
    ],
  },
  {
    id: '8f8a3dd7-2c31-4a27-8da1-86580676ba21',
    day: 7,
    key: 'streak_7_dietary_safe',
    alternativeFor: '5f0e828c-205c-49c4-a7c6-98cb61d30936',
    photo: { file: 'Chocolate_Chia_Pudding_with_Pea_4K_20261020133044.jpg', storageName: 'Streak 07 Safe Chocolate Chia Pudding with Pea Protein and Berries.jpg' },
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 0,
    restNote: 'Chill at least 3 hours.',
    yieldG: 550,
    yieldBasis: 'sum_of_ingredients',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'breakfast',
    dietType: 'vegan',
    difficulty: 'easy',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: [],
    ingredients: [
      { key: 'chia', quantity: 50, unit: 'g', ref: CHIA },
      { key: 'pea_protein', quantity: 40, unit: 'g', ref: { source: 'off', barcode: '5060142012267', row: 'Pulsin Pea Protein Powder', per: '100g', note: 'Pea protein powders run 370–400 kcal and 65–85 g protein per 100 g. Open Food Facts has this label\'s nutrition but not its ingredient list; check the pack for allergen traces.' } },
      { key: 'coconut_drink', quantity: 350, unit: 'ml', density: 1, ref: COCONUT_DRINK },
      { key: 'berries', quantity: 100, unit: 'g', ref: BERRIES },
      { key: 'cocoa', quantity: 10, unit: 'g', ref: COCOA },
    ],
  },
  {
    id: 'bfb60f47-29e3-41fe-bd10-1fd4ea197f5a',
    day: 14,
    key: 'streak_14_dietary_safe',
    alternativeFor: 'e601c184-59e4-475a-ae56-cf7fe988ccbb',
    photo: { file: 'Lentil_Lettuce_Wraps_with_Sauce_4K_20261020134042.jpg', storageName: 'Streak 14 Safe Lentil Lettuce Wraps with Orange Sunflower Sauce.jpg' },
    servings: 2,
    prepMinutes: 20,
    cookMinutes: 0,
    yieldG: 468,
    yieldBasis: 'sum_of_ingredients',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'lunch',
    dietType: 'vegan',
    difficulty: 'easy',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: [],
    ingredients: [
      { key: 'lettuce', quantity: 100, unit: 'g', ref: LETTUCE },
      { key: 'lentils', quantity: 200, unit: 'g', ref: LENTILS },
      { key: 'carrot', quantity: 80, unit: 'g', ref: { source: 'usda', productId: '2732e3ab-185d-4bc6-8a74-08af9427f960', row: 'Carrots, raw' } },
      { key: 'orange_juice', quantity: 60, unit: 'ml', density: 1.048, ref: { source: 'usda', productId: '55548910-163a-4362-b735-21c48d5781e1', row: "Orange juice, raw (Includes foods for USDA's Food Distribution Program)", note: '1 cup = 248 g (USDA), 1.048 g/ml.' } },
      { key: 'sunflower_butter', quantity: 25, unit: 'g', ref: { source: 'usda', productId: '9783a9b8-4492-44f4-b844-ef902808d6ac', row: 'Seeds, sunflower seed butter, without salt', note: 'Some sunflower butters are made on sesame or peanut lines; choose one without those traces. The splash of water in the sauce is not weighed.' } },
    ],
  },
  {
    id: '75739c3c-d10a-49d2-9181-aabf206cc7e5',
    day: 30,
    key: 'streak_30_dietary_safe',
    alternativeFor: '109d49d7-b9ff-463e-b06a-0bf231c27b04',
    photo: { file: 'Mushroom_&_White_Bean_Ragout_4K_20261020134037.jpg', storageName: 'Streak 30 Safe Mushroom and White Bean Ragout.jpg' },
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 20,
    yieldG: 520,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'dinner',
    dietType: 'vegan',
    difficulty: 'easy',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: [],
    ingredients: [
      { key: 'mushrooms', quantity: 250, unit: 'g', ref: { source: 'usda', productId: '81799366-ab13-42b0-ad60-53dd17a08edc', row: 'Mushrooms, white, raw', note: 'Weighed raw; the water they lose in the pan is in the finished weight.' } },
      { key: 'white_beans', quantity: 200, unit: 'g', ref: WHITE_BEANS },
      { key: 'onion', quantity: 70, unit: 'g', ref: ONION },
      { key: 'spinach', quantity: 70, unit: 'g', ref: { source: 'usda', productId: '7fee9d04-2d12-4bec-8689-07ddb4086f1b', row: 'Spinach, raw' } },
      { key: 'olive_oil', quantity: 8, unit: 'g', ref: OLIVE_OIL },
    ],
  },
  {
    id: 'd854d5da-6b3f-4706-84f1-4a12b378498b',
    day: 60,
    key: 'streak_60_dietary_safe',
    alternativeFor: '18aa356f-0ffb-4d8b-9ac5-2611ed9116e7',
    photo: { file: 'Lentil-Stuffed_Baked_Pumpkin_4K_20261020133118.jpg', storageName: 'Streak 60 Safe Baked Pumpkin Stuffed with Lentils.jpg' },
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 50,
    yieldG: 950,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'dinner',
    dietType: 'vegan',
    difficulty: 'medium',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: [],
    ingredients: [
      { key: 'pumpkin', quantity: 650, unit: 'g', ref: PUMPKIN },
      { key: 'lentils', quantity: 280, unit: 'g', ref: LENTILS },
      { key: 'onion', quantity: 90, unit: 'g', ref: ONION },
      { key: 'tomato', quantity: 120, unit: 'g', ref: TOMATO },
      { key: 'olive_oil', quantity: 10, unit: 'g', ref: OLIVE_OIL },
    ],
  },
  {
    id: '1d85dfd8-f77e-4954-b637-b562d306c7d0',
    day: 90,
    key: 'streak_90_dietary_safe',
    alternativeFor: '74231a12-d400-4b29-929a-0d78d790681f',
    photo: { file: 'Chickpea_Flour_Pancake_with_Berries_4K_20261020133117.jpg', storageName: 'Streak 90 Safe Chickpea Flour Pancakes with Berries.jpg' },
    servings: 2,
    prepMinutes: 10,
    cookMinutes: 12,
    yieldG: 357,
    yieldBasis: 'sum_of_ingredients',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'breakfast',
    dietType: 'vegan',
    difficulty: 'easy',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: [],
    ingredients: [
      { key: 'chickpea_flour', quantity: 100, unit: 'g', ref: CHICKPEA_FLOUR },
      { key: 'water', quantity: 140, unit: 'ml', ref: WATER },
      { key: 'flaxseed', quantity: 12, unit: 'g', ref: FLAXSEED },
      { key: 'berries', quantity: 100, unit: 'g', ref: BERRIES },
      { key: 'olive_oil', quantity: 5, unit: 'g', ref: OLIVE_OIL },
    ],
  },
  {
    id: '63c75aa5-61a6-4621-aa4f-5f307c98a7a0',
    day: 180,
    key: 'streak_180_dietary_safe',
    alternativeFor: '6f2be7a5-aee1-4c7b-b347-657ded3dea12',
    photo: { file: 'Baked_Pumpkin_&_Chia_Pudding_4K_20261020133109.jpg', storageName: 'Streak 180 Safe Baked Pumpkin and Chocolate Chia Dessert.jpg' },
    servings: 4,
    prepMinutes: 15,
    cookMinutes: 35,
    yieldG: 800,
    yieldBasis: 'estimated_after_cooking',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'dessert',
    dietType: 'vegan',
    difficulty: 'easy',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: [],
    ingredients: [
      { key: 'pumpkin', quantity: 500, unit: 'g', ref: PUMPKIN },
      { key: 'chia', quantity: 65, unit: 'g', ref: CHIA },
      { key: 'coconut_drink', quantity: 220, unit: 'ml', density: 1, ref: COCONUT_DRINK },
      { key: 'cocoa', quantity: 15, unit: 'g', ref: COCOA },
      { key: 'cinnamon', quantity: 2, unit: 'g', ref: { source: 'usda', productId: '4909bc51-24c3-497d-9ce1-93f47b3fd64c', row: 'Spices, cinnamon, ground' } },
    ],
  },
  {
    id: '8c0300e6-802c-411c-ab21-14eb372b2784',
    day: 365,
    key: 'streak_365_dietary_safe',
    alternativeFor: '200dbf2a-302a-4f95-9e93-0ee65c2bb21b',
    photo: { file: 'Chickpea_flour_fritters_with_yogurt_4K_20261020133041.jpg', storageName: 'Streak 365 Safe Chickpea Fritters with Coconut Yogurt and Berries.jpg' },
    servings: 3,
    prepMinutes: 15,
    cookMinutes: 15,
    yieldG: 502,
    yieldBasis: 'sum_of_ingredients',
    yieldMeasured: false,
    cuisine: 'international',
    mealType: 'breakfast',
    dietType: 'vegan',
    difficulty: 'medium',
    isVegetarian: true,
    isGlutenFree: true,
    allergens: [],
    ingredients: [
      { key: 'chickpea_flour', quantity: 120, unit: 'g', ref: CHICKPEA_FLOUR },
      { key: 'water', quantity: 150, unit: 'ml', ref: WATER },
      { key: 'flaxseed', quantity: 15, unit: 'g', ref: FLAXSEED },
      { key: 'coconut_yogurt', quantity: 120, unit: 'g', ref: { source: 'off', barcode: '5060298880024', row: 'CoYo Natural (coconut milk 99 %, tapioca starch, cultures; no allergens or traces on the label)', per: '100g', note: 'Unsweetened coconut yogurts run 100–190 kcal/100 g; this one sits at the rich end (19 g fat).' } },
      { key: 'berries', quantity: 90, unit: 'g', ref: BERRIES },
      { key: 'olive_oil', quantity: 7, unit: 'g', ref: OLIVE_OIL },
    ],
  },
];

/** Where a nutrition reference is looked up; one entry per distinct source. */
export function refKey(ref: NutritionRef): string | null {
  if (ref.source === 'usda') return `usda:${ref.productId}`;
  if (ref.source === 'off') return `off:${ref.barcode}`;
  if (ref.source === 'label') return `label:${ref.id}`;
  return null;
}

/** Grams on the plate for one ingredient line; null when it is "to taste". */
export function ingredientGrams(ing: StreakIngredient): number | null {
  if (ing.quantity == null) return null;
  return ing.unit === 'ml' ? ing.quantity * (ing.density ?? 1) : ing.quantity;
}

export interface IngredientNutrition extends Macros {
  key: string;
  grams: number | null;
}

export interface StreakNutrition {
  ingredients: IngredientNutrition[];
  /** Raw ingredients, as weighed before cooking. */
  rawWeightG: number;
  yieldG: number;
  total: Macros;
  perServing: Macros;
  per100g: Macros;
  /** One piece without toppings, when the recipe makes pieces. */
  perPiece: Macros | null;
}

const ZERO: Macros = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };

function sum(items: readonly Macros[]): Macros {
  const t = items.reduce(
    (acc, m) => ({ kcal: acc.kcal + m.kcal, protein_g: acc.protein_g + m.protein_g, carbs_g: acc.carbs_g + m.carbs_g, fat_g: acc.fat_g + m.fat_g }),
    ZERO,
  );
  return { kcal: roundKcal(t.kcal), protein_g: roundMacro(t.protein_g), carbs_g: roundMacro(t.carbs_g), fat_g: roundMacro(t.fat_g) };
}

function scaled(m: Macros, factor: number): Macros {
  return { kcal: roundKcal(m.kcal * factor), protein_g: roundMacro(m.protein_g * factor), carbs_g: roundMacro(m.carbs_g * factor), fat_g: roundMacro(m.fat_g * factor) };
}

/**
 * Nutrition of a streak recipe from the per-100 values of its sources.
 * `per100` is keyed by `refKey`; an OFF label quoted per 100 ml is applied to
 * the millilitres, everything else to the grams.
 */
export function streakNutrition(recipe: Omit<StreakRecipe, 'day'>, per100: ReadonlyMap<string, Per100>): StreakNutrition {
  const ingredients: IngredientNutrition[] = recipe.ingredients.map((ing) => {
    const grams = ingredientGrams(ing);
    const key = refKey(ing.ref);
    if (grams == null || key == null) return { key: ing.key, grams, ...ZERO };
    const values = ing.ref.source === 'label' ? ing.ref.per100 : per100.get(key);
    if (!values) throw new Error(`${recipe.key}: no nutrition for ${ing.key} (${key})`);
    const amount = ing.ref.source === 'off' && ing.ref.per === '100ml' ? ing.quantity! : grams;
    return { key: ing.key, grams: Math.round(grams * 10) / 10, ...itemMacros(values, amount) };
  });
  const total = sum(ingredients);
  const rawWeightG = Math.round(ingredients.reduce((acc, i) => acc + (i.grams ?? 0), 0));
  let perPiece: Macros | null = null;
  if (recipe.pieces) {
    const dough = sum(ingredients.filter((i) => !recipe.pieces!.toppingKeys.includes(i.key)));
    perPiece = scaled(dough, 1 / recipe.pieces.count);
  }
  return {
    ingredients,
    rawWeightG,
    yieldG: recipe.yieldG,
    total,
    perServing: recipePerServing(ingredients, recipe.servings),
    per100g: scaled(total, 100 / recipe.yieldG),
    perPiece,
  };
}

export interface StreakLocaleText {
  title: string;
  description: string;
  ingredients: { key: string; name: string; quantity: number | null; unit: string }[];
  steps: string[];
}

export interface StreakTranslations {
  source: string;
  /** Database codes: Ukrainian is 'uk'. */
  locales: string[];
  recipes: Record<string, Record<string, StreakLocaleText>>;
}

export function loadStreakTranslations(): StreakTranslations {
  return STREAK_TRANSLATIONS;
}
