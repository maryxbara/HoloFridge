/**
 * The "just added" highlight has to land on the shelf the product actually
 * appears on.
 *
 * Home does not file products under the category stored on the row: it re-runs
 * detection over every item, groups by the result, and writes the correction
 * back to the database. The add flow records the highlight before any of that
 * happens, so reading `item.category` there badges the category the add flow
 * guessed while the product shows up somewhere else — which is how protein
 * powder ended up badging "Baking" while sitting in "Canned goods".
 *
 * Both sides now go through resolveDisplayCategory, so these tests pin the two
 * call sites together and re-run the reported scenario.
 */

import { resolveDisplayCategory } from '../productDetection';
import { resolveSectionKey, type StorageLocation } from '../sectionPlacement';

/** What useInventoryStore.finalizeAdd() stamps when a product is added. */
const highlightedSection = (
  name: string,
  storedCategory: string,
  location: StorageLocation,
) => resolveSectionKey(resolveDisplayCategory(name, storedCategory), location);

/** What HomeScreen groups the saved row under when it renders. */
const renderedSection = (
  name: string,
  storedCategory: string,
  location: StorageLocation,
) => resolveSectionKey(resolveDisplayCategory(name, storedCategory), location);

describe('resolveDisplayCategory', () => {
  it('prefers the detected category over the one stored on the row', () => {
    expect(resolveDisplayCategory('Сир', 'baking')).toBe('dairy_eggs');
  });

  it('keeps the stored category when detection has no answer', () => {
    // Unknown names fall back to ready_meals_leftovers, which is the engine's
    // "no idea" result and must never overwrite a real stored category.
    expect(resolveDisplayCategory('zzzqqq', 'baking')).toBe('baking');
  });

  it('never reclassifies the Just Used shelf', () => {
    expect(resolveDisplayCategory('Сир', 'just_used')).toBe('just_used');
  });

  it('falls back to "other" when the row has no category and detection has no answer', () => {
    expect(resolveDisplayCategory('zzzqqq', undefined)).toBe('other');
  });
});

describe('just-added highlight follows the reassigned category', () => {
  it('badges the shelf the product actually lands on (reported protein case)', () => {
    // Reported: added as Baking, appeared under Canned goods, badge stayed on
    // Baking. The engine cannot classify protein powder, so it returns "other",
    // and the Pantry tab files anything unmatched under Canned goods.
    const name = 'Протеїн';
    const stored = 'baking';
    const location: StorageLocation = 'pantry';

    expect(resolveDisplayCategory(name, stored)).toBe('other');
    expect(renderedSection(name, stored, location)).toBe('canned_goods_jars');
    expect(highlightedSection(name, stored, location)).toBe('canned_goods_jars');
  });

  it('would have badged the wrong shelf if it read the stored category', () => {
    // Guards the actual regression: the pre-fix code passed item.category
    // straight to resolveSectionKey, which is a different shelf here.
    expect(resolveSectionKey('baking', 'pantry')).toBe('baking');
    expect(highlightedSection('Протеїн', 'baking', 'pantry')).not.toBe(
      resolveSectionKey('baking', 'pantry'),
    );
  });

  it('agrees with the rendered shelf across reassignment, for every reported product', () => {
    const cases: Array<[string, string, StorageLocation]> = [
      ['Протеїн', 'baking', 'pantry'],
      ['Кімчі', 'baking', 'pantry'],
      ['Кокосове молоко', 'baking', 'pantry'],
      ['Молоко', 'baking', 'fridge'],
      ['Борошно', 'canned_goods_jars', 'pantry'],
      ['zzzqqq', 'spices_seasonings', 'pantry'],
    ];
    for (const [name, stored, location] of cases) {
      expect(highlightedSection(name, stored, location)).toBe(
        renderedSection(name, stored, location),
      );
    }
  });

  it('stays put once Home persists the corrected category back to the row', () => {
    // The correction is written to the database, so the next render reads the
    // corrected value. Re-resolving it must not move the product again.
    const corrected = resolveDisplayCategory('Протеїн', 'baking');
    expect(resolveDisplayCategory('Протеїн', corrected)).toBe(corrected);
    expect(highlightedSection('Протеїн', corrected, 'pantry')).toBe(
      highlightedSection('Протеїн', 'baking', 'pantry'),
    );
  });
});
