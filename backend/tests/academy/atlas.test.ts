/**
 * Product Atlas (spec 9.5): products with at least 3 facts, numbered by key,
 * each card showing only sourced data, per-100 g values only when the L3
 * checks accept the FDC link.
 */
import path from 'node:path';
import { localSources } from '../../src/academy/content/localFacts';
import { buildFactIndex } from '../../src/academy/content/generate';
import { atlasKeys, chipOf, productView } from '../../src/academy/atlas';
import { atlasTotal } from '../../src/academy/service';

const root = path.join(__dirname, '../../..');
const { rows, common } = localSources(path.join(root, 'backend/src/data/foodkeeper-v128.json'), path.join(root, 'backend/src/data/academy-fdc-snapshot.json'));
const index = buildFactIndex(rows, common);
const keys = atlasKeys(index);

describe('atlas', () => {
  it('numbers the Atlas by key and matches the size in the state', () => {
    expect(keys.length).toBe(atlasTotal(index));
    expect([...keys].sort((a, b) => a.localeCompare(b))).toEqual(keys);
    expect(productView(index, keys, keys[0])?.number).toBe(1);
    expect(productView(index, keys, 'not_a_product')).toBeNull();
  });

  it('shows per-100 g values only for products the L3 checks accept', () => {
    const l3 = new Set(index.l3.map((p) => p.product_key));
    for (const key of keys) {
      const v = productView(index, keys, key)!;
      if (l3.has(key)) expect(v.per_100g?.source_ref).toMatch(/^fdc:/);
      else expect(v.per_100g).toBeNull();
      if (v.storage) expect(v.storage.source_ref).toMatch(/^foodkeeper:/);
      if (v.storage?.note_key) expect(v.storage.note_key).toMatch(/^academy\.note\.fk_\d+_(fridge|pantry|freezer)$/);
    }
  });

  it('files products under the mockup chips, and anything else under other', () => {
    const chips = new Set(keys.map((k) => chipOf(index.facts.get(k))));
    for (const c of ['veg', 'fruit', 'dairy', 'fish']) expect(chips.has(c as never)).toBe(true);
    expect(chipOf(undefined)).toBe('other');
  });
});
