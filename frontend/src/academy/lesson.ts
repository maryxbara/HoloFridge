/**
 * What /api/academy sends, as the app reads it. The server generates every
 * question from product_facts and checks every answer again; the app grades
 * locally only so a lesson works offline (the outbox sends the answers later).
 */

export interface SourceLine {
  key: 'academy.source.fsis' | 'academy.source.usda_fdc' | 'academy.source.technique' | 'academy.source.illinois' | 'academy.source.harvard_plate' | 'academy.source.usfa';
  ref: string;
}

export type From = 'own' | 'common';
export type L1Answer = 'fridge' | 'counter' | 'freezer';
export type Nutrient = 'kcal' | 'protein' | 'fat' | 'carbs' | 'fibre' | 'sugars';
export interface L3Wording {
  key: 'academy.compare.pct' | 'academy.compare.almost' | 'academy.compare.times';
  n: number;
}

export type GeneratedQuestion =
  | { template: 'L1'; key: string; product_key: string; photo_key?: string; options: L1Answer[]; answer: L1Answer; note_key: string | null; from: From; source: SourceLine }
  | { template: 'L2'; key: string; product_key: string; photo_key?: string; options: string[]; answer: string; note_key: string | null; from: From; source: SourceLine }
  | {
      template: 'L3';
      key: string;
      nutrient: Nutrient;
      products: [{ product_key: string; value: number }, { product_key: string; value: number }];
      answer: string;
      wording: L3Wording;
      from: From;
      source: SourceLine;
    }
  | { template: 'L7'; key: string; set_id: string; dish_key: string; steps: string[]; answer: string[]; why_key: string; source: SourceLine };

/**
 * Academy v2 tasks (backend academy/content/tasks.ts), sent only while
 * academy_v2 is on. They pay no XP and never count for the first-try bonus.
 */
interface TaskBase {
  key: string;
  task_id: string;
  title_key: string;
  holo_key: string;
  why_key: string | null;
  source: SourceLine | null;
}

export type TaskQuestion =
  | (TaskBase & { template: 'photo'; options: { id: string; image: string; label_key: string }[]; answer: string })
  | (TaskBase & { template: 'spot'; image: string; areas: { id: string; label_key: string; box: [number, number, number, number]; more?: [number, number, number, number][] }[]; answer: string; answer_key: string; right_key: string | null })
  | (TaskBase & { template: 'match'; items: string[]; places: string[]; answer: string[] })
  | (TaskBase & { template: 'build'; fixed: { id: string; share: number }[]; options: string[]; answer: string; cover: string })
  | (TaskBase & { template: 'mission'; answer: 'done'; right_key: string | null })
  | (TaskBase & { template: 'watch'; video: string; options: { id: string; label_key: string }[]; answer: string; question_key: string });

export type Question = GeneratedQuestion | TaskQuestion;

export const PAYING_TEMPLATES = ['L1', 'L2', 'L3', 'L7'] as const;
export const isPaying = (q: Pick<Question, 'template'>): q is GeneratedQuestion => (PAYING_TEMPLATES as readonly string[]).includes(q.template);
export const isTask = (q: Question): q is TaskQuestion => !isPaying(q);

/** Both mission buttons count as done. */
export const MISSION_DONE = ['done', 'done_no_photo'] as const;

export type Choice = string | string[];

export interface Lesson {
  node_id: string;
  date: string;
  questions: Question[];
}

export interface LessonPayload {
  lesson: Lesson;
  /** product_key → name in the app language. */
  names: Record<string, string>;
  /** App language the names were fetched in; a different language refetches. */
  lang?: string;
}

export function isCorrect(q: Question, choice: Choice): boolean {
  if (q.template === 'L7' || q.template === 'match') return Array.isArray(choice) && choice.length === q.answer.length && choice.every((s, i) => s === q.answer[i]);
  if (q.template === 'mission') return typeof choice === 'string' && (MISSION_DONE as readonly string[]).includes(choice);
  return typeof choice === 'string' && choice === q.answer;
}

export interface DayState {
  days_completed: number;
  unlocked_day: number;
  current_day: number;
  done_today: boolean;
  next_opens_on: string | null;
  finished: boolean;
}

export interface Completion {
  node_id: string;
  day: number | null;
  kind: string;
  xp: number;
  local_date: string;
  correct?: number | null;
  total?: number | null;
  rescued_count?: number;
}

export interface AtlasCard {
  product_key: string;
  facts_correct: string[];
  cooked: boolean;
  mastered_at: string | null;
}

export interface AcademyGift {
  feature_key: string;
  granted_at: string;
  expires_at: string;
  active: boolean;
}

export interface AcademyState {
  progress: { days_completed: number; started_at: string | null; finished_at: string | null };
  today: DayState;
  completions: Completion[];
  xp: number;
  atlas: { learned: number; total: number; cards: AtlasCard[] };
  gift: AcademyGift | null;
  gift_available: boolean;
  plan: 'free' | 'standard' | 'premium';
  /** Only while academy_v2 is on. */
  v2?: { certificates: AcademyCertificate[]; exams: AcademyExamState[] };
}

export interface CompleteResult {
  node_id: string;
  xp: number;
  correct: number | null;
  total: number | null;
  rescued_count: number;
  today: DayState;
  already: boolean;
  new_cards?: string[];
  /** academy_v2 level exam: today's attempt, and the certificate when it was issued. */
  exam?: { local_date: string; correct: number; total: number; pass: number; passed: boolean };
  certificate?: AcademyCertificate | null;
  certificate_new?: boolean;
}

export interface AcademyCertificate {
  subject: string;
  level: string;
  score: number;
  issued_at: string;
  number: string;
}

export interface AcademyExamState {
  node_id: string;
  subject: string;
  level: string;
  questions: number;
  pass: number;
  passed: boolean;
  tried_today: boolean;
  last: { local_date: string; correct: number; total: number; passed: boolean } | null;
}

/** Local calendar day, YYYY-MM-DD. */
export function localDate(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
