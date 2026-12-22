/**
 * Re-pick the USDA row behind ingredient_catalog items (8 Oct 2026).
 *
 * buildIngredientCatalog.ts folded several USDA groups into one catalog item
 * ("Egg, yolk" and "Egg, whole" both became "egg") and the first group seen
 * set the numbers, so some items carry a yolk, a dehydrated or a back-fat row.
 * Every value here still comes from one real USDA row in public.products,
 * never from a model:
 *
 *   candidates  rows whose identity segment is the item itself
 *               ("Carrots, raw" for Carrot, "Fish, salmon, …" for Salmon,
 *               "Oil, olive, …" for Olive Oil)
 *   excluded    a different form of the food (dried, dehydrated, powder, yolk,
 *               juice, organ meat, back fat), a variant (flavoured, low-fat,
 *               meatless) or a brand, unless the item's own name says so
 *   picked      raw rows first, then fresh, then uncooked ("Oats, dry" before
 *               "Oats, cooked with water"), then the rest; among those the
 *               plainest (fewest descriptor segments), and the median kcal of
 *               the plainest so all four macros come from the same row
 *
 * An item that already has numbers is changed only when the row those numbers
 * came from is itself an excluded kind; anything else is left as it is.
 */

export interface UsdaRow {
  id: string;
  name: string;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
}

/** USDA shelf words that precede the food itself: "Fish, salmon", "Nuts, almonds". */
const SHELVES = new Set(['fish', 'cheese', 'nuts', 'seeds', 'spices', 'oil', 'cereals', 'crustaceans', 'mollusks', 'beverages', 'game meat', 'sugars']);

/** Single words that make a row a different food per 100 g, unless the item's name has the word. */
const EXCLUDE_WORDS = new Set([
  // a different form
  'dried', 'freeze-dried', 'dehydrated', 'powder', 'powdered', 'yolk', 'backfat', 'flour', 'juice', 'concentrate', 'candied', 'syrup',
  'chips', 'condensed', 'evaporated', 'stabilized', 'sprouted', 'glazed', 'oil', 'sauce', 'soup', 'spread', 'mix',
  'dessert', 'pie', 'bar', 'fried', 'breaded', 'battered', 'pickled', 'cured', 'smoked', 'stewed', 'clarified', 'ghee',
  // a variant
  'meatless', 'imitation', 'substitute', 'lowfat', 'nonfat', 'light', 'sugarless', 'sweetened', 'flavor', 'flavored',
  'chocolate', 'strawberry', 'vanilla', 'banana', 'honey', 'cinnamon', 'raisin', 'babyfood', 'baby', 'infant', 'toddler',
  'buffalo', 'sheep', 'goat', 'human',
  // organ and by-product
  'liver', 'brain', 'brains', 'heart', 'kidney', 'kidneys', 'tongue', 'giblets', 'gizzard', 'neck', 'lungs',
  'spleen', 'pancreas', 'thymus', 'feet', 'tail', 'tripe', 'chitterlings', 'by-products', 'variety',
]);
/** A row prepared this way is a later state than the plain food; used only to rank, never to exclude. */
const COOKED = /\b(cooked|boiled|prepared|heated|microwaved|baked|steamed|braised|grilled|broiled|roasted)\b/;
const EXCLUDE_PHRASES = ['separable fat', 'fat only', 'fat back', 'skin only', 'low fat', 'reduced fat', 'fat free', 'fat-free', 'reduced sugar', 'no sugar', 'alaska native', 'navajo', 'hopi'];
/** An all-caps segment word is a brand ("CHOBANI", "OPEN PIT"); USDA generic rows have none. */
const BRAND = /(?:^|[\s,])[A-Z][A-Z'&.]{2,}(?:[\s,]|$)/;

function words(s: string): string[] {
  return s.toLowerCase().split(/[^a-z-]+/).filter(Boolean);
}

function forms(name: string): Set<string> {
  const n = name.toLowerCase().replace(/\s+/g, ' ').trim();
  const out = new Set([n, `${n}s`, `${n}es`]);
  if (n.endsWith('ies')) out.add(`${n.slice(0, -3)}y`);
  if (n.endsWith('y')) out.add(`${n.slice(0, -1)}ies`);
  if (n.endsWith('es')) out.add(n.slice(0, -2));
  if (n.endsWith('s')) out.add(n.slice(0, -1));
  return out;
}

function segments(productName: string): string[] {
  return productName
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split(',')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

export function isCandidate(itemName: string, productName: string): boolean {
  const f = forms(itemName);
  const s = segments(productName);
  if (s.length === 0) return false;
  if (f.has(s[0])) return true;
  if (s.length > 1 && SHELVES.has(s[0]) && f.has(s[1])) return true;
  // "Oil, olive" is Olive Oil; "Milk, chocolate" is not Milk Chocolate, so only the reversed order counts.
  if (s.length > 1 && f.has(`${s[1]} ${s[0]}`)) return true;
  return false;
}

export function isExcluded(itemName: string, productName: string): boolean {
  const ownLower = itemName.toLowerCase();
  const own = new Set(words(itemName));
  if (BRAND.test(productName.replace(/\([^)]*\)/g, ' '))) return true;
  const lower = productName.toLowerCase();
  if (EXCLUDE_PHRASES.some((p) => lower.includes(p) && !ownLower.includes(p))) return true;
  for (const w of words(productName)) if (EXCLUDE_WORDS.has(w) && !own.has(w)) return true;
  const segs = segments(productName);
  if (segs.includes('skin') && !own.has('skin')) return true;
  // "Egg, white" / "Egg, duck" are a part or another bird; for rice "white" is the variety and stays.
  if ((own.has('egg') || own.has('eggs')) && !own.has('white') && segs.includes('white')) return true;
  if ((own.has('egg') || own.has('eggs')) && ['duck', 'goose', 'quail', 'turkey'].some((b) => segs.includes(b) && !own.has(b))) return true;
  return false;
}

function complete(r: UsdaRow): boolean {
  return r.kcal_per_100g != null && r.protein_per_100g != null && r.fat_per_100g != null && r.carbs_per_100g != null;
}

export type Pick = { row: UsdaRow; pool: number; tier: 'raw' | 'fresh' | 'uncooked' | 'any' } | null;

export function pickRow(itemName: string, rows: readonly UsdaRow[]): Pick {
  const ok = rows.filter((r) => complete(r) && isCandidate(itemName, r.name) && !isExcluded(itemName, r.name));
  if (ok.length === 0) return null;
  const raw = ok.filter((r) => segments(r.name).some((s) => /\braw\b/.test(s)));
  const fresh = ok.filter((r) => segments(r.name).some((s) => /\bfresh\b/.test(s)));
  const ownCooked = COOKED.test(itemName.toLowerCase());
  const uncooked = ownCooked ? [] : ok.filter((r) => !COOKED.test(r.name.toLowerCase()));
  const [pool, tier] = raw.length
    ? [raw, 'raw' as const]
    : fresh.length
      ? [fresh, 'fresh' as const]
      : uncooked.length
        ? [uncooked, 'uncooked' as const]
        : [ok, 'any' as const];
  const fewest = Math.min(...pool.map((r) => segments(r.name).length));
  const plainest = pool
    .filter((r) => segments(r.name).length === fewest)
    .sort((a, b) => Number(a.kcal_per_100g) - Number(b.kcal_per_100g) || a.name.localeCompare(b.name));
  return { row: plainest[Math.floor((plainest.length - 1) / 2)], pool: plainest.length, tier };
}

const same = (a: number | null, b: number | null) => a != null && b != null && Math.abs(a - b) < 0.011;

/**
 * The candidate rows whose four values equal the item's current ones: where
 * the numbers came from. Empty when they came from elsewhere.
 */
export function currentSources(itemName: string, current: Omit<UsdaRow, 'id' | 'name'>, rows: readonly UsdaRow[]): UsdaRow[] {
  return rows.filter(
    (r) =>
      isCandidate(itemName, r.name) &&
      same(r.kcal_per_100g, current.kcal_per_100g) &&
      same(r.protein_per_100g, current.protein_per_100g) &&
      same(r.fat_per_100g, current.fat_per_100g) &&
      same(r.carbs_per_100g, current.carbs_per_100g),
  );
}

export type Decision =
  | { action: 'fill' | 'replace'; pick: NonNullable<Pick>; source: string | null }
  | { action: 'keep'; reason: 'source_ok' | 'source_unknown' | 'no_candidate' | 'same_value' };

/**
 * Fill an empty item from the pick; replace an existing value only when the row
 * it came from is an excluded kind (yolk, dehydrated, back fat, …) and the pick
 * differs by more than 10 %.
 */
export function decide(itemName: string, current: Omit<UsdaRow, 'id' | 'name'>, rows: readonly UsdaRow[]): Decision {
  const pick = pickRow(itemName, rows);
  if (!pick) return { action: 'keep', reason: 'no_candidate' };
  if (current.kcal_per_100g == null) return { action: 'fill', pick, source: null };
  const sources = currentSources(itemName, current, rows);
  if (sources.length === 0) return { action: 'keep', reason: 'source_unknown' };
  if (sources.some((s) => !isExcluded(itemName, s.name))) return { action: 'keep', reason: 'source_ok' };
  const oldKcal = current.kcal_per_100g;
  const newKcal = Number(pick.row.kcal_per_100g);
  if (oldKcal > 0 && Math.abs(newKcal - oldKcal) / oldKcal <= 0.1) return { action: 'keep', reason: 'same_value' };
  return { action: 'replace', pick, source: sources[0].name };
}
