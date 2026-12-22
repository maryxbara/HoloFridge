/**
 * photo/pipeline.ts `photoInventory` — the fridge items a photo may link to:
 * the user's own first, family members' only when the app shows them and only
 * where the user may use them up, never an empty row.
 */

import { photoInventory } from '../../src/photo/pipeline';

type Row = Record<string, any>;

function fakeDb(tables: Record<string, Row[]>) {
  return {
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      const q: any = {
        select: () => q,
        eq: (col: string, v: unknown) => ((rows = rows.filter((r) => r[col] === v)), q),
        in: (col: string, vs: unknown[]) => ((rows = rows.filter((r) => vs.includes(r[col]))), q),
        limit: async () => ({ data: rows, error: null }),
        then: (resolve: (v: unknown) => void) => resolve({ data: rows, error: null }),
      };
      return q;
    },
  };
}

const tables = {
  inventory_items: [
    { id: 'own-open', user_id: 'me', name: 'Milk', quantity: 0.4, category: 'just_used' },
    { id: 'own-milk', user_id: 'me', name: 'Milk', quantity: 1, category: 'dairy' },
    { id: 'own-empty', user_id: 'me', name: 'Eggs', quantity: 0, category: 'dairy' },
    { id: 'mom-apples', user_id: 'mom', name: 'Obuoliai', quantity: 5, category: 'vegetables_fruits' },
    { id: 'kid-cake', user_id: 'kid', name: 'Cake', quantity: 1, category: 'sweets' },
    { id: 'stranger', user_id: 'other', name: 'Apples', quantity: 3, category: 'vegetables_fruits' },
  ],
  family_members: [
    { user_id: 'me', family_group_id: 'g1', status: 'accepted' },
    { user_id: 'mom', family_group_id: 'g1', status: 'accepted' },
    { user_id: 'kid', family_group_id: 'g1', status: 'accepted' },
    { user_id: 'other', family_group_id: 'g2', status: 'accepted' },
  ],
};

describe('photoInventory', () => {
  it('lists own items only, sealed before the open remainder, without empty rows', async () => {
    const canModify = jest.fn(async () => true);
    const out = await photoInventory(fakeDb(tables), 'me', false, canModify);
    expect(out).toEqual([
      { id: 'own-milk', name: 'Milk' },
      { id: 'own-open', name: 'Milk' },
    ]);
    expect(canModify).not.toHaveBeenCalled();
  });

  it('adds the items of family members the user may use up, after the own ones', async () => {
    const canModify = jest.fn(async (_actor: string, owner: string) => owner === 'mom');
    const out = await photoInventory(fakeDb(tables), 'me', true, canModify);
    expect(out.map((i) => i.id)).toEqual(['own-milk', 'own-open', 'mom-apples']);
    expect(out[2]).toEqual({ id: 'mom-apples', name: 'Obuoliai', family: true });
  });

  it('keeps the own items when the family lookup fails', async () => {
    const out = await photoInventory(fakeDb(tables), 'me', true, async () => {
      throw new Error('down');
    });
    expect(out.map((i) => i.id)).toEqual(['own-milk', 'own-open']);
  });
});
