/**
 * Academy v2 tasks and the level exam: the backend copy of taskQuestions.json
 * matches the app's, the content passes its check (sourced fact lines, one
 * right answer, shipped images), the flag off leaves every lesson exactly as
 * in v1, and every task type grades right and wrong on the server.
 */
import fs from 'node:fs';
import path from 'node:path';
import { PATH, TASK_CONTENT, type TaskFile } from '../../src/academy/content/appContent';
import { buildFactIndex, generateLesson, isCorrect, questionFromKey, type Question } from '../../src/academy/content/generate';
import { localSources } from '../../src/academy/content/localFacts';
import { taskCheck } from '../../src/academy/content/taskCheck';
import { examFor, examTasks, interleave, isPayingKey, lessonTasks, taskForKey, taskQuestion, taskReady, type TaskQuestion } from '../../src/academy/content/tasks';

const root = path.join(__dirname, '../../..');
const readJson = (rel: string) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
const { rows, common } = localSources(path.join(root, 'backend/src/data/foodkeeper-v128.json'), path.join(root, 'backend/src/data/academy-fdc-snapshot.json'));
const index = buildFactIndex(rows, common);
const nodes = PATH.units.flatMap((u) => u.nodes);
const node = (id: string) => nodes.find((n) => n.id === id)!;
const USER = '00000000-0000-4000-8000-000000000001';
const lesson = (id: string, v2: boolean, date = '2026-11-10') => generateLesson({ node: node(id), userId: USER, date, index, inventory: [], v2 }).questions;
const images = new Set(fs.readdirSync(path.join(root, 'frontend/src/assets/academy/tasks')).map((f) => f.replace(/\.jpg$/, '')));
const clone = (): TaskFile => JSON.parse(JSON.stringify(TASK_CONTENT));
const task = (id: string) => TASK_CONTENT.tasks.find((t) => t.id === id)!;
const seq = (() => {
  let i = 0;
  return () => ((i = (i + 7) % 10) + 0.5) / 10;
})();

describe('task content copy', () => {
  it('matches the app file byte for byte in content', () => {
    expect(TASK_CONTENT).toEqual(readJson('frontend/src/academy/content/taskQuestions.json'));
  });

  it('passes the content check', () => {
    const report = taskCheck(TASK_CONTENT, nodes, images);
    expect(report.errors).toEqual([]);
    expect(report.counts).toEqual({ photo: 2, spot: 4, match: 5, build: 4, mission: 5, watch: 0 });
  });

  it('places the tasks as approved', () => {
    expect(TASK_CONTENT.tasks.map((t) => [t.type, t.node])).toEqual([
      ['spot', 'u1.d2.sort'],
      ['match', 'u1.d2.sort'],
      ['build', 'u1.d4.list'],
      ['mission', 'u1.d6.shelf'],
      ['photo', 'u2.d8.oil'],
      ['mission', 'u1.d4.list'],
      ['match', 'u1.d6.shelf'],
      ['spot', 'u2.d8.oil'],
      ['match', 'u2.d10.protein'],
      ['build', 'u2.d10.protein'],
      ['mission', 'u2.d11.waste'],
      ['spot', 'u2.d11.waste'],
      ['match', 'u2.d13.plan'],
      ['build', 'u2.d13.plan'],
      ['mission', 'u3.d15.audit'],
      ['spot', 'u3.d15.audit'],
      ['photo', 'u3.d17.plate'],
      ['build', 'u3.d17.plate'],
      ['mission', 'u3.d19.nobuy'],
      ['match', 'u3.d19.nobuy'],
    ]);
    const templates = ['L1', 'L2', 'L3', 'L7', 'match', 'spot'];
    expect(TASK_CONTENT.exams).toEqual([
      { node: 'u1.test', questions: 10, pass: 8, templates, subject: 'fridge', level: 'foundations' },
      { node: 'u2.test', questions: 10, pass: 8, templates, subject: 'cooking', level: 'foundations' },
      { node: 'u3.test', questions: 10, pass: 8, templates, subject: 'fridge', level: 'applied' },
    ]);
  });

  it('holds back no task: every picture is delivered, and the seven art tasks are asked in their lessons', () => {
    expect(TASK_CONTENT.tasks.filter((t) => !taskReady(t)).map((t) => [t.id, t.waitsFor])).toEqual([]);
    for (const id of ['pan_handle', 'protein_plate', 'fifo_shelf', 'plan_plate', 'raw_top', 'plate_photo', 'veg_plate']) {
      const t = task(id);
      expect(lessonTasks(t.node).map((x) => x.id)).toContain(id);
    }
  });

  it('keeps the spot hotspots measured on the delivered pictures', () => {
    const answer = (id: string) => {
      const t = task(id);
      if (t.type !== 'spot') throw new Error('not a spot task');
      return [t.answer, t.areas.find((a) => a.id === t.answer)!.box];
    };
    expect(answer('pan_handle')).toEqual(['handle', [0.4, 0.49, 0.93, 0.93]]);
    expect(answer('fifo_shelf')).toEqual(['old_yogurt', [0.18, 0.22, 0.4, 0.44]]);
    expect(answer('raw_top')).toEqual(['raw_chicken', [0.15, 0.24, 0.4, 0.38]]);
    const pan = task('pan_handle');
    const raw = task('raw_top');
    if (pan.type !== 'spot' || raw.type !== 'spot') throw new Error('not a spot task');
    const area = (t: typeof pan, id: string) => t.areas.find((a) => a.id === id)!;
    expect(area(pan, 'handle').more).toEqual([[0.28, 0.78, 0.48, 0.94]]);
    expect(area(pan, 'spoon').box).toEqual([0, 0.54, 0.38, 0.77]);
    expect(area(raw, 'ketchup').box).toEqual([0.7, 0.48, 0.84, 0.71]);
    const q = taskQuestion(pan, () => 0);
    if (q.template !== 'spot') throw new Error('not a spot question');
    expect(q.areas.find((a) => a.id === 'handle')!.more).toEqual([[0.28, 0.78, 0.48, 0.94]]);
    expect(q.areas.find((a) => a.id === 'spoon')).not.toHaveProperty('more');
  });

  it('never asks a watch task, even one with its clip and options in the content', () => {
    const c = clone();
    c.tasks.push({ id: 'clip', type: 'watch', node: 'u1.d2.sort', titleKey: 't', holoKey: 'h', video: 'clip', questionKey: 'q', options: [{ id: 'a', labelKey: 'a' }, { id: 'b', labelKey: 'b' }], answer: 'a' } as TaskFile['tasks'][number]);
    const watch = c.tasks[c.tasks.length - 1];
    expect(taskReady(watch)).toBe(false);
    expect(lessonTasks('u1.d2.sort', c).map((t) => t.id)).not.toContain('clip');
    expect(taskForKey('watch:clip', 'u1.d2.sort', c)).toBeNull();
    expect(lessonTasks('u1.d2.sort', c).map((t) => t.id)).toEqual(['milk_door', 'fridge_places']);
  });

  it('keeps the spot hotspot on the milk bottle in the door (x 87–97 %, y 52–93 %)', () => {
    const t = task('milk_door');
    if (t.type !== 'spot') throw new Error('not a spot task');
    expect(t.areas.find((a) => a.id === t.answer)!.box).toEqual([0.87, 0.52, 0.97, 0.93]);
  });

  describe('the check catches', () => {
    const errorsOf = (edit: (c: TaskFile) => void) => {
      const c = clone();
      edit(c);
      return taskCheck(c, nodes, images).errors.join('\n');
    };
    it('a fact line without a quote or a real reference', () => {
      expect(errorsOf((c) => (c.tasks[0].source!.quote = null))).toMatch(/no quote/);
      expect(errorsOf((c) => (c.tasks[0].source!.ref = 'somewhere'))).toMatch(/neither an https URL/);
      expect(errorsOf((c) => (c.tasks[2].source = null))).toMatch(/no source/);
    });
    it('a match pair without its source, or two items for one place', () => {
      expect(errorsOf((c) => c.tasks[1].type === 'match' && (c.tasks[1].pairs[0].source.quote = ''))).toMatch(/pair raw_fish: no quote/);
      expect(errorsOf((c) => c.tasks[1].type === 'match' && (c.tasks[1].pairs[1].place = 'bottom_shelf'))).toMatch(/distinct/);
    });
    it('an answer that is not one option, an image the app lacks, a node off the path', () => {
      expect(errorsOf((c) => c.tasks[4].type === 'photo' && (c.tasks[4].answer = 'nope'))).toMatch(/exactly one option/);
      expect(errorsOf((c) => c.tasks[4].type === 'photo' && (c.tasks[4].options[0].image = 'missing'))).toMatch(/not in the app assets/);
      expect(errorsOf((c) => (c.tasks[3].node = 'u9.d1.x'))).toMatch(/not on the path/);
      expect(errorsOf((c) => (c.tasks[3].node = 'u1.test'))).toMatch(/not a lesson/);
    });
    it('a spot area that overlaps the hotspot, and an exam with a mission', () => {
      expect(errorsOf((c) => c.tasks[0].type === 'spot' && (c.tasks[0].areas[0].box = [0.8, 0.5, 0.95, 0.9]))).toMatch(/overlaps the answer/);
      const pan = (c: TaskFile) => c.tasks.find((t) => t.id === 'pan_handle')!;
      const spoonOn = (b: [number, number, number, number]) => (c: TaskFile) => { const t = pan(c); if (t.type === 'spot') t.areas.find((a) => a.id === 'spoon')!.box = b; };
      expect(errorsOf(spoonOn([0, 0.54, 0.37, 0.82]))).toMatch(/area spoon overlaps the answer/);
      expect(errorsOf((c) => { const t = pan(c); if (t.type === 'spot') t.areas.find((a) => a.id === 'kettle')!.more = [[0.3, 0.8, 0.35, 0.9]]; })).toMatch(/area kettle overlaps the answer/);
      expect(errorsOf((c) => { const t = pan(c); if (t.type === 'spot') t.areas.find((a) => a.id === 'handle')!.more = [[0.9, 0.9, 1.2, 1]]; })).toMatch(/area handle box is outside the image/);
      expect(errorsOf((c) => c.exams[0].templates.push('mission'))).toMatch(/not asked in an exam/);
      expect(errorsOf((c) => (c.exams[0].pass = 11))).toMatch(/pass must be/);
    });
    it('a delivered picture still in waitsFor, a missing one not in it, and a waitsFor name the task does not use', () => {
      const at = (c: TaskFile, id: string) => c.tasks.find((t) => t.id === id)!;
      expect(errorsOf((c) => (at(c, 'milk_door').waitsFor = ['spot_fridge_milk_door']))).toMatch(/spot_fridge_milk_door has landed; take it out of waitsFor/);
      expect(errorsOf((c) => { const t = at(c, 'pan_handle'); if (t.type === 'spot') t.image = 'spot_not_delivered'; })).toMatch(/image spot_not_delivered is not in the app assets/);
      expect(errorsOf((c) => (at(c, 'fridge_times').waitsFor = ['spot_fridge_fifo']))).toMatch(/waitsFor spot_fridge_fifo is not an image of this task/);
    });
  });
});

describe('generator', () => {
  const lessons = nodes.filter((n) => n.kind === 'lesson' || n.kind === 'test').map((n) => n.id);

  it.each(lessons)('%s with the flag off is exactly the v1 lesson', (id) => {
    const off = lesson(id, false);
    expect(off.every((q) => isPayingKey(q.key))).toBe(true);
    expect(off).toEqual(generateLesson({ node: node(id), userId: USER, date: '2026-11-10', index, inventory: [] }).questions);
  });

  it.each(['u1.d2.sort', 'u1.d4.list', 'u1.d6.shelf', 'u2.d8.oil', 'u2.d10.protein', 'u2.d11.waste', 'u2.d13.plan', 'u3.d15.audit', 'u3.d17.plate', 'u3.d19.nobuy'])('%s with the flag on keeps every v1 question in order and adds its ready tasks', (id) => {
    const on = lesson(id, true);
    const v1 = lesson(id, false);
    expect(on.filter((q) => isPayingKey(q.key))).toEqual(v1);
    expect(on.length).toBe(v1.length + TASK_CONTENT.tasks.filter((t) => t.node === id && taskReady(t)).length);
    expect(on.filter((q) => !isPayingKey(q.key)).map((q) => q.key.split(':')[1])).toEqual(TASK_CONTENT.tasks.filter((t) => t.node === id && taskReady(t)).map((t) => t.id));
    expect(on[0]).toEqual(v1[0]);
    expect(lesson(id, true)).toEqual(on);
  });

  it('builds the level exam: 10 questions, one each of L7, match and spot', () => {
    const qs = lesson('u1.test', true);
    expect(qs).toHaveLength(10);
    const count = (t: string) => qs.filter((q) => q.template === t).length;
    expect([count('L7'), count('match'), count('spot'), count('mission'), count('build'), count('photo')]).toEqual([1, 1, 1, 0, 0, 0]);
    expect(count('L1') + count('L2') + count('L3')).toBe(7);
    expect(new Set(qs.map((q) => q.key)).size).toBe(10);
    expect(lesson('u1.test', true, '2026-11-11')).not.toEqual(qs);
  });

  it.each(['u2.test', 'u3.test'])('%s is a level exam too: 10 questions, one match and one spot from its own unit', (id) => {
    expect(examFor(id)).not.toBeNull();
    const qs = lesson(id, true);
    expect(qs).toHaveLength(10);
    const count = (t: string) => qs.filter((q) => q.template === t).length;
    expect([count('match'), count('spot'), count('mission'), count('build'), count('photo')]).toEqual([1, 1, 0, 0, 0]);
    const unit = id.split('.')[0];
    for (const type of ['match', 'spot']) {
      const q = qs.find((x) => x.template === type)!;
      expect(TASK_CONTENT.tasks.find((t) => `${type}:${t.id}` === q.key)!.node.startsWith(`${unit}.`)).toBe(true);
    }
    expect(new Set(qs.map((q) => q.key)).size).toBe(10);
    expect(lesson(id, false).every((q) => isPayingKey(q.key))).toBe(true);
  });

  it('spreads tasks through a lesson without moving the generated questions', () => {
    expect(interleave([1, 2, 3, 4, 5, 6], [7, 8])).toEqual([1, 2, 3, 7, 4, 8, 5, 6]);
    expect(interleave([1, 2, 3], [9])).toEqual([1, 2, 9, 3]);
    expect(interleave([], [9])).toEqual([9]);
  });
});

describe('server grading', () => {
  const q = (id: string) => taskQuestion(task(id), seq) as TaskQuestion;
  const rebuilt = (key: string, nodeId: string, v2 = true) => questionFromKey(key, node(nodeId), index, undefined, { v2 });

  it('photo: golden only, in a shuffled order', () => {
    const p = q('onions_golden');
    if (p.template !== 'photo') throw new Error();
    expect(p.options.map((o) => o.id)).not.toEqual(['pale', 'golden', 'dark']);
    expect(isCorrect(p, 'golden')).toBe(true);
    expect(isCorrect(p, 'pale')).toBe(false);
    expect(isCorrect(p, ['golden'])).toBe(false);
  });

  it('spot: the milk bottle only; a tap elsewhere or on another item is wrong', () => {
    const s = q('milk_door');
    expect(isCorrect(s, 'milk')).toBe(true);
    for (const c of ['miss', 'jar', 'fish', '']) expect(isCorrect(s, c)).toBe(false);
  });

  it('match: every place in item order, nothing less', () => {
    const m = q('fridge_places');
    if (m.template !== 'match') throw new Error();
    expect(m.answer).toEqual(['bottom_shelf', 'top_shelf', 'door', 'freezer']);
    expect(isCorrect(m, m.answer)).toBe(true);
    expect(isCorrect(m, [...m.answer].reverse())).toBe(false);
    expect(isCorrect(m, m.answer.slice(0, 3))).toBe(false);
    expect(isCorrect(m, 'bottom_shelf')).toBe(false);
  });

  it('build: salmon fills the last quarter, more rice does not', () => {
    const b = q('balanced_plate');
    expect(isCorrect(b, 'salmon')).toBe(true);
    expect(isCorrect(b, 'more_rice')).toBe(false);
  });

  it('mission: both Done buttons are right, nothing else', () => {
    const m = q('milk_inside');
    expect(isCorrect(m, 'done')).toBe(true);
    expect(isCorrect(m, 'done_no_photo')).toBe(true);
    expect(isCorrect(m, 'skipped')).toBe(false);
  });

  it('watch: built and graded, with no content shipped', () => {
    const w = taskQuestion(
      { id: 'garlic', type: 'watch', node: 'u2.d8.oil', titleKey: 'academy.task.watch.title', holoKey: 'academy.task.watch.holo', video: 'v1', questionKey: 'q', options: [{ id: 'a', labelKey: 'a' }, { id: 'b', labelKey: 'b' }], answer: 'b' },
      seq,
    );
    expect(isCorrect(w, 'b')).toBe(true);
    expect(isCorrect(w, 'a')).toBe(false);
    expect(TASK_CONTENT.tasks.some((t) => t.type === 'watch')).toBe(false);
  });

  it('rebuilds a task only on its own lesson or its unit exam, and never with the flag off', () => {
    expect(rebuilt('spot:milk_door', 'u1.d2.sort')).toMatchObject({ template: 'spot', answer: 'milk' });
    expect(rebuilt('spot:milk_door', 'u1.test')).toMatchObject({ template: 'spot' });
    expect(rebuilt('match:fridge_places', 'u1.test')).toMatchObject({ template: 'match' });
    expect(rebuilt('mission:milk_inside', 'u1.test')).toBeNull();
    expect(rebuilt('build:balanced_plate', 'u1.d2.sort')).toBeNull();
    expect(rebuilt('photo:onions_golden', 'u2.d8.oil')).toMatchObject({ template: 'photo' });
    expect(rebuilt('spot:milk_door', 'u1.d2.sort', false)).toBeNull();
    expect(rebuilt('spot:milk_door:x', 'u1.d2.sort')).toBeNull();
  });

  it('accepts an L7 question on the level exam only with the flag on', () => {
    const l7 = lesson('u1.test', true).find((x): x is Extract<Question, { template: 'L7' }> => x.template === 'L7')!;
    expect(rebuilt(l7.key, 'u1.test')).toMatchObject({ template: 'L7' });
    expect(rebuilt(l7.key, 'u1.test', false)).toBeNull();
  });

  it('counts only L1, L2, L3 and L7 keys for the score', () => {
    expect(['L1:apples', 'L2:milk', 'L3:kcal:a:b', 'L7:rice'].every(isPayingKey)).toBe(true);
    expect(['spot:milk_door', 'match:fridge_places', 'build:balanced_plate', 'mission:milk_inside', 'photo:onions_golden', 'watch:x'].some(isPayingKey)).toBe(false);
  });
});
