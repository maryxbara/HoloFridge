/**
 * Recognises a search that asks for a whole cuisine ("lithuanian",
 * "литовська кухня", "lietuviški patiekalai") so it can be answered from the
 * cuisine column across the whole library instead of by recipe title.
 *
 * Only a query made of the cuisine word plus generic words counts: "french
 * toast" or "greek yogurt" are dishes and stay title searches.
 */

/** "Food / cuisine / dishes / recipes" in the app's languages. */
const GENERIC_WORDS = new Set([
  // en
  'food', 'foods', 'cuisine', 'cuisines', 'recipe', 'recipes', 'dish', 'dishes', 'meal', 'meals', 'cooking', 'style',
  // ua
  'кухня', 'кухні', 'кухню', 'страва', 'страви', 'страв', 'рецепт', 'рецепти', 'рецептів', 'їжа',
  // ru
  'блюдо', 'блюда', 'блюд', 'рецепты', 'рецептов', 'еда',
  // lt
  'virtuvė', 'virtuve', 'patiekalas', 'patiekalai', 'receptas', 'receptai', 'maistas',
  // pl
  'kuchnia', 'danie', 'dania', 'przepis', 'przepisy', 'jedzenie',
  // de
  'küche', 'kuche', 'gericht', 'gerichte', 'rezept', 'rezepte', 'essen',
  // fr / es / it / pt
  'plat', 'plats', 'recette', 'recettes', 'cocina', 'plato', 'platos', 'receta', 'recetas', 'comida',
  'cucina', 'piatto', 'piatti', 'ricetta', 'ricette', 'cozinha', 'prato', 'pratos', 'receita', 'receitas',
  // nl / sv / da / fi / ro
  'keuken', 'gerecht', 'gerechten', 'recepten', 'kök', 'rätter', 'recept', 'køkken', 'retter', 'opskrifter',
  'keittiö', 'ruoat', 'ruoka', 'resepti', 'reseptit', 'bucătărie', 'bucatarie', 'mâncăruri', 'rețete', 'retete',
]);

const tokenize = (text: string): string[] =>
  text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Label words with the inflected ending dropped, so "Литовська" also covers "литовський". */
const stemsOf = (label: string): string[] =>
  tokenize(label).map((w) => (w.length > 5 ? w.slice(0, -2) : w));

/**
 * @param cuisines each cuisine key with the names it may be typed as
 *   (English and localized labels).
 * @returns the cuisine key, or null when the query is not just a cuisine.
 */
export function cuisineOnlyQuery(
  query: string,
  cuisines: readonly { key: string; labels: readonly string[] }[],
): string | null {
  const words = tokenize(query).filter((w) => !GENERIC_WORDS.has(w));
  if (words.length === 0) return null;

  let best: { key: string; length: number } | null = null;
  for (const { key, labels } of cuisines) {
    for (const label of [key.replace(/_/g, ' '), ...labels]) {
      const stems = stemsOf(label);
      if (stems.length === 0 || stems.length !== words.length) continue;
      if (stems.every((stem, i) => words[i].startsWith(stem))) {
        const length = stems.join(' ').length;
        if (!best || length > best.length) best = { key, length };
      }
    }
  }
  return best?.key ?? null;
}

/**
 * A cuisine name plus a dish word ("lithuanian soup", "литовський борщ").
 * The leftover words after the cuisine (and after generic words) become the
 * dish query. Cuisine-only searches stay with `cuisineOnlyQuery`.
 */
export function cuisineDishQuery(
  query: string,
  cuisines: readonly { key: string; labels: readonly string[] }[],
): { key: string; query: string } | null {
  const words = tokenize(query);
  if (words.length < 2) return null;

  let best: { key: string; used: number; length: number } | null = null;
  for (const { key, labels } of cuisines) {
    for (const label of [key.replace(/_/g, ' '), ...labels]) {
      const stems = stemsOf(label);
      if (stems.length === 0 || stems.length >= words.length) continue;
      if (stems.every((stem, i) => words[i].startsWith(stem))) {
        const length = stems.join(' ').length;
        if (!best || length > best.length) best = { key, used: stems.length, length };
      }
    }
  }
  if (!best) return null;
  const rest = words.slice(best.used).filter((w) => !GENERIC_WORDS.has(w));
  if (rest.length === 0) return null;
  return { key: best.key, query: rest.join(' ') };
}
