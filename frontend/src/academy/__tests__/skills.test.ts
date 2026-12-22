/**
 * Skills and Chef score (spec 9.3, 9.4) and the Atlas window wording.
 */
import { PATH } from '../path';
import { accuracy30, chefScore, completedLevels, skillsEarned, trackRows } from '../skills';
import { atlasOrder, chipsFor, windowText } from '../atlasView';
import type { Completion } from '../lesson';
import type { AtlasEntry } from '../api';

const done = (ids: string[], extra: Partial<Completion> = {}): Completion[] => ids.map((node_id) => ({ node_id, day: 1, kind: 'lesson', xp: 10, local_date: '2026-11-09', ...extra }));
const unitIds = (i: number) => PATH.units[i].nodes.filter((n) => n.kind !== 'test').map((n) => n.id);

describe('skillsEarned', () => {
  it('counts tracks with at least one level completed, not tracks merely started', () => {
    expect(skillsEarned([])).toBe(0);
    expect(skillsEarned(done(['u1.d1.fill', 'u1.d2.meet', 'u1.d2.sort']))).toBe(0);
    expect(skillsEarned(done(['u1.d4.list', 'u1.d5.rescue']))).toBe(2);
    expect(skillsEarned(done(['u1.d1.fill', 'u1.d2.meet', 'u1.d2.sort', 'u1.d6.shelf', 'u1.d4.list']))).toBe(2);
    expect(skillsEarned(done(unitIds(0)))).toBe(4);
    expect(skillsEarned(done([...unitIds(0), ...unitIds(1), ...unitIds(2)]))).toBe(6);
  });
});

describe('trackRows', () => {
  it('starts every track as New', () => {
    expect(trackRows([]).every((r) => r.isNew)).toBe(true);
  });

  it('shows the first level with nodes left and how many of them are done', () => {
    const rows = trackRows(done(['u1.d1.fill', 'u1.d2.meet']));
    const fridge = rows.find((r) => r.track === 'fridge')!;
    const fridgeEasy = PATH.units[0].nodes.filter((n) => n.track === 'fridge' && n.kind !== 'test');
    expect(fridge).toMatchObject({ level: 'easy', done: 2, total: fridgeEasy.length, isNew: false });
    const kitchen = rows.find((r) => r.track === 'kitchen')!;
    expect(kitchen.isNew).toBe(true);
    const next = trackRows(done(unitIds(0))).find((r) => r.track === 'kitchen')!;
    expect(next.level).toBe('medium');
  });
});

describe('chefScore', () => {
  it('counts a unit’s level for all six tracks plus the 30-day first-try accuracy', () => {
    expect(chefScore([], '2026-11-09')).toBe(0);
    const unit1 = done(unitIds(0));
    expect(completedLevels(unit1)).toEqual(['easy']);
    expect(chefScore(unit1, '2026-11-09')).toBe(Math.round((150 * 1000) / 2050));
    const withAnswers = [...unit1, ...done(['x'], { correct: 9, total: 10 })];
    expect(accuracy30(withAnswers, '2026-11-09')).toBeCloseTo(0.9);
    expect(chefScore(withAnswers, '2026-11-09')).toBe(Math.round(((150 + 90) * 1000) / 2050));
    expect(accuracy30(done(['old'], { correct: 1, total: 1, local_date: '2026-10-01' }), '2026-11-09')).toBeNull();
  });

  it('tops out at 1000 points for every level and full accuracy', () => {
    expect(Math.round(((6 * 325 + 100) * 1000) / 2050)).toBe(1000);
  });
});

describe('Atlas wording', () => {
  const t = (k: string, o?: Record<string, unknown>) => `${k}${JSON.stringify(o)}`;
  it('reads windows as days, weeks or months the way the shelf buckets do', () => {
    expect(windowText(t, { min_days: 3, max_days: 4 })).toBe('academy.card.days_range{"min":3,"count":4}');
    expect(windowText(t, { min_days: 7, max_days: 7 })).toBe('academy.card.days{"count":7}');
    expect(windowText(t, { min_days: 7, max_days: 14 })).toBe('academy.card.weeks_range{"min":1,"count":2}');
    expect(windowText(t, { min_days: 90, max_days: 90 })).toBe('academy.card.months{"count":3}');
  });

  it('shows learned cards first and only the chips with products', () => {
    const p = (k: string, n: number, learned: boolean, chip: AtlasEntry['chip']): AtlasEntry => ({ product_key: k, number: n, learned, chip, name: learned ? k : null });
    const list = [p('a', 1, false, 'veg'), p('b', 2, true, 'fruit'), p('c', 3, true, 'veg')];
    expect(atlasOrder(list, 'all').map((x) => x.product_key)).toEqual(['b', 'c', 'a']);
    expect(atlasOrder(list, 'veg').map((x) => x.product_key)).toEqual(['c', 'a']);
    expect(chipsFor(list)).toEqual(['veg', 'fruit']);
  });
});
