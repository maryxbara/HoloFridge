/**
 * Product Atlas (spec 9.5, screens 03 and 04), from the same fact index the
 * lessons use. The Atlas holds the products with enough data for at least 3
 * facts; the card number is the product's place in that list (by key, so it
 * never moves). A product card shows only sourced data: storage from FSIS
 * FoodKeeper, per-100 g values from FDC only when the L3 checks accept the
 * link (plain food, not a mislinked other food). Missing data hides a section.
 */

import { l1, l2, L3_NUTRIENTS, type Facts, type L3Product, type Nutrient } from './content/rules.js';
import { tip, type FactIndex } from './content/generate.js';

export type AtlasChip = 'veg' | 'fruit' | 'dairy' | 'fish' | 'meat' | 'grains' | 'legumes' | 'nuts' | 'herbs' | 'other';

const CHIP_OF_GROUP: Readonly<Record<string, AtlasChip>> = {
  vegetables_and_vegetable_products: 'veg',
  fruits_and_fruit_juices: 'fruit',
  dairy_and_egg_products: 'dairy',
  finfish_and_shellfish_products: 'fish',
  poultry_products: 'meat',
  beef_products: 'meat',
  pork_products: 'meat',
  lamb_veal_and_game_products: 'meat',
  sausages_and_luncheon_meats: 'meat',
  cereal_grains_and_pasta: 'grains',
  baked_products: 'grains',
  breakfast_cereals: 'grains',
  legumes_and_legume_products: 'legumes',
  nut_and_seed_products: 'nuts',
  spices_and_herbs: 'herbs',
};

export function chipOf(facts: Facts | undefined): AtlasChip {
  const g = facts?.compare_group?.value_json.group;
  return (typeof g === 'string' && CHIP_OF_GROUP[g]) || 'other';
}

function factCount(f: Facts, l3: L3Product | undefined): number {
  return (l1(f, 'medium').ok ? 1 : 0) + (l2(f).ok ? 1 : 0) + (l3 ? L3_NUTRIENTS.filter((k) => l3.values[k] !== null).length : 0);
}

/** Atlas products, by key: the order gives the card number. */
export function atlasKeys(index: FactIndex): string[] {
  const l3 = new Map(index.l3.map((p) => [p.product_key, p]));
  return [...index.facts]
    .filter(([key, f]) => factCount(f, l3.get(key)) >= 3)
    .map(([key]) => key)
    .sort((a, b) => a.localeCompare(b));
}

export interface ShelfWindow {
  min_days: number;
  max_days: number;
}

export interface ProductView {
  product_key: string;
  number: number;
  chip: AtlasChip;
  storage: {
    place: 'fridge' | 'counter' | 'freezer' | null;
    fridge: ShelfWindow | null;
    freezer: ShelfWindow | null;
    pantry: ShelfWindow | null;
    note_key: string | null;
    source_ref: string;
  } | null;
  per_100g: (Record<Nutrient, number | null> & { source_ref: string }) | null;
}

function window(f: Facts, key: 'shelf_fridge' | 'shelf_freezer' | 'shelf_pantry'): ShelfWindow | null {
  const v = f[key]?.value_json;
  if (!v || v.status !== 'range' || v.qualified) return null;
  const min = Number(v.min_days);
  const max = Number(v.max_days);
  return Number.isFinite(min) && Number.isFinite(max) && min > 0 && max >= min ? { min_days: min, max_days: max } : null;
}

/** The card for one Atlas product; null when it is not in the Atlas. */
export function productView(index: FactIndex, keys: readonly string[], productKey: string): ProductView | null {
  const at = keys.indexOf(productKey);
  const f = index.facts.get(productKey);
  if (at < 0 || !f) return null;

  const place = l1(f, 'medium');
  const windows = { fridge: window(f, 'shelf_fridge'), freezer: window(f, 'shelf_freezer'), pantry: window(f, 'shelf_pantry') };
  const storageRef = f.storage_place?.source_ref ?? f.shelf_fridge?.source_ref ?? f.shelf_pantry?.source_ref ?? f.shelf_freezer?.source_ref ?? null;
  const placeKey = place.ok ? place.answer : null;
  const note = place.ok ? tip(f, place.answer === 'counter' ? 'pantry' : place.answer, place.source_ref) : null;
  const storage = storageRef && (placeKey || windows.fridge || windows.freezer || windows.pantry) ? { place: placeKey, ...windows, note_key: note, source_ref: storageRef } : null;

  const l3 = index.l3.find((p) => p.product_key === productKey);
  const per_100g = l3 && f.fdc_ref ? { ...l3.values, source_ref: f.fdc_ref.source_ref } : null;

  return { product_key: productKey, number: at + 1, chip: chipOf(f), storage, per_100g };
}
