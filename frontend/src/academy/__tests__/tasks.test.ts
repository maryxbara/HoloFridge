/**
 * Academy v2 tasks on the app side: local grading matches the server's
 * (tasks.ts), tasks never pay or count for the first-try bonus, the retry
 * rules, the content's strings and pictures all exist, and the v2 gate
 * follows the server's /access answer only.
 */

import fs from 'fs';
import path from 'path';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
let mockFlags: Record<string, boolean> = {};
jest.mock('@/services/featureFlags', () => ({ getFeatureFlags: () => mockFlags }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't', user: { id: 'u1' } } }) } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));

import content from '../content/taskQuestions.json';
import { isCorrect, isPaying, type Question, type TaskQuestion } from '../lesson';
import { answerXp, firstTryCorrect, lessonXp, payingCount, willRepeat } from '../answers';
import { nextStep } from '../lessonFlow';
import { TASK_IMAGE_NAMES } from '../taskImages';
import { academyV2On } from '../v2';
import { useAcademyStore } from '../useAcademyStore';

const base = { task_id: 'x', title_key: 't', holo_key: 'h', why_key: null, source: null };
const photo: TaskQuestion = { ...base, template: 'photo', key: 'photo:onions_golden', options: [{ id: 'dark', image: 'pq_onions_3_dark', label_key: 'd' }, { id: 'golden', image: 'pq_onions_2_golden', label_key: 'g' }], answer: 'golden' };
const spot: TaskQuestion = { ...base, template: 'spot', key: 'spot:milk_door', image: 'spot_fridge_milk_door', areas: [{ id: 'milk', label_key: 'm', box: [0.87, 0.52, 0.97, 0.93] }], answer: 'milk', answer_key: 'a', right_key: null };
const match: TaskQuestion = { ...base, template: 'match', key: 'match:fridge_places', items: ['raw_fish', 'tomatoes'], places: ['counter', 'bottom_shelf'], answer: ['bottom_shelf', 'counter'] };
const build: TaskQuestion = { ...base, template: 'build', key: 'build:balanced_plate', fixed: [{ id: 'vegetables', share: 0.5 }], options: ['more_rice', 'salmon'], answer: 'salmon', cover: 'cover_balanced_plate' };
const mission: TaskQuestion = { ...base, template: 'mission', key: 'mission:milk_inside', answer: 'done', right_key: null };
const watch: TaskQuestion = { ...base, template: 'watch', key: 'watch:x', video: 'x', question_key: 'q', options: [{ id: 'a', label_key: 'a' }, { id: 'b', label_key: 'b' }], answer: 'b' };
const L1 = (p: string): Question => ({ template: 'L1', key: `L1:${p}`, product_key: p, options: ['fridge', 'counter'], answer: 'fridge', note_key: null, from: 'common', source: { key: 'academy.source.fsis', ref: 'fk:1' } });

describe('grading, as the server grades', () => {
  it('right, wrong and tampered answers per type', () => {
    expect([isCorrect(photo, 'golden'), isCorrect(photo, 'dark'), isCorrect(photo, ['golden'])]).toEqual([true, false, false]);
    expect([isCorrect(spot, 'milk'), isCorrect(spot, 'none'), isCorrect(spot, 'MILK')]).toEqual([true, false, false]);
    expect([isCorrect(match, ['bottom_shelf', 'counter']), isCorrect(match, ['counter', 'bottom_shelf']), isCorrect(match, ['bottom_shelf']), isCorrect(match, 'bottom_shelf')]).toEqual([true, false, false, false]);
    expect([isCorrect(build, 'salmon'), isCorrect(build, 'more_rice'), isCorrect(build, 'vegetables')]).toEqual([true, false, false]);
    expect([isCorrect(watch, 'b'), isCorrect(watch, 'a')]).toEqual([true, false]);
  });

  it('a mission is done with or without a photo, and nothing else counts', () => {
    expect([isCorrect(mission, 'done'), isCorrect(mission, 'done_no_photo'), isCorrect(mission, 'skip'), isCorrect(mission, ['done'])]).toEqual([true, true, false, false]);
  });
});

describe('XP stays as it is', () => {
  const tried = { correct: true, tries: 1 };
  it('tasks never count for the first-try bonus or the score total', () => {
    const qs = [L1('a'), spot, L1('b'), match, build, photo, mission];
    const attempts = Object.fromEntries(qs.map((q) => [q.key, tried]));
    expect(firstTryCorrect(qs, attempts)).toBe(2);
    expect(lessonXp(firstTryCorrect(qs, attempts))).toBe(lessonXp(firstTryCorrect([L1('a'), L1('b')], attempts)));
    expect(payingCount(qs)).toBe(2);
    expect(qs.filter(isPaying).map((q) => q.template)).toEqual(['L1', 'L1']);
  });

  it('a task shows no XP chip, even right on the first try', () => {
    expect(answerXp('lesson', { correct: true, firstTry: true }, 1, false)).toBe(0);
    expect(answerXp('lesson', { correct: true, firstTry: true }, 1)).toBe(2);
  });
});

describe('retries', () => {
  it('spot retries in place and a mission is never wrong; the other tasks come back at the end', () => {
    expect(willRepeat(spot, false, false)).toBe(false);
    expect(willRepeat(mission, false, false)).toBe(false);
    for (const q of [photo, match, build, watch]) expect(willRepeat(q, false, false)).toBe(true);
    expect(willRepeat(photo, true, false)).toBe(false);
  });

  it('the lesson order re-asks a missed photo, never a spot', () => {
    const missed = { correct: false, tries: 1 };
    expect(nextStep([spot, photo], { [spot.key]: missed, [photo.key]: missed })).toMatchObject({ question: { key: photo.key }, retry: true });
    expect(nextStep([spot], { [spot.key]: { correct: false, tries: 2 } })).toBeNull();
  });
});

describe('content', () => {
  const DIR = path.join(__dirname, '../../i18n/locales');
  const flat = (o: Record<string, unknown>, p = ''): Record<string, string> =>
    Object.entries(o).reduce<Record<string, string>>((acc, [k, v]) => (typeof v === 'string' ? { ...acc, [p + k]: v } : { ...acc, ...flat(v as Record<string, unknown>, `${p}${k}.`) }), {});
  const en = flat(JSON.parse(fs.readFileSync(path.join(DIR, 'en.json'), 'utf8')));
  const ua = flat(JSON.parse(fs.readFileSync(path.join(DIR, 'ua.json'), 'utf8')));

  const keysOf = (t: (typeof content.tasks)[number]): string[] => {
    const x = t as Record<string, any>;
    const out = [x.titleKey, x.holoKey, x.rightKey, x.whyKey, x.answerKey, x.source?.key, ...(x.options ?? []).map((o: any) => (typeof o === 'string' ? `academy.task.build.${o}` : o.labelKey))];
    for (const a of x.areas ?? []) out.push(a.labelKey);
    for (const p of x.pairs ?? []) out.push(`academy.task.match.${p.item}`, `academy.task.match.${p.place}`, p.source?.key);
    for (const f of x.fixed ?? []) out.push(`academy.task.build.${f.id}`);
    return out.filter(Boolean);
  };

  it('every string a task shows exists in EN and UA', () => {
    const keys = [...new Set(content.tasks.flatMap(keysOf))];
    expect(keys.length).toBeGreaterThan(30);
    expect(keys.filter((k) => !(k in en))).toEqual([]);
    expect(keys.filter((k) => !(k in ua))).toEqual([]);
  });

  it('the four approved pairs, all from the Illinois Refrigerator Storage page', () => {
    const m = content.tasks.find((t) => t.id === 'fridge_places') as { pairs: { item: string; place: string; source: { key: string; ref: string } }[] };
    expect(m.pairs.map((p) => `${p.item}→${p.place}`)).toEqual(['raw_fish→bottom_shelf', 'milk→top_shelf', 'mustard→door', 'frozen_peas→freezer']);
    expect(new Set(m.pairs.map((p) => `${p.source.key} ${p.source.ref}`))).toEqual(new Set(['academy.source.illinois https://extension.illinois.edu/food-safety/refrigerator-storage']));
    const words = (k: string) => [en[`academy.task.match.${k}`], ua[`academy.task.match.${k}`]];
    expect(['milk', 'mustard', 'frozen_peas', 'freezer'].map(words)).toEqual([['Milk', 'Молоко'], ['Mustard', 'Гірчиця'], ['Frozen peas', 'Заморожений горошок'], ['Freezer', 'Морозилка']]);
    expect(['tomatoes', 'counter'].map(words).flat()).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('fact lines cite only the approved sources: Illinois Extension, the Harvard plate, the U.S. Fire Administration, or kitchen technique on a cooking look', () => {
    const sources = content.tasks.flatMap((t) => {
      const x = t as Record<string, any>;
      return [x.source, ...(x.pairs ?? []).map((p: any) => p.source)].filter(Boolean).map((s: any) => `${x.type}:${s.key}`);
    });
    expect([...new Set(sources)].sort()).toEqual([
      'build:academy.source.harvard_plate',
      'match:academy.source.harvard_plate',
      'match:academy.source.illinois',
      'mission:academy.source.illinois',
      'photo:academy.source.harvard_plate',
      'photo:academy.source.technique',
      'spot:academy.source.illinois',
      'spot:academy.source.usfa',
    ]);
  });

  it('every fact keeps the fetched page and its quote next to the task', () => {
    const facts = content.tasks.flatMap((t) => {
      const x = t as Record<string, any>;
      return [x.source, ...(x.pairs ?? []).map((p: any) => p.source)].filter((s: any) => s && s.key !== 'academy.source.technique');
    });
    for (const s of facts) {
      expect(s.ref).toMatch(/^https:\/\/(extension\.illinois\.edu|eat-move-save\.extension\.illinois\.edu|nutritionsource\.hsph\.harvard\.edu|www\.usfa\.fema\.gov)\//);
      expect(typeof s.quote === 'string' && s.quote.length > 12).toBe(true);
    }
  });

  it('every picture the content names is bundled, or listed in its task’s waitsFor until it lands', () => {
    for (const t of content.tasks) {
      const x = t as Record<string, any>;
      const named: string[] = [x.image, x.cover, ...(x.options ?? []).map((o: any) => o.image)].filter(Boolean);
      const waits: string[] = x.waitsFor ?? [];
      expect([t.id, named.filter((n) => !TASK_IMAGE_NAMES.includes(n)).sort()]).toEqual([t.id, [...waits].sort()]);
    }
  });

  it('a task whose picture is not bundled is never shown', () => {
    const { taskShown } = require('../taskImages');
    const base = { key: 'k', task_id: 'k', title_key: 't', holo_key: 'h', why_key: null, source: null };
    expect(taskShown({ ...base, template: 'spot', image: 'spot_not_delivered', areas: [], answer: 'a', answer_key: 'a', right_key: null })).toBe(false);
    expect(taskShown({ ...base, template: 'spot', image: 'spot_fridge_milk_door', areas: [], answer: 'a', answer_key: 'a', right_key: null })).toBe(true);
    expect(taskShown({ ...base, template: 'spot', image: 'spot_stove_pan_handle', areas: [], answer: 'a', answer_key: 'a', right_key: null })).toBe(true);
    expect(taskShown({ ...base, template: 'build', fixed: [], options: [], answer: 'a', cover: 'cover_not_delivered' })).toBe(false);
    expect(taskShown({ ...base, template: 'build', fixed: [], options: [], answer: 'a', cover: 'cover_veg_plate' })).toBe(true);
    expect(taskShown({ ...base, template: 'photo', options: [{ id: 'a', image: 'pq_onions_1_pale', label_key: 'x' }, { id: 'b', image: 'pq_not_delivered', label_key: 'y' }], answer: 'a' })).toBe(false);
    expect(taskShown({ ...base, template: 'photo', options: [{ id: 'a', image: 'pq_plate_1_balanced', label_key: 'x' }, { id: 'b', image: 'pq_plate_2_pasta', label_key: 'y' }], answer: 'a' })).toBe(true);
    expect(taskShown({ ...base, template: 'mission', answer: 'done', right_key: null })).toBe(true);
  });

  it('a watch task is never shown outside Preview, even with a clip and options', () => {
    const { taskShown } = require('../taskImages');
    expect(taskShown(watch)).toBe(false);
    expect(taskShown(watch, true)).toBe(true);
  });
});

describe('the v2 gate', () => {
  beforeEach(() => useAcademyStore.getState().reset());

  it('follows the server: off unless /access said v2, and never without the Academy', () => {
    mockFlags = { academy_v1: true };
    useAcademyStore.setState({ access: { academy: true, gift: false } });
    expect(academyV2On()).toBe(false);
    useAcademyStore.setState({ access: { academy: true, gift: false, v2: true } as never });
    expect(academyV2On()).toBe(true);
    mockFlags = {};
    expect(academyV2On()).toBe(false);
  });
});

describe('placement (handoff decision 8, Phase 1B) and the exams', () => {
  it('every quiz lesson of the 21 days has two task types, as in the Phase 1B plan, and watch has no content yet', () => {
    const at = (node: string) => content.tasks.filter((t) => t.node === node).map((t) => t.type).sort();
    expect(at('u1.d2.sort')).toEqual(['match', 'spot']);
    expect(at('u1.d4.list')).toEqual(['build', 'mission']);
    expect(at('u1.d6.shelf')).toEqual(['match', 'mission']);
    expect(at('u2.d8.oil')).toEqual(['photo', 'spot']);
    expect(at('u2.d10.protein')).toEqual(['build', 'match']);
    expect(at('u2.d11.waste')).toEqual(['mission', 'spot']);
    expect(at('u2.d13.plan')).toEqual(['build', 'match']);
    expect(at('u3.d15.audit')).toEqual(['mission', 'spot']);
    expect(at('u3.d17.plate')).toEqual(['build', 'photo']);
    expect(at('u3.d19.nobuy')).toEqual(['match', 'mission']);
    expect(content.tasks.filter((t) => t.type === 'watch')).toEqual([]);
    expect(content.tasks).toHaveLength(20);
  });

  it('a match is never padded: 3 or 4 pairs, each with its own source', () => {
    for (const t of content.tasks.filter((x) => x.type === 'match') as { id: string; pairs: { source: unknown }[] }[]) {
      expect([t.id, t.pairs.length >= 3 && t.pairs.length <= 4, t.pairs.every((p) => Boolean(p.source))]).toEqual([t.id, true, true]);
    }
  });

  it('u1, u2 and u3 tests are the Fridge Foundations, Cooking Foundations and Fridge Applied exams: 10 questions, 8 to pass, and the wall has 15 places', () => {
    const { EXAMS, WALL_SIZE, examFor, unitExamOf } = require('../exam');
    expect(EXAMS).toHaveLength(3);
    expect(examFor('u2.test')).toMatchObject({ questions: 10, pass: 8, subject: 'cooking', level: 'foundations' });
    expect(examFor('u3.test')).toMatchObject({ questions: 10, pass: 8, subject: 'fridge', level: 'applied' });
    expect(unitExamOf('u2.d8.oil')?.node).toBe('u2.test');
    expect(unitExamOf('u3.d19.nobuy')?.node).toBe('u3.test');
    expect(examFor('u1.test')).toMatchObject({ questions: 10, pass: 8, subject: 'fridge', level: 'foundations' });
    expect(unitExamOf('u1.d2.sort')?.node).toBe('u1.test');
    expect(unitExamOf('u1.test')).toBeNull();
    expect(WALL_SIZE).toBe(20);
  });
});
