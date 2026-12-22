/**
 * Widget layout logic: registry parity with the plan (B5.2), default layouts
 * per tier (D1, Q12), reorder / resize / add / remove, downgrade keeps locked
 * widgets, and the two-column grid packing.
 */

import {
  addWidget,
  editRows,
  gridRows,
  isLocked,
  more,
  moveWidget,
  normalizeLayout,
  onHome,
  removeWidget,
  reorderHome,
  reorderRows,
  sameLayout,
  setRowOn,
  toggleSize,
  withHomeBlocks,
} from '../layout';
import { CURRENT_PHASE, WIDGETS, defaultLayout, visibleWidgetKeys, type UserWidget } from '../registry';

describe('registry', () => {
  it('matches plan B5.2', () => {
    expect(WIDGETS).toEqual({
      fridge: { minTier: 'free', sizes: ['small', 'large'], phase: 1 },
      kcal: { minTier: 'free', sizes: ['small', 'large'], phase: 1 },
      activity: { minTier: 'free', sizes: ['small', 'large'], phase: 1, requires: ['health_consent'] },
      shopping: { minTier: 'free', sizes: ['small', 'large'], phase: 1 },
      recipes: { minTier: 'free', sizes: ['small', 'large'], phase: 1 },
      meal_plan: { minTier: 'free', sizes: ['large'], phase: 1 },
      // 12 Oct: one Analytics widget (Fridge · Kcal · Shopping · Recipes), large only.
      analytics: { minTier: 'free', sizes: ['large'], phase: 1 },
      water: { minTier: 'standard', sizes: ['small'], phase: 2 },
      weight: { minTier: 'standard', sizes: ['small'], phase: 2 },
      sleep: { minTier: 'premium', sizes: ['small', 'large'], phase: 3 },
      // Coach space (coach_space flag): hidden while the flag is off.
      coach_workout: { minTier: 'free', sizes: ['small'], phase: 1 },
      coach_meals: { minTier: 'free', sizes: ['small'], phase: 1 },
      coach_session: { minTier: 'free', sizes: ['small'], phase: 2 },
      coach_progress: { minTier: 'free', sizes: ['small'], phase: 1 },
      my_coach: { minTier: 'free', sizes: ['small'], phase: 1 },
      // Home v3: Home's own blocks, ordered and switched like the widgets.
      academy: { minTier: 'free', sizes: ['large'], phase: 1, block: true },
      today: { minTier: 'free', sizes: ['large'], phase: 1, block: true },
      coach: { minTier: 'free', sizes: ['large'], phase: 1, block: true },
      use_soon: { minTier: 'free', sizes: ['large'], phase: 1, block: true },
    });
    expect(CURRENT_PHASE).toBe(1);
    // 'analytics_widget' is on by default (20261012160000 turns it on on the server too).
    expect(visibleWidgetKeys()).toEqual(['fridge', 'kcal', 'activity', 'shopping', 'recipes', 'meal_plan', 'analytics', 'academy', 'today', 'coach', 'use_soon']);
  });

  it("a stored 'fridge_analytics' row is dropped and an old small Analytics row becomes large (12 Oct)", () => {
    expect(
      normalizeLayout([
        { widget_key: 'fridge_analytics' as any, position: 0, enabled: true, size: 'large' },
        { widget_key: 'analytics', position: 1, enabled: true, size: 'small' },
      ]),
    ).toEqual([{ widget_key: 'analytics', position: 0, enabled: true, size: 'large' }]);
  });

  it('default layouts: every plan starts with the same four cards (calmer Home, 15 Dec): Holo Academy, Fridge, Meal plan, Kcal', () => {
    expect(defaultLayout('free')).toEqual(defaultLayout('premium'));
    expect(defaultLayout('standard')).toEqual(defaultLayout('premium'));
    expect(defaultLayout('free').map((w) => `${w.widget_key}:${w.size}`)).toEqual(['academy:large', 'fridge:large', 'meal_plan:large', 'kcal:large']);
    expect(defaultLayout('free').map((w) => w.position)).toEqual([0, 1, 2, 3]);
  });
});

// The 16 Nov Home (saved by many people before the five-card default), kept as the fixture for the block and edit cases.
const v3Home = (): UserWidget[] =>
  (['fridge:large', 'academy:large', 'recipes:small', 'shopping:small', 'today:large', 'coach:large', 'analytics:large'] as const).map((e, i) => {
    const [k, size] = e.split(':');
    return { widget_key: k as UserWidget['widget_key'], position: i, enabled: true, size: size as UserWidget['size'] };
  });

// The pre-S15 Standard layout, kept as the edit fixture so the ordering cases stay readable.
const standard: UserWidget[] = [
  { widget_key: 'fridge', position: 0, enabled: true, size: 'large' },
  { widget_key: 'shopping', position: 1, enabled: true, size: 'small' },
  { widget_key: 'kcal', position: 2, enabled: true, size: 'small' },
];

describe('normalizeLayout', () => {
  it('drops unknown and later-phase keys, duplicates, and renumbers', () => {
    const out = normalizeLayout([
      { widget_key: 'shopping', position: 5, enabled: true, size: 'small' },
      { widget_key: 'water' as any, position: 1, enabled: true, size: 'small' },
      { widget_key: 'unicorn' as any, position: 0, enabled: true, size: 'small' },
      { widget_key: 'fridge', position: 2, enabled: true, size: 'huge' as any },
      { widget_key: 'fridge', position: 3, enabled: true, size: 'small' },
    ]);
    expect(out).toEqual([
      { widget_key: 'fridge', position: 0, enabled: true, size: 'small' },
      { widget_key: 'shopping', position: 1, enabled: true, size: 'small' },
    ]);
    expect(normalizeLayout(null)).toEqual([]);
  });
});

describe('edits', () => {
  it('move up / move down swap neighbours and stop at the edges', () => {
    expect(onHome(moveWidget(standard, 'kcal', -1)).map((w) => w.widget_key)).toEqual(['fridge', 'kcal', 'shopping']);
    expect(onHome(moveWidget(standard, 'fridge', -1)).map((w) => w.widget_key)).toEqual(['fridge', 'shopping', 'kcal']);
    expect(onHome(moveWidget(standard, 'kcal', 1)).map((w) => w.widget_key)).toEqual(['fridge', 'shopping', 'kcal']);
  });

  it('reorderHome applies a drag result and keeps disabled rows after', () => {
    const withDisabled: UserWidget[] = [...standard, { widget_key: 'recipes', position: 3, enabled: false, size: 'small' }];
    const out = reorderHome(withDisabled, ['kcal', 'shopping', 'fridge']);
    expect(out.map((w) => `${w.widget_key}:${w.enabled}`)).toEqual(['kcal:true', 'shopping:true', 'fridge:true', 'recipes:false']);
    expect(out.map((w) => w.position)).toEqual([0, 1, 2, 3]);
  });

  it('toggleSize flips where two sizes exist and leaves single-size widgets alone', () => {
    expect(toggleSize(standard, 'fridge')[0].size).toBe('small');
    expect(toggleSize(toggleSize(standard, 'fridge'), 'fridge')[0].size).toBe('large');
    const withMealPlan = [...standard, { widget_key: 'meal_plan' as const, position: 4, enabled: true, size: 'large' as const }];
    // meal_plan only comes in large; nothing to flip.
    expect(toggleSize(withMealPlan, 'meal_plan').find((w) => w.widget_key === 'meal_plan')?.size).toBe('large');
  });

  it('remove keeps the row disabled so size survives a re-add; add appends at the end', () => {
    const removed = removeWidget(standard, 'fridge');
    expect(onHome(removed).map((w) => w.widget_key)).toEqual(['shopping', 'kcal']);
    expect(removed.find((w) => w.widget_key === 'fridge')).toMatchObject({ enabled: false, size: 'large', position: 2 });
    expect(more(removed)).toEqual(['fridge', 'activity', 'recipes', 'meal_plan', 'analytics', 'academy', 'today', 'coach', 'use_soon']);

    const readded = addWidget(removed, 'fridge');
    expect(onHome(readded).map((w) => `${w.widget_key}:${w.size}`)).toEqual(['shopping:small', 'kcal:small', 'fridge:large']);

    const fresh = addWidget(standard, 'recipes');
    expect(onHome(fresh).at(-1)).toEqual({ widget_key: 'recipes', position: 3, enabled: true, size: 'small' });
    expect(addWidget(standard, 'sleep')).toEqual(standard);
  });

  it('sameLayout compares structurally', () => {
    expect(
      sameLayout(
        standard,
        standard.map((w) => ({ ...w })),
      ),
    ).toBe(true);
    expect(sameLayout(v3Home(), v3Home())).toBe(true);
    expect(sameLayout(standard, moveWidget(standard, 'kcal', -1))).toBe(false);
  });
});

describe('downgrade', () => {
  it('keeps the layout; Phase 1 widgets stay unlocked on every plan', () => {
    const premium = v3Home();
    expect(onHome(premium)).toHaveLength(7);
    expect(
      onHome(premium)
        .filter((w) => isLocked(w.widget_key, 'free'))
        .map((w) => w.widget_key),
    ).toEqual([]);
    expect(
      onHome(premium)
        .filter((w) => isLocked(w.widget_key, 'standard'))
        .map((w) => w.widget_key),
    ).toEqual([]);
    // Home v3: Kcal, Activity, Meal plan and Use soon start off; Edit Home switches them on.
    expect(more(premium)).toEqual(['kcal', 'activity', 'meal_plan', 'use_soon']);
  });
});

const keys = (layout: UserWidget[]) => onHome(layout).map((w) => w.widget_key);
// A stored pre-v3 layout: the old default six, Analytics added, Meal plan switched off.
const stored: UserWidget[] = [
  { widget_key: 'fridge', position: 0, enabled: true, size: 'large' },
  { widget_key: 'kcal', position: 1, enabled: true, size: 'small' },
  { widget_key: 'activity', position: 2, enabled: true, size: 'small' },
  { widget_key: 'recipes', position: 3, enabled: true, size: 'small' },
  { widget_key: 'shopping', position: 4, enabled: true, size: 'small' },
  { widget_key: 'analytics', position: 5, enabled: true, size: 'large' },
  { widget_key: 'meal_plan', position: 6, enabled: false, size: 'large' },
];

describe('Home v3 blocks', () => {
  it('withHomeBlocks puts Academy first, Today and Coach after Recipes · Shopping, and keeps every stored row as it was', () => {
    const out = withHomeBlocks(stored);
    expect(keys(out)).toEqual(['academy', 'fridge', 'kcal', 'activity', 'recipes', 'shopping', 'today', 'coach', 'analytics']);
    expect(out.find((w) => w.widget_key === 'meal_plan')).toMatchObject({ enabled: false });
    expect(out.map((w) => w.position)).toEqual(out.map((_, i) => i));
  });

  it('withHomeBlocks leaves a switched-off block off, an empty layout empty, and a v3 layout untouched', () => {
    const off = withHomeBlocks(setRowOn(withHomeBlocks(stored), ['today'], false));
    expect(keys(off)).not.toContain('today');
    expect(off.find((w) => w.widget_key === 'today')).toMatchObject({ enabled: false });
    expect(withHomeBlocks([])).toEqual([]);
    expect(withHomeBlocks(v3Home())).toEqual(v3Home());
  });

  it('withHomeBlocks goes after Fridge when Recipes and Shopping are off', () => {
    const fridgeOnly: UserWidget[] = [
      { widget_key: 'fridge', position: 0, enabled: true, size: 'large' },
      { widget_key: 'analytics', position: 1, enabled: true, size: 'large' },
    ];
    expect(keys(withHomeBlocks(fridgeOnly))).toEqual(['academy', 'fridge', 'today', 'coach', 'analytics']);
  });

  it('editRows lists Home in order with Recipes · Shopping as one row, then the rest off', () => {
    expect(editRows(v3Home())).toEqual([
      { id: 'fridge', keys: ['fridge'], on: true },
      { id: 'academy', keys: ['academy'], on: true },
      { id: 'recipes', keys: ['recipes', 'shopping'], on: true },
      { id: 'today', keys: ['today'], on: true },
      { id: 'coach', keys: ['coach'], on: true },
      { id: 'analytics', keys: ['analytics'], on: true },
      { id: 'use_soon', keys: ['use_soon'], on: false },
      { id: 'meal_plan', keys: ['meal_plan'], on: false },
      { id: 'kcal', keys: ['kcal'], on: false },
      { id: 'activity', keys: ['activity'], on: false },
    ]);
  });

  it('setRowOn switches the pair together, appends on, and is a no-op for the state it already has', () => {
    const base = v3Home();
    const pairOff = setRowOn(base, ['recipes', 'shopping'], false);
    expect(keys(pairOff)).toEqual(['fridge', 'academy', 'today', 'coach', 'analytics']);
    expect(keys(setRowOn(pairOff, ['recipes', 'shopping'], true))).toEqual(['fridge', 'academy', 'today', 'coach', 'analytics', 'recipes', 'shopping']);
    expect(keys(setRowOn(base, ['use_soon'], true)).at(-1)).toBe('use_soon');
    expect(setRowOn(base, ['fridge'], true)).toEqual(base);
  });

  it('reorderRows applies a drag and keeps the pair together', () => {
    const rows = editRows(v3Home());
    const dragged = [rows[3], rows[0], rows[1], rows[2], rows[4], rows[5], ...rows.slice(6)];
    expect(keys(reorderRows(v3Home(), dragged))).toEqual(['today', 'fridge', 'academy', 'recipes', 'shopping', 'coach', 'analytics']);
  });
});

describe('gridRows', () => {
  it('pairs small widgets and gives large ones a full row', () => {
    const rows = gridRows([
      { k: 'a', size: 'small' as const },
      { k: 'b', size: 'small' as const },
      { k: 'c', size: 'small' as const },
      { k: 'd', size: 'large' as const },
      { k: 'e', size: 'small' as const },
    ]);
    expect(rows.map((r) => r.map((x) => x.k))).toEqual([['a', 'b'], ['c'], ['d'], ['e']]);
    expect(gridRows([])).toEqual([]);
  });
});
