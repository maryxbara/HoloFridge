import { createKnowledgeService, knowledgeXp, KnowledgeError, type KnowledgeStore } from '../../src/academy/knowledge';

function memoryStore(games: Record<string, number>): KnowledgeStore & { rows: any[] } {
  const rows: any[] = [];
  return {
    rows,
    gameSize: async (slug) => games[slug] ?? null,
    insert: async (row) => {
      if (rows.some((r) => r.user_id === row.user_id && r.node_id === row.node_id)) return 'duplicate';
      rows.push(row);
      return 'inserted';
    },
    xpOf: async (u, n) => rows.find((r) => r.user_id === u && r.node_id === n)?.xp ?? null,
    doneSlugs: async (u) => rows.filter((r) => r.user_id === u && r.node_id.startsWith('kn:')).map((r) => r.node_id.slice(3)),
    sectionGames: async (section) => (section === 'pairings' ? 12 : section === 'tiny' ? 2 : 0),
    doneFinals: async (u) => rows.filter((r) => r.user_id === u && r.node_id.startsWith('knf:')).map((r) => r.node_id.slice(4)),
  };
}

describe('knowledge games', () => {
  it('pays 10 plus 2 per first-try right answer, capped at 16', () => {
    expect(knowledgeXp(0, 3)).toBe(10);
    expect(knowledgeXp(2, 3)).toBe(14);
    expect(knowledgeXp(3, 3)).toBe(16);
    expect(knowledgeXp(9, 3)).toBe(16);
  });

  it('pays a card once, as a knowledge completion, and lists it as done', async () => {
    const store = memoryStore({ 'sl-stale-bread': 3 });
    const svc = createKnowledgeService(store);
    const first = await svc.complete('u1', { slug: 'sl-stale-bread', correct: 3, date: '2026-11-24' }, 'k1');
    expect(first).toEqual({ slug: 'sl-stale-bread', xp: 16, already: false });
    expect(store.rows[0]).toMatchObject({ node_id: 'kn:sl-stale-bread', kind: 'knowledge', correct: 3, total: 3 });
    const again = await svc.complete('u1', { slug: 'sl-stale-bread', correct: 0, date: '2026-11-25' }, 'k2');
    expect(again).toEqual({ slug: 'sl-stale-bread', xp: 16, already: true });
    expect(await svc.done('u1')).toEqual({ slugs: ['sl-stale-bread'], finals: [] });
  });

  it('refuses a card without a published game', async () => {
    const svc = createKnowledgeService(memoryStore({}));
    await expect(svc.complete('u1', { slug: 'nope', correct: 1, date: '2026-11-24' }, 'k')).rejects.toBeInstanceOf(KnowledgeError);
  });
});

describe('course final test', () => {
  it('passes at 8 of 10, pays 50 once, and lists the course as done', async () => {
    const store = memoryStore({});
    const svc = createKnowledgeService(store);
    expect(await svc.final('u1', { section: 'pairings', correct: 7, total: 10, date: '2026-11-25' }, 'a')).toMatchObject({ passed: false, xp: 0 });
    expect(store.rows).toHaveLength(0);
    expect(await svc.final('u1', { section: 'pairings', correct: 9, total: 10, date: '2026-11-25' }, 'b')).toMatchObject({ passed: true, xp: 50, already: false });
    expect(await svc.final('u1', { section: 'pairings', correct: 10, total: 10, date: '2026-11-26' }, 'c')).toMatchObject({ passed: true, xp: 50, already: true });
    expect(await svc.done('u1')).toEqual({ slugs: [], finals: ['pairings'] });
  });
  it('refuses a course with too few cards', async () => {
    const svc = createKnowledgeService(memoryStore({}));
    await expect(svc.final('u1', { section: 'tiny', correct: 9, total: 10, date: '2026-11-25' }, 'k')).rejects.toBeInstanceOf(KnowledgeError);
  });
});
