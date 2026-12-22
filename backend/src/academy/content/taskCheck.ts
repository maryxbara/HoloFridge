/**
 * Academy v2 content check: every task in taskQuestions.json sits on a real
 * lesson node, has exactly one right answer, uses only images the app ships,
 * and every fact line names its source with a reference and the quoted
 * sentence (kitchen technique alone carries no quote). An image the app does
 * not ship yet must be listed in the task's `waitsFor`, and only until it lands. Every level exam sits on
 * a unit test and can be filled from its own unit's tasks.
 */
import { ACADEMY_CERT_LEVELS, ACADEMY_CERT_SUBJECTS } from '../types.js';
import type { TaskFile, TaskSource } from './appContent.js';
import { examTasks, isTaskType, TASK_TYPES } from './tasks.js';

export const TASK_SOURCE_KEYS = ['academy.source.technique', 'academy.source.fsis', 'academy.source.illinois', 'academy.source.harvard_plate', 'academy.source.usfa'] as const;
const GENERATED = ['L1', 'L2', 'L3', 'L7'];
const FOODKEEPER_REF = /^foodkeeper:v\d+:\d+$/;

export interface TaskCheckNode {
  id: string;
  kind: string;
}

export interface TaskReport {
  errors: string[];
  counts: Record<string, number>;
  exams: number;
}

function sourceErrors(where: string, s: TaskSource | null | undefined): string[] {
  if (!s) return [`${where}: no source`];
  if (!(TASK_SOURCE_KEYS as readonly string[]).includes(s.key)) return [`${where}: unknown source key ${s.key}`];
  if (s.key === 'academy.source.technique') return s.ref === 'kitchen_technique' ? [] : [`${where}: technique ref must be kitchen_technique`];
  const out: string[] = [];
  if (!/^https:\/\/\S+$/.test(s.ref) && !FOODKEEPER_REF.test(s.ref)) out.push(`${where}: ref is neither an https URL nor a FoodKeeper id`);
  if (typeof s.quote !== 'string' || s.quote.trim().length < 12) out.push(`${where}: no quote from the source`);
  return out;
}

const unique = (xs: readonly string[]) => new Set(xs).size === xs.length;
const inBox = (b: readonly number[]) => b.length === 4 && b.every((v) => v >= 0 && v <= 1) && b[0] < b[2] && b[1] < b[3];
const overlaps = (a: readonly number[], b: readonly number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

export function taskCheck(content: TaskFile, nodes: readonly TaskCheckNode[], images: ReadonlySet<string>): TaskReport {
  const errors: string[] = [];
  const counts: Record<string, number> = Object.fromEntries(TASK_TYPES.map((t) => [t, 0]));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  let waits: readonly string[] = [];
  let used: string[] = [];
  const image = (where: string, name: string) => {
    used.push(name);
    if (waits.includes(name)) {
      if (images.has(name)) errors.push(`${where}: image ${name} has landed; take it out of waitsFor`);
    } else if (!images.has(name)) errors.push(`${where}: image ${name} is not in the app assets`);
  };

  if (!unique(content.tasks.map((t) => t.id))) errors.push('task ids repeat');
  for (const t of content.tasks) {
    const at = `task ${t.id}`;
    if (!isTaskType(t.type)) {
      errors.push(`${at}: unknown type ${String((t as { type: unknown }).type)}`);
      continue;
    }
    counts[t.type] += 1;
    waits = t.waitsFor ?? [];
    used = [];
    const node = byId.get(t.node);
    if (!node) errors.push(`${at}: node ${t.node} is not on the path`);
    else if (node.kind !== 'lesson') errors.push(`${at}: node ${t.node} is a ${node.kind}, not a lesson`);
    if (!t.titleKey.startsWith('academy.task.') || !t.holoKey.startsWith('academy.task.')) errors.push(`${at}: title and Holo line must be academy.task.* keys`);
    if (t.whyKey) errors.push(...sourceErrors(`${at} fact line`, t.source));
    else if (t.source) errors.push(`${at}: a source without a fact line`);

    switch (t.type) {
      case 'photo':
        if (t.options.length < 2 || !unique(t.options.map((o) => o.id))) errors.push(`${at}: needs 2+ distinct options`);
        if (t.options.filter((o) => o.id === t.answer).length !== 1) errors.push(`${at}: the answer must be exactly one option`);
        for (const o of t.options) image(at, o.image);
        break;
      case 'spot': {
        image(at, t.image);
        if (t.areas.length < 2 || !unique(t.areas.map((a) => a.id))) errors.push(`${at}: needs 2+ distinct areas`);
        const answer = t.areas.filter((a) => a.id === t.answer);
        if (answer.length !== 1) errors.push(`${at}: the answer must be exactly one area`);
        // An area may cover one thing with several boxes (`more`); every box is checked.
        const boxes = (a: (typeof t.areas)[number]) => [a.box, ...(a.more ?? [])];
        for (const a of t.areas) if (!boxes(a).every(inBox)) errors.push(`${at}: area ${a.id} box is outside the image`);
        if (answer.length === 1) {
          const right = boxes(answer[0]);
          for (const a of t.areas) if (a.id !== t.answer && boxes(a).some((b) => right.some((r) => overlaps(b, r)))) errors.push(`${at}: area ${a.id} overlaps the answer`);
        }
        break;
      }
      case 'match':
        if (t.pairs.length < 2 || t.pairs.length > 6) errors.push(`${at}: 2 to 6 pairs`);
        if (!unique(t.pairs.map((p) => p.item)) || !unique(t.pairs.map((p) => p.place))) errors.push(`${at}: items and places must each be distinct, so one pairing is right`);
        t.pairs.forEach((p) => errors.push(...sourceErrors(`${at} pair ${p.item}`, p.source)));
        break;
      case 'build': {
        image(at, t.cover);
        if (t.options.length < 2 || !unique(t.options)) errors.push(`${at}: needs 2+ distinct options`);
        if (t.options.filter((o) => o === t.answer).length !== 1) errors.push(`${at}: the answer must be exactly one option`);
        const share = t.fixed.reduce((s, f) => s + f.share, 0);
        if (!(share > 0 && share < 1)) errors.push(`${at}: the fixed part must leave a share to fill`);
        break;
      }
      case 'mission':
        break;
      case 'watch':
        if (!t.video) errors.push(`${at}: no video`);
        if (t.options.length < 2 || !unique(t.options.map((o) => o.id))) errors.push(`${at}: needs 2+ distinct options`);
        if (t.options.filter((o) => o.id === t.answer).length !== 1) errors.push(`${at}: the answer must be exactly one option`);
        break;
    }
    for (const w of waits) if (!used.includes(w)) errors.push(`${at}: waitsFor ${w} is not an image of this task`);
  }

  for (const e of content.exams) {
    const at = `exam ${e.node}`;
    const node = byId.get(e.node);
    if (!node || node.kind !== 'test') errors.push(`${at}: not a unit test on the path`);
    if (!(e.questions > 0 && e.pass > 0 && e.pass <= e.questions)) errors.push(`${at}: pass must be between 1 and the question count`);
    const bad = e.templates.filter((x) => !GENERATED.includes(x) && !isTaskType(x));
    if (bad.length) errors.push(`${at}: unknown templates ${bad.join(', ')}`);
    if (e.templates.some((x) => x === 'mission' || x === 'build' || x === 'watch')) errors.push(`${at}: mission, build and watch are not asked in an exam`);
    const wanted = e.templates.filter(isTaskType).length;
    if (examTasks(e, content, true).length !== wanted) errors.push(`${at}: its unit has no task for every task template`);
    if (!(ACADEMY_CERT_SUBJECTS as readonly string[]).includes(e.subject)) errors.push(`${at}: unknown subject ${e.subject}`);
    if (!(ACADEMY_CERT_LEVELS as readonly string[]).includes(e.level)) errors.push(`${at}: unknown level ${e.level}`);
  }

  return { errors, counts, exams: content.exams.length };
}
