/**
 * Product Atlas text helpers (screens 03, 04): storage windows read the way
 * the L2 buckets do ("3–4 days", "1–2 weeks", "3 months").
 */

import type { AtlasChip, AtlasEntry, ShelfWindow } from './api';

type T = (key: string, opts?: Record<string, unknown>) => string;

export function windowText(t: T, w: ShelfWindow): string {
  const { min_days: a, max_days: b } = w;
  const unit = b >= 30 && a % 30 === 0 && b % 30 === 0 ? 'months' : b >= 14 && a % 7 === 0 && b % 7 === 0 ? 'weeks' : 'days';
  const div = unit === 'months' ? 30 : unit === 'weeks' ? 7 : 1;
  const [x, y] = [a / div, b / div];
  return x === y ? t(`academy.card.${unit}`, { count: y }) : t(`academy.card.${unit}_range`, { min: x, count: y });
}

/** Chips in the mockup order, then only the ones that have products. */
const CHIP_ORDER: readonly AtlasChip[] = ['veg', 'fruit', 'dairy', 'fish', 'meat', 'grains', 'legumes', 'nuts', 'herbs', 'other'];

export function chipsFor(products: readonly AtlasEntry[]): AtlasChip[] {
  const present = new Set(products.map((p) => p.chip));
  return CHIP_ORDER.filter((c) => present.has(c));
}

/** Learned cards first, in card order, then the locked ones. */
export function atlasOrder(products: readonly AtlasEntry[], chip: AtlasChip | 'all'): AtlasEntry[] {
  return products.filter((p) => chip === 'all' || p.chip === chip).sort((a, b) => Number(b.learned) - Number(a.learned) || a.number - b.number);
}
