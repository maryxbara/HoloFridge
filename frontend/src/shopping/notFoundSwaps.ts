/**
 * In-store "Not found" replacements (shopping redesign 06b) and the recipe's
 * "or something similar" offers.
 *
 * Deterministic and local: the editorial `substitution_rules` (already served
 * by `GET /api/recipes/swaps/rules`, Standard+) paired with the missing line's
 * name, plus whatever the fridge already holds. No model call, no numbers
 * invented; prices are added by the screen from the same resolver it uses for
 * the list. Nothing is written until the user taps Use.
 *
 * Matching is strict on purpose: the loose word matcher the recipe chip uses
 * ("oil" in "olive oil" and "coconut oil") offered Butter for Olive oil and
 * Chives for Onion. A rule applies when the names are the same product after
 * normalisation (case, plurals, pack sizes, "(optional)"), or when the line is
 * a qualified form of a single-word rule ("baby spinach" → "spinach").
 */

import type { SwapRule } from '@/recipes/swapApi';

export const MAX_NOT_FOUND_OPTIONS = 3;

export interface FridgeLine {
  name: string;
  quantity: number;
  unit: string;
}

export interface NotFoundOption {
  key: string;
  /** Product to buy instead, or the fridge item to use. */
  name: string;
  /** Replacement quantity = line quantity × ratio (1 when it is the same thing). */
  ratio: number;
  /** `store`: buy this instead. `fridge`: already at home, nothing to buy. */
  source: 'store' | 'fridge';
  fridge: FridgeLine | null;
}

function singular(word: string): string {
  if (word.length <= 3 || word.endsWith('ss')) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.endsWith('oes')) return word.slice(0, -2);
  if (/(ses|xes|zes|ches|shes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s')) return word.slice(0, -1);
  return word;
}

/**
 * "Cottage cheese 2% - 600 g" → "cottage cheese"; "Tomatoes" → "tomato";
 * "Mango (optional)" → "mango". Empty when nothing is left.
 */
export function productKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .split(/\s[-–—]\s/)[0]
    .replace(/\d+([.,]\d+)?\s*(%|g|kg|ml|l|oz|lb|pcs?|pieces?)?\b/g, ' ')
    .replace(/[^\w\s\u00C0-\u024F\u0400-\u04FF]|_/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(singular)
    .join(' ');
}

export function sameProduct(a: string, b: string): boolean {
  const x = productKey(a);
  const y = productKey(b);
  return !!x && x === y;
}

/** The rule's product is this line, or the line is a qualified form of a one-word rule. */
export function ruleApplies(lineName: string, ruleFrom: string): boolean {
  const line = productKey(lineName);
  const from = productKey(ruleFrom);
  if (!line || !from) return false;
  if (line === from) return true;
  const words = line.split(' ');
  return words.length > 1 && !from.includes(' ') && words[words.length - 1] === from;
}

/** The fridge has this product: the same, or a qualified form of it ("greek yogurt" holds "yogurt"). */
export function fridgeHolds(fridgeName: string, product: string): boolean {
  const have = productKey(fridgeName);
  const want = productKey(product);
  if (!have || !want) return false;
  return have === want || have.endsWith(` ${want}`);
}

/**
 * Options for a line the shopper could not find: table swaps first (buy this
 * instead), then one thing already in the fridge — the line itself or a swap
 * for it — so the shopper can leave the shelf empty. At most three.
 */
export function notFoundOptions(itemName: string, rules: readonly SwapRule[], fridge: readonly FridgeLine[], max = MAX_NOT_FOUND_OPTIONS): NotFoundOption[] {
  if (!productKey(itemName)) return [];
  const inFridge = (name: string) => fridge.find((f) => f.quantity > 0 && fridgeHolds(f.name, name)) ?? null;

  const store: NotFoundOption[] = [];
  const home: NotFoundOption[] = [];
  const seen = new Set<string>();

  const self = inFridge(itemName);
  if (self) {
    seen.add(productKey(self.name));
    home.push({ key: `fridge:${productKey(self.name)}`, name: self.name, ratio: 1, source: 'fridge', fridge: self });
  }

  // Exact rules first, then the "qualified form" ones, so "baby spinach" sees spinach's own rules last.
  const applicable = rules.filter((r) => ruleApplies(itemName, r.from_name)).sort((a, b) => Number(sameProduct(itemName, b.from_name)) - Number(sameProduct(itemName, a.from_name)));
  for (const r of applicable) {
    const key = productKey(r.to_name);
    if (!key || seen.has(key) || sameProduct(r.to_name, itemName)) continue;
    seen.add(key);
    const f = inFridge(r.to_name);
    if (f) home.push({ key: `fridge:${key}`, name: f.name, ratio: r.ratio || 1, source: 'fridge', fridge: f });
    else store.push({ key: `store:${key}`, name: r.to_name, ratio: r.ratio || 1, source: 'store', fridge: null });
  }

  // Keep one fridge option visible even when the table offers more than enough.
  const fridgePick = home.slice(0, 1);
  return [...store.slice(0, Math.max(0, max - fridgePick.length)), ...fridgePick].slice(0, max);
}

const COUNT_UNITS = new Set(['', 'pcs', 'pc', 'piece', 'pieces', 'шт', 'vnt']);

/** Replacement quantity: the line × the rule ratio; whole pieces for count units (no "4.5 tomatoes"). */
export function replacementQuantity(quantity: number, unit: string, ratio: number): number {
  const raw = Math.round(quantity * (ratio || 1) * 100) / 100;
  if (COUNT_UNITS.has((unit ?? '').trim().toLowerCase())) return Math.max(1, Math.round(raw));
  return raw;
}

/**
 * Store alternatives only (the recipe's "or something similar" rows). A product
 * the fridge already holds is never offered: there is nothing to buy, and the
 * recipe's own swap bubble is where a fridge stand-in is used (13 Oct).
 */
export function similarProducts(itemName: string, rules: readonly SwapRule[], max = 2, fridge: readonly FridgeLine[] = []): NotFoundOption[] {
  // One slot more: `notFoundOptions` keeps a fridge pick in the last one.
  return notFoundOptions(itemName, rules, fridge, max + 1)
    .filter((o) => o.source === 'store')
    .slice(0, max);
}
