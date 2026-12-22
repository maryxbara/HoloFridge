/** /api/academy/v3 payloads (backend/src/academy/v3.ts). */

import type { AcademyCertificate } from '../lesson';
import type { BridgeRoute } from './bridgeRoutes';
import type { OptionIcon } from './optionIcons';

export type V3TrackId = 'fridge' | 'kitchen' | 'shopping' | 'nutrition' | 'sport';
export type V3LevelName = 'easy' | 'middle' | 'hard' | 'pro';
export type Teacher = 'holo' | 'legram';
export const V3_LEVEL_NAMES: readonly V3LevelName[] = ['easy', 'middle', 'hard', 'pro'];

export interface V3LevelSummary {
  level: number;
  name: V3LevelName;
  total: number;
  done: number;
  shipped: number;
  open: boolean;
  certificate: AcademyCertificate | null;
}

export interface V3TrackSummary {
  track: V3TrackId;
  name: string;
  teacher: Teacher;
  total: number;
  done: number;
  level: number;
  levels: V3LevelSummary[];
}

/** Today's lessons against the plan (spec 3); `film` is due before a Standard user's lesson 2 or 3. */
export interface V3Today {
  plan: 'free' | 'standard' | 'premium';
  limit: number | null;
  done: number;
  left: number | null;
  blocked: boolean;
  film: { slot: number; video: string | null; poster: string; seconds: number } | null;
}

export interface V3FilmResult {
  slot: number;
  already: boolean;
  today: V3Today;
}

export interface V3Tracks {
  days_completed: number;
  today: V3Today;
  tracks: V3TrackSummary[];
}

export type V3LessonState = 'done' | 'open' | 'locked' | 'premium';

export interface V3LessonRow {
  id: string;
  n: number;
  title: string;
  cover: string;
  film: boolean;
  premium: boolean;
  questions: number;
  bridge_route: BridgeRoute | null;
  state: V3LessonState;
}

export interface V3UnitView {
  unit: number;
  units: number;
  title: string;
  total: number;
  done: number;
  lessons: V3LessonRow[];
  /** The unit's Premium Lab lesson (units 7 and 10), shipped or not. */
  lab: { id: string; n: number; shipped: boolean; state: V3LessonState } | null;
}

export interface V3ExamState {
  node_id: string;
  questions: number;
  pass: number;
  /** Lessons the exam asks for: 50, or 48 without Premium. */
  required: number;
  open: boolean;
  ready: boolean;
  passed: boolean;
  tried_today: boolean;
  last: { local_date: string; correct: number; total: number; passed: boolean } | null;
}

export interface V3LevelView {
  track: V3TrackId;
  name: string;
  teacher: Teacher;
  level: number;
  level_name: V3LevelName;
  total: number;
  done: number;
  today: V3Today;
  units: V3UnitView[];
  exam: V3ExamState;
  certificate: AcademyCertificate | null;
}

export interface V3Source {
  title: string;
  url: string | null;
}

/** As the server deals it: order items and the right side of a match come shuffled, each with its index in the file. */
export type V3PlayQuestion = { key: string; q: string; why?: string; source?: V3Source } & (
  | { type: 'choice'; options: string[]; icons?: (OptionIcon | null)[]; answer?: number }
  | { type: 'watch'; video: string; options: string[]; icons?: (OptionIcon | null)[]; answer?: number }
  | { type: 'truefalse'; answer?: boolean }
  | { type: 'order'; items: { id: number; text: string }[] }
  | { type: 'match'; left: string[]; right: { id: number; text: string }[]; answer?: string[] }
);

export interface V3BridgeStep {
  type: 'bridge';
  key: string;
  route: BridgeRoute;
  action: string;
  recall_next: string;
  next_lesson_id: string | null;
}

export type V3Step = V3PlayQuestion | V3BridgeStep;

/** A teach card before the questions: a fact, or a question whose answer a tap shows. */
/** `photo`: the card's own picture in academy-media/lessons/ (served like covers); without one the card shows the lesson cover. */
export type V3TeachCard = ({ kind: 'fact'; text: string } | { kind: 'reveal'; q: string; a: string }) & { source?: V3Source; photo?: string };

/** The lesson's rhythm (handoff/academy-guide), in the user's language. */
export interface V3Guide {
  who: Teacher;
  intro: string;
  teach: V3TeachCard[];
  /** The halfway line shows after this many questions. */
  mid_beat_after: number;
  reactions: { correct: string[]; wrong: string[]; mid: string[]; bridge: string };
}

export interface V3LessonPayload {
  lesson: {
    id: string;
    track: V3TrackId;
    track_name: string;
    teacher: Teacher;
    level: number;
    level_name: V3LevelName;
    unit: number;
    n: number;
    premium: boolean;
    title: string;
    media: { cover: string; video?: string; poster?: string; caption_at?: number; line?: string };
    done: boolean;
    recall: string | null;
    questions: V3Step[];
    next: { id: string; title: string; cover: string } | null;
    /** The level's last lesson for this user (the Lab skipped without Premium). */
    level_end: boolean;
    /** None: the plain flow, without teach cards or reactions. */
    guide?: V3Guide | null;
  };
}

export interface V3Exam {
  node_id: string;
  track: V3TrackId;
  level: number;
  level_name: V3LevelName;
  name: string;
  questions: V3PlayQuestion[];
  pass: number;
  total: number;
}

export type V3Choice = string | string[];

export interface V3ExamAnswer {
  correct: boolean;
  answer: V3Choice;
  why: string;
  source: V3Source | null;
}

export interface V3ExamResult {
  node_id: string;
  xp: number;
  correct: number;
  total: number;
  pass: number;
  passed: boolean;
  already: boolean;
  subject: string;
  level: string;
  certificate: AcademyCertificate | null;
  certificate_new: boolean;
}

export interface V3CompleteResult {
  lesson_id: string;
  xp: number;
  already: boolean;
  next_lesson_id: string | null;
  level_end: boolean;
  /** On the level's last lesson: the level exam can be taken now. */
  exam_open: boolean;
}
