/**
 * Holo Academy knowledge games (24 Nov 2026). Each published knowledge card
 * (academy_articles) may carry a small game: three questions (pick one,
 * true/false, sort into two). Finishing a card's game pays XP once, as an
 * academy_node_completions row (kind 'knowledge', node 'kn:<slug>'), so it
 * counts towards the same XP and levels as lessons.
 */

export const KNOWLEDGE_XP = { base: 10, perCorrect: 2, max: 16 } as const;

export const knowledgeNode = (slug: string) => `kn:${slug}`;

/**
 * A course's final test (25 Nov 2026): ten questions from the course's cards;
 * eight right passes it and pays FINAL_XP once (node 'knf:<section>').
 */
export const FINAL = { questions: 10, pass: 8, xp: 50, minCards: 3 } as const;
export const finalNode = (section: string) => `knf:${section}`;
export const finalPassMark = (total: number) => Math.ceil((FINAL.pass / FINAL.questions) * total);

/** XP for a finished card game: the base, plus a bonus per first-try right answer. */
export function knowledgeXp(correct: number, total: number): number {
  const right = Math.max(0, Math.min(Math.floor(correct), Math.floor(total)));
  return Math.min(KNOWLEDGE_XP.max, KNOWLEDGE_XP.base + KNOWLEDGE_XP.perCorrect * right);
}

export interface KnowledgeStore {
  /** The number of questions in a published card's game, or null when the card has none. */
  gameSize(slug: string): Promise<number | null>;
  insert(row: { user_id: string; node_id: string; kind: 'knowledge'; xp: number; correct: number; total: number; local_date: string; idempotency_key: string }): Promise<'inserted' | 'duplicate'>;
  xpOf(userId: string, nodeId: string): Promise<number | null>;
  doneSlugs(userId: string): Promise<string[]>;
  /** Published cards with a game in a section. */
  sectionGames(section: string): Promise<number>;
  doneFinals(userId: string): Promise<string[]>;
}

export class KnowledgeError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

export function createKnowledgeService(store: KnowledgeStore) {
  return {
    async complete(userId: string, body: { slug: string; correct: number; date: string }, idempotencyKey: string) {
      const size = await store.gameSize(body.slug);
      if (!size) throw new KnowledgeError(404, 'GAME_NOT_FOUND');
      const node = knowledgeNode(body.slug);
      const correct = Math.max(0, Math.min(body.correct, size));
      const xp = knowledgeXp(correct, size);
      const result = await store.insert({ user_id: userId, node_id: node, kind: 'knowledge', xp, correct, total: size, local_date: body.date, idempotency_key: idempotencyKey });
      if (result === 'duplicate') return { slug: body.slug, xp: (await store.xpOf(userId, node)) ?? 0, already: true };
      return { slug: body.slug, xp, already: false };
    },
    async final(userId: string, body: { section: string; correct: number; total: number; date: string }, idempotencyKey: string) {
      const cards = await store.sectionGames(body.section);
      if (cards < FINAL.minCards) throw new KnowledgeError(404, 'COURSE_NOT_FOUND');
      const total = Math.min(FINAL.questions, Math.max(1, body.total));
      const correct = Math.max(0, Math.min(body.correct, total));
      const passed = correct >= finalPassMark(total);
      if (!passed) return { section: body.section, passed: false, xp: 0, already: false, correct, total };
      const node = finalNode(body.section);
      const result = await store.insert({ user_id: userId, node_id: node, kind: 'knowledge', xp: FINAL.xp, correct, total, local_date: body.date, idempotency_key: idempotencyKey });
      if (result === 'duplicate') return { section: body.section, passed: true, xp: (await store.xpOf(userId, node)) ?? 0, already: true, correct, total };
      return { section: body.section, passed: true, xp: FINAL.xp, already: false, correct, total };
    },
    async done(userId: string) {
      const [slugs, finals] = await Promise.all([store.doneSlugs(userId), store.doneFinals(userId)]);
      return { slugs, finals };
    },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function supabaseKnowledgeStore(db: any): KnowledgeStore {
  return {
    async gameSize(slug) {
      const { data, error } = await db.from('academy_articles').select('game').eq('slug', slug).eq('status', 'published').maybeSingle();
      if (error) throw error;
      const n = Array.isArray(data?.game?.questions) ? data.game.questions.length : 0;
      return n > 0 ? n : null;
    },
    async insert(row) {
      const { error } = await db.from('academy_node_completions').insert(row);
      if (!error) return 'inserted';
      if (error.code === '23505') return 'duplicate';
      throw error;
    },
    async xpOf(userId, nodeId) {
      const { data, error } = await db.from('academy_node_completions').select('xp').eq('user_id', userId).eq('node_id', nodeId).maybeSingle();
      if (error) throw error;
      return data?.xp ?? null;
    },
    async doneSlugs(userId) {
      const { data, error } = await db.from('academy_node_completions').select('node_id').eq('user_id', userId).eq('kind', 'knowledge').limit(1000);
      if (error) throw error;
      return ((data ?? []) as { node_id: string }[]).filter((r) => r.node_id.startsWith('kn:')).map((r) => r.node_id.replace(/^kn:/, ''));
    },
    async sectionGames(section) {
      const { data, error } = await db.from('academy_articles').select('game').eq('section_key', section).eq('status', 'published').limit(200);
      if (error) throw error;
      return ((data ?? []) as { game: { questions?: unknown[] } | null }[]).filter((r) => (r.game?.questions?.length ?? 0) > 0).length;
    },
    async doneFinals(userId) {
      const { data, error } = await db.from('academy_node_completions').select('node_id').eq('user_id', userId).like('node_id', 'knf:%').limit(200);
      if (error) throw error;
      return ((data ?? []) as { node_id: string }[]).map((r) => r.node_id.replace(/^knf:/, ''));
    },
  };
}
