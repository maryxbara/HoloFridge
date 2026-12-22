/**
 * What the Home header Holo says when tapped (Holo feels real, Phase 2 A,
 * mockup holo-reactions.png 1): one line per tap, the next tap the next one.
 *
 * 1. A shopping-list line that is already at home (the Shopping list's own
 *    "At home" check, against the same fridge rows), at most two.
 * 2. The own item ending soonest.
 * 3. Holo's fallback lines (Phase 1), the time of day last.
 *
 * Five at most. Rule-based, no AI; names stay raw here.
 */

import type { InventoryItem } from '@/store/useInventoryStore';
import type { ShoppingList } from '@/store/useShoppingListStore';
import { checkInventoryDuplicate } from '@/shopping/atHome';
import { daysLeft, rescueItems } from '@/rescue/mission';
import { FALLBACK_ICON, type FallbackLine, type FallbackTarget } from './fallback';

export const TAP_LINES_MAX = 5;
const AT_HOME_MAX = 2;

export interface TapLine {
  /** Stable across renders, so the next tap can find where it left off. */
  id: string;
  key: string;
  params?: FallbackLine['params'] & { days?: number };
  target: FallbackTarget;
  /** The link under the sentence ("Open list ›"); null draws the round arrow when there is a target. */
  linkKey: string | null;
  icon: (typeof FALLBACK_ICON)[keyof typeof FALLBACK_ICON];
}

export interface TapInput {
  lists: readonly ShoppingList[];
  userId: string | null;
  items: readonly InventoryItem[];
  now: Date;
  fallbacks: readonly FallbackLine[];
}

export function tapLines({ lists, userId, items, now, fallbacks }: TapInput): TapLine[] {
  const out: TapLine[] = [];
  const named = new Set<string>();
  for (const list of lists) {
    if (userId && list.user_id !== userId) continue;
    for (const row of list.items ?? []) {
      if (out.length >= AT_HOME_MAX) break;
      const name = row.name?.trim();
      if (row.is_checked || !name || named.has(name.toLowerCase())) continue;
      if (!checkInventoryDuplicate(name, items as InventoryItem[]).hasDuplicate) continue;
      named.add(name.toLowerCase());
      out.push({ id: `at_home:${row.id}`, key: 'guide.tap.at_home', params: { item: name }, target: { kind: 'shopping' }, linkKey: 'guide.tap.open_list', icon: 'cart-outline' });
    }
  }
  // Shared family rows are not the user's to rescue; rescueItems leaves them out.
  const soonest = rescueItems(items, now)[0];
  if (soonest) {
    out.push({ id: `ends:${soonest.id}`, key: 'guide.tap.ends', params: { item: soonest.name, days: daysLeft(soonest.expiration_date, now) ?? 0 }, target: { kind: 'rescue' }, linkKey: 'guide.tap.rescue', icon: 'leaf-outline' });
  }
  for (const line of fallbacks) out.push({ id: line.id, key: line.key, params: line.params, target: line.target, linkKey: null, icon: FALLBACK_ICON[line.id] });
  return out.slice(0, TAP_LINES_MAX);
}

/** The line after the one shown last; the first when that one is gone or none was shown. */
export function nextTapLine(lines: readonly TapLine[], lastId: string | null): TapLine | null {
  if (lines.length === 0) return null;
  const at = lastId ? lines.findIndex((l) => l.id === lastId) : -1;
  return lines[(at + 1) % lines.length];
}
