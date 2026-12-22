/**
 * Done titles per node (screen 13), read from the real EN and UA files.
 */

import en from '@/i18n/locales/en.json';
import ua from '@/i18n/locales/ua.json';
import missions from '../content/missions.json';
import { PATH_NODES, nodeById } from '../path';
import { doneTitle, missionDishKey, nodeDoneKey } from '../doneTitle';

type Dict = Record<string, unknown>;
const lookup = (d: Dict, key: string): string | undefined => {
  const v = key.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Dict)[k] : undefined), d);
  return typeof v === 'string' ? v : undefined;
};
const tFor = (d: Dict) => ({
  t: (key: string, opts: Record<string, unknown> = {}) => {
    const plural = typeof opts.count === 'number' ? lookup(d, `${key}_${opts.count === 1 ? 'one' : 'other'}`) : undefined;
    const s = plural ?? lookup(d, key) ?? key;
    return s.replace(/\{\{(\w+)\}\}/g, (_m, k) => String(opts[k] ?? ''));
  },
  exists: (key: string) => lookup(d, key) !== undefined,
});
const EN = tFor(en as Dict);
const UA = tFor(ua as Dict);

it('every lesson and unit test has its own line in EN and UA', () => {
  const nodes = PATH_NODES.filter((n) => n.kind === 'lesson' || n.kind === 'test');
  expect(nodes.length).toBeGreaterThan(10);
  for (const n of nodes) {
    expect([n.id, EN.exists(nodeDoneKey(n.id))]).toEqual([n.id, true]);
    expect([n.id, UA.exists(nodeDoneKey(n.id))]).toEqual([n.id, true]);
  }
});

it('every handwritten mission names its dish in EN and UA', () => {
  for (const m of missions as { id: string }[]) {
    expect(EN.exists(`academy.mission.${m.id}.dish`)).toBe(true);
    expect(UA.exists(`academy.mission.${m.id}.dish`)).toBe(true);
  }
  expect(missionDishKey(nodeById('u1.d7.egg'))).toBe('academy.mission.perfect_egg.dish');
});

it('a cook names the dish, rescued or cooked', () => {
  const egg = nodeById('u1.d7.egg');
  expect(doneTitle({ node: egg, rescued: 1 }, EN.t, EN.exists)).toBe('The perfect egg, rescued.');
  expect(doneTitle({ node: egg, rescued: 0 }, EN.t, EN.exists)).toBe('The perfect egg, cooked.');
  expect(doneTitle({ node: egg, rescued: 2 }, UA.t, UA.exists)).toBe('Ідеальне яйце — врятовано.');
  const streak = nodeById('u1.d3.cook');
  expect(doneTitle({ node: streak, rescued: 1, dish: 'Omelette' }, EN.t, EN.exists)).toBe('Omelette, rescued.');
  expect(doneTitle({ node: streak, rescued: 0, dish: 'Омлет' }, UA.t, UA.exists)).toBe('Омлет — готово.');
});

it('a lesson or test has its line', () => {
  expect(doneTitle({ node: nodeById('u1.d2.sort'), rescued: 0 }, EN.t, EN.exists)).toBe('Fridge or counter, sorted.');
  expect(doneTitle({ node: nodeById('u2.test'), rescued: 0 }, UA.t, UA.exists)).toBe('Тиждень 2 — повторено.');
});

it('falls back to the generic titles only when nothing names the node', () => {
  expect(doneTitle({ node: nodeById('u1.d5.rescue'), rescued: 1 }, EN.t, EN.exists)).toBe('First rescue, done.');
  expect(doneTitle({ node: nodeById('u1.d3.cook'), rescued: 2 }, EN.t, EN.exists)).toBe('2 products rescued.');
  expect(doneTitle({ node: nodeById('u1.d3.cook'), rescued: 0 }, EN.t, EN.exists)).toBe('Cooked.');
  expect(doneTitle({ node: nodeById('practice.2026-11-09.1'), rescued: 0 }, EN.t, EN.exists)).toBe('Lesson done.');
  expect(doneTitle({ node: null, rescued: 0 }, EN.t, EN.exists)).toBe('Lesson done.');
});
