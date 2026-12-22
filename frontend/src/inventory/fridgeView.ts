/**
 * The Fridge board (C1, 17 Nov 2026) as data: which tab a product lives in,
 * the "Ends soon" group, the shelf sections in the app's own order, the
 * past-date list for Review, and the words for each day count. No I/O, so the
 * screen and its tests read the same thing.
 */
import { INVENTORY_CATEGORIES } from '@/config/constants';
import { resolveSectionKey } from '@/utils/sectionPlacement';
import type { InventoryItem } from '@/store/useInventoryStore';

export type FridgeTab = 'fridge' | 'freezer' | 'pantry';

export const tabOf = (i: Pick<InventoryItem, 'location'>): FridgeTab => (i.location === 'freezer' ? 'freezer' : i.location === 'fridge' ? 'fridge' : 'pantry');

/** Local whole days from today; negative = past. Null without a date. */
export function dayDiff(date: string | null | undefined, now: Date = new Date()): number | null {
  if (!date) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86_400_000);
}

export const SECTION_LABEL_KEYS: Record<string, string> = {
  [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: 'home.categories.vegetablesFruits',
  [INVENTORY_CATEGORIES.DAIRY_EGGS]: 'home.categories.dairyEggs',
  [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: 'home.categories.meatFishProtein',
  [INVENTORY_CATEGORIES.GRAINS_BAKERY]: 'home.categories.grainsBakery',
  [INVENTORY_CATEGORIES.FATS_OILS]: 'home.categories.fatsOils',
  [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: 'home.categories.readyMealsLeftovers',
  [INVENTORY_CATEGORIES.SWEETS_SNACKS]: 'home.categories.sweetsSnacks',
  [INVENTORY_CATEGORIES.JUST_USED]: 'home.categories.justUsed',
  [INVENTORY_CATEGORIES.GRAINS_PASTA]: 'home.pantryCategories.grainsPasta',
  [INVENTORY_CATEGORIES.LEGUMES_BEANS]: 'home.pantryCategories.legumesBeans',
  [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: 'home.pantryCategories.spicesSeasonings',
  [INVENTORY_CATEGORIES.BAKING]: 'home.pantryCategories.baking',
  [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: 'home.pantryCategories.cannedGoodsJars',
  [INVENTORY_CATEGORIES.DRINKS]: 'home.pantryCategories.drinks',
  [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: 'home.pantryCategories.oilsVinegarSauces',
  frozen_protein: 'home.freezerCategories.frozenProtein',
  frozen_veg: 'home.freezerCategories.frozenVeg',
  frozen_meals: 'home.freezerCategories.frozenMeals',
  desserts: 'home.freezerCategories.desserts',
  ice: 'home.freezerCategories.ice',
  bulk_storage: 'home.longTermCategories.bulkStorage',
  ferments: 'home.longTermCategories.ferments',
  preserves: 'home.longTermCategories.preserves',
  emergency: 'home.longTermCategories.emergency',
};

const ORDER = Object.keys(SECTION_LABEL_KEYS);

export interface FridgeSection {
  key: string;
  /** 'soon' is the gold "Ends soon" group; the rest are shelf keys. */
  kind: 'soon' | 'shelf';
  items: InventoryItem[];
}

export interface FridgeView {
  total: number;
  counts: Record<FridgeTab, number>;
  pastDate: InventoryItem[];
  sections: FridgeSection[];
}

/** Ends soon = today, tomorrow or the day after, not yet past. */
export const SOON_DAYS = 2;

export function buildFridgeView(items: readonly InventoryItem[], tab: FridgeTab, now: Date = new Date(), query = '', nameOf: (n: string) => string = (n) => n): FridgeView {
  const counts: Record<FridgeTab, number> = { fridge: 0, freezer: 0, pantry: 0 };
  const live = items.filter((i) => i.category !== INVENTORY_CATEGORIES.JUST_USED);
  for (const i of live) counts[tabOf(i)] += 1;
  const pastDate = live
    .filter((i) => {
      const d = dayDiff(i.expiration_date, now);
      return d !== null && d < 0;
    })
    .sort((a, b) => (dayDiff(a.expiration_date, now) ?? 0) - (dayDiff(b.expiration_date, now) ?? 0));

  const q = query.trim().toLocaleLowerCase();
  const pool = q
    ? items.filter((i) => nameOf(i.name).toLocaleLowerCase().includes(q) || i.name.toLocaleLowerCase().includes(q))
    : items.filter((i) => tabOf(i) === tab);

  const soon: InventoryItem[] = [];
  const shelves = new Map<string, InventoryItem[]>();
  for (const i of pool) {
    const d = dayDiff(i.expiration_date, now);
    if (!q && i.category !== INVENTORY_CATEGORIES.JUST_USED && d !== null && d >= 0 && d <= SOON_DAYS) {
      soon.push(i);
      continue;
    }
    const key = resolveSectionKey(i.category, i.location as any);
    const list = shelves.get(key) ?? [];
    list.push(i);
    shelves.set(key, list);
  }
  const byDate = (a: InventoryItem, b: InventoryItem) => (dayDiff(a.expiration_date, now) ?? 9999) - (dayDiff(b.expiration_date, now) ?? 9999) || nameOf(a.name).localeCompare(nameOf(b.name));
  soon.sort(byDate);
  const sections: FridgeSection[] = [];
  if (soon.length) sections.push({ key: 'soon', kind: 'soon', items: soon });
  const keys = [...shelves.keys()].sort((a, b) => {
    const ia = ORDER.indexOf(a);
    const ib = ORDER.indexOf(b);
    // Just used sits last on its tab.
    const wa = a === INVENTORY_CATEGORIES.JUST_USED ? 999 : ia < 0 ? 500 : ia;
    const wb = b === INVENTORY_CATEGORIES.JUST_USED ? 999 : ib < 0 ? 500 : ib;
    return wa - wb;
  });
  for (const k of keys) sections.push({ key: k, kind: 'shelf', items: (shelves.get(k) ?? []).sort(byDate) });
  return { total: live.length, counts, pastDate, sections };
}

/** "Tomorrow", "4 days", "3 weeks": the board's right-hand words. */
export function dueWords(diff: number | null, t: (k: string, o?: any) => string): { text: string; tone: 'muted' | 'gold' | 'danger' } {
  if (diff === null) return { text: '', tone: 'muted' };
  if (diff < 0) return { text: t('fridgeV2.due.past'), tone: 'danger' };
  if (diff === 0) return { text: t('fridgeV2.due.today'), tone: 'gold' };
  if (diff === 1) return { text: t('fridgeV2.due.tomorrow'), tone: 'gold' };
  if (diff <= SOON_DAYS) return { text: t('fridgeV2.due.days', { count: diff }), tone: 'gold' };
  if (diff < 14) return { text: t('fridgeV2.due.days', { count: diff }), tone: 'muted' };
  if (diff < 60) return { text: t('fridgeV2.due.weeks', { count: Math.round(diff / 7) }), tone: 'muted' };
  return { text: t('fridgeV2.due.months', { count: Math.round(diff / 30) }), tone: 'muted' };
}

/** "150 g", "1 l · opened": amount as the inventory writes it. */
export function amountLine(i: Pick<InventoryItem, 'quantity' | 'unit' | 'is_open'>, t: (k: string, o?: any) => string): string {
  const q = Number(i.quantity);
  const n = Number.isFinite(q) ? (Math.round(q * 100) / 100).toString() : '';
  // Pieces are counted words: "1 piece", "3 pieces", in every language's plural forms.
  if (!i.unit || i.unit === 'pcs' || i.unit === 'pc' || i.unit === 'pieces' || i.unit === 'piece') {
    const counted = Number.isFinite(q) ? t('fridgeV2.pieces', { count: Math.round(q * 100) / 100 }) : '';
    return i.is_open ? `${counted} · ${t('fridgeV2.opened')}` : counted;
  }
  const key = `inventory.units.${i.unit === 'fl oz' ? 'floz' : i.unit}`;
  const label = t(key);
  const unit = label && label !== key ? label : i.unit || '';
  const amount = [n, unit].filter(Boolean).join(' ');
  return i.is_open ? `${amount} · ${t('fridgeV2.opened')}` : amount;
}
