/**
 * The V3 curriculum map (handoff/academy-content/curriculum_1000.json, copied
 * unchanged): every track's name, page and teacher, and every unit's title,
 * lesson count and Premium Lab lesson, written or not. The map is the source of
 * truth for the totals the app shows (a level is 50 lessons, a track 200); the
 * lesson files hold what is shipped.
 */

// The compiled server (node dist/server.js) needs `with { type: 'json' }`;
// tsconfig.test.json (moduleResolution node) reports it as TS2823, hence the ignore.
// @ts-ignore
import curriculum from './curriculum.json' with { type: 'json' };
import type { AcademyCertLevel, AcademyCertSubject } from '../../types.js';
import { V3_LEVELS, V3_TRACKS, type Loc, type V3Level, type V3Track } from './schema.js';

export type Teacher = 'holo' | 'legram';

export interface V3Unit {
  id: string;
  track: V3Track;
  level: V3Level;
  unit: number;
  title: Loc;
  lessons: number;
  teacher: Teacher;
  lastBridgeRoute: string;
  /** The lesson number (n) of the unit's Premium Lab lesson, or null. */
  premiumLabLesson: number | null;
  videoLessons: number;
  status: 'written' | 'planned';
}

export interface V3Map {
  version: string;
  total: { tracks: number; levels: number; units: number; lessons: number; videoLessons: number; premiumLabLessons: number };
  tracks: Record<V3Track, { name: Loc; page: string; teacher: Teacher }>;
  units: V3Unit[];
}

export const V3_MAP = curriculum as unknown as V3Map;

export const unitsOf = (track: V3Track, level: V3Level): V3Unit[] =>
  V3_MAP.units.filter((u) => u.track === track && u.level === level).sort((a, b) => a.unit - b.unit);

export const levelTotal = (track: V3Track, level: V3Level): number => unitsOf(track, level).reduce((s, u) => s + u.lessons, 0);
export const trackTotal = (track: V3Track): number => V3_LEVELS.reduce((s, l) => s + levelTotal(track, l), 0);
export const teacherOf = (track: V3Track): Teacher => V3_MAP.tracks[track].teacher;

/** The certificate a track and level gives: the v2 subjects and levels, plus Pro (Mariia, 13 Nov). */
export const CERT_SUBJECT: Readonly<Record<V3Track, AcademyCertSubject>> = { fridge: 'fridge', kitchen: 'cooking', shopping: 'shopping', nutrition: 'nutrition', sport: 'movement' };
export const CERT_LEVEL: Readonly<Record<V3Level, AcademyCertLevel>> = { easy: 'foundations', middle: 'applied', hard: 'mastery', pro: 'pro' };

/** Completion and answer rows of V3 live beside v2's, told apart by the "v3:" node id. */
export const v3NodeId = (lessonId: string) => `v3:${lessonId}`;
export const examNodeId = (track: V3Track, level: V3Level) => `v3:${track}:${level}:exam`;

export const isTrack = (v: unknown): v is V3Track => typeof v === 'string' && (V3_TRACKS as readonly string[]).includes(v);
export const isLevel = (v: unknown): v is V3Level => typeof v === 'string' && (V3_LEVELS as readonly string[]).includes(v);
