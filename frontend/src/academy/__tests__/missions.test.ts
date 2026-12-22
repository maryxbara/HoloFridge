/**
 * Cook missions (spec 8): every cook node has a source, "From your fridge"
 * lists only real stock matched by catalog key, "ends soon" is 3 days, and a
 * recipe that uses the soonest-ending product is picked first.
 */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() }, getFullImageUrl: (u: string) => u, getCoverThumbnailImageUrl: (u: string) => u }));
jest.mock('@/utils/productIcons', () => ({ getProductIcon: () => '•' }));

import { PATH_NODES } from '../path';
import { STREAK_REWARDS } from '@/streak/rewards';
import { RANK_RECIPES } from '@/achievements/rankRecipes';
import { cookLines, cookXp, fridgeRows, handwrittenMission, holoLineFor, missionSource, rankRecipeId, rankSuggestions, recipeMission, type Mission } from '../missions';
import type { InventoryItem } from '@/store/useInventoryStore';

const NOW = new Date('2026-11-09T10:00:00');
const item = (id: string, name: string, expires: string | null, extra: Partial<InventoryItem> = {}): InventoryItem =>
  ({ id, user_id: 'u1', name, category: 'dairy', location: 'fridge', quantity: 2, unit: 'pcs', is_open: false, expiration_date: expires, price_per_unit: null, use_first_score: 0, created_at: '', updated_at: '', ...extra }) as InventoryItem;

describe('missionSource', () => {
  it('gives every cook node except the fill task a mission', () => {
    const cooks = PATH_NODES.filter((n) => n.kind === 'cook');
    const kinds = Object.fromEntries(cooks.map((n) => [n.id, missionSource(n, new Set(), 1).kind]));
    expect(kinds).toEqual({
      'u1.d1.fill': 'none',
      'u1.d3.cook': 'recipe',
      'u1.d5.rescue': 'suggestions',
      'u1.d7.egg': 'handwritten',
      'u2.d9.onion': 'handwritten',
      'u2.d12.sauce': 'handwritten',
      'u2.d14.cook': 'recipe',
      'u3.d16.three': 'suggestions',
      'u3.d18.dough': 'handwritten',
      'u3.d20.prep': 'handwritten',
      'u3.d21.dish': 'recipe',
    });
    for (const n of cooks) {
      const s = missionSource(n, new Set(), 1);
      if (s.kind === 'handwritten') expect(handwrittenMission(s.id)?.steps.length).toBeGreaterThan(3);
    }
  });

  it('takes the diet-safe streak recipe when the main one clashes', () => {
    const d3 = PATH_NODES.find((n) => n.id === 'u1.d3.cook')!;
    const day3 = STREAK_REWARDS.find((r) => r.day === 3)!;
    expect(missionSource(d3, new Set(), 1)).toEqual({ kind: 'recipe', recipeId: day3.id });
    expect(missionSource(d3, new Set(['eggs']), 1)).toEqual({ kind: 'recipe', recipeId: day3.safeId });
  });

  it('gives day 21 the recipe kept for the rank, the first one before Commis', () => {
    expect(rankRecipeId(1, new Set())).toBe(RANK_RECIPES[0].id);
    expect(rankRecipeId(20, new Set())).toBe(RANK_RECIPES[RANK_RECIPES.length - 1].id);
    const id = (rank: string) => RANK_RECIPES.find((r) => r.rank === rank)!.id;
    expect([1, 2, 3, 4, 5, 7, 8, 11, 12, 19, 20].map((l) => rankRecipeId(l, new Set()))).toEqual([
      id('commis'), id('commis'), id('commis'), id('commis'), id('line_cook'), id('line_cook'), id('sous_chef'), id('sous_chef'), id('chef_de_cuisine'), id('chef_de_cuisine'), id('chef_de_cuisine'),
    ]);
  });
});

describe('recipeMission', () => {
  it('walks the recipe steps and keeps no recipe without steps', () => {
    const m = recipeMission({ id: 'r1', title: 'Soup', cook_time: 20, prep_time: 5, servings: 2, ingredients: [{ name: 'Carrots', quantity: 2, unit: 'pcs' }], instructions: ['Chop the carrots.', 'Simmer them.'] });
    expect(m).toMatchObject({ id: 'recipe:r1', recipeId: 'r1', title: 'Soup', minutes: 25, ingredients: [{ text: 'Carrots' }], steps: [{ text: 'Chop the carrots.' }, { text: 'Simmer them.' }] });
    expect(recipeMission({ id: 'r2', title: 'Empty', servings: 1, ingredients: [], instructions: [] })).toBeNull();
  });
});

describe('fridgeRows', () => {
  const egg = handwrittenMission('perfect_egg')!;
  it('lists the soonest-ending matching item, and marks 3 days as ending soon', () => {
    const items = [item('a', 'Eggs L', '2026-11-20'), item('b', 'Free range eggs', '2026-11-10'), item('c', 'Milk', '2026-11-10'), item('d', 'Old eggs', '2026-11-01', { quantity: 0 })];
    const keys = new Map([['Eggs L', 'eggs'], ['Free range eggs', 'eggs'], ['Milk', 'milk'], ['Old eggs', 'eggs']]);
    const rows = fridgeRows(egg, items, keys, NOW);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ ingredient: 0, item: { id: 'b' }, days: 1, endsSoon: true });
    expect(fridgeRows(egg, [item('a', 'Eggs L', '2026-11-20')], keys, NOW)[0].endsSoon).toBe(false);
    expect(fridgeRows(egg, items, new Map(), NOW)).toEqual([]);
  });

  it('calls a row a rescue exactly as the Rescue mission does: today to the day after, not past, not frozen', () => {
    const keys = new Map([['Eggs', 'eggs']]);
    const row = (expires: string, extra: Partial<InventoryItem> = {}) => fridgeRows(egg, [item('e', 'Eggs', expires, extra)], keys, NOW)[0];
    expect(['2026-11-09', '2026-11-10', '2026-11-11'].map((d) => row(d).rescue)).toEqual([true, true, true]);
    expect(row('2026-11-12')).toMatchObject({ days: 3, endsSoon: true, rescue: false });
    expect(row('2026-11-08')).toMatchObject({ days: -1, rescue: false });
    expect(row('2026-11-10', { location: 'freezer' }).rescue).toBe(false);
    expect(row('2026-11-20').rescue).toBe(false);
  });

  it('puts the recipe using the soonest-ending product first', () => {
    const soup: Mission = { id: 'recipe:soup', title: 'Soup', minutes: 20, ingredients: [{ text: 'carrot' }], steps: [{ text: 'x' }] };
    const salad: Mission = { id: 'recipe:salad', title: 'Salad', minutes: 5, ingredients: [{ text: 'spinach' }], steps: [{ text: 'x' }] };
    const pasta: Mission = { id: 'recipe:pasta', title: 'Pasta', minutes: 15, ingredients: [{ text: 'flour' }], steps: [{ text: 'x' }] };
    const items = [item('c', 'Carrots', '2026-11-12'), item('s', 'Spinach', '2026-11-10')];
    const keys = new Map([['carrot', 'carrots'], ['spinach', 'spinach'], ['flour', 'flour'], ['Carrots', 'carrots'], ['Spinach', 'spinach']]);
    expect(rankSuggestions([pasta, soup, salad], items, keys, NOW).map((m) => m.id)).toEqual(['recipe:salad', 'recipe:soup', 'recipe:pasta']);
  });
});

describe('copy and XP', () => {
  it('leads with the mission’s own Holo line, then a stable line per step', () => {
    const egg = handwrittenMission('perfect_egg')!;
    const lines = ['a', 'b', 'c'];
    expect(holoLineFor(egg, 0, lines)).toBe('academy.holo.cook_egg');
    expect(holoLineFor(egg, 2, lines)).toBe(holoLineFor(egg, 2, lines));
  });

  it('never mentions the photo in 1.3, where the Photo button is hidden', () => {
    const all: string[] = require('../content/holoLines.json').cook;
    expect(all).toContain('academy.holo.cook_photo');
    const lines = cookLines(all);
    expect(lines).not.toContain('academy.holo.cook_photo');
    expect(lines).toHaveLength(all.length - 1);
  });

  it('pays 25 plus 5 a rescue, at most 15 extra', () => {
    expect([0, 1, 3, 9].map(cookXp)).toEqual([25, 30, 40, 40]);
  });
});
