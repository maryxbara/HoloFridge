/**
 * Tests for the per-product "remove expiry date" control on the product
 * preview / "Check products" screens.
 *
 * Covers the pure helpers behind the feature and models the on-save decision:
 *   - remove date -> product saves without expiry and skips the auto-estimate
 *   - other products' dates are untouched
 *   - the global expiry setting is never involved (no globals here at all)
 *   - re-adding a date via the editor clears the "removed" mark
 *   - the product-remove "×" still removes the whole row
 */

import {
  clearExpiryForItem,
  removeItemById,
  markExpiryRemoved,
  unmarkExpiryRemoved,
  shouldSkipExpiryEstimate,
  type ExpiryItem,
} from '../previewExpiry';

const makeItems = (): ExpiryItem[] => [
  { id: 'a', expirationDate: '2026-07-30' },
  { id: 'b', expirationDate: '2026-08-15' },
  { id: 'c', expirationDate: null },
];

describe('clearExpiryForItem', () => {
  it('clears the expiry for only the targeted product', () => {
    const result = clearExpiryForItem(makeItems(), 'a');
    expect(result.find((i) => i.id === 'a')?.expirationDate).toBeNull();
  });

  it('leaves every other product untouched', () => {
    const result = clearExpiryForItem(makeItems(), 'a');
    expect(result.find((i) => i.id === 'b')?.expirationDate).toBe('2026-08-15');
    expect(result.find((i) => i.id === 'c')?.expirationDate).toBeNull();
  });

  it('does not mutate the input array', () => {
    const items = makeItems();
    clearExpiryForItem(items, 'a');
    expect(items.find((i) => i.id === 'a')?.expirationDate).toBe('2026-07-30');
  });

  it('is a no-op for an unknown id', () => {
    const result = clearExpiryForItem(makeItems(), 'zzz');
    expect(result).toEqual(makeItems());
  });
});

describe('removeItemById (product-remove "×")', () => {
  it('removes the whole targeted row and keeps the rest', () => {
    const result = removeItemById(makeItems(), 'b');
    expect(result.map((i) => i.id)).toEqual(['a', 'c']);
  });

  it('does not mutate the input array', () => {
    const items = makeItems();
    removeItemById(items, 'b');
    expect(items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('markExpiryRemoved / unmarkExpiryRemoved', () => {
  it('marks an id as explicitly removed', () => {
    const removed = markExpiryRemoved(new Set(), 'a');
    expect(removed.has('a')).toBe(true);
  });

  it('un-marks when a date is added again via the editor', () => {
    const removed = markExpiryRemoved(new Set(), 'a');
    const restored = unmarkExpiryRemoved(removed, 'a');
    expect(restored.has('a')).toBe(false);
  });

  it('does not mutate the input set', () => {
    const removed = new Set<string>();
    markExpiryRemoved(removed, 'a');
    expect(removed.has('a')).toBe(false);
  });
});

describe('shouldSkipExpiryEstimate (on-save decision)', () => {
  it('removed date -> skip the estimate so the item saves with no expiry', () => {
    const removed = markExpiryRemoved(new Set(), 'a');
    expect(shouldSkipExpiryEstimate(removed, 'a', null)).toBe(true);
  });

  it('never-removed empty date -> allow the estimate (existing behavior)', () => {
    expect(shouldSkipExpiryEstimate(new Set(), 'c', null)).toBe(false);
  });

  it('a product with a date is unaffected regardless of the removed set', () => {
    const removed = markExpiryRemoved(new Set(), 'a');
    expect(shouldSkipExpiryEstimate(removed, 'a', '2026-07-30')).toBe(false);
  });

  it('re-adding a date clears the skip', () => {
    let removed = markExpiryRemoved(new Set(), 'a');
    removed = unmarkExpiryRemoved(removed, 'a');
    expect(shouldSkipExpiryEstimate(removed, 'a', null)).toBe(false);
  });
});

// Models the save decision each preview flow makes with the shared helpers.
// Manual add & shopping-list → fridge transfer pass item.expirationDate through
// unchanged and only flip skipExpiryEstimate; scan/voice additionally guard the
// default-expiry fallback so a removed date is never re-populated.
const resolveManualLikeSave = (
  item: ExpiryItem,
  removed: ReadonlySet<string>,
) => ({
  expiration_date: item.expirationDate,
  skipExpiryEstimate: shouldSkipExpiryEstimate(removed, item.id, item.expirationDate),
});

const resolveScanSave = (
  draft: { id: string; name: string; expiration_date: string | null },
  removed: ReadonlySet<string>,
) => {
  const expiryRemoved = removed.has(draft.id);
  let expiryDate = draft.expiration_date;
  if (!expiryDate && !expiryRemoved && draft.name) {
    expiryDate = 'DEFAULT_ESTIMATE';
  }
  return { expiration_date: expiryDate || null, skipExpiryEstimate: expiryRemoved };
};

describe.each([
  ['manual add review'],
  ['shopping list → fridge transfer'],
])('%s flow: remove date -> saved without expiry', (_flow) => {
  it('the removed product saves with no expiry and skips the estimate', () => {
    let items = makeItems();
    let removed = new Set<string>();

    items = clearExpiryForItem(items, 'a');
    removed = markExpiryRemoved(removed, 'a');

    const saved = resolveManualLikeSave(items.find((i) => i.id === 'a')!, removed);
    expect(saved).toEqual({ expiration_date: null, skipExpiryEstimate: true });
  });

  it('other products keep their dates and are not skipped', () => {
    let items = makeItems();
    let removed = new Set<string>();
    items = clearExpiryForItem(items, 'a');
    removed = markExpiryRemoved(removed, 'a');

    expect(resolveManualLikeSave(items.find((i) => i.id === 'b')!, removed)).toEqual({
      expiration_date: '2026-08-15',
      skipExpiryEstimate: false,
    });
  });
});

describe.each([
  ['barcode/photo multi-scan preview'],
  ['voice input preview'],
])('%s flow: remove date -> saved without expiry', (_flow) => {
  const draft = { id: 'a', name: 'Tomatoes', expiration_date: '2026-08-04' };

  it('removing the date persists no expiry and does not re-populate a default', () => {
    const removed = markExpiryRemoved(new Set(), 'a');
    expect(resolveScanSave({ ...draft, expiration_date: null }, removed)).toEqual({
      expiration_date: null,
      skipExpiryEstimate: true,
    });
  });

  it('a non-removed empty date still gets the default estimate (existing behavior)', () => {
    expect(resolveScanSave({ ...draft, expiration_date: null }, new Set())).toEqual({
      expiration_date: 'DEFAULT_ESTIMATE',
      skipExpiryEstimate: false,
    });
  });

  it('a kept date is saved as-is', () => {
    expect(resolveScanSave(draft, new Set())).toEqual({
      expiration_date: '2026-08-04',
      skipExpiryEstimate: false,
    });
  });
});

describe('end-to-end preview flow (remove one, keep others)', () => {
  it('removing one product\'s date only affects that product on save', () => {
    let items = makeItems();
    let removed = new Set<string>();

    // User taps "×" on product "a"'s expiry badge.
    items = clearExpiryForItem(items, 'a');
    removed = markExpiryRemoved(removed, 'a');

    // On save, only "a" skips the estimate; "b" keeps its date, "c" keeps
    // whatever it had (never removed -> estimate still allowed).
    const decisions = items.map((i) => ({
      id: i.id,
      skip: shouldSkipExpiryEstimate(removed, i.id, i.expirationDate),
      expirationDate: i.expirationDate,
    }));

    expect(decisions).toEqual([
      { id: 'a', skip: true, expirationDate: null },
      { id: 'b', skip: false, expirationDate: '2026-08-15' },
      { id: 'c', skip: false, expirationDate: null },
    ]);
  });
});
