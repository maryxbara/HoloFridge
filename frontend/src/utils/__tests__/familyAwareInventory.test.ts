/**
 * The read scope of "what's in the kitchen".
 *
 * The bug this guards against: the recipe page marked an ingredient green
 * because a family member owned it, but the replace / add-ingredient picker
 * behind it listed only the user's own products, so the fridge looked empty at
 * the moment the user tried to act on it. Availability and the pickers must
 * resolve the same inventory.
 *
 * The other direction matters just as much — a solo user must keep seeing only
 * their own products, and must not start paying for a family merge that has
 * nothing to merge.
 */

import {
  mergeFamilyAwareInventory,
  filterInventoryCandidates,
  toFamilyAwareInventoryItem,
} from '../familyAwareInventory';
import { isSameOrVariantProduct } from '../productDetection';
import { isSharedProductId, toRealProductId } from '../productPermissions';
import type { InventoryItem } from '@/store/useInventoryStore';
import type { FamilyInventoryItem } from '@/store/useFamilyStore';

const MEMBER_A = 'user-a';
const MEMBER_B = 'user-b';
const GROUP = 'group-1';

/** A product owned by member A, the user looking at the recipe. */
const ownProduct = (name: string, overrides: Partial<InventoryItem> = {}): InventoryItem => ({
  id: `own-${name}`,
  user_id: MEMBER_A,
  name,
  category: 'vegetables_fruits',
  location: 'fridge',
  quantity: 2,
  unit: 'pcs',
  is_open: false,
  expiration_date: null,
  price_per_unit: null,
  use_first_score: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  ...overrides,
});

/** A product owned by member B, shared with A through the family group. */
const sharedProduct = (
  name: string,
  overrides: Partial<FamilyInventoryItem> = {},
): FamilyInventoryItem => ({
  id: `shared-${name}`,
  user_id: MEMBER_B,
  name,
  category: 'vegetables_fruits',
  location: 'fridge',
  quantity: 3,
  unit: 'pcs',
  is_open: false,
  expiration_date: null,
  price_per_unit: null,
  use_first_score: 0,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  member_name: 'Lukas',
  member_avatar: null,
  family_group_name: 'Home',
  family_group_id: GROUP,
  ...overrides,
});

/** Stands in for the picker's own-language product name resolution. */
const translate = (name: string) => (name === 'Cherry Tomatoes' ? 'Vyšniniai pomidorai' : name);

describe('family group with two members', () => {
  it("offers member B's product as a replace candidate to member A", () => {
    const candidates = mergeFamilyAwareInventory(
      [ownProduct('Eggs')],
      [sharedProduct('Rice')],
      true,
    );

    expect(candidates.map((i) => i.name)).toEqual(['Eggs', 'Rice']);
  });

  it("finds member B's product through the add-ingredient search", () => {
    const candidates = mergeFamilyAwareInventory(
      [ownProduct('Eggs')],
      [sharedProduct('Rice')],
      true,
    );

    const results = filterInventoryCandidates(candidates, 'ric', translate);

    expect(results.map((i) => i.name)).toEqual(['Rice']);
  });

  it('searches shared products by their translated name too', () => {
    const candidates = mergeFamilyAwareInventory([], [sharedProduct('Cherry Tomatoes')], true);

    expect(filterInventoryCandidates(candidates, 'pomidor', translate)).toHaveLength(1);
  });

  it('keeps a shared product tagged as shared, so writes still go through the ownership rules', () => {
    const shared = toFamilyAwareInventoryItem(sharedProduct('Rice'));

    expect(isSharedProductId(shared.id)).toBe(true);
    expect(toRealProductId(shared.id)).toBe('shared-Rice');
    expect(shared.user_id).toBe(MEMBER_B);
    expect(shared.family_group_id).toBe(GROUP);
  });

  it('keeps owner attribution, so a shared product can be labelled', () => {
    expect(toFamilyAwareInventoryItem(sharedProduct('Rice')).family_member_name).toBe('Lukas');
  });

  it('keeps the columns the cook flow logs, so a meal from a shared product has nutrition', () => {
    // `fetchFamilyInventory` selects every column; these reach the item without
    // being named on FamilyInventoryItem.
    const row = {
      ...sharedProduct('Rice'),
      emoji: '🍚',
      unit_size: 500,
      calories_per_100g: 130,
      protein_per_100g: 2.7,
      fat_per_100g: 0.3,
      carbs_per_100g: 28,
    } as FamilyInventoryItem;

    const shared = toFamilyAwareInventoryItem(row);

    expect(shared.emoji).toBe('🍚');
    expect(shared.unit_size).toBe(500);
    expect(shared.calories_per_100g).toBe(130);
    expect(shared.protein_per_100g).toBe(2.7);
    expect(shared.fat_per_100g).toBe(0.3);
    expect(shared.carbs_per_100g).toBe(28);
  });

  it('does not leak the raw row id, which would bypass the ownership rules', () => {
    const shared = toFamilyAwareInventoryItem(sharedProduct('Rice'));

    expect(shared.id).not.toBe('shared-Rice');
    expect(isSharedProductId(shared.id)).toBe(true);
  });

  it('lists a product both members own once per owner, with each amount intact', () => {
    const candidates = mergeFamilyAwareInventory(
      [ownProduct('Eggs', { quantity: 4 })],
      [sharedProduct('Eggs', { quantity: 6 })],
      true,
    );

    expect(candidates.map((i) => i.quantity)).toEqual([4, 6]);
  });

  it('hides shared products again when the family toggle is off', () => {
    const own = [ownProduct('Eggs')];

    expect(mergeFamilyAwareInventory(own, [sharedProduct('Rice')], false)).toBe(own);
  });
});

/**
 * Members do not all run the app in the same language, so a shared row carries
 * the name its owner typed. The recipe page marked such a row "To Get" while the
 * member clearly owned it: "Paprikos" and the recipe's "Bell Pepper" resolve to
 * two different catalog keys (the catalog keeps a singular and a plural entry),
 * and the matcher read the two identical canonical word lists as rival products.
 */
describe("a member's product named in their own language", () => {
  const availabilityOf = (ingredient: string, items: { name: string }[]) =>
    items.filter((item) => isSameOrVariantProduct(item.name, ingredient));

  it('counts towards a recipe ingredient written in another language', () => {
    const kitchen = mergeFamilyAwareInventory([], [sharedProduct('Paprikos')], true);

    expect(availabilityOf('Bell Pepper', kitchen)).toHaveLength(1);
  });

  it('matches whichever way the two names are compared', () => {
    expect(isSameOrVariantProduct('Paprikos', 'Bell Pepper')).toBe(true);
    expect(isSameOrVariantProduct('Bell Pepper', 'Paprikos')).toBe(true);
  });

  it('still counts when the owner wrote the singular and the recipe the plural', () => {
    const kitchen = mergeFamilyAwareInventory([], [sharedProduct('Bell Pepper')], true);

    expect(availabilityOf('Bell Peppers', kitchen)).toHaveLength(1);
  });

  it('keeps unrelated products of the same specificity apart', () => {
    const kitchen = mergeFamilyAwareInventory(
      [ownProduct('Olive Oil')],
      [sharedProduct('Sesame Oil')],
      true,
    );

    expect(availabilityOf('Sunflower Oil', kitchen)).toHaveLength(0);
  });
});

describe('solo user', () => {
  it('sees only their own products', () => {
    const candidates = mergeFamilyAwareInventory([ownProduct('Eggs')], [], true);

    expect(candidates.map((i) => i.name)).toEqual(['Eggs']);
  });

  it('is handed back the same array, so the family path costs nothing without a group', () => {
    const own = [ownProduct('Eggs')];

    expect(mergeFamilyAwareInventory(own, [], true)).toBe(own);
    expect(mergeFamilyAwareInventory(own, undefined, true)).toBe(own);
  });
});

describe('search', () => {
  it('returns everything for an empty or whitespace query', () => {
    const items = [ownProduct('Eggs'), ownProduct('Rice')];

    expect(filterInventoryCandidates(items, '', translate)).toBe(items);
    expect(filterInventoryCandidates(items, '   ', translate)).toBe(items);
  });

  it('ignores case and surrounding spaces', () => {
    const items = [ownProduct('Eggs')];

    expect(filterInventoryCandidates(items, '  EGG ', translate)).toHaveLength(1);
  });
});

/**
 * Home's search asks "do we have this?", not "is this on the shelf I am looking
 * at?". So it reads every storage location and every shared product, whichever
 * segment is selected and whether or not the Family toggle is on.
 */
describe('a search that spans the whole kitchen', () => {
  const kitchen = () =>
    mergeFamilyAwareInventory(
      [
        ownProduct('Oranges', { location: 'fridge' }),
        ownProduct('Orange Juice', { location: 'freezer' }),
        ownProduct('Orange Marmalade', { location: 'pantry' }),
        ownProduct('Orange Zest', { location: 'longTerm' }),
      ],
      [sharedProduct('Orange Peel', { location: 'pantry' })],
      // Forced on: the search includes shared products even with the toggle off,
      // which is why it cannot reuse Home's own toggle-gated merge.
      true,
    );

  it('finds matches in every location, not just the selected one', () => {
    const results = filterInventoryCandidates(kitchen(), 'orange', translate);

    expect(new Set(results.map((item) => item.location))).toEqual(
      new Set(['fridge', 'freezer', 'pantry', 'longTerm']),
    );
  });

  it("includes a family member's product, which the toggle would otherwise hide", () => {
    const withToggleOff = mergeFamilyAwareInventory(
      [ownProduct('Oranges')],
      [sharedProduct('Orange Peel')],
      false,
    );

    expect(filterInventoryCandidates(withToggleOff, 'orange', translate)).toHaveLength(1);
    expect(filterInventoryCandidates(kitchen(), 'orange peel', translate)).toHaveLength(1);
  });

  it('keeps the shared id prefix on a result, so opening it still resolves', () => {
    const result = filterInventoryCandidates(kitchen(), 'orange peel', translate)[0];

    expect(isSharedProductId(result.id)).toBe(true);
  });

  it('keeps owner attribution on a result, so the card can label it', () => {
    const result = filterInventoryCandidates(kitchen(), 'orange peel', translate)[0] as {
      family_member_name?: string;
    };

    expect(result.family_member_name).toBe('Lukas');
  });
});

/**
 * Nobody switches keyboard layout mid-search. The product is stored with its
 * accents, so folding both sides is what lets the plain-ASCII spelling a user
 * actually types reach it.
 */
describe('search ignores diacritics', () => {
  const found = (name: string, query: string) =>
    filterInventoryCandidates([ownProduct(name)], query, (n) => n).length === 1;

  it('finds a Lithuanian product typed without its diacritics', () => {
    expect(found('Bulvės', 'bulves')).toBe(true);
    expect(found('Ėdesys', 'edes')).toBe(true);
    expect(found('Ąžuolo medus', 'azuolo')).toBe(true);
    expect(found('Česnakas', 'cesnak')).toBe(true);
    expect(found('Žuvis', 'zuvis')).toBe(true);
    expect(found('Sūris', 'suris')).toBe(true);
  });

  it('finds a Polish product typed without its diacritics', () => {
    // ł carries no combining mark, so NFD alone would leave "Łosoś" unreachable.
    expect(found('Łosoś', 'losos')).toBe(true);
    expect(found('Żurek', 'zurek')).toBe(true);
    expect(found('Śmietana', 'smietana')).toBe(true);
    expect(found('Ogórek', 'ogorek')).toBe(true);
  });

  it('still finds the accented product when the accents are typed', () => {
    expect(found('Bulvės', 'bulvės')).toBe(true);
    expect(found('Łosoś', 'łosoś')).toBe(true);
  });

  it('finds a Ukrainian product by a Cyrillic prefix', () => {
    expect(found('Печиво', 'печ')).toBe(true);
    expect(found('Полуниця', 'полуни')).toBe(true);
    expect(found('Ґуля', 'ґуля')).toBe(true);
    expect(found('Єнот', 'єнот')).toBe(true);
  });

  it("folds the Ukrainian letters NFD decomposes, so ї reaches і and й reaches и", () => {
    expect(found('Їжа', 'іжа')).toBe(true);
    expect(found('Йогурт', 'иогурт')).toBe(true);
  });

  it('does not collapse two genuinely different products together', () => {
    expect(found('Картопля', 'картофель')).toBe(false);
    expect(found('Bulvės', 'morkos')).toBe(false);
  });

  it('folds the translated name too, not only the stored one', () => {
    const toLithuanian = (name: string) => (name === 'Potatoes' ? 'Bulvės' : name);

    expect(
      filterInventoryCandidates([ownProduct('Potatoes')], 'bulves', toLithuanian),
    ).toHaveLength(1);
  });
});
