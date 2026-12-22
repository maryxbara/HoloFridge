/**
 * Holo storage guide for the deterministic chat: where a product keeps best and
 * one plain tip, keyed by canonical product key so a name typed in any app
 * language resolves to the same entry. The tip and the place line are i18n
 * (`holoFreeChat.v2.storage.*`); how long it lasts comes only from
 * PRODUCT_SHELF_LIFE through `shelfLifeDays`, so no number is written twice.
 *
 * A product the table does not list still gets an answer from its detected
 * storage spot, worded without a product-specific claim.
 */
import { detectProduct, shelfLifeDays } from '@/utils/productDetection';

export type StoragePlace = 'fridge' | 'freezer' | 'pantry' | 'counter';

/** A place PRODUCT_SHELF_LIFE has figures for. */
export type ShelfLifePlace = 'fridge' | 'freezer' | 'pantry';

export type StorageCondition =
  | 'dark_airy'
  | 'dry_dark'
  | 'airtight'
  | 'crisper'
  | 'bottom_shelf'
  | 'middle_shelf'
  | 'paper'
  | 'paper_bag'
  | 'bread_bin'
  | 'room_temp'
  | 'closed'
  | 'cool_dry'
  | 'sealed';

export interface StorageGuideEntry {
  place: StoragePlace;
  condition: StorageCondition;
  /** Leaf under `holoFreeChat.v2.storage.tips.`; products that keep alike share one. */
  tip: string;
  /**
   * Where the tip says it keeps, so "lasts up to" quotes that place's figure:
   * room temperature reads the pantry figure, and avocado the fridge figure
   * its tip moves it to once ripe.
   */
  lastsAt: ShelfLifePlace;
}

export const STORAGE_GUIDE: Readonly<Record<string, StorageGuideEntry>> = {
  garlic: { place: 'pantry', condition: 'dark_airy', tip: 'garlic', lastsAt: 'pantry' },
  onions: { place: 'pantry', condition: 'dark_airy', tip: 'onions', lastsAt: 'pantry' },
  potatoes: { place: 'pantry', condition: 'dark_airy', tip: 'potatoes', lastsAt: 'pantry' },
  tomatoes: { place: 'counter', condition: 'room_temp', tip: 'tomatoes', lastsAt: 'pantry' },
  bananas: { place: 'counter', condition: 'room_temp', tip: 'bananas', lastsAt: 'pantry' },
  avocado: { place: 'counter', condition: 'room_temp', tip: 'avocado', lastsAt: 'fridge' },
  apples: { place: 'fridge', condition: 'crisper', tip: 'apples', lastsAt: 'fridge' },
  bread: { place: 'pantry', condition: 'bread_bin', tip: 'bread', lastsAt: 'pantry' },
  milk: { place: 'fridge', condition: 'middle_shelf', tip: 'milk', lastsAt: 'fridge' },
  eggs: { place: 'fridge', condition: 'middle_shelf', tip: 'eggs', lastsAt: 'fridge' },
  cheese: { place: 'fridge', condition: 'paper', tip: 'cheese', lastsAt: 'fridge' },
  butter: { place: 'fridge', condition: 'closed', tip: 'butter', lastsAt: 'fridge' },
  chicken: { place: 'fridge', condition: 'bottom_shelf', tip: 'raw_meat', lastsAt: 'fridge' },
  beef: { place: 'fridge', condition: 'bottom_shelf', tip: 'raw_meat', lastsAt: 'fridge' },
  pork: { place: 'fridge', condition: 'bottom_shelf', tip: 'raw_meat', lastsAt: 'fridge' },
  fish: { place: 'fridge', condition: 'bottom_shelf', tip: 'fish', lastsAt: 'fridge' },
  salmon: { place: 'fridge', condition: 'bottom_shelf', tip: 'fish', lastsAt: 'fridge' },
  lettuce: { place: 'fridge', condition: 'crisper', tip: 'leafy', lastsAt: 'fridge' },
  spinach: { place: 'fridge', condition: 'crisper', tip: 'leafy', lastsAt: 'fridge' },
  carrots: { place: 'fridge', condition: 'crisper', tip: 'carrots', lastsAt: 'fridge' },
  cucumber: { place: 'fridge', condition: 'crisper', tip: 'cucumber', lastsAt: 'fridge' },
  broccoli: { place: 'fridge', condition: 'crisper', tip: 'broccoli', lastsAt: 'fridge' },
  cabbage: { place: 'fridge', condition: 'crisper', tip: 'cabbage', lastsAt: 'fridge' },
  mushrooms: { place: 'fridge', condition: 'paper_bag', tip: 'mushrooms', lastsAt: 'fridge' },
  strawberries: { place: 'fridge', condition: 'closed', tip: 'berries', lastsAt: 'fridge' },
  lemon: { place: 'fridge', condition: 'crisper', tip: 'citrus', lastsAt: 'fridge' },
  ginger: { place: 'fridge', condition: 'crisper', tip: 'ginger', lastsAt: 'fridge' },
  rice: { place: 'pantry', condition: 'airtight', tip: 'dry_goods', lastsAt: 'pantry' },
  pasta: { place: 'pantry', condition: 'airtight', tip: 'dry_goods', lastsAt: 'pantry' },
  flour: { place: 'pantry', condition: 'airtight', tip: 'flour', lastsAt: 'pantry' },
  coffee: { place: 'pantry', condition: 'airtight', tip: 'coffee', lastsAt: 'pantry' },
  honey: { place: 'pantry', condition: 'closed', tip: 'honey', lastsAt: 'pantry' },
  oliveoil: { place: 'pantry', condition: 'dry_dark', tip: 'oil', lastsAt: 'pantry' },
};

const GENERIC_CONDITION: Record<ShelfLifePlace, StorageCondition> = {
  fridge: 'closed',
  freezer: 'sealed',
  pantry: 'cool_dry',
};

export interface StorageTip {
  productKey: string;
  place: StoragePlace;
  condition: StorageCondition;
  /** Full i18n key of the tip; the generic per-place wording when the guide has no entry. */
  tipKey: string;
  /** The place the tip recommends, whose figure `days` is. */
  lastsAt: ShelfLifePlace;
  /** From PRODUCT_SHELF_LIFE at `lastsAt` only; null when the table has no figure there. */
  days: number | null;
  /** The guide had this product; false means the answer came from its storage spot only. */
  fromGuide: boolean;
}

const TIP_PREFIX = 'holoFreeChat.v2.storage.tips.';

/** The storage answer for a canonical product key. */
export function storageTipForKey(productKey: string): StorageTip {
  const entry = STORAGE_GUIDE[productKey];
  if (entry) {
    return {
      productKey,
      place: entry.place,
      condition: entry.condition,
      tipKey: `${TIP_PREFIX}${entry.tip}`,
      lastsAt: entry.lastsAt,
      days: shelfLifeDays(productKey, entry.lastsAt),
      fromGuide: true,
    };
  }
  const detected = detectProduct(productKey).location;
  const place: ShelfLifePlace =
    detected === 'freezer' ? 'freezer' : detected === 'pantry' || detected === 'longTerm' ? 'pantry' : 'fridge';
  return {
    productKey,
    place,
    condition: GENERIC_CONDITION[place],
    tipKey: `${TIP_PREFIX}generic_${place}`,
    lastsAt: place,
    days: shelfLifeDays(productKey, place),
    fromGuide: false,
  };
}

export type DurationUnit = 'days' | 'weeks' | 'months' | 'years';

/** "up to N …" in the largest whole unit that does not overstate the figure. */
export function shelfLifeDuration(days: number): { unit: DurationUnit; count: number } {
  if (days >= 365) return { unit: 'years', count: Math.floor(days / 365) };
  if (days >= 60) return { unit: 'months', count: Math.floor(days / 30) };
  if (days >= 14) return { unit: 'weeks', count: Math.floor(days / 7) };
  return { unit: 'days', count: Math.max(1, Math.round(days)) };
}
