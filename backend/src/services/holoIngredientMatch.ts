/**
 * Ingredient name matching primitives.
 *
 * Shared by the premium recipe matcher (which filters DB candidates) and the
 * requested-ingredient guard (which checks the card we are about to send).
 * Both must agree on what "this recipe contains tofu" means, otherwise the
 * matcher can accept a candidate the guard then rejects.
 */

/**
 * Lowercase and drop punctuation, keeping latin, Cyrillic and Ukrainian letters
 * so names stay comparable across the locales we support.
 */
export function normalizeIngredient(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-zA-Zа-яА-ЯіІїЇєЄґҐ0-9\s]/g, "")
    .replace(/\s+/g, " ");
}

/**
 * Whether two ingredient names refer to the same thing. Substring and
 * word-prefix matching absorb amounts, inflections and qualifiers
 * ("Chicken breast" ↔ "chicken", "куркою" ↔ "курка").
 */
export function ingredientMatches(recipeIng: string, inventoryItem: string): boolean {
  const rn = normalizeIngredient(recipeIng);
  const inv = normalizeIngredient(inventoryItem);
  if (!rn || !inv) return false;
  if (rn === inv) return true;
  if (rn.includes(inv) || inv.includes(rn)) return true;

  const rWords = rn.split(" ").filter((w) => w.length > 2);
  const iWords = inv.split(" ").filter((w) => w.length > 2);
  for (const rw of rWords) {
    for (const iw of iWords) {
      if (rw === iw || rw.startsWith(iw) || iw.startsWith(rw)) return true;
    }
  }
  return false;
}

/**
 * Whether `text` explicitly advertises the ABSENCE of `keyword`, as recipe
 * titles and tags often do: "Fattoush-Style Bowl (No Bread, No Sugar, GF)".
 * Plain substring matching reads that title as containing bread, so a request
 * for bread would be answered with the one recipe that deliberately omits it.
 */
export function negatesIngredient(text: string, keyword: string): boolean {
  const escaped = keyword.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!escaped) return false;
  const patterns = [
    `\\bno\\s+${escaped}\\b`,
    `\\bno-${escaped}\\b`,
    `\\bwithout\\s+${escaped}\\b`,
    `\\b${escaped}[-\\s]free\\b`,
    `\\bfree\\s+of\\s+${escaped}\\b`,
  ];
  return patterns.some((p) => new RegExp(p, "i").test(text));
}
