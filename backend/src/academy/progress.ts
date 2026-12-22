/**
 * Path progress, XP and Atlas mastery (spec 4.4, 5, 9.1, 9.5; decisions 3, 8,
 * 15, 16). Pure, so the rules are testable without a database.
 *
 * - A path day is done when all its nodes except the optional unit test are.
 * - One path day per local calendar day: a day finished today opens the next
 *   one tomorrow. The path counts completed days, not calendar days.
 * - XP is what a completion row pays; the achievements engine reads it as the
 *   `academy` source, under the daily cap.
 */
import { PATH, type PathNode } from './content/appContent.js';

export const PATH_NODES: readonly PathNode[] = PATH.units.flatMap((u) => u.nodes);
export const LAST_DAY = PATH.days;

export function nodeById(id: string): PathNode | undefined {
  return PATH_NODES.find((n) => n.id === id);
}

export interface CompletionRow {
  node_id: string;
  day: number | null;
  kind: string;
  xp: number;
  local_date: string;
  correct?: number | null;
  total?: number | null;
  rescued_count?: number;
}

export function requiredNodes(day: number): PathNode[] {
  return PATH_NODES.filter((n) => n.day === day && n.kind !== 'test');
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export interface DayState {
  /** Path days done, in order. */
  days_completed: number;
  /** The highest day whose nodes are open today. */
  unlocked_day: number;
  /** The day to show as "today" on Home and the path. */
  current_day: number;
  /** True when the current day was finished today; the next one opens tomorrow. */
  done_today: boolean;
  /** YYYY-MM-DD the next day opens, when it is not open yet. */
  next_opens_on: string | null;
  finished: boolean;
}

export function dayState(completions: readonly CompletionRow[], today: string): DayState {
  const done = new Map(completions.map((c) => [c.node_id, c]));
  let daysCompleted = 0;
  let lastFinishedOn: string | null = null;
  for (let d = 1; d <= LAST_DAY; d += 1) {
    const req = requiredNodes(d);
    if (!req.every((n) => done.has(n.id))) break;
    daysCompleted = d;
    lastFinishedOn = req.map((n) => done.get(n.id)!.local_date).sort().pop() ?? null;
  }
  const finished = daysCompleted === LAST_DAY;
  const doneToday = daysCompleted > 0 && lastFinishedOn !== null && lastFinishedOn >= today;
  const unlocked = finished ? LAST_DAY : doneToday ? daysCompleted : daysCompleted + 1;
  return {
    days_completed: daysCompleted,
    unlocked_day: unlocked,
    current_day: finished ? LAST_DAY : doneToday ? daysCompleted : daysCompleted + 1,
    done_today: doneToday,
    next_opens_on: !finished && doneToday ? addDays(today, 1) : null,
    finished,
  };
}

/** A node can be opened (lesson fetched) up to one day ahead, for the offline cache. */
export function canOpen(node: PathNode, state: DayState): boolean {
  return node.day <= Math.min(LAST_DAY, state.unlocked_day + 1);
}

export function canComplete(node: PathNode, state: DayState): boolean {
  return node.day <= state.unlocked_day;
}

// ── XP (spec 9.1) ───────────────────────────────────────────────────────────

export const XP = {
  lesson: 10,
  firstTry: 2,
  lessonMax: 20,
  cook: 25,
  rescued: 5,
  rescuedMax: 15,
  test: 30,
  video: 5,
  day21: 50,
  practice: 5,
  practicePerDay: 3,
} as const;

export function completionXp(kind: string, opts: { firstTryCorrect?: number; rescued?: number; finishesPath?: boolean; watched?: boolean }): number {
  let xp = 0;
  if (kind === 'lesson') xp = Math.min(XP.lessonMax, XP.lesson + XP.firstTry * (opts.firstTryCorrect ?? 0));
  else if (kind === 'cook') xp = XP.cook + Math.min(XP.rescuedMax, XP.rescued * (opts.rescued ?? 0));
  else if (kind === 'test') xp = XP.test;
  else if (kind === 'video') xp = opts.watched ? XP.video : 0;
  else if (kind === 'practice') xp = XP.practice;
  return xp + (opts.finishesPath ? XP.day21 : 0);
}

/** A video row has paid its 5 once it holds them, the day-21 bonus aside (rows are 0, 5, 50 or 55). */
export function videoPaid(xp: number): boolean {
  return (xp >= XP.day21 ? xp - XP.day21 : xp) >= XP.video;
}

export interface AnswerRow {
  question_key: string;
  correct: boolean;
  first_try: boolean;
  answered_at?: string;
}

/** Per question, the first answer decides first-try; total is the questions answered. */
export function lessonScore(answers: readonly AnswerRow[]): { correct: number; total: number } | null {
  const first = new Map<string, AnswerRow>();
  for (const a of [...answers].sort((x, y) => String(x.answered_at ?? '').localeCompare(String(y.answered_at ?? '')))) {
    if (!first.has(a.question_key)) first.set(a.question_key, a);
  }
  if (!first.size) return null;
  const correct = [...first.values()].filter((a) => a.first_try && a.correct).length;
  return { correct, total: first.size };
}

// ── practice and basket ids (Premium, after day 21) ─────────────────────────

const PRACTICE_RE = /^practice\.(\d{4}-\d{2}-\d{2})\.([1-3])$/;
const BASKET_RE = /^basket\.(\d{4}-\d{2}-\d{2})$/;

/** Practice and basket ids carry the local date, so one per slot per day. */
export function practiceNode(id: string): (PathNode & { date: string }) | null {
  const m = PRACTICE_RE.exec(id);
  if (!m) return null;
  return { id, day: 0, kind: 'practice', track: 'kitchen', level: 'medium', minutes: 2, titleKey: 'academy.node.practice', templates: ['L1', 'L2', 'L3'], questions: 5, date: m[1] };
}

export function basketDate(id: string): string | null {
  return BASKET_RE.exec(id)?.[1] ?? null;
}

// ── Atlas (spec 9.5) ────────────────────────────────────────────────────────

export interface AtlasRow {
  product_key: string;
  facts_correct: string[];
  cooked: boolean;
  mastered_at: string | null;
}

export function isMastered(facts: readonly string[], cooked: boolean): boolean {
  const n = new Set(facts).size;
  return n >= 3 || (n >= 2 && cooked);
}

/** Adds a correct fact or a cook; reports whether this made the card. */
export function updateAtlas(row: AtlasRow | null, productKey: string, change: { fact?: string; cooked?: boolean }, at: string): { row: AtlasRow; newCard: boolean } {
  const base: AtlasRow = row ?? { product_key: productKey, facts_correct: [], cooked: false, mastered_at: null };
  const facts = change.fact && !base.facts_correct.includes(change.fact) ? [...base.facts_correct, change.fact] : base.facts_correct;
  const cooked = base.cooked || Boolean(change.cooked);
  const newCard = !base.mastered_at && isMastered(facts, cooked);
  return { row: { product_key: productKey, facts_correct: facts, cooked, mastered_at: base.mastered_at ?? (newCard ? at : null) }, newCard };
}
