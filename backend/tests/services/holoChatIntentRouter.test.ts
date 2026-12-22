/**
 * Pattern-router matching rules.
 *
 * These pin the bug that made the free pipeline answer unrelated questions with
 * a slot-filling prompt: the `priority * 0.1` bonus alone reached the match
 * threshold, so the eleven priority-100 intents — every one of them an internal
 * `pending_ask_*` prompt with no patterns at all — beat the HELP fallback on any
 * text the patterns did not recognize. "Give me tips on how to shop and store
 * food" came back as "What unit?".
 */

jest.mock('../../src/utils/logger', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

interface IntentRow {
  id: string;
  intent_key: string;
  category: string;
  priority: number;
  action_type: string;
  action_payload: null;
}

interface PatternRow {
  id: string;
  intent_id: string;
  locale: string;
  match_type: string;
  pattern: string;
  weight: number;
  is_case_sensitive: boolean;
}

const db: { intents: IntentRow[]; patterns: PatternRow[] } = { intents: [], patterns: [] };

jest.mock('../../src/config/supabase', () => ({
  supabase: {
    from: jest.fn((table: string) => {
      const rows = table === 'holo_chat_intents' ? () => db.intents : () => db.patterns;
      const chain: any = {
        select: jest.fn(() => chain),
        eq: jest.fn(() => chain),
        in: jest.fn(() => chain),
        order: jest.fn(() => Promise.resolve({ data: rows(), error: null })),
        then: (resolve: (value: { data: unknown; error: null }) => unknown) =>
          resolve({ data: rows(), error: null }),
      };
      return chain;
    }),
  },
}));

import { routeIntent, clearCache } from '../../src/services/holoChatIntentRouter';

function intent(intent_key: string, priority: number): IntentRow {
  return {
    id: `intent-${intent_key}`,
    intent_key,
    category: 'test',
    priority,
    action_type: 'none',
    action_payload: null,
  };
}

function keyword(intentKey: string, pattern: string, weight: number): PatternRow {
  return {
    id: `pattern-${intentKey}-${pattern}`,
    intent_id: `intent-${intentKey}`,
    locale: 'en',
    match_type: 'keyword',
    pattern,
    weight,
    is_case_sensitive: false,
  };
}

const context = {
  user: { id: 'user-1', locale: 'en', unitSystem: 'metric' },
  inventory: {
    counts: { fridge: 0, freezer: 0, pantry: 0, longTerm: 0, total: 0 },
    expiringSoon: [],
    expired: [],
    items: [],
    itemsIndex: {},
  },
  shoppingList: { count: 0, items: [] },
} as any;

beforeEach(() => {
  clearCache();
  db.intents = [
    // The real table's priority-100 block: internal prompts, never any patterns.
    intent('pending_ask_unit', 100),
    intent('pending_ask_qty', 100),
    intent('ui_opening_recipe', 100),
    intent('help', 95),
    intent('show_expiring', 72),
    intent('storage_tips', 60),
  ];
  db.patterns = [
    keyword('help', 'what can you do,help', 15),
    keyword('show_expiring', 'expiring,expires soon', 12),
    keyword('storage_tips', 'how to store', 25),
  ];
});

describe('unrecognized messages', () => {
  it('falls back to HELP instead of answering with a slot-filling prompt', async () => {
    const match = await routeIntent(
      'Give me tips on my shopping style and how I store food so I waste less',
      'en',
      context
    );

    expect(match.intentKey).toBe('HELP');
  });

  it('never returns an internal pending_* or ui_* intent', async () => {
    const messages = [
      'Дай мені поради щодо мого стилю покупок',
      'And if I do not want to cook, just advice?',
      'tell me something interesting',
      'хочу пораду',
    ];

    for (const message of messages) {
      const match = await routeIntent(message, 'en', context);
      expect(match.intentKey).toBe('HELP');
    }
  });

  it('does not let the priority bonus alone clear the match threshold', async () => {
    // Priority 100 scores exactly 10 with no pattern hit, which used to equal
    // the threshold and win.
    db.intents = [intent('pending_ask_unit', 100)];
    db.patterns = [];

    const match = await routeIntent('anything at all', 'en', context);

    expect(match.intentKey).toBe('HELP');
    expect(match.score).toBe(0);
  });
});

describe('recognized messages', () => {
  it('still matches an intent the patterns recognize', async () => {
    const match = await routeIntent('what is expiring?', 'en', context);

    expect(match.intentKey).toBe('show_expiring');
    expect(match.score).toBeGreaterThan(0);
  });

  it('keeps the priority bonus as a tiebreaker between two pattern hits', async () => {
    // Both hit one keyword of equal weight; priority decides.
    db.patterns = [keyword('show_expiring', 'milk', 12), keyword('storage_tips', 'milk', 12)];

    const match = await routeIntent('milk', 'en', context);

    expect(match.intentKey).toBe('show_expiring');
  });

  it('routes a quick reply straight through without scoring', async () => {
    const match = await routeIntent('__qr=show_expiring', 'en', context);

    expect(match).toMatchObject({ intentKey: 'show_expiring', score: 100, explicit: true });
  });

  it('marks a scored match as not explicit', async () => {
    // The deterministic-first gate reads this to tell a tap from a guess, so a
    // guess that claimed to be explicit would skip the model on a wrong intent.
    const match = await routeIntent('what is expiring?', 'en', context);

    expect(match.explicit).toBeFalsy();
  });
});

describe('keywords are words, not runs of letters', () => {
  beforeEach(() => {
    db.intents = [intent('greeting', 100), intent('show_expiring', 72)];
    db.patterns = [keyword('greeting', 'hi,hey,hello', 10), keyword('show_expiring', 'expiring', 12)];
  });

  it('does not greet somebody who asked about chicken', async () => {
    // "hi" is inside "c(hi)cken". This answered a food-safety question with
    // "hello" for every Premium user, because the greeting was then treated as a
    // complete answer and the model was never reached.
    const match = await routeIntent('Is it safe to eat chicken from 5 days ago?', 'en', context);

    expect(match.intentKey).not.toBe('greeting');
  });

  it('does not greet somebody who asked for a high protein meal', async () => {
    // Here "hi" does start the word "(hi)gh", so a leading boundary is not
    // enough on its own — short keywords have to be the whole word.
    const match = await routeIntent('Give me a high protein meal idea', 'en', context);

    expect(match.intentKey).not.toBe('greeting');
  });

  it('still greets an actual greeting', async () => {
    for (const text of ['hi', 'Hi!', 'hey there', 'hello Holo']) {
      expect((await routeIntent(text, 'en', context)).intentKey).toBe('greeting');
    }
  });

  it('still matches a longer keyword that a suffix has grown onto', async () => {
    // Many patterns are stems standing in for a paradigm. Requiring the end of
    // the word to line up would break every inflected language we ship.
    const match = await routeIntent('what is expiring soon?', 'en', context);

    expect(match.intentKey).toBe('show_expiring');
  });

  it('matches a Cyrillic keyword on its own word boundaries', async () => {
    db.patterns = [keyword('show_expiring', 'закінчується', 12)];

    expect((await routeIntent('що закінчується?', 'uk', context)).intentKey).toBe('show_expiring');
  });
});
