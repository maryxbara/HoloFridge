/**
 * Shopping redesign display rules: reason line priority, family line, recipe
 * grouping, and the Holo bubble rules (old week rows never dropped, red dot,
 * once a day, 3-day cooldown after dismiss).
 */

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: null }) } }));

import {
  DISMISS_COOLDOWN_MS,
  EMPTY_BUBBLE_STATE,
  canStepQuantity,
  dishEmoji,
  familyAdders,
  groupByRecipe,
  hasUnseen,
  localDay,
  markAutoShown,
  markDismissed,
  markSeen,
  parseBubbleState,
  pickDailyBubble,
  reasonKind,
  recipesCovered,
  tappedBubbles,
  type HoloBubble,
} from '../redesign';

// Same contract as `normalizeToShoppingPieces`: weight and volume always read as 1 piece.
const normalizeToShoppingPieces = (q: number, unit: string | null | undefined) => (['g', 'kg', 'ml', 'l'].includes((unit || '').toLowerCase()) ? 1 : q);

const ctx = (over: Partial<Parameters<typeof reasonKind>[1]> = {}) => ({
  isFamily: false,
  isRunningLow: () => false,
  isBoughtOften: () => false,
  holoKeys: [] as string[],
  ...over,
});

describe('reasonKind', () => {
  it('family beats recipe beats running low beats often beats Holo', () => {
    const recipeLine = { name: 'Quinoa', source: 'recipe', recipe_id: 'r1', recipe_name: 'Salmon bowl' };
    expect(reasonKind(recipeLine, ctx({ isFamily: true }))).toBe('family');
    expect(reasonKind(recipeLine, ctx({ isRunningLow: () => true }))).toBe('recipe');
    const plain = { name: 'Lemons', source: 'manual' };
    expect(reasonKind(plain, ctx({ isRunningLow: () => true, isBoughtOften: () => true }))).toBe('runningLow');
    expect(reasonKind(plain, ctx({ isBoughtOften: () => true, holoKeys: ['lemons'] }))).toBe('often');
    expect(reasonKind(plain, ctx({ holoKeys: ['lemons'] }))).toBe('holo');
    expect(reasonKind(plain, ctx())).toBe('source');
  });

  it('a recipe line without a name falls through to the source line', () => {
    expect(reasonKind({ name: 'Rice', source: 'recipe', recipe_id: 'r1', recipe_name: null }, ctx())).toBe('source');
  });
});

describe('canStepQuantity', () => {
  it('pieces step, weight and volume do not', () => {
    expect(canStepQuantity('pieces', normalizeToShoppingPieces)).toBe(true);
    expect(canStepQuantity('', normalizeToShoppingPieces)).toBe(true);
    expect(canStepQuantity('g', normalizeToShoppingPieces)).toBe(false);
    expect(canStepQuantity('ml', normalizeToShoppingPieces)).toBe(false);
  });
});

describe('familyAdders', () => {
  it('names a single member, counts several without a name', () => {
    expect(familyAdders([{ member_name: 'Lukas' }, { member_name: 'Lukas' }])).toEqual({ name: 'Lukas', total: 2 });
    expect(familyAdders([{ member_name: 'Lukas' }, { member_name: 'Ona' }])).toEqual({ name: null, total: 2 });
    expect(familyAdders([])).toEqual({ name: null, total: 0 });
  });
});

describe('dishEmoji', () => {
  it('picks the dish, not an ingredient', () => {
    expect(dishEmoji('Spanish Sardine Tomato Pasta')).toBe('🍝');
    expect(dishEmoji('Chicken noodle soup')).toBe('🍜');
    expect(dishEmoji('Tomato soup with bread')).toBe('🍲');
    expect(dishEmoji('Greek salad')).toBe('🥗');
    expect(dishEmoji('Margherita pizza')).toBe('🍕');
  });

  it('falls back to a pot of food, never the plate', () => {
    expect(dishEmoji('Grandma special')).toBe('🍲');
    expect(dishEmoji('')).toBe('🍲');
    expect(dishEmoji(null)).toBe('🍲');
  });
});

describe('groupByRecipe', () => {
  it('keeps list order, puts lines without a recipe last', () => {
    const items = [
      { id: '1', name: 'Milk', source: 'manual' },
      { id: '2', name: 'Quinoa', source: 'recipe', recipe_id: 'a', recipe_name: 'Salmon' },
      { id: '3', name: 'Parmesan', source: 'recipe', recipe_id: 'b', recipe_name: 'Pasta' },
      { id: '4', name: 'Spinach', source: 'recipe', recipe_id: 'a', recipe_name: 'Salmon' },
    ];
    const groups = groupByRecipe(items);
    expect(groups.map((g) => g.recipeId)).toEqual(['a', 'b', null]);
    expect(groups[0].items.map((i) => i.id)).toEqual(['2', '4']);
    expect(groups[2].items.map((i) => i.id)).toEqual(['1']);
    expect(recipesCovered(items)).toBe(2);
  });

  it('groups a recipe known only by name (meal plan, Holo chat) and counts every line once', () => {
    const items = [
      { id: '1', name: 'Milk', source: 'manual' },
      { id: '2', name: 'Blueberries', source: 'recipe', recipe_id: null, recipe_name: 'Pancakes' },
      { id: 'family_3', name: 'Flour', source: 'recipe', recipe_id: null, recipe_name: 'pancakes ' },
      { id: 'family_4', name: 'Quinoa', source: 'recipe', recipe_id: 'a', recipe_name: 'Salmon' },
      { id: '5', name: 'Bread', source: 'recipe', recipe_id: null, recipe_name: null },
    ];
    const groups = groupByRecipe(items);
    expect(groups.map((g) => g.key)).toEqual(['name:pancakes', 'a', null]);
    expect(groups[0]).toMatchObject({ recipeId: null, recipeName: 'Pancakes' });
    expect(groups[0].items.map((i) => i.id)).toEqual(['2', 'family_3']);
    expect(groups[2].items.map((i) => i.id)).toEqual(['1', '5']);
    expect(groups.reduce((n, g) => n + g.items.length, 0)).toBe(items.length);
  });
});

const B = (kind: HoloBubble['kind'], id = kind): HoloBubble => ({ id, kind, text: id, emoji: null, action: kind === 'budget' ? 'review' : 'add' });

describe('tappedBubbles', () => {
  it('never drops an old week row for Essentials, max three', () => {
    const all = [B('budget'), B('favourites'), B('recipe'), B('essentials')];
    expect(tappedBubbles(all).map((b) => b.kind)).toEqual(['recipe', 'favourites', 'budget']);
  });
  it('Essentials fills a free slot and goes first', () => {
    expect(tappedBubbles([B('budget'), B('favourites'), B('essentials')]).map((b) => b.kind)).toEqual(['essentials', 'favourites', 'budget']);
  });
});

describe('daily bubble + red dot', () => {
  const now = new Date(2026, 9, 9, 12, 0, 0);
  const all = [B('favourites'), B('budget'), B('essentials')];

  it('priority Essentials → Budget → Favourites, once a day', () => {
    expect(pickDailyBubble(all, EMPTY_BUBBLE_STATE, now)?.kind).toBe('essentials');
    expect(pickDailyBubble([B('favourites'), B('budget')], EMPTY_BUBBLE_STATE, now)?.kind).toBe('budget');
    const shown = markAutoShown(EMPTY_BUBBLE_STATE, now);
    expect(pickDailyBubble(all, shown, now)).toBeNull();
    const tomorrow = new Date(2026, 9, 10, 9, 0, 0);
    expect(pickDailyBubble(all, shown, tomorrow)?.kind).toBe('essentials');
  });

  it('a dismissed bubble stays away for three days', () => {
    const d = markDismissed(EMPTY_BUBBLE_STATE, 'essentials', now.getTime());
    const in2Days = new Date(now.getTime() + 2 * 24 * 3600 * 1000);
    expect(pickDailyBubble(all, d, in2Days)?.kind).toBe('budget');
    const after = new Date(now.getTime() + DISMISS_COOLDOWN_MS + 1000);
    expect(pickDailyBubble(all, d, after)?.kind).toBe('essentials');
  });

  it('red dot until every current bubble was seen', () => {
    expect(hasUnseen(all, EMPTY_BUBBLE_STATE, now.getTime())).toBe(true);
    const seen = markSeen(EMPTY_BUBBLE_STATE, all.map((b) => b.id), now.getTime());
    expect(hasUnseen(all, seen, now.getTime())).toBe(false);
    expect(hasUnseen([...all, B('recipe')], seen, now.getTime())).toBe(true);
    expect(hasUnseen([], EMPTY_BUBBLE_STATE, now.getTime())).toBe(false);
  });

  it('stored state survives a round trip and bad input', () => {
    const s = markAutoShown(markSeen(EMPTY_BUBBLE_STATE, ['a'], 5), now);
    expect(parseBubbleState(JSON.stringify(s))).toEqual(s);
    expect(parseBubbleState('{oops')).toEqual(EMPTY_BUBBLE_STATE);
    expect(parseBubbleState(null)).toEqual(EMPTY_BUBBLE_STATE);
    expect(localDay(now)).toBe('2026-10-09');
  });
});
