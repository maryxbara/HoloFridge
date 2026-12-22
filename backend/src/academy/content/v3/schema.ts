/**
 * Academy V3 lessons (handoff/endless-game/V3_SPEC.md, the format of
 * handoff/academy-content/pilot_level1_unit1.json): 5 tracks × 4 levels, one
 * file per track and level (tracks/<track>/<level>.json) with 50 lessons in
 * 10 units of 5. A lesson has 5 questions; the fifth is always the bridge into
 * a real page. Copy is written in the file in EN and UA; other languages read
 * EN. Every question but the bridge names a source from the file's `sources`.
 */

export const V3_TRACKS = ['fridge', 'kitchen', 'shopping', 'nutrition', 'sport'] as const;
export type V3Track = (typeof V3_TRACKS)[number];

/** Level 1–4 in a lesson, its name in the file path. */
export const V3_LEVELS = ['easy', 'middle', 'hard', 'pro'] as const;
export type V3Level = (typeof V3_LEVELS)[number];
export const levelName = (n: number): V3Level | null => V3_LEVELS[n - 1] ?? null;

/** Lesson ids are <prefix><level>-<unit>-<n>, as in the pilot (fh1-1-1). */
export const V3_PREFIX: Readonly<Record<V3Track, string>> = { fridge: 'fh', kitchen: 'ks', shopping: 'sh', nutrition: 'nu', sport: 'sp' };

export const V3_UNITS = 10;
export const V3_LESSONS_PER_UNIT = 5;
export const V3_LESSONS_PER_FILE = V3_UNITS * V3_LESSONS_PER_UNIT;
export const V3_QUESTIONS = 5;

/** The only pages a bridge may open (Mariia, 13 Nov). The app maps each key to its screen. */
export const BRIDGE_ROUTES = [
  'home.inventory',
  'home.inventory.add',
  'home.inventory.sortExpiry',
  'recipes.today',
  'recipes.mealPlan',
  'shopping.list',
  'shopping.add',
  'scan',
  'coach.workout',
  'coach.space',
  'coach.progress',
  'messages',
] as const;
export type BridgeRoute = (typeof BRIDGE_ROUTES)[number];
export const isBridgeRoute = (v: unknown): v is BridgeRoute => typeof v === 'string' && (BRIDGE_ROUTES as readonly string[]).includes(v);

export const V3_LANGUAGES = ['en', 'ua'] as const;
export type V3Language = (typeof V3_LANGUAGES)[number];
/** Copy as written in the file: EN and UA always, other languages optional. */
export type Loc = { en: string; ua: string } & Partial<Record<string, string>>;

export type QuestionType = 'choice' | 'truefalse' | 'order' | 'match' | 'watch';
export const V3_QUESTION_TYPES: readonly QuestionType[] = ['choice', 'truefalse', 'order', 'match', 'watch'];

interface Fact {
  q: Loc;
  why: Loc;
  /** A key of the file's `sources`. */
  source: string;
}

export type V3Question =
  | (Fact & { type: 'choice'; options: Loc[]; answer: number })
  | (Fact & { type: 'truefalse'; answer: boolean })
  /** `items` in the right order; the app shuffles them. */
  | (Fact & { type: 'order'; items: Loc[] })
  /** Left sides are unique; a right side may repeat (Raw fish and Raw mince both go Bottom), so it is graded by value. */
  | (Fact & { type: 'match'; pairs: [Loc, Loc][] })
  /** `video` is the lesson's own `media.video`. */
  | (Fact & { type: 'watch'; video: string; options: Loc[]; answer: number });

export interface V3Bridge {
  type: 'bridge';
  route: BridgeRoute;
  /** The one small thing to do on that page. */
  action: Loc;
  /** The line the next lesson opens with, recalling this action. */
  recallNext: Loc;
  /** The next lesson in the level; null only after the last one (the level exam follows). */
  nextLessonId: string | null;
}

export interface V3Lesson {
  id: string;
  track: V3Track;
  level: number;
  unit: number;
  n: number;
  /** Premium Lab: Premium only. */
  premium: boolean;
  title: Loc;
  /**
   * The lesson's own pictures, never shared: a cover always; a film for a
   * video lesson, with the poster shown until it loads (validate.ts names them).
   */
  /** line: what the film's character says (spoken in English); caption_at: the second it starts. The app shows the line in the user's language from then. */
  media: { cover: string; video?: string; poster?: string; caption_at?: number; line?: Loc };
  questions: [...V3Question[], V3Bridge];
}

export interface V3Source {
  title: string;
  /** null only for a fact about the app itself. */
  url: string | null;
}

export interface V3TrackFile {
  version: string;
  languages: string[];
  sources: Record<string, V3Source>;
  lessons: V3Lesson[];
}

/**
 * A lesson's rhythm (handoff/academy-guide): what the teacher says before the
 * questions, each with a source key of the lesson's track file and the
 * question it prepares (fromQ, version 2), and the question after which the
 * teacher marks halfway.
 */
/**
 * `photo` (optional, 7 Dec 2026): the card's own picture, a file name in the
 * academy-media bucket's lessons/ folder like the cover (teach_<id>_<n>.jpg).
 * Without one the app shows the lesson's cover, so every card has a picture.
 */
export type V3TeachItem = ({ kind: 'fact'; text: Loc; source: string } | { kind: 'reveal'; q: Loc; a: Loc; source: string }) & { fromQ?: number; photo?: string };

type GuideTeacher = 'holo' | 'legram';

export interface V3Guide {
  who: GuideTeacher;
  teach: V3TeachItem[];
  midBeatAfter: number;
}

export interface V3GuideFile {
  version: number;
  /** The delivered guide batches these came from. */
  batches: string[];
  guides: Record<string, V3Guide>;
}

/** The teacher's short lines around the questions (handoff/academy-guide/reactions.json). */
export interface V3Reactions {
  version: number;
  correct: Loc[];
  wrong: Loc[];
  mid: Loc[];
  bridgeHolo: Loc;
  bridgeLegram: Loc;
  intro: Record<GuideTeacher, Loc>;
}
