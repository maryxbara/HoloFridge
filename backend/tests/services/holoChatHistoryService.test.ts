/**
 * Main Holo chat transcript persistence.
 *
 * Pins what the chat screen depends on: a turn without a conversation starts
 * one and a turn with a conversation continues it, a turn is stored as the pair
 * (question, full answer envelope) in that order, the read comes back
 * oldest-first so it can be rendered without re-sorting, and deleting one
 * conversation takes its messages with it and nobody else's. Also pins that a
 * database failure never propagates — the answer is already on its way to the
 * user by the time we write.
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

const mockFrom = jest.fn();
const breakerFrom = jest.fn();
jest.mock('../../src/config/supabase', () => ({
  supabaseBestEffort: { from: (table: string) => mockFrom(table) },
  // The breaker-wrapped client: touching it at all would put transcript failures
  // on the budget shared with the queries the answer depends on.
  supabase: { from: (table: string) => breakerFrom(table) },
}));

import {
  persistChatTurn,
  getRecentMessages,
  getLastMealCard,
  getRecentTurns,
  getEarlierTurns,
  getThreadMemory,
  MEMORY_WINDOW_DAYS,
  listConversations,
  deleteConversation,
  deleteChatHistory,
  purgeExpiredConversations,
  deriveConversationTitle,
  CONTEXT_TURNS,
  HISTORY_PAGE_SIZE,
  RETENTION_DAYS,
  __resetHistoryState,
} from '../../src/services/holoChatHistoryService';

interface ConversationRow {
  id: string;
  user_id: string;
  last_message_at: string;
  title?: string | null;
  created_at?: string;
  scope?: string;
  scope_id?: string | null;
}
interface MessageRow {
  id: string;
  user_id: string;
  conversation_id: string;
  role: string;
  content: Record<string, unknown>;
  created_at: string;
}

/**
 * Enough of the Supabase query builder for these two code paths: filtered
 * selects with an order + limit, inserts, and a filtered update.
 *
 * Seeded conversations take the column defaults for scope, so a test that does
 * not care about scoping reads back as the main-chat row the migration would
 * have made it.
 */
function fakeDb(seed: { conversations?: ConversationRow[]; messages?: MessageRow[] } = {}) {
  const tables: Record<string, any[]> = {
    holo_chat_conversations: (seed.conversations ?? []).map((row) => ({
      scope: 'main',
      scope_id: null,
      ...row,
    })),
    holo_chat_messages: [...(seed.messages ?? [])],
  };
  const failures = new Set<string>();
  let inserted = 0;

  const builder = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let orderColumn: string | null = null;
    let orderAsc = true;
    let limitCount: number | null = null;

    const lessThan: Array<[string, string]> = [];
    const atLeast: Array<[string, string]> = [];
    const notEqual: Array<[string, unknown]> = [];
    const oneOf: Array<[string, unknown[]]> = [];

    const rows = () => {
      let out = tables[table].filter(
        (row) =>
          filters.every(([col, value]) => row[col] === value) &&
          lessThan.every(([col, value]) => String(row[col]) < value) &&
          atLeast.every(([col, value]) => String(row[col]) >= value) &&
          notEqual.every(([col, value]) => row[col] !== value) &&
          oneOf.every(([col, values]) => values.includes(row[col]))
      );
      if (orderColumn) {
        out = [...out].sort((a, b) =>
          String(a[orderColumn!]).localeCompare(String(b[orderColumn!])) * (orderAsc ? 1 : -1)
        );
      }
      if (limitCount != null) out = out.slice(0, limitCount);
      return out;
    };

    const chain: any = {
      select: () => chain,
      eq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return chain;
      },
      is: (column: string, value: unknown) => {
        filters.push([column, value]);
        return chain;
      },
      in: (column: string, values: unknown[]) => {
        oneOf.push([column, values]);
        return chain;
      },
      lt: (column: string, value: string) => {
        lessThan.push([column, value]);
        return chain;
      },
      gte: (column: string, value: string) => {
        atLeast.push([column, value]);
        return chain;
      },
      neq: (column: string, value: unknown) => {
        notEqual.push([column, value]);
        return chain;
      },
      order: (column: string, options?: { ascending?: boolean }) => {
        orderColumn = column;
        orderAsc = options?.ascending !== false;
        return chain;
      },
      limit: (count: number) => {
        limitCount = count;
        return Promise.resolve({ data: rows(), error: null });
      },
      maybeSingle: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
      single: () => Promise.resolve({ data: rows()[0] ?? null, error: null }),
      insert: (payload: any) => {
        if (failures.has(`insert:${table}`)) {
          const failed: any = {
            select: () => failed,
            single: () => Promise.resolve({ data: null, error: { message: 'insert failed' } }),
            then: (resolve: any) => resolve({ data: null, error: { message: 'insert failed' } }),
          };
          return failed;
        }
        const entries = (Array.isArray(payload) ? payload : [payload]).map((row: any) => ({
          id: row.id ?? `row_${(inserted += 1)}`,
          created_at: row.created_at ?? new Date().toISOString(),
          last_message_at: row.last_message_at ?? new Date().toISOString(),
          ...row,
        }));
        tables[table].push(...entries);
        const result: any = {
          select: () => result,
          single: () => Promise.resolve({ data: entries[0], error: null }),
          then: (resolve: any) => resolve({ data: entries, error: null }),
        };
        return result;
      },
      update: (patch: Record<string, unknown>) => {
        const updateChain: any = {
          eq: (column: string, value: unknown) => {
            filters.push([column, value]);
            return updateChain;
          },
          then: (resolve: any) => {
            rows().forEach((row) => Object.assign(row, patch));
            return resolve({ data: null, error: null });
          },
        };
        return updateChain;
      },
      delete: () => {
        const deleteChain: any = {
          eq: (column: string, value: unknown) => {
            filters.push([column, value]);
            return deleteChain;
          },
          in: (column: string, values: unknown[]) => {
            oneOf.push([column, values]);
            return deleteChain;
          },
          then: (resolve: any) => {
            if (failures.has(`delete:${table}`)) {
              return resolve({ data: null, error: { message: 'delete failed' } });
            }
            const doomed = new Set(rows());
            tables[table] = tables[table].filter((row) => !doomed.has(row));
            return resolve({ data: null, error: null });
          },
        };
        return deleteChain;
      },
    };
    return chain;
  };

  mockFrom.mockImplementation((table: string) => builder(table));
  return { tables, failures };
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetHistoryState();
});

describe('persistChatTurn', () => {

  it('creates the conversation on the first message and stores both turns', async () => {
    const db = fakeDb();

    const conversationId = await persistChatTurn({
      userId: 'user-1',
      userMessage: 'which products already expired?',
      response: { mode: 'inventory_help', message: '2 items expired', cards: [{ type: 'expiring' }] },
    });

    expect(conversationId).toBeTruthy();
    expect(db.tables.holo_chat_conversations).toHaveLength(1);
    // The opening question names the conversation, so the history list has
    // something to show without a second model call.
    expect(db.tables.holo_chat_conversations[0].title).toBe('which products already expired?');

    const stored = db.tables.holo_chat_messages as MessageRow[];
    expect(stored.map((row) => row.role)).toEqual(['user', 'assistant']);
    expect(stored[0].content).toEqual({ message: 'which products already expired?' });
    // The whole envelope, not just its text: this is what re-renders the cards.
    expect(stored[1].content).toEqual({
      mode: 'inventory_help',
      message: '2 items expired',
      cards: [{ type: 'expiring' }],
    });
    expect(stored[0].created_at < stored[1].created_at).toBe(true);
    expect(stored.every((row) => row.user_id === 'user-1')).toBe(true);
  });

  it('continues the conversation it is given', async () => {
    const db = fakeDb({
      conversations: [
        { id: 'conv-1', user_id: 'user-1', last_message_at: '2026-07-01T00:00:00.000Z' },
      ],
    });

    const conversationId = await persistChatTurn({
      userId: 'user-1',
      userMessage: 'and what is expiring soon?',
      response: { mode: 'inventory_help' },
      conversationId: 'conv-1',
    });

    expect(conversationId).toBe('conv-1');
    expect(db.tables.holo_chat_conversations).toHaveLength(1);
    // The bump is what floats this conversation to the top of the history list.
    expect(db.tables.holo_chat_conversations[0].last_message_at).not.toBe(
      '2026-07-01T00:00:00.000Z'
    );
  });

  it('starts a new conversation rather than appending to the last one', async () => {
    const db = fakeDb({
      conversations: [
        { id: 'conv-1', user_id: 'user-1', last_message_at: '2026-07-01T00:00:00.000Z' },
      ],
    });

    // The chat screen opens empty, so a turn with no conversation is the start
    // of a new one. Reusing the most recent row would silently graft today's
    // question onto last week's thread.
    const conversationId = await persistChatTurn({
      userId: 'user-1',
      userMessage: 'how do I store basil?',
      response: { mode: 'storage' },
    });

    expect(conversationId).not.toBe('conv-1');
    expect(db.tables.holo_chat_conversations).toHaveLength(2);
  });

  it('ignores a conversation belonging to someone else', async () => {
    const db = fakeDb({
      conversations: [
        { id: 'conv-1', user_id: 'user-2', last_message_at: '2026-07-01T00:00:00.000Z' },
      ],
    });

    const conversationId = await persistChatTurn({
      userId: 'user-1',
      userMessage: 'what is in my fridge?',
      response: {},
      conversationId: 'conv-1',
    });

    // Service-role writes bypass RLS, so an id from the client proves nothing.
    expect(conversationId).not.toBe('conv-1');
    expect(
      (db.tables.holo_chat_messages as MessageRow[]).every((row) => row.user_id === 'user-1')
    ).toBe(true);
  });

  it('records which recipe or list a scoped chat is about', async () => {
    const db = fakeDb();

    await persistChatTurn({
      userId: 'user-1',
      userMessage: 'can I swap the butter?',
      response: { mode: 'recipe_scoped' },
      scope: 'recipe',
      scopeId: 'recipe-42',
    });

    // The recipe panel lists chats about the recipe that is open, so the
    // subject has to be on the row.
    expect(db.tables.holo_chat_conversations[0]).toMatchObject({
      scope: 'recipe',
      scope_id: 'recipe-42',
    });
  });

  it('starts a new conversation when the id belongs to a different subject', async () => {
    const db = fakeDb({
      conversations: [
        {
          id: 'conv-1',
          user_id: 'user-1',
          scope: 'recipe',
          scope_id: 'recipe-1',
          last_message_at: '2026-07-01T00:00:00.000Z',
        },
      ],
    });

    const conversationId = await persistChatTurn({
      userId: 'user-1',
      userMessage: 'what can I substitute?',
      response: {},
      conversationId: 'conv-1',
      scope: 'recipe',
      scopeId: 'recipe-2',
    });

    // A panel holding a stale id must not graft this recipe's questions onto
    // another recipe's transcript.
    expect(conversationId).not.toBe('conv-1');
    expect(db.tables.holo_chat_conversations).toHaveLength(2);
  });

  it('ignores a subject sent with a main-chat turn', async () => {
    const db = fakeDb();

    await persistChatTurn({
      userId: 'user-1',
      userMessage: 'what is in my fridge?',
      response: {},
      scopeId: 'recipe-42',
    });

    // Honouring it would split the main history into buckets no screen reads.
    expect(db.tables.holo_chat_conversations[0]).toMatchObject({
      scope: 'main',
      scope_id: null,
    });
  });

  it('files a topic chat under its topic', async () => {
    const db = fakeDb();

    const first = await persistChatTurn({
      userId: 'user-1',
      userMessage: 'what should I use first?',
      response: {},
      scope: 'topic',
      scopeId: 'fridge',
    });
    const second = await persistChatTurn({
      userId: 'user-1',
      userMessage: 'and after that?',
      response: {},
      conversationId: first,
      scope: 'topic',
      scopeId: 'fridge',
    });

    expect(second).toBe(first);
    expect(db.tables.holo_chat_conversations).toHaveLength(1);
    expect(db.tables.holo_chat_conversations[0]).toMatchObject({
      scope: 'topic',
      scope_id: 'fridge',
    });
  });

  it('stores an unknown topic as a main-chat conversation', async () => {
    const db = fakeDb();

    await persistChatTurn({
      userId: 'user-1',
      userMessage: 'hello',
      response: {},
      scope: 'topic',
      scopeId: 'crypto',
    });

    expect(db.tables.holo_chat_conversations[0]).toMatchObject({
      scope: 'main',
      scope_id: null,
    });
  });

  it('swallows a write failure instead of breaking the answer', async () => {
    const db = fakeDb({
      conversations: [
        { id: 'conv-1', user_id: 'user-1', last_message_at: '2026-07-01T00:00:00.000Z' },
      ],
    });
    db.failures.add('insert:holo_chat_messages');

    await expect(
      persistChatTurn({ userId: 'user-1', userMessage: 'hi', response: {} })
    ).resolves.toBeNull();
  });

  it('never touches the breaker-wrapped client', async () => {
    fakeDb();

    await persistChatTurn({ userId: 'user-1', userMessage: 'hi', response: {} });

    // A transcript write that fails must not count towards the shared budget
    // that, once spent, rejects the reads the chat answer itself needs.
    expect(breakerFrom).not.toHaveBeenCalled();
  });

  it('stops trying once the tables turn out to be missing', async () => {
    const missing = {
      data: null,
      error: { code: 'PGRST205', message: 'Could not find the table in the schema cache' },
    };
    mockFrom.mockImplementation(() => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: () => Promise.resolve(missing),
        maybeSingle: () => Promise.resolve(missing),
        single: () => Promise.resolve(missing),
        insert: () => chain,
      };
      return chain;
    });

    expect(await persistChatTurn({ userId: 'user-1', userMessage: 'hi', response: {} })).toBeNull();
    const callsAfterFirstTurn = mockFrom.mock.calls.length;

    // A deployment ahead of its migration would otherwise re-fail every turn.
    expect(
      await persistChatTurn({ userId: 'user-1', userMessage: 'hi again', response: {} })
    ).toBeNull();
    expect(await getRecentMessages('user-1')).toEqual({ conversationId: null, messages: [] });
    expect(mockFrom.mock.calls.length).toBe(callsAfterFirstTurn);
  });

  it('stores nothing for a guest or an empty message', async () => {
    const db = fakeDb();

    expect(await persistChatTurn({ userId: '', userMessage: 'hi', response: {} })).toBeNull();
    expect(await persistChatTurn({ userId: 'user-1', userMessage: '   ', response: {} })).toBeNull();
    expect(db.tables.holo_chat_messages).toHaveLength(0);
  });
});

describe('getRecentMessages', () => {
  const message = (n: number, role: 'user' | 'assistant'): MessageRow => ({
    id: `m${String(n).padStart(3, '0')}`,
    user_id: 'user-1',
    conversation_id: 'conv-1',
    role,
    content: role === 'user' ? { message: `q${n}` } : { message: `a${n}` },
    created_at: `2026-07-01T00:00:${String(n).padStart(2, '0')}.000Z`,
  });

  it('returns the active conversation oldest first', async () => {
    fakeDb({
      conversations: [
        { id: 'conv-1', user_id: 'user-1', last_message_at: '2026-07-02T00:00:00.000Z' },
      ],
      messages: [message(1, 'user'), message(2, 'assistant'), message(3, 'user')],
    });

    const { conversationId, messages } = await getRecentMessages('user-1');

    expect(conversationId).toBe('conv-1');
    expect(messages.map((m) => m.id)).toEqual(['m001', 'm002', 'm003']);
    expect(messages[0].content).toEqual({ message: 'q1' });
  });

  it('keeps the most recent turns when the transcript is longer than a page', async () => {
    const many = Array.from({ length: 60 }, (_, i) =>
      message(i + 1, i % 2 === 0 ? 'user' : 'assistant')
    );
    fakeDb({
      conversations: [
        { id: 'conv-1', user_id: 'user-1', last_message_at: '2026-07-02T00:00:00.000Z' },
      ],
      messages: many,
    });

    const { messages } = await getRecentMessages('user-1');

    expect(messages).toHaveLength(HISTORY_PAGE_SIZE);
    expect(messages[messages.length - 1].id).toBe('m060');
    expect(messages[0].id).toBe('m011');
  });

  it('returns nothing when the user has never chatted', async () => {
    fakeDb();

    await expect(getRecentMessages('user-1')).resolves.toEqual({
      conversationId: null,
      messages: [],
    });
  });
});

describe('getLastMealCard', () => {
  const conversations = [{ id: 'conv-1', user_id: 'user-1', last_message_at: '2026-07-02T00:00:00.000Z' }];
  const row = (n: number, role: 'user' | 'assistant', content: Record<string, unknown>): MessageRow => ({
    id: `m${n}`,
    user_id: 'user-1',
    conversation_id: 'conv-1',
    role,
    content,
    created_at: `2026-07-01T00:00:${String(n).padStart(2, '0')}.000Z`,
  });
  const meal = (kcal: number) => ({ type: 'photo_meal', preview_id: `p${kcal}`, items: [{ name: 'egg', grams: 100, kcal }] });

  it('returns the newest meal card of the conversation as stored', async () => {
    fakeDb({
      conversations,
      messages: [
        row(1, 'assistant', { message: 'a', cards: [meal(143)] }),
        row(2, 'assistant', { message: 'b', cards: [meal(72)] }),
        row(3, 'assistant', { message: 'c', cards: [{ type: 'recipe', title: 'x' }] }),
        row(4, 'user', { message: 'without egg' }),
      ],
    });
    expect(await getLastMealCard('user-1', 'conv-1')).toEqual(meal(72));
  });

  it('is null without a conversation or a meal card with rows', async () => {
    fakeDb({ conversations, messages: [row(1, 'assistant', { message: 'a', cards: [{ type: 'photo_meal', items: [] }] })] });
    expect(await getLastMealCard('user-1', 'conv-1')).toBeNull();
    expect(await getLastMealCard('user-1', null)).toBeNull();
  });
});

describe('getRecentTurns', () => {
  const conversations = [
    { id: 'conv-1', user_id: 'user-1', last_message_at: '2026-07-02T00:00:00.000Z' },
  ];

  function turn(n: number, role: 'user' | 'assistant', content: Record<string, unknown>): MessageRow {
    return {
      id: `m${String(n).padStart(3, '0')}`,
      user_id: 'user-1',
      conversation_id: 'conv-1',
      role,
      content,
      created_at: `2026-07-01T00:00:${String(n).padStart(2, '0')}.000Z`,
    };
  }

  it('reads the question text and the answer text, oldest first', async () => {
    fakeDb({
      conversations,
      messages: [
        turn(1, 'user', { message: 'Suggest something for lunch' }),
        // Assistant turns store the whole envelope; the text plus a one-line
        // note of what each card showed is what a follow-up refers back to.
        turn(2, 'assistant', {
          mode: 'recipe_suggest',
          message_short: 'Try a tortilla soup.',
          cards: [{ type: 'recipe', title: 'Tortilla soup', ingredients_have: ['Tortillas (4)'], ingredients_need_to_buy: ['Chicken (300 g)'] }],
        }),
      ],
    });

    await expect(getRecentTurns('user-1', undefined, 'conv-1')).resolves.toEqual([
      { role: 'user', content: 'Suggest something for lunch' },
      { role: 'assistant', content: 'Try a tortilla soup. [recipe card: Tortilla soup — ingredients: Tortillas (4), Chicken (300 g)]' },
    ]);
  });

  it('remembers a photo answer, which stores its text as `message` and its items on the card', async () => {
    fakeDb({
      conversations,
      messages: [
        turn(1, 'user', { message: 'How many calories is this?' }),
        turn(2, 'assistant', {
          mode: 'inventory_help',
          message: 'I see pancakes and berries, about 320 kcal.',
          cards: [
            {
              type: 'photo_meal',
              items: [
                { name: 'Pancakes', grams: 120, kcal: 270, db_source: 'fatsecret' },
                { name: 'Berries', grams: 50, kcal: 50, db_source: 'off' },
                { name: 'Syrup', grams: 10, db_source: 'unmatched' },
              ],
              totals: { kcal: 320 },
            },
          ],
        }),
      ],
    });

    const turns = await getRecentTurns('user-1', undefined, 'conv-1');

    expect(turns[1]).toEqual({
      role: 'assistant',
      content:
        'I see pancakes and berries, about 320 kcal. ' +
        '[photo meal card: Pancakes ~120 g 270 kcal, Berries ~50 g 50 kcal, Syrup ~10 g (unmatched); total 320 kcal, computed by the app]',
    });
  });

  it('keeps only the last few turns', async () => {
    const many = Array.from({ length: 20 }, (_, i) =>
      i % 2 === 0
        ? turn(i + 1, 'user', { message: `q${i + 1}` })
        : turn(i + 1, 'assistant', { message_short: `a${i + 1}` })
    );
    fakeDb({ conversations, messages: many });

    const turns = await getRecentTurns('user-1', undefined, 'conv-1');

    expect(turns).toHaveLength(CONTEXT_TURNS);
    expect(turns[turns.length - 1].content).toBe('a20');
  });

  it('skips turns with no readable text', async () => {
    fakeDb({
      conversations,
      messages: [
        turn(1, 'user', { message: 'hi' }),
        turn(2, 'assistant', { mode: 'recipe_suggest', cards: [] }),
      ],
    });

    await expect(getRecentTurns('user-1', undefined, 'conv-1')).resolves.toEqual([
      { role: 'user', content: 'hi' },
    ]);
  });

  it('returns nothing when there is no transcript yet', async () => {
    fakeDb();

    await expect(getRecentTurns('user-1', undefined, 'conv-1')).resolves.toEqual([]);
  });

  it('gives a fresh chat no memory of the previous one', async () => {
    fakeDb({ conversations, messages: [turn(1, 'user', { message: 'hi' })] });

    // Opening the chat starts from nothing; carrying the last conversation's
    // tail in would make the first question of a new chat a follow-up.
    await expect(getRecentTurns('user-1')).resolves.toEqual([]);
  });
});

describe('getEarlierTurns / getThreadMemory (two-week memory)', () => {
  const NOW = new Date('2026-10-10T12:00:00Z');
  const daysAgo = (days: number, hours = 0) => new Date(NOW.getTime() - days * 86_400_000 - hours * 3_600_000).toISOString();

  function seedTopicChats() {
    return fakeDb({
      conversations: [
        // The thread being continued.
        { id: 'conv-now', user_id: 'user-1', last_message_at: daysAgo(0), scope: 'topic', scope_id: 'dieting' },
        // Yesterday's chat on the same topic — remembered.
        { id: 'conv-yday', user_id: 'user-1', last_message_at: daysAgo(1), scope: 'topic', scope_id: 'dieting' },
        // A week ago, same topic — remembered, older first.
        { id: 'conv-week', user_id: 'user-1', last_message_at: daysAgo(7), scope: 'topic', scope_id: 'dieting' },
        // Past the window — forgotten.
        { id: 'conv-old', user_id: 'user-1', last_message_at: daysAgo(MEMORY_WINDOW_DAYS + 1), scope: 'topic', scope_id: 'dieting' },
        // Another topic — not this chat's memory.
        { id: 'conv-fridge', user_id: 'user-1', last_message_at: daysAgo(1), scope: 'topic', scope_id: 'fridge' },
        // Someone else's.
        { id: 'conv-other', user_id: 'user-2', last_message_at: daysAgo(1), scope: 'topic', scope_id: 'dieting' },
      ],
      messages: [
        { id: 'm1', user_id: 'user-1', conversation_id: 'conv-yday', role: 'user', content: { message: 'How many kcal in my pancakes?' }, created_at: daysAgo(1, 2) },
        { id: 'm2', user_id: 'user-1', conversation_id: 'conv-yday', role: 'assistant', content: { message: 'About 310 kcal per portion.', cards: [{ type: 'photo_meal', items: [{ name: 'pancakes', grams: 120, kcal: 310, db_source: 'fatsecret' }], totals: { kcal: 310 } }] }, created_at: daysAgo(1, 1) },
        { id: 'm3', user_id: 'user-1', conversation_id: 'conv-week', role: 'user', content: { message: 'Is 1400 kcal enough for me?' }, created_at: daysAgo(7, 1) },
        { id: 'm4', user_id: 'user-1', conversation_id: 'conv-week', role: 'assistant', content: { message_short: 'Your goal is 1400 kcal a day.', message: 'Your goal is 1400 kcal a day; it was set in the app.' }, created_at: daysAgo(7) },
        { id: 'm5', user_id: 'user-1', conversation_id: 'conv-old', role: 'user', content: { message: 'forgotten question' }, created_at: daysAgo(MEMORY_WINDOW_DAYS + 1) },
        { id: 'm6', user_id: 'user-1', conversation_id: 'conv-fridge', role: 'user', content: { message: 'what expires first?' }, created_at: daysAgo(1) },
        { id: 'm7', user_id: 'user-2', conversation_id: 'conv-other', role: 'user', content: { message: 'not mine' }, created_at: daysAgo(1) },
        { id: 'm8', user_id: 'user-1', conversation_id: 'conv-now', role: 'user', content: { message: 'What about lunch today?' }, created_at: daysAgo(0, 1) },
        { id: 'm9', user_id: 'user-1', conversation_id: 'conv-now', role: 'assistant', content: { message: 'Something light, you have 600 kcal left.' }, created_at: daysAgo(0) },
      ],
    });
  }

  it('recalls the same chat\'s earlier conversations within the window, oldest first, each opened with when it was', async () => {
    seedTopicChats();

    const turns = await getEarlierTurns('user-1', { scope: 'topic', scopeId: 'dieting', excludeConversationId: 'conv-now', now: NOW });

    expect(turns.map((t) => t.content)).toEqual([
      '[earlier chat, 7 days ago] Is 1400 kcal enough for me?',
      'Your goal is 1400 kcal a day.',
      '[earlier chat, yesterday] How many kcal in my pancakes?',
      'About 310 kcal per portion. [photo meal card: pancakes ~120 g 310 kcal; total 310 kcal, computed by the app]',
    ]);
    expect(turns.map((t) => t.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
  });

  it('keeps the main chat\'s memory apart from the topics and other users', async () => {
    seedTopicChats();

    const forFridge = await getEarlierTurns('user-1', { scope: 'topic', scopeId: 'fridge', now: NOW });
    expect(forFridge.map((t) => t.content)).toEqual(['[earlier chat, yesterday] what expires first?']);

    const forMain = await getEarlierTurns('user-1', { scope: 'main', now: NOW });
    expect(forMain).toEqual([]);
  });

  it('puts the recap in front of the thread being continued, and a fresh chat still gets the recap', async () => {
    seedTopicChats();

    const continuing = await getThreadMemory('user-1', { conversationId: 'conv-now', scope: 'topic', scopeId: 'dieting', now: NOW });
    expect(continuing.map((t) => t.content)).toEqual([
      '[earlier chat, 7 days ago] Is 1400 kcal enough for me?',
      'Your goal is 1400 kcal a day.',
      '[earlier chat, yesterday] How many kcal in my pancakes?',
      'About 310 kcal per portion. [photo meal card: pancakes ~120 g 310 kcal; total 310 kcal, computed by the app]',
      'What about lunch today?',
      'Something light, you have 600 kcal left.',
    ]);

    const fresh = await getThreadMemory('user-1', { conversationId: null, scope: 'topic', scopeId: 'dieting', now: NOW });
    // No thread yet, so the recap is everything — including the chat that is
    // "now" for the continuing case, since it is not the one being continued.
    expect(fresh[0].content).toBe('[earlier chat, 7 days ago] Is 1400 kcal enough for me?');
    expect(fresh.at(-1)?.content).toBe('Something light, you have 600 kcal left.');
  });

  it('drops the recap first when the budget is tight', async () => {
    seedTopicChats();
    const turns = await getThreadMemory('user-1', { conversationId: 'conv-now', scope: 'topic', scopeId: 'dieting', maxTurns: 2, now: NOW });
    expect(turns.map((t) => t.content)).toEqual(['What about lunch today?', 'Something light, you have 600 kcal left.']);
  });

  it('answers with nothing, not an error, when the table is missing', async () => {
    mockFrom.mockImplementation(() => {
      throw new Error('boom');
    });
    await expect(getEarlierTurns('user-1', { scope: 'main', now: NOW })).resolves.toEqual([]);
  });
});

describe('deriveConversationTitle', () => {
  it('uses the whole message when it is short', () => {
    expect(deriveConversationTitle('  What expires   soon? ')).toBe('What expires soon?');
  });

  it('cuts a long message on a word boundary', () => {
    const title = deriveConversationTitle(
      'Create a recipe using only these ingredients from my fridge'
    );
    expect(title.length).toBeLessThanOrEqual(40);
    expect(title).toBe('Create a recipe using only these');
  });

  it('falls back to a hard cut when there is no boundary to use', () => {
    expect(deriveConversationTitle('a'.repeat(60))).toBe('a'.repeat(40));
  });
});

describe('listConversations', () => {
  it('returns the user own conversations, newest first', async () => {
    fakeDb({
      conversations: [
        { id: 'conv-1', user_id: 'user-1', title: 'Older chat', last_message_at: '2026-07-01T00:00:00.000Z' },
        { id: 'conv-2', user_id: 'user-1', title: 'Newer chat', last_message_at: '2026-07-05T00:00:00.000Z' },
        { id: 'conv-3', user_id: 'user-2', title: 'Someone else', last_message_at: '2026-07-09T00:00:00.000Z' },
      ],
    });

    const conversations = await listConversations('user-1');

    expect(conversations.map((c) => c.id)).toEqual(['conv-2', 'conv-1']);
    expect(conversations[0].title).toBe('Newer chat');
  });

  it('reports a missing title as null rather than an empty row', async () => {
    fakeDb({
      conversations: [
        { id: 'conv-1', user_id: 'user-1', title: '   ', last_message_at: '2026-07-01T00:00:00.000Z' },
      ],
    });

    await expect(listConversations('user-1')).resolves.toEqual([
      expect.objectContaining({ id: 'conv-1', title: null }),
    ]);
  });

  it('lists only the chats about the subject that is open', async () => {
    fakeDb({
      conversations: [
        { id: 'main-1', user_id: 'user-1', last_message_at: '2026-07-09T00:00:00.000Z' },
        { id: 'r1', user_id: 'user-1', scope: 'recipe', scope_id: 'recipe-1', last_message_at: '2026-07-01T00:00:00.000Z' },
        { id: 'r2', user_id: 'user-1', scope: 'recipe', scope_id: 'recipe-2', last_message_at: '2026-07-05T00:00:00.000Z' },
      ],
    });

    // Opening a recipe shows the past chats about that recipe — not about
    // every recipe, and not the main chat's.
    await expect(
      listConversations('user-1', { scope: 'recipe', scopeId: 'recipe-1' })
    ).resolves.toEqual([expect.objectContaining({ id: 'r1' })]);
  });

  it('keeps scoped conversations out of the main history', async () => {
    fakeDb({
      conversations: [
        { id: 'main-1', user_id: 'user-1', last_message_at: '2026-07-01T00:00:00.000Z' },
        { id: 'r1', user_id: 'user-1', scope: 'recipe', scope_id: 'recipe-1', last_message_at: '2026-07-05T00:00:00.000Z' },
        { id: 's1', user_id: 'user-1', scope: 'shopping', scope_id: 'list-1', last_message_at: '2026-07-06T00:00:00.000Z' },
      ],
    });

    const conversations = await listConversations('user-1');

    expect(conversations.map((c) => c.id)).toEqual(['main-1']);
  });

  it('returns nothing for a scoped list with no subject', async () => {
    fakeDb({
      conversations: [
        { id: 'r1', user_id: 'user-1', scope: 'recipe', scope_id: 'recipe-1', last_message_at: '2026-07-01T00:00:00.000Z' },
      ],
    });

    // Every recipe chat at once is not a list any screen asks for, so this
    // reads as "nothing to show" rather than as an unfiltered dump.
    await expect(listConversations('user-1', { scope: 'recipe' })).resolves.toEqual([]);
  });

  const topicSeed = () =>
    fakeDb({
      conversations: [
        { id: 'main-1', user_id: 'user-1', last_message_at: '2026-07-01T00:00:00.000Z' },
        { id: 'f1', user_id: 'user-1', scope: 'topic', scope_id: 'fridge', last_message_at: '2026-07-04T00:00:00.000Z' },
        { id: 'd1', user_id: 'user-1', scope: 'topic', scope_id: 'dieting', last_message_at: '2026-07-03T00:00:00.000Z' },
        { id: 'r1', user_id: 'user-1', scope: 'recipe', scope_id: 'recipe-1', last_message_at: '2026-07-05T00:00:00.000Z' },
        { id: 'f2', user_id: 'user-2', scope: 'topic', scope_id: 'fridge', last_message_at: '2026-07-06T00:00:00.000Z' },
      ],
    });

  it('keeps topic chats out of the plain main history', async () => {
    topicSeed();

    const conversations = await listConversations('user-1');

    expect(conversations.map((c) => c.id)).toEqual(['main-1']);
    expect(conversations[0].topic).toBeNull();
  });

  it('lists one topic for that topic chat', async () => {
    topicSeed();

    const conversations = await listConversations('user-1', { scope: 'topic', scopeId: 'fridge' });

    expect(conversations).toEqual([expect.objectContaining({ id: 'f1', topic: 'fridge' })]);
  });

  it('adds the topic chats to the main history when asked, each naming its topic', async () => {
    topicSeed();

    const conversations = await listConversations('user-1', { includeTopics: true });

    // Recipe and shopping panels keep their own lists; another user's topic
    // chats are never in reach.
    expect(conversations.map((c) => [c.id, c.topic])).toEqual([
      ['f1', 'fridge'],
      ['d1', 'dieting'],
      ['main-1', null],
    ]);
  });

  it('returns nothing for a topic it does not know', async () => {
    topicSeed();

    // Falling back to the main history would show the wrong chats on a topic screen.
    await expect(
      listConversations('user-1', { scope: 'topic', scopeId: 'crypto' })
    ).resolves.toEqual([]);
  });
});

describe('deleteConversation', () => {
  const seed = () =>
    fakeDb({
      conversations: [
        { id: 'conv-1', user_id: 'user-1', last_message_at: '2026-07-01T00:00:00.000Z' },
        { id: 'conv-2', user_id: 'user-1', last_message_at: '2026-07-02T00:00:00.000Z' },
      ],
      messages: [
        { id: 'm1', user_id: 'user-1', conversation_id: 'conv-1', role: 'user', content: {}, created_at: '2026-07-01T00:00:01.000Z' },
        { id: 'm2', user_id: 'user-1', conversation_id: 'conv-2', role: 'user', content: {}, created_at: '2026-07-02T00:00:01.000Z' },
      ],
    });

  it('removes one conversation and its messages, leaving the rest alone', async () => {
    const db = seed();

    await expect(deleteConversation('user-1', 'conv-1')).resolves.toBe('deleted');

    expect(db.tables.holo_chat_conversations.map((c: any) => c.id)).toEqual(['conv-2']);
    expect(db.tables.holo_chat_messages.map((m: any) => m.id)).toEqual(['m2']);
  });

  it('refuses a conversation that is not the caller own', async () => {
    const db = seed();

    await expect(deleteConversation('user-2', 'conv-1')).resolves.toBe('not_found');
    expect(db.tables.holo_chat_conversations).toHaveLength(2);
  });

  it('reports a failed delete instead of claiming the row is gone', async () => {
    const db = seed();
    db.failures.add('delete:holo_chat_messages');

    // Saying "deleted" while the rows survive is a lie the next list exposes.
    await expect(deleteConversation('user-1', 'conv-1')).resolves.toBe('failed');
    expect(db.tables.holo_chat_conversations).toHaveLength(2);
  });
});

describe('purgeExpiredConversations', () => {
  const now = new Date('2026-08-01T12:00:00.000Z');
  const daysAgo = (days: number) =>
    new Date(now.getTime() - days * 86_400_000).toISOString();

  const seed = () =>
    fakeDb({
      conversations: [
        { id: 'old', user_id: 'user-1', last_message_at: daysAgo(RETENTION_DAYS + 1) },
        { id: 'edge', user_id: 'user-2', last_message_at: daysAgo(RETENTION_DAYS - 1) },
        { id: 'fresh', user_id: 'user-1', last_message_at: daysAgo(1) },
      ],
      messages: [
        { id: 'm-old', user_id: 'user-1', conversation_id: 'old', role: 'user', content: {}, created_at: daysAgo(RETENTION_DAYS + 1) },
        { id: 'm-edge', user_id: 'user-2', conversation_id: 'edge', role: 'user', content: {}, created_at: daysAgo(RETENTION_DAYS - 1) },
        { id: 'm-fresh', user_id: 'user-1', conversation_id: 'fresh', role: 'user', content: {}, created_at: daysAgo(1) },
      ],
    });

  it('erases conversations past the retention window, with their messages', async () => {
    const db = seed();

    await expect(purgeExpiredConversations(now)).resolves.toBe(1);

    expect(db.tables.holo_chat_conversations.map((c: any) => c.id)).toEqual(['edge', 'fresh']);
    expect(db.tables.holo_chat_messages.map((m: any) => m.id)).toEqual(['m-edge', 'm-fresh']);
  });

  it('sweeps every user, not just the one who happens to be chatting', async () => {
    const db = fakeDb({
      conversations: [
        { id: 'a', user_id: 'user-1', last_message_at: daysAgo(30) },
        { id: 'b', user_id: 'user-2', last_message_at: daysAgo(30) },
      ],
    });

    await expect(purgeExpiredConversations(now)).resolves.toBe(2);
    expect(db.tables.holo_chat_conversations).toHaveLength(0);
  });

  it('keeps a thread alive while it is still being used', async () => {
    const db = fakeDb({
      conversations: [
        // Started long ago, answered yesterday: age is measured from the last
        // message, so this is a live conversation and not an expired one.
        { id: 'ongoing', user_id: 'user-1', created_at: daysAgo(90), last_message_at: daysAgo(1) },
      ],
    });

    await expect(purgeExpiredConversations(now)).resolves.toBe(0);
    expect(db.tables.holo_chat_conversations).toHaveLength(1);
  });

  it('leaves the conversations alone when their messages cannot be deleted', async () => {
    const db = seed();
    db.failures.add('delete:holo_chat_messages');

    // Dropping the conversation anyway would strand its messages behind a row
    // that no longer exists; the next sweep retries the pair.
    await expect(purgeExpiredConversations(now)).resolves.toBe(0);
    expect(db.tables.holo_chat_conversations.map((c: any) => c.id)).toContain('old');
  });
});

describe('deleteChatHistory', () => {
  it('counts missing tables as already cleared on the very first call', async () => {
    mockFrom.mockImplementation(() => {
      const chain: any = {
        delete: () => chain,
        eq: () => chain,
        then: (resolve: any) =>
          resolve({
            data: null,
            error: { code: 'PGRST205', message: 'Could not find the table in the schema cache' },
          }),
      };
      return chain;
    });

    // The call that discovers the tables are missing used to report failure,
    // putting an error dialog in front of a user with nothing stored.
    await expect(deleteChatHistory('user-1')).resolves.toBe(true);
  });
});
