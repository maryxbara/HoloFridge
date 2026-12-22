/**
 * The shopping chat's proposal as a list of changes (mockups
 * `ctx-05-list-premium-diff`, `ctx-06-list-applied`, 9 Oct): "Sardines →
 * Sardines in olive oil · MSC certified · +€1.20", each with a toggle, a total
 * for the ones left on, and the inverse set that puts the list back on Undo.
 *
 * The list itself changes only in `onApplyProposal`, from the items the user
 * left on. Prices are the app's own estimates, never the model's.
 */
import type { ShoppingChatListItem, ShoppingProposal, ShoppingProposalItem } from '@/features/holoShoppingChat/types';

export type ListChangeKind = 'replace' | 'add' | 'remove' | 'update';

export interface ListChange {
  id: string;
  kind: ListChangeKind;
  /** The row as it is now (replace, remove, update). */
  before?: ShoppingChatListItem;
  /** The row as proposed (replace, add, update). */
  after?: ShoppingProposalItem;
  reason: string;
  /** Estimated price difference in minor units, null when no estimate exists. */
  deltaMinor: number | null;
}

export type PriceMinor = (name: string, quantity: number, unit: string) => number | null;

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * Turn a proposal into changes against the list it was built for. `keep`
 * items and additions that match an existing row with the same amount are not
 * changes and are dropped.
 */
export function proposalChanges(
  proposal: ShoppingProposal,
  current: readonly ShoppingChatListItem[],
  sameProduct: (a: string, b: string) => boolean,
  priceMinor: PriceMinor
): ListChange[] {
  const taken = new Set<ShoppingChatListItem>();
  const find = (name: string) => current.find((row) => !taken.has(row) && sameProduct(row.name, name));
  const price = (name: string, quantity: number | null | undefined, unit: string | null | undefined) =>
    priceMinor(name, typeof quantity === 'number' && quantity > 0 ? quantity : 1, unit ?? '');
  const delta = (before?: ShoppingChatListItem, after?: ShoppingProposalItem): number | null => {
    const was = before ? price(before.name, before.quantity, before.unit) : 0;
    const now = after ? price(after.name, after.quantity, after.unit) : 0;
    if (was == null || now == null) return null;
    return now - was;
  };

  const changes: ListChange[] = [];
  proposal.items.forEach((item, index) => {
    const name = text(item.name);
    if (!name || item.action === 'keep') return;
    const id = `${index}-${name}`;
    const reason = text(item.reason);

    if (item.action === 'remove') {
      const before = find(name);
      if (!before) return;
      taken.add(before);
      changes.push({ id, kind: 'remove', before, reason, deltaMinor: delta(before, undefined) });
      return;
    }

    const replaces = text(item.replaces);
    const before = (replaces ? find(replaces) : undefined) ?? find(name);
    if (before) taken.add(before);
    if (!before) {
      changes.push({ id, kind: 'add', after: item, reason, deltaMinor: delta(undefined, item) });
      return;
    }
    // The same product under a new name ("Sardines" → "Sardines in olive oil")
    // is a replacement; only a literal same name is an amount update.
    const sameRow = before.name.trim().toLowerCase() === name.toLowerCase();
    if (sameRow && before.quantity === item.quantity && (before.unit || '') === (item.unit || '')) return;
    changes.push({ id, kind: sameRow ? 'update' : 'replace', before, after: item, reason, deltaMinor: delta(before, item) });
  });
  return changes;
}

export interface ChangesTotal {
  count: number;
  /** Sum of the known deltas; null when none of the enabled changes has one. */
  deltaMinor: number | null;
}

export function changesTotal(changes: readonly ListChange[], enabled: ReadonlySet<string>): ChangesTotal {
  let count = 0;
  let sum = 0;
  let known = false;
  for (const change of changes) {
    if (!enabled.has(change.id)) continue;
    count += 1;
    if (change.deltaMinor != null) {
      sum += change.deltaMinor;
      known = true;
    }
  }
  return { count, deltaMinor: known ? sum : null };
}

/** The proposal items `onApplyProposal` receives for the changes left on. */
export function itemsToApply(changes: readonly ListChange[], enabled: ReadonlySet<string>): ShoppingProposalItem[] {
  const out: ShoppingProposalItem[] = [];
  for (const change of changes) {
    if (!enabled.has(change.id)) continue;
    if (change.kind === 'remove' && change.before) {
      out.push({ name: change.before.name, quantity: change.before.quantity, unit: change.before.unit, category: change.before.category ?? '', action: 'remove' });
    } else if (change.after) {
      out.push({ ...change.after, action: change.kind === 'add' ? 'add' : 'replace', replaces: change.before?.name ?? change.after.replaces });
    }
  }
  return out;
}

/**
 * The changes that put the rows back the way they were, as a proposal the same
 * apply path understands: a replacement is replaced back, an addition removed,
 * a removal added again.
 */
export function inverseItems(applied: readonly ListChange[]): ShoppingProposalItem[] {
  const out: ShoppingProposalItem[] = [];
  for (const change of applied) {
    const before = change.before;
    const after = change.after;
    if (change.kind === 'add' && after) {
      out.push({ name: after.name, quantity: after.quantity, unit: after.unit, category: after.category, action: 'remove' });
    } else if (change.kind === 'remove' && before) {
      out.push({ name: before.name, quantity: before.quantity, unit: before.unit, category: before.category ?? '', action: 'add' });
    } else if (before && after) {
      out.push({ name: before.name, quantity: before.quantity, unit: before.unit, category: before.category ?? after.category, action: 'replace', replaces: after.name });
    }
  }
  return out;
}

/** "+€1.20" / "−€0.40"; the sign is always shown, zero reads as "€0.00". */
export function signedMoney(minor: number, format: (minor: number) => string): string {
  if (minor < 0) return `−${format(-minor)}`;
  return `+${format(minor)}`;
}
