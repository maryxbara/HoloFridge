/**
 * Academy v2 task types (photo, spot, match, build, mission, watch) and the
 * level exam, from the handwritten TASK_CONTENT (a copy of the app's
 * content/taskQuestions.json). Only built when academy_v2 is on. None of them
 * teaches an Atlas fact or pays first-try XP: the lesson score counts the
 * paying templates only (PAYING_TEMPLATES).
 */
import { TASK_CONTENT, type ExamConfig, type TaskContent, type TaskSource } from './appContent.js';

export const TASK_TYPES = ['photo', 'spot', 'match', 'build', 'mission', 'watch'] as const;
export type TaskType = (typeof TASK_TYPES)[number];

/** Templates whose first-try answers count for the lesson score and XP, as before v2. */
export const PAYING_TEMPLATES = ['L1', 'L2', 'L3', 'L7'] as const;
export const isPayingKey = (key: string) => (PAYING_TEMPLATES as readonly string[]).includes(key.split(':')[0]);
export const isTaskType = (t: string): t is TaskType => (TASK_TYPES as readonly string[]).includes(t);

/** Both mission buttons count as done. */
export const MISSION_DONE = ['done', 'done_no_photo'] as const;

interface TaskBase {
  key: string;
  task_id: string;
  title_key: string;
  holo_key: string;
  why_key: string | null;
  source: { key: string; ref: string } | null;
}

export type TaskQuestion =
  | (TaskBase & { template: 'photo'; options: { id: string; image: string; label_key: string }[]; answer: string })
  | (TaskBase & { template: 'spot'; image: string; areas: { id: string; label_key: string; box: [number, number, number, number]; more?: [number, number, number, number][] }[]; answer: string; answer_key: string; right_key: string | null })
  | (TaskBase & { template: 'match'; items: string[]; places: string[]; answer: string[] })
  | (TaskBase & { template: 'build'; fixed: { id: string; share: number }[]; options: string[]; answer: string; cover: string })
  | (TaskBase & { template: 'mission'; answer: 'done'; right_key: string | null })
  | (TaskBase & { template: 'watch'; video: string; options: { id: string; label_key: string }[]; answer: string; question_key: string });

const sourceLine = (s: TaskSource | null) => (s ? { key: s.key, ref: s.ref } : null);

function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The question for one task; option order comes from `rand` and never decides the answer. */
export function taskQuestion(t: TaskContent, rand: () => number): TaskQuestion {
  const base: TaskBase = { key: `${t.type}:${t.id}`, task_id: t.id, title_key: t.titleKey, holo_key: t.holoKey, why_key: t.whyKey ?? null, source: sourceLine(t.source ?? null) };
  switch (t.type) {
    case 'photo': {
      let options = shuffle(t.options, rand);
      if (options.every((o, i) => o.id === t.options[i].id)) options = [...options.slice(1), options[0]];
      return { ...base, template: 'photo', options: options.map((o) => ({ id: o.id, image: o.image, label_key: o.labelKey })), answer: t.answer };
    }
    case 'spot':
      return {
        ...base,
        template: 'spot',
        image: t.image,
        areas: t.areas.map((a) => ({ id: a.id, label_key: a.labelKey, box: a.box, ...(a.more?.length ? { more: a.more } : {}) })),
        answer: t.answer,
        answer_key: t.answerKey,
        right_key: t.rightKey ?? null,
      };
    case 'match':
      return { ...base, template: 'match', items: t.pairs.map((p) => p.item), places: shuffle(t.pairs.map((p) => p.place), rand), answer: t.pairs.map((p) => p.place) };
    case 'build':
      return { ...base, template: 'build', fixed: t.fixed, options: shuffle(t.options, rand), answer: t.answer, cover: t.cover };
    case 'mission':
      return { ...base, template: 'mission', answer: 'done', right_key: t.rightKey ?? null };
    case 'watch':
      return { ...base, template: 'watch', video: t.video, question_key: t.questionKey, options: t.options.map((o) => ({ id: o.id, label_key: o.labelKey })), answer: t.answer };
  }
}

export function isTaskCorrect(q: TaskQuestion, choice: string | string[]): boolean {
  if (q.template === 'match') return Array.isArray(choice) && choice.length === q.answer.length && choice.every((p, i) => p === q.answer[i]);
  if (typeof choice !== 'string') return false;
  if (q.template === 'mission') return (MISSION_DONE as readonly string[]).includes(choice);
  return choice === q.answer;
}

// ── content lookups ─────────────────────────────────────────────────────────

const unitOf = (nodeId: string) => nodeId.split('.')[0];

export function examFor(nodeId: string, content = TASK_CONTENT): ExamConfig | null {
  return content.exams.find((e) => e.node === nodeId) ?? null;
}

/** Task types with no content yet: never asked, whatever the content file holds. */
export const HIDDEN_TASK_TYPES: readonly TaskType[] = ['watch'];

/** A task whose images the app does not ship yet (`waitsFor`), or of a hidden type, is never asked. */
export const taskReady = (t: TaskContent) => !t.waitsFor?.length && !HIDDEN_TASK_TYPES.includes(t.type);

/** Tasks a lesson adds under v2, in content order. */
export function lessonTasks(nodeId: string, content = TASK_CONTENT): TaskContent[] {
  return content.tasks.filter((t) => t.node === nodeId && taskReady(t));
}

/**
 * Tasks an exam may ask: its task templates, from the lessons of its own unit,
 * one per template. `waiting` also counts tasks still waiting for images (the
 * content check); an exam only asks ready ones and fills up with generated questions.
 */
export function examTasks(exam: ExamConfig, content = TASK_CONTENT, waiting = false): TaskContent[] {
  const out: TaskContent[] = [];
  for (const type of exam.templates.filter(isTaskType)) {
    const t = content.tasks.find((x) => x.type === type && unitOf(x.node) === unitOf(exam.node) && (waiting || taskReady(x)));
    if (t) out.push(t);
  }
  return out;
}

/** The task behind a key, when this node may ask it (its lesson's own tasks, or its exam's). */
export function taskForKey(key: string, nodeId: string, content = TASK_CONTENT): TaskContent | null {
  const [type, id, ...rest] = key.split(':');
  if (!isTaskType(type) || !id || rest.length) return null;
  const exam = examFor(nodeId, content);
  const allowed = exam ? examTasks(exam, content) : lessonTasks(nodeId, content);
  return allowed.find((t) => t.type === type && t.id === id) ?? null;
}

/** Spreads tasks through a lesson at fixed places, so the generated questions keep their order. */
export function interleave<T>(questions: readonly T[], tasks: readonly T[]): T[] {
  const out = [...questions];
  tasks.forEach((t, i) => {
    const at = Math.round(((i + 1) * (questions.length + tasks.length)) / (tasks.length + 1));
    out.splice(Math.min(at, out.length), 0, t);
  });
  return out;
}
