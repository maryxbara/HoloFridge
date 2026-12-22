/**
 * XP for cooking from Holo collections (24 Nov 2026, Mariia). Finishing cook
 * mode on a recipe opened from a collection (the winter table or any Holo
 * collection) pays XP once per recipe, by the recipe's level, as an
 * academy_node_completions row (kind 'collection', node 'rc:<recipeId>'), so it
 * counts towards the same XP and levels as lessons.
 */

export const COLLECTION_XP: Readonly<Record<string, number>> = { easy: 10, medium: 15, hard: 25 };
export const collectionNode = (recipeId: string) => `rc:${recipeId}`;
export const collectionXp = (difficulty: string | null | undefined) => COLLECTION_XP[String(difficulty ?? '').toLowerCase()] ?? COLLECTION_XP.medium;

export interface CollectionCookStore {
  /** The recipe's level, or undefined when the recipe is not in the served library. */
  difficulty(recipeId: string): Promise<string | null | undefined>;
  insert(row: { user_id: string; node_id: string; kind: 'collection'; xp: number; correct: number; total: number; local_date: string; idempotency_key: string }): Promise<'inserted' | 'duplicate'>;
  xpOf(userId: string, nodeId: string): Promise<number | null>;
  cookedIds(userId: string): Promise<string[]>;
}

export class CollectionCookError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

export function createCollectionCookService(store: CollectionCookStore) {
  return {
    async cooked(userId: string, body: { recipeId: string; date: string }, idempotencyKey: string) {
      const level = await store.difficulty(body.recipeId);
      if (level === undefined) throw new CollectionCookError(404, 'RECIPE_NOT_FOUND');
      const node = collectionNode(body.recipeId);
      const xp = collectionXp(level);
      const result = await store.insert({ user_id: userId, node_id: node, kind: 'collection', xp, correct: 1, total: 1, local_date: body.date, idempotency_key: idempotencyKey });
      if (result === 'duplicate') return { recipeId: body.recipeId, xp: (await store.xpOf(userId, node)) ?? 0, already: true };
      return { recipeId: body.recipeId, xp, already: false };
    },
    async done(userId: string) {
      return { recipeIds: await store.cookedIds(userId) };
    },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function supabaseCollectionCookStore(db: any): CollectionCookStore {
  return {
    async difficulty(recipeId) {
      const { data, error } = await db.from('recipes_core').select('difficulty').eq('id', recipeId).maybeSingle();
      if (error) throw error;
      return data ? (data.difficulty ?? null) : undefined;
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
    async cookedIds(userId) {
      const { data, error } = await db.from('academy_node_completions').select('node_id').eq('user_id', userId).eq('kind', 'collection').limit(2000);
      if (error) throw error;
      return ((data ?? []) as { node_id: string }[]).map((r) => r.node_id.replace(/^rc:/, ''));
    },
  };
}
