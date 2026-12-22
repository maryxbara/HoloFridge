/**
 * The V3 lessons that ship with the server: tracks/<track>/<level>.json, one
 * import per file. A delivered batch adds its file here; the test runs the
 * validator over everything listed.
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { levelName, type Loc, type V3Bridge, type V3GuideFile, type V3Lesson, type V3Level, type V3Question, type V3Reactions, type V3Source, type V3Track, type V3TrackFile } from './schema.js';
import { v3Poster } from './validate.js';

/*
 * 25 Nov 2026: the lesson files are 20 MB of JSON. Imported, tsc typed every
 * literal and ran out of heap on Render (2 GB), so they are read at start-up
 * instead. The server runs from backend/ (tsx src/server.ts or node dist/server.js),
 * and src/ ships with the repo, so the files resolve from the working directory.
 */
const V3_DIR = [
  path.join(process.cwd(), 'src/academy/content/v3'),
  path.join(process.cwd(), 'backend/src/academy/content/v3'),
].find((dir) => existsSync(path.join(dir, 'guides.json'))) ?? path.join(process.cwd(), 'src/academy/content/v3');
const readJson = (rel: string): unknown => JSON.parse(readFileSync(path.join(V3_DIR, rel), 'utf8'));

const fridgeEasy = readJson('tracks/fridge/easy.json');
const kitchenEasy = readJson('tracks/kitchen/easy.json');
const shoppingEasy = readJson('tracks/shopping/easy.json');
const nutritionEasy = readJson('tracks/nutrition/easy.json');
const sportEasy = readJson('tracks/sport/easy.json');
const fridgeMiddle = readJson('tracks/fridge/middle.json');
const kitchenMiddle = readJson('tracks/kitchen/middle.json');
const shoppingMiddle = readJson('tracks/shopping/middle.json');
const nutritionMiddle = readJson('tracks/nutrition/middle.json');
const sportMiddle = readJson('tracks/sport/middle.json');
const fridgeHard = readJson('tracks/fridge/hard.json');
const kitchenHard = readJson('tracks/kitchen/hard.json');
const shoppingHard = readJson('tracks/shopping/hard.json');
const nutritionHard = readJson('tracks/nutrition/hard.json');
const sportHard = readJson('tracks/sport/hard.json');
const fridgePro = readJson('tracks/fridge/pro.json');
const kitchenPro = readJson('tracks/kitchen/pro.json');
const shoppingPro = readJson('tracks/shopping/pro.json');
const nutritionPro = readJson('tracks/nutrition/pro.json');
const sportPro = readJson('tracks/sport/pro.json');
const guideFile = readJson('guides.json');
const reactionsFile = readJson('reactions.json');

/** JSON widens literals, so the files are typed here and checked by validateV3 in the test. */
const file = (json: unknown) => json as V3TrackFile;

export const V3_FILES: Readonly<Partial<Record<V3Track, Partial<Record<V3Level, V3TrackFile>>>>> = {
  fridge: { easy: file(fridgeEasy), middle: file(fridgeMiddle), hard: file(fridgeHard), pro: file(fridgePro) },
  kitchen: { easy: file(kitchenEasy), middle: file(kitchenMiddle), hard: file(kitchenHard), pro: file(kitchenPro) },
  shopping: { easy: file(shoppingEasy), middle: file(shoppingMiddle), hard: file(shoppingHard), pro: file(shoppingPro) },
  nutrition: { easy: file(nutritionEasy), middle: file(nutritionMiddle), hard: file(nutritionHard), pro: file(nutritionPro) },
  sport: { easy: file(sportEasy), middle: file(sportMiddle), hard: file(sportHard), pro: file(sportPro) },
};

const byId = new Map<string, { lesson: V3Lesson; sources: Record<string, V3Source> }>();
for (const levels of Object.values(V3_FILES)) {
  for (const file of Object.values(levels ?? {})) for (const lesson of file.lessons) byId.set(lesson.id, { lesson, sources: file.sources });
}

export const v3Lesson = (id: string): V3Lesson | null => byId.get(id)?.lesson ?? null;
/** A lesson with its file's sources. */
export const v3Entry = (id: string): { lesson: V3Lesson; sources: Record<string, V3Source> } | null => byId.get(id) ?? null;

/** Shipped lessons of a track and level, in order (unit, then n). */
export function v3Lessons(track: V3Track, level: number): V3Lesson[] {
  const name = levelName(level);
  const file = name ? V3_FILES[track]?.[name] : undefined;
  return [...(file?.lessons ?? [])].sort((a, b) => a.unit - b.unit || a.n - b.n);
}

/** A language the file holds, else EN. */
export const pick = (v: Loc, lang: string): string => {
  const s = v[lang === 'uk' ? 'ua' : lang];
  return typeof s === 'string' && s.trim() ? s : v.en;
};

type Localized<T> = T extends Loc ? string : T extends readonly unknown[] ? { [K in keyof T]: Localized<T[K]> } : T extends object ? { [K in keyof T]: Localized<T[K]> } : T;
const isLoc = (v: unknown): v is Loc => typeof v === 'object' && v !== null && !Array.isArray(v) && typeof (v as Loc).en === 'string';
function localize<T>(v: T, lang: string): Localized<T> {
  if (isLoc(v)) return pick(v, lang) as Localized<T>;
  if (Array.isArray(v)) return v.map((x) => localize(x, lang)) as Localized<T>;
  if (typeof v === 'object' && v !== null) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, localize(x, lang)])) as Localized<T>;
  return v as Localized<T>;
}

export type V3LessonView = Localized<Omit<V3Lesson, 'questions'>> & {
  questions: (Localized<V3Question> & { source: V3Source } | Localized<V3Bridge>)[];
};

/** "Source: " shows the title up to " — " (LESSONS_SPEC.md). */
const sourceLine = (s: V3Source): V3Source => ({ title: s.title.split(' — ')[0].trim(), url: s.url });

export const V3_GUIDES = guideFile as V3GuideFile;
export const V3_REACTIONS = reactionsFile as V3Reactions;

/** A teach card's own photo: a file name in academy-media/lessons/, as covers are. */
export const TEACH_PHOTO = /^[a-z0-9_.-]+\.(jpg|jpeg|webp|png)$/i;

export type V3TeachView = ({ kind: 'fact'; text: string; source: V3Source } | { kind: 'reveal'; q: string; a: string; source: V3Source }) & { photo?: string };

export interface V3GuideView {
  who: 'holo' | 'legram';
  /** The teacher's line over the teach cards. */
  intro: string;
  teach: V3TeachView[];
  mid_beat_after: number;
  reactions: { correct: string[]; wrong: string[]; mid: string[]; bridge: string };
}

/**
 * A lesson's rhythm in one language, each teach item with its source from the
 * lesson's own file; null when the lesson has no guide (it keeps the plain flow).
 */
export function v3GuideView(id: string, lang: string, sources: Record<string, V3Source>): V3GuideView | null {
  const g = V3_GUIDES.guides[id];
  if (!g) return null;
  const r = V3_REACTIONS;
  return {
    who: g.who,
    intro: pick(r.intro[g.who], lang),
    teach: g.teach.map((it) => {
      const photo = typeof it.photo === 'string' && TEACH_PHOTO.test(it.photo) ? { photo: it.photo } : {};
      return it.kind === 'fact'
        ? { kind: 'fact' as const, text: pick(it.text, lang), source: sourceLine(sources[it.source]), ...photo }
        : { kind: 'reveal' as const, q: pick(it.q, lang), a: pick(it.a, lang), source: sourceLine(sources[it.source]), ...photo };
    }),
    mid_beat_after: g.midBeatAfter,
    reactions: {
      correct: r.correct.map((l) => pick(l, lang)),
      wrong: r.wrong.map((l) => pick(l, lang)),
      mid: r.mid.map((l) => pick(l, lang)),
      bridge: pick(g.who === 'legram' ? r.bridgeLegram : r.bridgeHolo, lang),
    },
  };
}

/** A lesson in one language: each fact carries its source, a film its poster. */
export function v3LessonView(id: string, lang: string): V3LessonView | null {
  const hit = byId.get(id);
  if (!hit) return null;
  const { questions, media, ...rest } = hit.lesson;
  return {
    ...localize(rest, lang),
    media: media.video ? { ...media, poster: media.poster ?? v3Poster(media.video), ...(media.line ? { line: pick(media.line, lang) } : {}) } : { ...media },
    questions: questions.map((q) => (q.type === 'bridge' ? localize(q, lang) : { ...localize(q, lang), source: sourceLine(hit.sources[q.source]) })),
  } as V3LessonView;
}
