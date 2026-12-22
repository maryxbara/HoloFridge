/**
 * Recipe search words that mean a filter, not a title (18 Nov 2026, Mariia):
 * "easy breakfast", "fast dinner", "no sugar", "light", "high protein pasta".
 * The words are taken out of the query and turned into the library filters the
 * search already sends (meal type, max time, diet), plus two that are checked
 * on the results (light = ≤ 120 kcal per 100 g, no sugar = no sugar, honey or
 * syrup in the ingredients). What is left is the text search.
 *
 * Words in the app's main languages; pure, no I/O.
 */

export interface SearchIntent {
  /** The query without the filter words (may be empty). */
  text: string;
  mealType?: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'dessert';
  maxTime?: number;
  diet?: string;
  light?: boolean;
  noSugar?: boolean;
  /** True when at least one filter word was found. */
  matched: boolean;
}

type Rule = { words: string[]; apply: (i: SearchIntent) => void };

const RULES: Rule[] = [
  // Phrases first so "no sugar" is not read as the ingredient "sugar".
  { words: ['no sugar', 'sugar free', 'sugar-free', 'without sugar', 'no added sugar', 'без цукру', 'без сахара', 'ohne zucker', 'be cukraus', 'bez cukru', 'sans sucre', 'sin azúcar', 'sin azucar', 'senza zucchero', 'sem açúcar', 'zonder suiker', 'utan socker', 'uden sukker', 'ilman sokeria', 'fără zahăr'], apply: (i) => { i.noSugar = true; } },
  { words: ['high protein', 'high-protein', 'protein', 'білков', 'белков', 'протеїн', 'протеин', 'eiweiß', 'eiweiss', 'baltym', 'białk', 'protéin', 'proteín', 'proteic', 'proteïne', 'proteiini'], apply: (i) => { i.diet = i.diet ?? 'high-protein'; } },
  { words: ['gluten free', 'gluten-free', 'без глютену', 'без глютена', 'glutenfrei', 'be glitimo', 'bezglutenow', 'sans gluten', 'sin gluten', 'senza glutine', 'sem glúten', 'glutenvrij', 'glutenfri', 'gluteeniton', 'fără gluten'], apply: (i) => { i.diet = 'gluten-free'; } },
  { words: ['low carb', 'low-carb', 'keto', 'кето'], apply: (i) => { i.diet = i.diet ?? 'low-carb'; } },
  { words: ['vegan', 'веган', 'vegaan', 'vegano', 'végétalien', 'veganisk', 'vegaani', 'wegańsk'], apply: (i) => { i.diet = 'vegan'; } },
  { words: ['vegetarian', 'veggie', 'вегетаріан', 'вегетариан', 'vegetarisch', 'vegetarišk', 'wegetariańsk', 'végétarien', 'vegetariano', 'vegetarisk', 'kasvis', 'vegetarian'], apply: (i) => { i.diet = i.diet ?? 'vegetarian'; } },
  { words: ['easy', 'simple', 'beginner', 'легк', 'прост', 'einfach', 'lengv', 'paprast', 'łatw', 'facile', 'fácil', 'facil', 'semplice', 'makkelijk', 'helppo', 'ușor', 'usor'], apply: (i) => { i.maxTime = Math.min(i.maxTime ?? 30, 30); } },
  { words: ['fast', 'quick', 'speedy', '15 min', '20 min', 'швидк', 'быстр', 'schnell', 'greit', 'szybk', 'rapide', 'rápid', 'veloce', 'snel', 'snabb', 'hurtig', 'nopea', 'pikai'], apply: (i) => { i.maxTime = Math.min(i.maxTime ?? 20, 20); } },
  { words: ['light', 'low calorie', 'low-calorie', 'low kcal', 'diet', 'healthy', 'леген', 'лёгк', 'легк страв', 'дієт', 'диет', 'leicht', 'kalorienarm', 'lengvas', 'dietin', 'lekk', 'dietetyczn', 'léger', 'ligero', 'leggero', 'lätt', 'kevyt', 'ușoar'], apply: (i) => { i.light = true; } },
  { words: ['breakfast', 'brunch', 'сніданок', 'сніданк', 'завтрак', 'frühstück', 'pusryči', 'pusryčiams', 'śniadan', 'petit-déjeuner', 'petit déjeuner', 'desayuno', 'colazione', 'pequeno-almoço', 'café da manhã', 'ontbijt', 'frukost', 'morgenmad', 'aamiai', 'mic dejun'], apply: (i) => { i.mealType = 'breakfast'; } },
  { words: ['lunch', 'обід', 'обед', 'mittagessen', 'pietūs', 'pietums', 'obiad', 'déjeuner', 'almuerzo', 'pranzo', 'almoço', 'middageten', 'lunsj', 'frokost', 'lounas', 'prânz'], apply: (i) => { i.mealType = i.mealType ?? 'lunch'; } },
  { words: ['dinner', 'supper', 'вечер', 'abendessen', 'vakarien', 'kolacj', 'dîner', 'diner', 'cena', 'jantar', 'avondeten', 'middag', 'aftensmad', 'illalli', 'cină'], apply: (i) => { i.mealType = i.mealType ?? 'dinner'; } },
  { words: ['snack', 'перекус', 'užkand', 'przekąsk', 'goûter', 'merienda', 'spuntino', 'lanche', 'tussendoortje', 'mellanmål', 'välipala', 'gustare'], apply: (i) => { i.mealType = i.mealType ?? 'snack'; } },
  { words: ['dessert', 'десерт', 'солодк', 'сладк', 'nachtisch', 'desert', 'saldum', 'deser', 'postre', 'dolce', 'sobremesa', 'nagerecht', 'efterrätt', 'jälkiruo', 'jälkiruoka'], apply: (i) => { i.mealType = i.mealType ?? 'dessert'; } },
];

const norm = (s: string) => ` ${s.toLowerCase().replace(/[!?.,;:]+/g, ' ').replace(/\s+/g, ' ').trim()} `;

export function parseSearchIntent(query: string): SearchIntent {
  let rest = norm(query);
  const intent: SearchIntent = { text: '', matched: false };
  for (const rule of RULES) {
    for (const w of rule.words) {
      const word = w.toLowerCase();
      // Stems ("легк", "szybk") match at a word start; whole words need a word end too.
      const re = new RegExp(`(^|\\s)${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${/[a-z]$/.test(word) && word.length > 4 ? '[a-z]*' : '[\\p{L}-]*'}(?=\\s|$)`, 'iu');
      if (re.test(rest)) {
        rule.apply(intent);
        intent.matched = true;
        rest = rest.replace(re, ' ');
      }
    }
  }
  // "with", "for", "a" and friends left over from "fast dinner for two" are not a title.
  const filler = new Set(['for', 'with', 'a', 'an', 'the', 'and', 'recipe', 'recipes', 'meal', 'meals', 'food', 'idea', 'ideas', 'на', 'для', 'з', 'с', 'і', 'и', 'рецепт', 'рецепти', 'рецепты', 'страва', 'страви', 'für', 'mit', 'und', 'rezept', 'rezepte', 'su', 'ir', 'receptai', 'na', 'z', 'i', 'przepis', 'pour', 'avec', 'para', 'con', 'per', 'com', 'voor', 'met', 'til', 'med', 'och', 'og', 'ja', 'pentru', 'cu']);
  intent.text = rest
    .split(' ')
    .filter((w) => w && !filler.has(w))
    .join(' ')
    .trim();
  return intent;
}

const SUGAR = /\b(sugar|honey|syrup|maple|agave|molasses|caramel|jam|chocolate chips?|condensed milk)\b/i;

/** The checks a query asked for that the library can't filter: light and no sugar. */
export function matchesIntent(
  recipe: { ingredients?: unknown; title?: string },
  intent: SearchIntent,
  kcalPer100g: number | null,
): boolean {
  if (intent.light && kcalPer100g != null && kcalPer100g > 120) return false;
  if (intent.noSugar) {
    const list = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
    const names = list.map((x: any) => (typeof x === 'string' ? x : x?.name ?? x?.item ?? '')).join(' | ');
    if (SUGAR.test(names)) return false;
  }
  return true;
}
