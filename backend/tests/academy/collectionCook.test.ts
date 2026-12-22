import { collectionXp, createCollectionCookService, type CollectionCookStore } from '../../src/academy/collectionCook';

function store(levels: Record<string, string | null>): CollectionCookStore & { rows: Map<string, number> } {
  const rows = new Map<string, number>();
  return {
    rows,
    async difficulty(id) {
      return id in levels ? levels[id] : undefined;
    },
    async insert(row) {
      const k = `${row.user_id}|${row.node_id}`;
      if (rows.has(k)) return 'duplicate';
      rows.set(k, row.xp);
      return 'inserted';
    },
    async xpOf(u, n) {
      return rows.get(`${u}|${n}`) ?? null;
    },
    async cookedIds(u) {
      return [...rows.keys()].filter((k) => k.startsWith(`${u}|`)).map((k) => k.split('|rc:')[1]);
    },
  };
}

describe('collection cooking XP', () => {
  it('pays by level, once per recipe', async () => {
    const s = store({ a: 'hard', b: 'easy', c: null });
    const svc = createCollectionCookService(s);
    expect(await svc.cooked('u', { recipeId: 'a', date: '2026-12-01' }, 'k1')).toEqual({ recipeId: 'a', xp: 25, already: false });
    expect(await svc.cooked('u', { recipeId: 'a', date: '2026-12-02' }, 'k2')).toEqual({ recipeId: 'a', xp: 25, already: true });
    expect((await svc.cooked('u', { recipeId: 'b', date: '2026-12-01' }, 'k3')).xp).toBe(10);
    expect((await svc.cooked('u', { recipeId: 'c', date: '2026-12-01' }, 'k4')).xp).toBe(15);
    expect((await svc.done('u')).recipeIds.sort()).toEqual(['a', 'b', 'c']);
  });
  it('refuses a recipe outside the library', async () => {
    await expect(createCollectionCookService(store({})).cooked('u', { recipeId: 'x', date: '2026-12-01' }, 'k')).rejects.toMatchObject({ status: 404 });
  });
  it('maps levels', () => {
    expect([collectionXp('easy'), collectionXp('MEDIUM'), collectionXp('hard'), collectionXp(undefined)]).toEqual([10, 15, 25, 15]);
  });
});
