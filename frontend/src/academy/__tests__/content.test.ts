/**
 * Handwritten Academy content (spec 15.2 / 22.2): the 21-day path, L7 sets,
 * fixed learn questions, Holo lines, ripeness and mission recipes, with every string key
 * present in EN (UA is pinned by i18n:lint).
 */
import { ACADEMY_GIFT_FEATURES, ACADEMY_NODE_KINDS, ACADEMY_PATH_DAYS } from '../types';
import {
  ACADEMY_LEVELS,
  ACADEMY_TASKS,
  ACADEMY_TEMPLATES,
  ACADEMY_TRACKS,
  type AcademyPath,
  type CookMission,
  type HoloLines,
  type LearnQuestion,
  type OrderSet,
  type RipenessProduct,
} from '../content/schema';
import pathJson from '../content/path.json';
import orderSets from '../content/orderSets.json';
import learnQuestions from '../content/learnQuestions.json';
import holoLines from '../content/holoLines.json';
import ripeness from '../content/ripeness.json';
import missionsJson from '../content/missions.json';
import en from '../../i18n/locales/en.json';
import ua from '../../i18n/locales/ua.json';
import { flatten } from '../../i18n/lint';

const path = pathJson as AcademyPath;
const order = orderSets as OrderSet[];
const learn = learnQuestions as LearnQuestion[];
const holo = holoLines as HoloLines;
const ripe = ripeness as RipenessProduct[];
const missions = missionsJson as CookMission[];
const enFlat = flatten(en as Record<string, unknown>);
const uaFlat = flatten(ua as Record<string, unknown>);
const FSIS = /^https:\/\/www\.fsis\.usda\.gov\//;

const keysIn = (value: unknown): string[] => {
  if (typeof value === 'string') return value.startsWith('academy.') ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(keysIn);
  if (value && typeof value === 'object') return Object.values(value).flatMap(keysIn);
  return [];
};

describe('Academy path', () => {
  it('covers 21 days with unique node ids and known kinds', () => {
    expect(path.version).toBe(1);
    expect(path.days).toBe(ACADEMY_PATH_DAYS);
    const nodes = path.units.flatMap((u) => u.nodes);
    expect(new Set(nodes.map((n) => n.id)).size).toBe(nodes.length);
    expect(new Set(nodes.filter((n) => n.kind !== 'test').map((n) => n.day))).toEqual(
      new Set(Array.from({ length: 21 }, (_, i) => i + 1)),
    );
    for (const n of nodes) {
      expect(ACADEMY_NODE_KINDS).toContain(n.kind);
      expect(ACADEMY_TRACKS).toContain(n.track);
      expect(ACADEMY_LEVELS).toContain(n.level);
      if (n.templates) for (const t of n.templates) expect(ACADEMY_TEMPLATES).toContain(t);
      if (n.task) expect(ACADEMY_TASKS).toContain(n.task);
    }
  });

  it('maps First Week fill, meet, list and rescue, and drops grow', () => {
    const ids = new Set(path.units.flatMap((u) => u.nodes.map((n) => n.id)));
    expect(ids.has(path.first_week.fill)).toBe(true);
    expect(ids.has(path.first_week.meet)).toBe(true);
    expect(ids.has(path.first_week.list)).toBe(true);
    expect(ids.has(path.first_week.rescue)).toBe(true);
    expect([...ids].some((id) => id.includes('grow'))).toBe(false);
    expect(path.units[0].nodes.find((n) => n.id === path.first_week.meet)?.day).toBe(2);
  });

  it("keeps day 8 a learn day, and days 15 and 19 on the user's own products", () => {
    const nodes = path.units.flatMap((u) => u.nodes);
    const d8 = nodes.find((n) => n.id === 'u2.d8.oil');
    expect(d8?.recipe).toBeUndefined();
    const d15 = nodes.find((n) => n.id === 'u3.d15.audit');
    expect(d15).toMatchObject({ templates: ['L2'], products: 'own', task: 'audit' });
    expect(nodes.find((n) => n.id === 'u3.d19.nobuy')?.products).toBe('own');
  });

  it('has a mission recipe for every handwritten cook day', () => {
    const ids = path.units
      .flatMap((u) => u.nodes)
      .flatMap((n) => (n.recipe?.kind === 'handwritten' ? [n.recipe.id] : []));
    expect(ids.sort()).toEqual(missions.map((m) => m.id).sort());
  });

  it('lists the four Day 21 gifts', () => {
    expect(path.gifts.map((g) => g.feature)).toEqual([...ACADEMY_GIFT_FEATURES]);
  });
});

describe('Handwritten sets', () => {
  it('has at least 12 order-the-steps sets with 3–5 steps', () => {
    expect(order.length).toBeGreaterThanOrEqual(12);
    for (const s of order) {
      expect(s.steps.length).toBeGreaterThanOrEqual(3);
      expect(s.steps.length).toBeLessThanOrEqual(5);
    }
  });

  it('has at least 30 sourced learn questions, each with one right answer', () => {
    expect(learn.length).toBeGreaterThanOrEqual(30);
    for (const q of learn) {
      expect(q.choices.filter((c) => c.correct)).toHaveLength(1);
      expect(q.source_ref.length).toBeGreaterThan(0);
      if (q.source === 'usda_fsis') {
        expect(q.source_ref).toMatch(FSIS);
        expect(q.sourceKey).toBe('academy.source.usda_fsis');
      } else {
        expect(q.source_ref).toBe('Kitchen technique');
        expect(q.sourceKey).toBe('academy.source.technique');
      }
    }
  });

  it('has about 40 Holo lines and 13 ripeness products', () => {
    expect(holo.lesson.length + holo.cook.length).toBeGreaterThanOrEqual(40);
    expect(ripe).toHaveLength(13);
    expect(ripe.map((p) => p.product_key)).toEqual([
      'avocado', 'banana', 'tomato', 'pears', 'mango', 'kiwi', 'peach', 'melon',
      'plums', 'apricots', 'nectarines', 'papaya', 'cat_plantains',
    ]);
    for (const p of ripe) {
      expect(p.sourceKey).toBe('academy.source.kitchen_guide');
      expect(p.stages.map((s) => s.id)).toEqual(['hard', 'ripe', 'soft']);
    }
  });

  it('describes ripeness by its signs, with no numbers', () => {
    for (const p of ripe) {
      for (const s of p.stages) {
        expect(enFlat[s.hintKey]).not.toMatch(/\d/);
        expect(uaFlat[s.hintKey]).not.toMatch(/\d/);
      }
    }
  });

  it('writes 5 mission recipes of 3–6 steps, with allergens and an FSIS safety step', () => {
    const allergyKeys = Object.keys((en as { profile: { allergiesList: object } }).profile.allergiesList);
    expect(missions).toHaveLength(5);
    for (const m of missions) {
      expect(m.steps.length).toBeGreaterThanOrEqual(3);
      expect(m.steps.length).toBeLessThanOrEqual(6);
      expect(m.contains.length).toBeGreaterThan(0);
      for (const a of m.contains) expect(allergyKeys).toContain(a);
      expect(m.steps.some((s) => s.source_ref && FSIS.test(s.source_ref))).toBe(true);
      for (const s of m.steps) if (s.source_ref) expect(s.source_ref).toMatch(FSIS);
    }
  });

  it('cooks eggs until the white and yolk are firm', () => {
    const eggKeys = Object.keys(enFlat).filter((k) =>
      /^academy\.(order\.(omelette|poached_egg)|mission\.perfect_egg|holo\.cook_egg|learn\.egg_)/.test(k),
    );
    expect(eggKeys.length).toBeGreaterThan(0);
    for (const k of eggKeys) expect(enFlat[k]).not.toMatch(/\b(soft|runny)\b/i);
  });
});

describe('Copy keys', () => {
  it('every content key exists in EN', () => {
    const missing = [...new Set(keysIn([path, order, learn, holo, ripe, missions]))].filter((k) => !(k in enFlat)).sort();
    expect(missing).toEqual([]);
  });

  it('has no rhythm or rest-day copy', () => {
    expect(Object.keys(enFlat).filter((k) => /^academy\.(rhythm|rest)\./.test(k))).toEqual([]);
  });
});
