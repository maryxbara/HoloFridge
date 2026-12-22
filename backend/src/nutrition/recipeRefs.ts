/**
 * Reviewed nutrition references for recipe ingredient lines (20 Oct 2026).
 *
 * The recipe backfill grounds each cleaned ingredient key by name. Where the
 * catalog has no whole-alias match, that falls through to a fuzzy search over
 * Holo's product base, which picked "Coconut water" for "water broth" (877
 * recipes), "Bell pepper cream" for "bell pepper" and a 360 kcal tuna. The keys
 * below are pinned to one USDA row in public.products instead; the numbers are
 * read from that row at run time, never written here. `row` is the USDA name,
 * kept so a review can see what each key stands for.
 *
 * COOKED_REFS covers lines that say cooked / boiled / canned / drained for a key
 * whose catalog value is the dry food, which `cookedOnDryReference` otherwise
 * rejects (chickpeas, lentils, rice: about 950 recipes).
 */

export interface UsdaRef {
  id: string;
  row: string;
}

const BROTH: UsdaRef = { id: '475b239d-b56c-4ab6-972d-2f3a2a1cd4a9', row: 'Soup, chicken broth, ready-to-serve' };
const RED_PEPPER: UsdaRef = { id: 'd7c5e2a7-4ac6-4fd4-8be3-11d9e56ce8d2', row: 'Peppers, sweet, red, raw' };
const RED_PEPPER_JAR: UsdaRef = { id: '4816e7be-3fe9-4027-a428-bef566795596', row: 'Peppers, sweet, red, canned, solids and liquids' };
const WHITE_BEANS: UsdaRef = { id: '525b2e44-cd38-422c-b65b-c68dd2f78691', row: 'Beans, white, mature seeds, canned' };
const CAULIFLOWER: UsdaRef = { id: 'eb828ec8-3f0d-4858-b7d8-4d432e65fc43', row: 'Cauliflower, raw' };
const BEEF_LEAN: UsdaRef = { id: '0f2ab681-c4ad-4300-8583-f9d82c80a980', row: 'Beef, loin, top sirloin petite roast/filet, boneless, separable lean only, trimmed to 0" fat, all grades, raw' };
const COD: UsdaRef = { id: '7a186afa-c38c-48f4-891a-e964e7c8860a', row: 'Fish, cod, Atlantic, raw' };
const TURKEY_BREAST: UsdaRef = { id: 'b57802ff-9744-41c1-967c-31c186418812', row: 'Turkey, retail parts, breast, meat only, raw' };
const SALMON: UsdaRef = { id: '8aa071a3-7fb7-4746-a92c-8a29aaf9826d', row: 'Fish, salmon, Atlantic, farmed, raw' };
const PORK_LEAN: UsdaRef = { id: 'a6b99d1a-2ee2-47dd-8472-4aba07445244', row: 'Pork, fresh, loin, tenderloin, separable lean only, raw' };
const DAIKON: UsdaRef = { id: '5e56bff8-b9a6-4f0e-a055-67ee8972dc62', row: 'Radishes, oriental, raw' };
const MILK_OR_PLANT: UsdaRef = { id: '15ee9959-d7a8-437f-bfd2-0cac0b59d2e5', row: 'Milk, lowfat, fluid, 1% milkfat, with added vitamin A and vitamin D' };
const OATS: UsdaRef = { id: '57d188c4-0dfa-4d92-bfc1-19b9e3a0de9b', row: 'Cereals, oats, regular and quick, not fortified, dry' };
const CABBAGE: UsdaRef = { id: '24cff2f2-719d-4bdc-9111-cb065f6f040b', row: 'Cabbage, raw' };
const BUTTERNUT: UsdaRef = { id: 'b3dff9ef-7af6-46d3-bd36-6c61eedf5846', row: 'Squash, winter, butternut, raw' };
const CHICKEN_THIGH: UsdaRef = { id: '6de5fe54-ba1b-4d6b-8c24-f6d0b5a53d31', row: 'Chicken, broilers or fryers, dark meat, thigh, meat only, raw' };
const SCALLION: UsdaRef = { id: 'fadda989-d16f-4319-bbd4-9779aaaf60b0', row: 'Onions, spring or scallions (includes tops and bulb), raw' };
const SOBA: UsdaRef = { id: '6fcbc758-d4bc-4083-b27a-c46d1487f9e1', row: 'Noodles, japanese, soba, dry' };
const PEAS: UsdaRef = { id: 'a6c8f1d0-2d33-4b39-9dbe-9ee57e9017d1', row: 'Peas, green, frozen, unprepared' };
const ROMAINE: UsdaRef = { id: '162399aa-1382-4312-8f4c-5e81973fd7f7', row: 'Lettuce, cos or romaine, raw' };
const SALSA_VERDE: UsdaRef = { id: 'ba622c68-cc90-4d32-9fe8-7185618866ec', row: 'Sauce, salsa, verde, ready-to-serve' };
const CHICKEN_GROUND: UsdaRef = { id: 'e3147fd8-fd4e-4630-ad45-58ad4933f733', row: 'Chicken, ground, raw' };
const MUNG: UsdaRef = { id: '25353f2b-21d2-48c7-b9d0-80f03f95718e', row: 'Mung beans, mature seeds, raw' };
const PARSLEY: UsdaRef = { id: '64555f91-7556-4a86-ad2c-742b5146bb79', row: 'Parsley, fresh' };
const CILANTRO: UsdaRef = { id: 'c2b6e22f-b639-4bfd-9dc7-20d2ff50afdd', row: 'Coriander (cilantro) leaves, raw' };
const CARAWAY: UsdaRef = { id: '785a7fbb-279f-4b59-8d83-1b8f473db6b0', row: 'Spices, caraway seed' };
const CUMIN: UsdaRef = { id: '7d75bd4e-347e-4e18-95b1-af17778b0fff', row: 'Spices, cumin seed' };
const CAYENNE: UsdaRef = { id: '58029f7b-3021-4a20-b2f5-5a8dce327a4c', row: 'Spices, pepper, red or cayenne' };
const SALT: UsdaRef = { id: '23d2e29e-bbb0-4738-8640-f81cefb6157e', row: 'Salt, table' };
const WHOLE_WHEAT_BREAD: UsdaRef = { id: 'f2a37a3d-3e54-4007-8138-9563a91072d4', row: 'Bread, whole-wheat, commercially prepared' };
const SHORT_GRAIN_RICE: UsdaRef = { id: '952cea27-2070-4a56-9b18-3be3ed5a4321', row: 'Rice, white, short-grain, enriched, uncooked' };
const CURRY_POWDER: UsdaRef = { id: '00c1a033-028b-4c76-b776-8acdb7787baf', row: 'Spices, curry powder' };
const BANANA: UsdaRef = { id: '89e97e5e-3cd5-40d8-a0cb-24d2a21f0603', row: 'Bananas, raw' };
const GREEN_LEAF_LETTUCE: UsdaRef = { id: '3a9ee85a-4641-4acb-96fd-d8add969f243', row: 'Lettuce, green leaf, raw' };
const WATER: UsdaRef = { id: '70d00799-8b76-48fb-9f68-2bfbe48f585d', row: 'Beverages, water, tap, drinking' };
const CUCUMBER: UsdaRef = { id: 'aaad9758-f29b-4173-8fda-ab5bd0d5025f', row: 'Cucumber, with peel, raw' };
const SALSA: UsdaRef = { id: '2b977127-2ca5-4879-a316-ee55d9e73a80', row: 'Sauce, salsa, ready-to-serve' };
const SOBA_COOKED: UsdaRef = { id: '8cd1ef18-3b5b-46cd-a15a-c8891bbfa488', row: 'Noodles, japanese, soba, cooked' };

/** Cleaned ingredient key → the USDA row that stands for it. */
export const RECIPE_INGREDIENT_REFS: Readonly<Record<string, UsdaRef>> = {
  // Water or broth: the broth row, so a "water/broth" line is never counted as coconut water.
  'water broth': BROTH,
  'broth water': BROTH,
  'water stock': BROTH,
  'warm water broth': BROTH,
  'water low-sodium broth': BROTH,
  'low-sodium broth or water': BROTH,
  'water or low-sodium veg broth': BROTH,
  broth: BROTH,
  'cherry tomatoes': { id: '1364464f-c4e2-4cf1-a0d9-c2f2bb50eaa2', row: 'Tomatoes, red, ripe, raw, year round average' },
  'lean ground turkey': { id: 'd003977b-6aee-4780-bc21-6b53a11cd078', row: 'Turkey, ground, 93% lean, 7% fat, raw' },
  'bell pepper': RED_PEPPER,
  'bell peppers': RED_PEPPER,
  'red bell pepper': RED_PEPPER,
  'roasted red peppers': RED_PEPPER_JAR,
  'roasted red pepper': RED_PEPPER_JAR,
  'white beans': WHITE_BEANS,
  'cannellini beans': WHITE_BEANS,
  'cauliflower rice': CAULIFLOWER,
  'cauliflower florets': CAULIFLOWER,
  'green beans': { id: 'ad6d291e-338f-4a49-8ac1-206d8449a8c7', row: 'Beans, snap, green, raw' },
  'lean beef strips': BEEF_LEAN,
  'lean beef': BEEF_LEAN,
  'lean steak': BEEF_LEAN,
  'broccoli florets': { id: '074daf77-9598-4860-9992-a97720bc9113', row: 'Broccoli, raw' },
  'napa cabbage': { id: '9a8f3c62-edd3-4909-ac22-9e7529e4117d', row: 'Cabbage, chinese (pe-tsai), raw' },
  'bok choy': { id: '4f08e7e1-a55f-496d-b0be-a781eba80866', row: 'Cabbage, chinese (pak-choi), raw' },
  'egg whites': { id: '9e817579-b469-473f-b99a-cac6fae89345', row: 'Egg, white, raw, fresh' },
  'white fish': COD,
  'white fish fillets': COD,
  'cod fillets': COD,
  'cod fillet': COD,
  'haddock fillets': { id: '4d9c5a27-e1dd-4efa-a937-e7fc582411a2', row: 'Fish, haddock, raw' },
  quark: { id: '39654d42-a63e-47c8-842a-2348a820a95a', row: 'Cheese, cottage, lowfat, 1% milkfat' },
  'tuna in water': { id: 'ae37342a-a375-4041-9ffb-91f7909dc044', row: 'Fish, tuna, light, canned in water, drained solids' },
  'turkey breast strips': TURKEY_BREAST,
  'turkey breast cutlets': TURKEY_BREAST,
  'turkey breast chunks': TURKEY_BREAST,
  'turkey breast slices': TURKEY_BREAST,
  'zucchini noodles': { id: '6f69c211-1640-4785-9d4e-5d2a4713f56e', row: 'Squash, summer, zucchini, includes skin, raw' },
  'red lentils': { id: 'db3f2a85-d4a9-49a1-8abc-1e4a738d0f63', row: 'Lentils, pink or red, raw' },
  'dry red lentils': { id: 'db3f2a85-d4a9-49a1-8abc-1e4a738d0f63', row: 'Lentils, pink or red, raw' },
  kimchi: { id: '1b3610cb-c835-46bc-8dea-774e74ad58e3', row: 'Cabbage, kimchi' },
  'salmon fillets': SALMON,
  'salmon fillet': SALMON,
  'lean pork strips': PORK_LEAN,
  'lean pork': PORK_LEAN,
  'pork tenderloin': PORK_LEAN,
  'daikon radish': DAIKON,
  daikon: DAIKON,
  kefir: { id: '12ef4bf5-00d4-451a-a359-b28ebc0032d4', row: 'Kefir, lowfat, plain, LIFEWAY' },
  'lettuce leaves': { id: '3a9ee85a-4641-4acb-96fd-d8add969f243', row: 'Lettuce, green leaf, raw' },
  'romaine lettuce leaves': ROMAINE,
  'romaine leaves': ROMAINE,
  // Cow's or plant milk: 1 % milk sits between unsweetened soy (33) and 2 % milk (50).
  'milk plant milk': MILK_OR_PLANT,
  'milk or plant milk': MILK_OR_PLANT,
  'plant milk': MILK_OR_PLANT,
  'unsweetened milk plant milk': MILK_OR_PLANT,
  'milk plant milk unsweetened': MILK_OR_PLANT,
  'light milk': MILK_OR_PLANT,
  'rolled oats': OATS,
  'gf oats': OATS,
  'snow peas': { id: 'abc5f310-58da-46ec-aecf-750ed5bca027', row: 'Peas, edible-podded, raw' },
  'white cabbage': CABBAGE,
  'green cabbage': CABBAGE,
  'cabbage leaves': CABBAGE,
  'coleslaw mix': CABBAGE,
  'red cabbage': { id: '84966adb-382b-4129-b124-413ce93ed23a', row: 'Cabbage, red, raw' },
  'pumpkin puree': { id: '7f44e3e5-b4c6-4c43-9f98-3cae767cfd9a', row: 'Pumpkin, canned, without salt' },
  'pumpkin squash': BUTTERNUT,
  'pumpkin or butternut': BUTTERNUT,
  'pumpkin or butternut squash': BUTTERNUT,
  'pumpkin cubes': { id: 'ffe9fc14-62a8-4828-8828-3d3ecd626f03', row: 'Pumpkin, raw' },
  'artichoke hearts': { id: '8c4c9cc3-a193-4c66-a8f8-602e05fad627', row: 'Artichokes, (globe or french), cooked, boiled, drained, without salt' },
  'orange segments': { id: 'da9c5e5c-0890-45c0-87c8-df73b3a35b77', row: 'Oranges, raw, all commercial varieties' },
  'chicken thighs': CHICKEN_THIGH,
  'chicken thigh': CHICKEN_THIGH,
  'green onion': SCALLION,
  scallions: SCALLION,
  'cucumber sticks': { id: 'aaad9758-f29b-4173-8fda-ab5bd0d5025f', row: 'Cucumber, with peel, raw' },
  'soba noodles': SOBA,
  'buckwheat soba': SOBA,
  'buckwheat noodles': SOBA,
  'mackerel fillets': { id: 'edf10f19-03b5-4d20-911f-c606dc42a12c', row: 'Fish, mackerel, Atlantic, raw' },
  'shelled edamame': { id: '69983472-6515-4fd5-9e34-151865ed51f2', row: 'Edamame, frozen, unprepared' },
  'green peas': PEAS,
  'frozen peas': PEAS,
  'spaghetti squash': { id: '0158dae6-6f31-423a-ae1e-8960997b9e8d', row: 'Squash, winter, spaghetti, raw' },
  'portobello mushrooms': { id: '86d49c85-cdc9-4daa-93b7-dd7b3836b641', row: 'Mushrooms, portabella, raw' },
  'baby potatoes': { id: '0c4e8273-6ade-4b73-847c-c1a3e47dd68a', row: 'Potatoes, red, flesh and skin, raw' },
  'trout fillets': { id: 'f604d352-9f6a-451e-a193-a13cc4789193', row: 'Fish, trout, rainbow, farmed, raw' },
  'turkey sausage': { id: 'a8f969e9-b68c-4653-8a67-dae6d09779c9', row: 'Sausage, turkey, fresh, raw' },
  'gf pasta': { id: 'f57c2f36-010c-448e-95e9-90cad4c0feee', row: 'Pasta, dry, enriched' },
  'wholewheat pasta': { id: '88722c40-22c8-497f-a4bc-8621861e8dbd', row: 'Pasta, whole-wheat, dry' },
  'tomato salsa': { id: '2b977127-2ca5-4879-a316-ee55d9e73a80', row: 'Sauce, salsa, ready-to-serve' },
  'salsa verde': SALSA_VERDE,
  'green salsa': SALSA_VERDE,
  'tomatillo salsa verde': SALSA_VERDE,
  'glass noodles': { id: '5d1211cf-a5ab-4a67-86a0-08cc150eb8cf', row: 'Noodles, chinese, cellophane or long rice (mung beans), dehydrated' },
  'lean ground chicken': CHICKEN_GROUND,
  'chicken mince': CHICKEN_GROUND,
  'basil pesto': { id: 'f9aada38-bf83-40e8-9601-3eb103815d08', row: 'Sauce, pesto, ready-to-serve, refrigerated' },
  'water chestnuts': { id: 'a69896fd-6a8d-4cc4-b60d-07c9b1857156', row: 'Waterchestnuts, chinese, canned, solids and liquids' },
  'moong dal': MUNG,
  'yellow moong dal': MUNG,
  'green papaya': { id: 'dc217dac-d5f4-4517-a22b-c56899e64e50', row: 'Papayas, raw' },
  'veg sticks': { id: '2732e3ab-185d-4bc6-8a74-08af9427f960', row: 'Carrots, raw' },
  'carrot sticks': { id: '2732e3ab-185d-4bc6-8a74-08af9427f960', row: 'Carrots, raw' },
  'dill parsley': PARSLEY,
  'basil parsley': PARSLEY,
  mint: { id: '3365176f-cfe9-4506-abd5-9022618f603b', row: 'Spearmint, fresh' },
  cilantro: CILANTRO,
  'mint cilantro': CILANTRO,
  'lemon zest': { id: 'dc2a54b5-6cfa-4ffe-b706-3d993587fa5a', row: 'Lemon peel, raw' },
  caraway: CARAWAY,
  'caraway seeds': CARAWAY,
  cumin: CUMIN,
  'spices cumin': CUMIN,
  'spices paprika': { id: 'adbc4a52-1b7f-4933-939f-37f106f7d5ea', row: 'Spices, paprika' },
  'curry powder': { id: '00c1a033-028b-4c76-b776-8acdb7787baf', row: 'Spices, curry powder' },
  // Product-base hits whose name is right but whose pack is a different form (chips, candied, dried).
  'bell pepper strips': RED_PEPPER,
  'lean steak strips': BEEF_LEAN,
  'snap peas': { id: 'abc5f310-58da-46ec-aecf-750ed5bca027', row: 'Peas, edible-podded, raw' },
  kiwi: { id: '3f4e49d9-91c1-427f-9602-952f3f77c303', row: 'Kiwifruit, green, raw' },
  jalapeno: { id: '6d8c460f-3755-495e-ae5d-cfb35553deea', row: 'Peppers, jalapeno, raw' },
  'lemon slices': { id: '0f16725b-bdd6-4239-8d5d-e31c48b6be78', row: 'Lemons, raw, without peel' },
  'frozen banana slices': { id: '89e97e5e-3cd5-40d8-a0cb-24d2a21f0603', row: 'Bananas, raw' },
  'green chili': { id: '34802275-4d31-4b17-bbda-d14f2908283c', row: 'Peppers, hot chili, green, raw' },
  'plain yogurt': { id: '7c2ec1ea-3685-43df-9cf3-cdd126ab4c17', row: 'Yogurt, plain, whole milk' },
  sorrel: { id: '80fce26e-cd5e-469d-8608-c4d58c97ca80', row: 'Dock, raw' },
  // Second review (20 Oct 2026): the keys that still held recipes under 90 % grounded.
  'chili flakes': CAYENNE,
  'pinch salt': SALT,
  'fine salt': SALT,
  'wholegrain bread': WHOLE_WHEAT_BREAD,
  'sushi rice': SHORT_GRAIN_RICE,
  'romaine or butter lettuce leaves': ROMAINE,
  'romaine mixed greens': ROMAINE,
  polenta: { id: '0ca87ff8-19b8-49df-9079-b74b5740a8bc', row: 'Cornmeal, degermed, enriched, yellow' },
  'spices curry': CURRY_POWDER,
  'spices curry powder': CURRY_POWDER,
  'jasmine brown rice': { id: 'b5d81ad2-7b7a-4b27-a763-d3c26e5e19ea', row: 'Rice, brown, long-grain, raw' },
  'unsweetened plant milk': MILK_OR_PLANT,
  'unsweetened soy yogurt': { id: '0659f45f-16da-4999-bc3b-0fe1b61ac604', row: 'SILK Plain soy yogurt' },
  'ripe banana': BANANA,
  'ripe bananas': BANANA,
  'spinach greens': { id: '7fee9d04-2d12-4bec-8689-07ddb4086f1b', row: 'Spinach, raw' },
  'bell pepper sticks': RED_PEPPER,
  'tomato slices': { id: '1364464f-c4e2-4cf1-a0d9-c2f2bb50eaa2', row: 'Tomatoes, red, ripe, raw, year round average' },
  'gf breadcrumbs': { id: 'a5a96c0e-09f7-457c-bb2d-ca13539cd0fb', row: 'Bread, crumbs, dry, grated, plain' },
  'serve with cauliflower rice': CAULIFLOWER,
  'water ice': WATER,
  'serve with lettuce leaves': GREEN_LEAF_LETTUCE,
  'lettuce mixed greens': GREEN_LEAF_LETTUCE,
  'salad greens': GREEN_LEAF_LETTUCE,
  'arugula mixed greens': { id: '235ca55c-a518-4bf4-82de-09c3d10f5668', row: 'Arugula, raw' },
  chard: { id: 'd54b737c-ac53-444a-9277-ffbb0681b7ac', row: 'Chard, swiss, raw' },
  'side steamed broccoli': { id: '8eb24469-afb0-41de-a7ac-1fc5e360cf6e', row: 'Broccoli, cooked, boiled, drained, without salt' },
  'lemon wedges': { id: '0f16725b-bdd6-4239-8d5d-e31c48b6be78', row: 'Lemons, raw, without peel' },
  'korean radish': DAIKON,
  'peas carrot mix': { id: 'e0749daf-d5a9-4643-9d33-31ef849bfd7b', row: 'Peas and carrots, frozen, unprepared' },
  'enchilada-style tomato sauce': { id: '8c5ae1e3-826f-48fe-8f70-7acb69525c68', row: 'Sauce, enchilada, red, mild, ready to serve' },
  'chicken breast or thighs': { id: '1ed6cf19-6cb2-463f-8a2d-4d5aa26f442f', row: 'Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw' },
  'lean beef steak': BEEF_LEAN,
  'gf rice pasta': { id: '1d61a158-70ae-45ca-ac31-b92ab465a60f', row: 'Pasta, gluten-free, corn, dry' },
  'ice water': WATER,
  'water or unsweetened milk': WATER,
  'unsweetened milk': MILK_OR_PLANT,
  'chicken broth water': BROTH,
  'gf rolled oats': OATS,
  'gf oat bran': { id: 'e1c63075-5df5-4e67-9cab-7735b271cdfc', row: 'Oat bran, raw' },
  'canned tuna in water': { id: 'ae37342a-a375-4041-9ffb-91f7909dc044', row: 'Fish, tuna, light, canned in water, drained solids' },
  'avocado flesh': { id: 'a1a52954-1acd-4431-8ff4-5293a695e90a', row: 'Avocados, raw, all commercial varieties' },
  'lettuce cups': GREEN_LEAF_LETTUCE,
  'romaine leaf lettuce': ROMAINE,
  'bell pepper chunks': RED_PEPPER,
  'red onion chunks': { id: 'cfb5cd77-0484-4321-a9a5-b068601ed3fb', row: 'Onions, raw' },
  'zucchini chunks': { id: '6f69c211-1640-4785-9d4e-5d2a4713f56e', row: 'Squash, summer, zucchini, includes skin, raw' },
  'cucumber slices': CUCUMBER,
  'cucumber or pickles': CUCUMBER,
  'lean beef chunks': BEEF_LEAN,
  'rice vermicelli': { id: '7a529b4c-1bd6-401f-8aa9-998228cb9b33', row: 'Rice noodles, dry' },
  enoki: { id: '88de9984-3f1d-4505-88d3-6f22a17b18a4', row: 'Mushrooms, enoki, raw' },
  'turkey crumbles': { id: 'cd29a927-6629-4e26-9c81-c09c371498a0', row: 'Turkey, Ground, cooked' },
  'rice cakes': { id: 'e1b38936-d079-41db-99d8-300719bb4c0e', row: 'Snacks, rice cakes, brown rice, plain, unsalted' },
  'espresso strong coffee': { id: 'e7d82107-a4fd-4437-a594-7206eef3d9b0', row: 'Beverages, coffee, brewed, espresso, restaurant-prepared' },
  'tomato salsa verde': SALSA_VERDE,
  'tomato sauce salsa': SALSA,
  'salsa tomatoes lime cilantro': SALSA,
  'lean lamb': { id: '4b9c12be-6c93-46b1-8fa3-e72f799c5b06', row: 'Lamb, Australian, imported, fresh, composite of trimmed retail cuts, separable lean only, trimmed to 1/8" fat, raw' },
};

/** Catalog key → the cooked USDA row, for a line that says cooked / boiled / canned / drained. */
export const COOKED_REFS: Readonly<Record<string, UsdaRef>> = {
  chickpeas: { id: '96957be5-fc80-4ca9-b1f8-1aa0cd34a8a5', row: 'Chickpeas (garbanzo beans, bengal gram), mature seeds, cooked, boiled, without salt' },
  lentils: { id: '6fb78d06-ed30-40a3-b618-e100d1611680', row: 'Lentils, mature seeds, cooked, boiled, without salt' },
  'red lentils': { id: '6fb78d06-ed30-40a3-b618-e100d1611680', row: 'Lentils, mature seeds, cooked, boiled, without salt' },
  rice: { id: 'd3dcba4f-b154-4631-a83f-88b0d8a8c581', row: 'Rice, white, long-grain, regular, enriched, cooked' },
  'white rice': { id: 'd3dcba4f-b154-4631-a83f-88b0d8a8c581', row: 'Rice, white, long-grain, regular, enriched, cooked' },
  'brown rice': { id: 'ffb00232-1f8f-4c15-afe3-5dd57560473c', row: 'Rice, brown, long-grain, cooked' },
  'black beans': { id: 'f033142a-87b2-40a2-a7fd-a325703539b5', row: 'Beans, black, mature seeds, cooked, boiled, without salt' },
  'kidney beans': { id: '26201869-9776-46df-9ad0-212f9e90f5ad', row: 'Beans, kidney, red, mature seeds, cooked, boiled, without salt' },
  quinoa: { id: 'ec01d98f-b5cd-474d-a457-422a20d71cfc', row: 'Quinoa, cooked' },
  buckwheat: { id: 'f18b5b0f-a10b-40ec-bb8b-20fa24f8b1a1', row: 'Buckwheat groats, roasted, cooked' },
  millet: { id: 'bc958cb3-cb66-452e-a881-75ea3a4a73dd', row: 'Millet, cooked' },
  barley: { id: 'f76c86d3-d3ae-4d1b-b85d-bcacfd437ef0', row: 'Barley, pearled, cooked' },
  bulgur: { id: '8506865a-c9eb-463b-baf0-7096e745173b', row: 'Bulgur, cooked' },
  couscous: { id: '8d9b9231-b6f1-4f7f-ac6a-bf11c50d8fd8', row: 'Couscous, cooked' },
  'rice noodles': { id: '6cb117f3-0b5a-428c-8b00-07f65766e555', row: 'Rice noodles, cooked' },
  orzo: { id: '47cb8730-fa6b-4448-a6e6-7de6c68a1276', row: 'Pasta, cooked, enriched, without added salt' },
  'moong dal': { id: 'e9c3923a-6b9d-4545-a0d0-5aa7674c8b00', row: 'Mung beans, mature seeds, cooked, boiled, without salt' },
  'yellow moong dal': { id: 'e9c3923a-6b9d-4545-a0d0-5aa7674c8b00', row: 'Mung beans, mature seeds, cooked, boiled, without salt' },
  'split peas': { id: '484ab8ef-a2b3-42a7-a89f-e657ed5f0c8e', row: 'Peas, split, mature seeds, cooked, boiled, without salt' },
  'sushi rice': { id: 'a80f6482-a53f-4bf6-b1b3-7b7cb40d71bb', row: 'Rice, white, short-grain, enriched, cooked' },
  'jasmine brown rice': { id: 'ffb00232-1f8f-4c15-afe3-5dd57560473c', row: 'Rice, brown, long-grain, cooked' },
  'soba noodles': SOBA_COOKED,
  'buckwheat soba': SOBA_COOKED,
  'buckwheat noodles': SOBA_COOKED,
  'gf pasta': { id: '5f05fcd3-3890-4bda-86d7-a234e31f87b8', row: 'Pasta, gluten-free, corn and rice flour, cooked' },
  'gf rice pasta': { id: 'd2161d3b-18e7-48e5-82ad-7e7fcca83c1d', row: 'Pasta, gluten-free, rice flour and rice bran extract, cooked, DE BOLES' },
  'wholewheat pasta': { id: '991df894-30e3-4826-8b1c-4f4b1edf3afb', row: 'Pasta, whole-wheat, cooked' },
  'rice vermicelli': { id: '6cb117f3-0b5a-428c-8b00-07f65766e555', row: 'Rice noodles, cooked' },
};

/** Keys whose product-base hit was reviewed as wrong and that have no USDA row: left unmatched. */
export const NO_TRUSTED_SOURCE: ReadonlySet<string> = new Set(['light coconut milk']);

function stem(w: string): string {
  if (w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (/(s|x|z|ch|sh|o)es$/.test(w)) return w.slice(0, -2);
  return w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
}
const wordsOf = (s: string): string[] => s.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean).map(stem);

/**
 * A product-base hit is trusted for a recipe key only when the product's name
 * adds no word the key lacks: "Cherry tomatoes" for "cherry tomatoes", never
 * "Bell pepper cream" for "bell pepper" or "Coconut water" for "water broth".
 */
export function plainProductMatch(key: string, productName: string): boolean {
  const own = new Set(wordsOf(key));
  const theirs = wordsOf(productName);
  return theirs.length > 0 && theirs.every((w) => own.has(w));
}
