/**
 * The local v2 preview (development builds against a backend started with
 * ACADEMY_V2_FORCE=1, which adds `preview: true` to /access): every v2 screen
 * with seeded data. A preview lesson is built here from taskQuestions.json,
 * grades on the phone and sends nothing, so it never touches real progress.
 */

import content from './content/taskQuestions.json';
import { academyAllowed } from './gate';
import { useAcademyStore } from './useAcademyStore';
import { examFor, type ExamConfig } from './exam';
import type { AcademyCertificate, Choice, LessonPayload, Question, SourceLine, TaskQuestion } from './lesson';

export type PreviewLessonId = 'photo' | 'spot' | 'match' | 'build' | 'mission' | 'watch' | 'combo' | 'exam' | 'exam_u2' | 'exam_u3';

/** An in-lesson state a Preview row opens straight into. */
export type PreviewState = 'right' | 'wrong' | 'spot_miss' | 'retry' | 'combo' | 'surprised' | 'lesson_offline' | 'exam_offline';

type Access = { preview?: boolean } | null;

export function useAcademyV2Preview(): boolean {
  const on = useAcademyStore((s) => (s.access as Access)?.preview === true);
  return __DEV__ && on && academyAllowed();
}

const CODES: Record<string, string> = { fridge: 'FR', cooking: 'CO', shopping: 'SH', nutrition: 'NU', movement: 'MO' };

/** A seeded certificate for an exam's subject and level, numbered like the database does. */
export function previewCertificate(subject: string, level: string, n = 123): AcademyCertificate {
  return { subject, level, score: 9, issued_at: '2026-11-14T10:00:00Z', number: `HA-${CODES[subject] ?? 'XX'}-${level.charAt(0).toUpperCase()}-${String(n).padStart(6, '0')}` };
}

export const PREVIEW_CERTIFICATE: AcademyCertificate = previewCertificate('fridge', 'foundations');

/** taskQuestions.json rows, typed loosely: each task type has its own fields. */
type Task = Record<string, any>;
const TASKS = content.tasks as Task[];
const source = (s: { key: string; ref: string } | null | undefined) => (s ? ({ key: s.key, ref: s.ref } as SourceLine) : null);
const ready = (t: Task) => !t.waitsFor?.length;

function taskQuestion(t: Task): TaskQuestion {
  const base = { key: `${t.type}:${t.id}`, task_id: t.id, title_key: t.titleKey, holo_key: t.holoKey, why_key: t.whyKey ?? null, source: source(t.source) };
  switch (t.type) {
    case 'photo':
      return { ...base, template: 'photo', options: [...t.options].reverse().map((o: any) => ({ id: o.id, image: o.image, label_key: o.labelKey })), answer: t.answer };
    case 'spot':
      return { ...base, template: 'spot', image: t.image, areas: t.areas.map((a: any) => ({ id: a.id, label_key: a.labelKey, box: a.box, ...(a.more?.length ? { more: a.more } : {}) })), answer: t.answer, answer_key: t.answerKey, right_key: t.rightKey ?? null };
    case 'match': {
      const answer = t.pairs.map((p: any) => p.place as string);
      return { ...base, template: 'match', items: t.pairs.map((p: any) => p.item), places: [...answer.slice(1), answer[0]], answer };
    }
    case 'build':
      return { ...base, template: 'build', fixed: t.fixed, options: t.options, answer: t.answer, cover: t.cover };
    default:
      return { ...base, template: 'mission', answer: 'done', right_key: t.rightKey ?? null };
  }
}

const firstOfType = (type: string) => taskQuestion(TASKS.find((x) => x.type === type && ready(x))!);

/** The tasks held back for their pictures; a Preview row opens each one once its art is bundled. */
export const PREVIEW_ART_TASKS = ['pan_handle', 'protein_plate', 'fifo_shelf', 'plan_plate', 'raw_top', 'plate_photo', 'veg_plate'] as const;
export type PreviewArtTask = (typeof PREVIEW_ART_TASKS)[number];
const artTask = (id: string) => TASKS.find((x) => x.id === id);
export const previewTaskNode = (id: PreviewArtTask): string => artTask(id)!.node;
export const previewTaskQuestion = (id: PreviewArtTask): TaskQuestion => taskQuestion(artTask(id)!);

/** No watch content exists: a seeded question shows the player, with a clip id that has no file yet. */
const PREVIEW_WATCH: TaskQuestion = {
  key: 'watch:preview',
  task_id: 'preview',
  title_key: 'academy.preview.watch.title',
  holo_key: 'academy.task.watch.holo',
  why_key: null,
  source: null,
  template: 'watch',
  video: 'preview',
  question_key: 'academy.preview.watch.question',
  options: [
    { id: 'first', label_key: 'academy.preview.watch.first' },
    { id: 'last', label_key: 'academy.preview.watch.last' },
  ],
  answer: 'first',
};

/** A right or a wrong answer to `q`, for the rows that open in an answered state. */
export function previewChoice(q: Question, right: boolean): Choice {
  switch (q.template) {
    case 'L7':
    case 'match':
      return right ? q.answer : [...q.answer].reverse();
    case 'mission':
      return 'done';
    case 'L1':
    case 'L2':
      return right ? q.answer : q.options.find((o) => o !== q.answer)!;
    case 'L3':
      return right ? q.answer : q.products.find((p) => p.product_key !== q.answer)!.product_key;
    case 'build':
      return right ? q.answer : q.options.find((o) => o !== q.answer)!;
    case 'spot':
      return right ? q.answer : q.areas.find((a) => a.id !== q.answer)!.id;
    case 'photo':
    case 'watch':
      return right ? q.answer : q.options.find((o) => o.id !== q.answer)!.id;
  }
}

/** Answers a state needs before it opens: the retry's first miss, or the run of three before the combo. */
export function previewAttempts(lesson: LessonPayload['lesson'], state: PreviewState | null): Record<string, { correct: boolean; tries: number }> {
  const qs = lesson.questions;
  if (state === 'retry') return { [qs[0].key]: { correct: false, tries: 1 } };
  if (state === 'combo' || state === 'surprised') return Object.fromEntries(qs.slice(0, 3).map((q) => [q.key, { correct: true, tries: 1 }]));
  return {};
}

/** The combo a state opens with: the run of three already answered. */
export const previewCombo = (state: PreviewState | null): number => (state === 'combo' || state === 'surprised' ? 3 : 0);

/** One ready task per task template of the exam, from its own unit (as the server picks them). */
const examTaskQuestions = (exam: ExamConfig) =>
  exam.templates.flatMap((type) => {
    const t = TASKS.find((x) => x.type === type && ready(x) && x.node.split('.')[0] === exam.node.split('.')[0]);
    return t ? [taskQuestion(t)] : [];
  });

const FSIS: SourceLine = { key: 'academy.source.fsis', ref: 'foodkeeper:preview' };
const L1 = (product: string, answer: 'fridge' | 'counter'): Question => ({ template: 'L1', key: `L1:preview_${product}`, product_key: product, options: ['fridge', 'counter'], answer, note_key: null, from: 'common', source: FSIS });
const PREVIEW_L1: [string, 'fridge' | 'counter'][] = [
  ['milk', 'fridge'],
  ['eggs', 'fridge'],
  ['yogurt', 'fridge'],
  ['potatoes', 'counter'],
  ['butter', 'fridge'],
  ['bananas', 'counter'],
  ['cheese', 'fridge'],
  ['onions', 'counter'],
  ['garlic', 'counter'],
];

/** The exam previews' L1 products, named from `products.<key>`. */
export const PREVIEW_PRODUCTS = PREVIEW_L1.map(([p]) => p);

const NODES: Record<PreviewLessonId, string> = {
  photo: 'u2.d8.oil',
  spot: 'u1.d2.sort',
  match: 'u1.d2.sort',
  build: 'u1.d4.list',
  mission: 'u1.d6.shelf',
  watch: 'u1.d2.sort',
  combo: 'u1.d2.sort',
  exam: 'u1.test',
  exam_u2: 'u2.test',
  exam_u3: 'u3.test',
};

export const previewNode = (id: PreviewLessonId) => NODES[id];

/** `task`: one of the tasks held back for its pictures, asked on its own lesson. */
export function previewLesson(id: PreviewLessonId, date: string, names: Record<string, string>, task?: PreviewArtTask): LessonPayload {
  if (task) return { lesson: { node_id: previewTaskNode(task), date, questions: [previewTaskQuestion(task)] }, names };
  const exam = examFor(NODES[id]);
  let questions: Question[];
  if (exam) {
    const tasks = examTaskQuestions(exam);
    const generated = PREVIEW_L1.slice(0, exam.questions - tasks.length).map(([p, a]) => L1(p, a));
    questions = [...generated];
    tasks.forEach((q, i) => questions.splice(Math.min(2 + i * 3, questions.length), 0, q));
  } else if (id === 'watch') questions = [PREVIEW_WATCH];
  else if (id === 'combo') questions = PREVIEW_L1.slice(0, 4).map(([p, a]) => L1(p, a));
  else questions = [firstOfType(id)];
  return { lesson: { node_id: NODES[id], date, questions }, names };
}
