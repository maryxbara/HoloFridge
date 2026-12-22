/**
 * S12: builders never draw unknown as 0, sign-out empties, coalescing keeps one
 * write per key per 60 s with the newest value, flush writes the queue.
 */
import {
  activeSlot,
  buildAppearanceSnapshot,
  buildFridgeSnapshot,
  buildKcalSnapshot,
  buildMealsSnapshot,
  buildProfileSnapshot,
  buildShoppingSnapshot,
  buildWeekSnapshot,
  daysLeft,
  firstNameOf,
  signedOutSnapshots,
  widgetGlyph,
} from '../build';
import { COALESCE_MS, clear, flush, pendingKeys, setSnapshotSinkForTests, write, type Sink } from '../snapshot';
import { copyFor, extraFor, fmtNumber, greeting, staleLine } from '../copy';
import { freshness } from '../types';

const NOW = new Date(2026, 9, 6, 12, 0, 0); // local noon, 6 Oct 2026
const opts = { now: NOW, locale: 'en', showDetails: true };

describe('builders', () => {
  it('fridge: counts items within 3 days (expired included), top 3 by urgency, names only with showDetails', () => {
    const items = [
      { name: 'Milk', expiration_date: '2026-10-07', emoji: '🥛' },
      { name: 'Yoghurt', expiration_date: '2026-10-05', emoji: '' },
      { name: 'Spinach', expiration_date: '2026-10-09', emoji: '🥬' },
      { name: 'Rice', expiration_date: '2027-01-01', emoji: '' },
      { name: 'Eggs', expiration_date: '2026-10-08' },
      { name: 'Undated', expiration_date: null },
    ];
    const s = buildFridgeSnapshot(items, opts);
    expect(s.expiring3d).toBe(4);
    expect(s.top.map((t) => t.name)).toEqual(['Yoghurt', 'Milk', 'Eggs']);
    expect(s.top[0].daysLeft).toBe(-1);
    expect(daysLeft('2026-10-09', NOW)).toBe(3);
    const hidden = buildFridgeSnapshot(items, { ...opts, showDetails: false });
    expect(hidden.expiring3d).toBe(4);
    expect(hidden.top).toEqual([]);
    expect(JSON.stringify(s)).not.toMatch(/steps|activeKcal|workout/);
  });

  it('fridge: maps catalog emoji keys to a glyph, never writes emoji_####', () => {
    expect(widgetGlyph('Feta', 'emoji_0389')).toBe('🧀');
    expect(widgetGlyph('Milk', 'emoji_0031')).toBe('🥛');
    expect(widgetGlyph('Milk', '🥛')).toBe('🥛');
    const s = buildFridgeSnapshot([
      { name: 'Feta', expiration_date: '2026-10-07', emoji: 'emoji_0389' },
      { name: 'Milk', expiration_date: '2026-10-08', emoji: 'emoji_0031' },
    ], opts);
    expect(JSON.stringify(s.top)).not.toMatch(/emoji_/);
    expect(s.top.map((t) => t.emoji)).toEqual(['🧀', '🥛']);
  });

  it('fridge: carries the total so the card can say "of 46 products"', () => {
    const s = buildFridgeSnapshot([{ name: 'Milk', expiration_date: '2026-10-07' }, { name: 'Rice', expiration_date: null }], opts);
    expect(s.total).toBe(2);
    expect(s.expiring3d).toBe(1);
  });

  it('shopping: open items lead, the latest ticked one closes the list, itemsLeft counts open only', () => {
    const listId = 'list-123';
    const s = buildShoppingSnapshot([
      { id: '1', name: 'Eggs', is_checked: false, list_id: listId },
      { id: '2', name: 'Bread', is_checked: true, list_id: listId },
      { id: '3', name: 'Lemons', is_checked: false, list_id: listId },
    ], opts);
    expect(s.itemsLeft).toBe(2);
    expect(s.first).toEqual([
      { id: '1', name: 'Eggs', checked: false },
      { id: '3', name: 'Lemons', checked: false },
      { id: '2', name: 'Bread', checked: true },
    ]);
    expect(s.listId).toBe(listId);
    const full = buildShoppingSnapshot(
      [
        ...Array.from({ length: 5 }, (_, i) => ({ id: `o${i}`, name: `Open ${i}`, is_checked: false, list_id: listId })),
        { id: 'd1', name: 'Done', is_checked: true, list_id: listId },
      ],
      opts,
    );
    expect(full.first).toHaveLength(4);
    expect(full.first.every((r) => !r.checked)).toBe(true);
    expect(buildShoppingSnapshot([{ id: 'e1', name: 'Eggs', is_checked: false, list_id: listId }], { ...opts, showDetails: false }).first).toEqual([]);
  });

  it('kcal: unknown stays null; target falls back to the goal; tier is carried; macros rounded to grams', () => {
    expect(buildKcalSnapshot(null, null, 'standard', opts)).toMatchObject({ eaten: null, target: null, remaining: null, protein: null, carbs: null, fat: null, tier: 'standard' });
    expect(buildKcalSnapshot(null, 2100, 'premium', opts)).toMatchObject({ eaten: null, target: 2100, remaining: null });
    expect(buildKcalSnapshot({ totals: { kcal: 1240.4, protein_g: 12.6, carbs_g: 93.2, fat_g: 9 }, target: 2100, remaining: 860 }, null, 'standard', opts)).toMatchObject({
      eaten: 1240, target: 2100, remaining: 860, protein: 13, carbs: 93, fat: 9,
    });
    expect(buildKcalSnapshot({ totals: { kcal: 0 }, target: 2100, remaining: null }, null, 'free', opts)).toMatchObject({ eaten: 0, remaining: 2100, tier: 'free', protein: null });
  });

  it('meals: slots in order, the active one follows the clock, titles hidden without showDetails', () => {
    const meals = [
      { slot: 'dinner' as const, title: 'Chinese cabbage stir-fry', kcal: 400.4, photo: 'abc' },
      { slot: 'breakfast' as const, title: 'Spinach eggs', kcal: 449, photo: null },
      { slot: 'lunch' as const, title: '  ', kcal: null, photo: null },
    ];
    const s = buildMealsSnapshot(meals, 'premium', opts); // noon → lunch is active, but lunch has no dish
    expect(s.slots.map((x) => x.slot)).toEqual(['breakfast', 'dinner']);
    expect(s.slots[1]).toMatchObject({ title: 'Chinese cabbage stir-fry', kcal: 400, photo: 'abc', active: false });
    expect(activeSlot(new Date(2026, 9, 6, 19))).toBe('dinner');
    expect(activeSlot(new Date(2026, 9, 6, 8))).toBe('breakfast');
    const evening = buildMealsSnapshot(meals, 'premium', { ...opts, now: new Date(2026, 9, 6, 19) });
    expect(evening.slots[1].active).toBe(true);
    const hidden = buildMealsSnapshot(meals, 'premium', { ...opts, showDetails: false });
    expect(hidden.slots.map((x) => x.title)).toEqual(['', '']);
    expect(hidden.slots.every((x) => x.photo === null)).toBe(true);
  });

  it('week: seven bars, unknown share stays null', () => {
    expect(buildWeekSnapshot(null, opts)).toMatchObject({ usedPct: null, bars: [0, 0, 0, 0, 0, 0, 0] });
    expect(buildWeekSnapshot({ usedPct: 81.6, perDay: [3, 5, 2] }, opts)).toMatchObject({ usedPct: 82, bars: [3, 5, 2, 0, 0, 0, 0] });
  });

  it('profile: first name only, never the store placeholder', () => {
    expect(buildProfileSnapshot('Mariia Baranauskas', 'premium', opts)).toMatchObject({ firstName: 'Mariia', tier: 'premium' });
    expect(firstNameOf('User')).toBe('');
    expect(firstNameOf(null)).toBe('');
    expect(buildProfileSnapshot('Mariia', 'free', { ...opts, showDetails: false }).firstName).toBe('');
  });

  it('signed-out snapshots carry nothing personal', () => {
    const s = signedOutSnapshots(NOW, 'ua');
    expect(s.fridge).toMatchObject({ signedOut: true, expiring3d: 0, total: 0, top: [] });
    expect(s.shopping).toMatchObject({ signedOut: true, itemsLeft: 0, first: [], listId: null });
    expect(s.kcal).toMatchObject({ signedOut: true, eaten: null, target: null, tier: 'free' });
    expect(s.meals).toMatchObject({ signedOut: true, slots: [] });
    expect(s.profile).toMatchObject({ signedOut: true, firstName: '' });
    expect(s.appearance).toMatchObject({ signedOut: true, appearance: 'system' });
    expect(s.rhythm).toMatchObject({ signedOut: true, owner: '', entries: [] });
    expect(Object.keys(s).sort()).toEqual(['appearance', 'fridge', 'kcal', 'meals', 'profile', 'rhythm', 'shopping', 'tonight', 'week']);
  });

  it('appearance: light and dark are carried as chosen, anything else follows the phone', () => {
    expect(buildAppearanceSnapshot('dark', NOW)).toMatchObject({ appearance: 'dark', signedOut: false });
    expect(buildAppearanceSnapshot('light', NOW).appearance).toBe('light');
    expect(buildAppearanceSnapshot('system', NOW).appearance).toBe('system');
    expect(buildAppearanceSnapshot(undefined, NOW).appearance).toBe('system');
    expect(buildAppearanceSnapshot('sepia', NOW).appearance).toBe('system');
  });
});

describe('mockup copy', () => {
  it('EN and UA exist, other locales fall back to EN; greeting follows the hour', () => {
    expect(extraFor('ua').title_use_soon).toBe('Використати скоро');
    expect(extraFor('de').title_use_soon).toBe(extraFor('en').title_use_soon);
    expect(fmtNumber(1400)).toBe('1\u202F400');
    expect(extraFor('en').kcal_of(500, 1400)).toBe('500 of 1\u202F400');
    expect(copyFor('en').days(1)).toBe('1 day');
    expect(extraFor('en').kcal).toBe('kcal');
    expect(greeting('en', 9, 'Mariia')).toBe('Good morning, Mariia');
    expect(greeting('en', 15, '')).toBe('Good afternoon');
    expect(greeting('ua', 20, 'Марія')).toBe('Доброго вечора, Марія');
    expect(extraFor('ua').left_to_buy(21)).toBe('Залишилось купити 21 позиція');
    expect(extraFor('ua').of_products(5)).toBe('з 5 продуктів');
  });
});

describe('freshness and copy', () => {
  it('stale after 6 h, dim after 24 h; copy falls back to EN', () => {
    const t0 = NOW.toISOString();
    expect(freshness(t0, NOW)).toBe('fresh');
    expect(freshness(t0, new Date(NOW.getTime() + 6 * 3600_000))).toBe('stale');
    expect(freshness(t0, new Date(NOW.getTime() + 24 * 3600_000))).toBe('dim');
    expect(staleLine('fresh', t0, 'en', NOW)).toBeNull();
    expect(staleLine('stale', t0, 'en', new Date(NOW.getTime() + 7 * 3600_000))).toBe('updated 7 h ago');
    // Every app locale has its own table; only an unknown one falls back to EN.
    expect(copyFor('ja').fridge_empty).toBe(copyFor('en').fridge_empty);
    expect(copyFor('lt').fridge_empty).not.toBe(copyFor('en').fridge_empty);
    expect(copyFor('uk').days(5)).toBe('5 днів');
    expect(copyFor('uk').days(21)).toBe('21 день');
    expect(copyFor('lt').days(21)).toBe('21 diena');
    expect(copyFor('lt').days(10)).toBe('10 dienų');
    expect(copyFor('pl').days(21)).toBe('21 dni');
    expect(copyFor('en').fridge_empty).not.toMatch(/!/);
  });
});

describe('write coalescing', () => {
  function fakeSink() {
    const writes: { key: string; json: string }[] = [];
    const reloads: string[] = [];
    const sink: Sink = { set: async (k, j) => { writes.push({ key: k, json: j }); }, reload: async (k) => { reloads.push(k); } };
    return { sink, writes, reloads };
  }
  const fridge = (n: number) => ({ fridge: { ...buildFridgeSnapshot([], opts), expiring3d: n } });

  afterEach(() => { setSnapshotSinkForTests(null); jest.useRealTimers(); });

  it('writes the first value at once, holds later ones, keeps the newest, and flushes on demand', async () => {
    jest.useFakeTimers();
    let t = 1_000_000;
    const { sink, writes, reloads } = fakeSink();
    setSnapshotSinkForTests(sink, () => t);
    await write(fridge(1));
    expect(writes).toHaveLength(1);
    expect(reloads).toEqual(['fridge']);
    t += 10_000;
    await write(fridge(2));
    t += 1_000;
    await write(fridge(3));
    expect(writes).toHaveLength(1);
    expect(pendingKeys()).toEqual(['fridge']);
    await flush();
    expect(writes).toHaveLength(2);
    expect(JSON.parse(writes[1].json).expiring3d).toBe(3);
    expect(pendingKeys()).toEqual([]);
  });

  it('the trailing write fires by itself once the window has passed', async () => {
    jest.useFakeTimers();
    let t = 5_000_000;
    const { sink, writes } = fakeSink();
    setSnapshotSinkForTests(sink, () => t);
    await write(fridge(1));
    t += 1_000;
    await write(fridge(2));
    expect(writes).toHaveLength(1);
    t += COALESCE_MS;
    await jest.advanceTimersByTimeAsync(COALESCE_MS);
    expect(writes).toHaveLength(2);
  });

  it('clear() bypasses the window and writes the signed-out state for every key', async () => {
    let t = 9_000_000;
    const { sink, writes } = fakeSink();
    setSnapshotSinkForTests(sink, () => t);
    await write(fridge(4));
    t += 1_000;
    await clear('en');
    const keys = writes.map((w) => w.key);
    expect(keys).toEqual(['fridge', 'fridge', 'shopping', 'kcal', 'meals', 'week', 'profile', 'appearance', 'rhythm', 'tonight']);
    expect(JSON.parse(writes[1].json)).toMatchObject({ signedOut: true, expiring3d: 0 });
    expect(JSON.parse(writes[3].json)).toMatchObject({ signedOut: true, eaten: null });
  });
});
