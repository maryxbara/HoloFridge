/**
 * The one sentence Holo says on a recipe's "To Get" list (8 Oct): what the
 * fridge can stand in for, what goes on the shopping list, or what is done.
 * Names arrive translated; null when nothing is missing or handled.
 */

type T = (key: string, opts?: Record<string, unknown>) => string;

export interface SwapBubbleInput {
  swaps: { from: string; to: string }[];
  /** Missing, nothing in the fridge stands in. */
  toList: string[];
  /**
   * Missing identity ingredients (the server's `mains`, A9): the dish itself,
   * so Holo never offers a stand-in and says it needs them instead (13 Oct).
   */
  mains?: string[];
  appliedCount: number;
  listedCount: number;
}

export function joinNames(t: T, names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')}${t('swap.bubble.and')}${names[names.length - 1]}`;
}

export function swapBubbleText(t: T, { swaps, toList, mains = [], appliedCount, listedCount }: SwapBubbleInput): string | null {
  const swapPhrase = joinNames(t, swaps.map((s) => t('swap.bubble.pair', { from: s.from, to: s.to })));
  const listNames = [...mains, ...toList];
  const items = joinNames(t, listNames);
  if (swaps.length && listNames.length) return t('swap.bubble.both', { swaps: swapPhrase, items });
  if (swaps.length) return t('swap.bubble.swaps_only', { swaps: swapPhrase });
  // "Nothing stands in" would be wrong for a main: the fridge may well hold a
  // similar product, Holo just does not swap the dish itself.
  if (mains.length) return t('swap.bubble.needs', { items, count: listNames.length });
  if (toList.length) return t('swap.bubble.list_only', { items });
  if (appliedCount && listedCount) return t('swap.bubble.done_both', { count: listedCount });
  if (appliedCount) return t('swap.bubble.done_swaps');
  if (listedCount) return t('swap.bubble.done_list', { count: listedCount });
  return null;
}
