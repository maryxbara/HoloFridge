/**
 * The check every V3 lesson file passes before it ships (and `npm run
 * check:lessons -- <file>` on a delivered batch). A batch may hold any lessons
 * of any track and level; `complete` also asks for all 50 of each level.
 */

import {
  BRIDGE_ROUTES,
  V3_LANGUAGES,
  V3_LEVELS,
  V3_LESSONS_PER_FILE,
  V3_LESSONS_PER_UNIT,
  V3_PREFIX,
  V3_QUESTIONS,
  V3_QUESTION_TYPES,
  V3_TRACKS,
  V3_UNITS,
  isBridgeRoute,
  levelName,
  type V3Track,
  type V3TrackFile,
} from './schema.js';

/** Holo copy rules: periods only, never "unlimited", no medical words. */
export const EXCLAMATION = /[!¡]/;
export const UNLIMITED = /unlimited|без\s*ліміт|безлім/i;
export const MEDICAL = /\b(diagnos\w*|treat(s|ed|ing|ment)?|cure[sd]?|curing|deficien\w*)\b|діагноз|лікуван|вилікув|дефіцит/i;

/**
 * Every lesson's media is named after it, so none is shared (batch1:
 * covers/cover_<id>.jpg, videos/video_<id>.mp4 and video_<id>_poster.jpg).
 * A watch question may instead play a Preview v2 clip, academy-media/tasks/<name>.mp4
 * with its poster <name>.jpg (LESSONS_SPEC.md: ks1-1-3 plays tasks/preview.mp4).
 */
export const v3Cover = (id: string) => `cover_${id}.jpg`;
export const v3Video = (id: string) => `academy-media/lessons/video_${id}.mp4`;
const TASK_CLIP = /^academy-media\/tasks\/[a-z0-9_-]+\.mp4$/;
/** The film's poster: the one named, else the one beside it. */
export const v3Poster = (video: string) => video.replace(/\.mp4$/, TASK_CLIP.test(video) ? '.jpg' : '_poster.jpg');

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** The lesson the bridge must lead to: the next in its unit, the first of the next unit, or none after the last. */
export function expectedNext(track: V3Track, level: number, unit: number, n: number): string | null {
  if (n < V3_LESSONS_PER_UNIT) return `${V3_PREFIX[track]}${level}-${unit}-${n + 1}`;
  if (unit < V3_UNITS) return `${V3_PREFIX[track]}${level}-${unit + 1}-1`;
  return level < V3_LEVELS.length ? `${V3_PREFIX[track]}${level + 1}-1-1` : null;
}

export function validateV3(files: readonly unknown[], opts: { complete?: boolean } = {}): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const covers = new Map<string, string>();
  const videos = new Map<string, string>();
  const perLevel = new Map<string, number>();

  files.forEach((raw, fi) => {
    const at = files.length > 1 ? `file ${fi + 1}` : 'file';
    if (!isObj(raw)) return void errors.push(`${at}: not an object`);
    const file = raw as Partial<V3TrackFile>;
    if (typeof file.version !== 'string' || !file.version) errors.push(`${at}: no version`);
    const langs = Array.isArray(file.languages) ? file.languages : [];
    for (const l of V3_LANGUAGES) if (!langs.includes(l)) errors.push(`${at}: languages must include ${l}`);
    const sources = isObj(file.sources) ? (file.sources as Record<string, unknown>) : {};
    for (const [key, s] of Object.entries(sources)) {
      if (!isObj(s) || typeof s.title !== 'string' || !s.title.trim()) errors.push(`${at}: source ${key} has no title`);
      if (!isObj(s) || (s.url !== null && (typeof s.url !== 'string' || !/^https:\/\/\S+$/.test(s.url)))) errors.push(`${at}: source ${key} needs an https url, or null for a fact about the app itself`);
    }
    if (!Array.isArray(file.lessons) || file.lessons.length === 0) return void errors.push(`${at}: no lessons`);

    for (const lesson of file.lessons as unknown[]) {
      if (!isObj(lesson)) {
        errors.push(`${at}: a lesson is not an object`);
        continue;
      }
      const id = typeof lesson.id === 'string' ? lesson.id : '?';
      const where = `lesson ${id}`;
      const copy = (what: string, v: unknown) => {
        if (!isObj(v)) return void errors.push(`${where}: ${what} is missing`);
        for (const l of V3_LANGUAGES) {
          const s = v[l];
          if (typeof s !== 'string' || !s.trim()) {
            errors.push(`${where}: ${what} has no ${l}`);
            continue;
          }
          if (EXCLAMATION.test(s)) errors.push(`${where}: ${what} (${l}) has an exclamation mark`);
          if (UNLIMITED.test(s)) errors.push(`${where}: ${what} (${l}) says "unlimited"`);
          if (MEDICAL.test(s)) errors.push(`${where}: ${what} (${l}) uses a medical word`);
        }
      };

      if (ids.has(id)) errors.push(`${where}: id repeats`);
      ids.add(id);
      const track = lesson.track as V3Track;
      if (!(V3_TRACKS as readonly string[]).includes(track)) {
        errors.push(`${where}: unknown track ${String(lesson.track)}`);
        continue;
      }
      const level = lesson.level;
      const unit = lesson.unit;
      const n = lesson.n;
      if (!isInt(level, 1, 4)) errors.push(`${where}: level must be 1–4`);
      if (!isInt(unit, 1, V3_UNITS)) errors.push(`${where}: unit must be 1–${V3_UNITS}`);
      if (!isInt(n, 1, V3_LESSONS_PER_UNIT)) errors.push(`${where}: n must be 1–${V3_LESSONS_PER_UNIT}`);
      const placed = isInt(level, 1, 4) && isInt(unit, 1, V3_UNITS) && isInt(n, 1, V3_LESSONS_PER_UNIT);
      if (placed && id !== `${V3_PREFIX[track]}${level}-${unit}-${n}`) errors.push(`${where}: id must be ${V3_PREFIX[track]}${level}-${unit}-${n}`);
      if (placed) {
        const key = `${track}/${levelName(level)}`;
        perLevel.set(key, (perLevel.get(key) ?? 0) + 1);
      }
      if (typeof lesson.premium !== 'boolean') errors.push(`${where}: premium must be true or false`);
      copy('title', lesson.title);

      const media = isObj(lesson.media) ? lesson.media : null;
      const cover = media?.cover;
      if (cover !== v3Cover(id)) errors.push(`${where}: media.cover must be ${v3Cover(id)}, the lesson's own`);
      else if (covers.has(cover)) errors.push(`${where}: cover ${cover} is already lesson ${covers.get(cover)}'s`);
      else covers.set(cover, id);
      const video = media?.video;
      const qs = Array.isArray(lesson.questions) ? (lesson.questions as unknown[]) : [];
      if (video !== undefined) {
        const taskClip = typeof video === 'string' && TASK_CLIP.test(video);
        const watched = qs.some((q) => isObj(q) && q.type === 'watch');
        if (video !== v3Video(id) && !(taskClip && watched))
          errors.push(`${where}: media.video must be ${v3Video(id)}, the lesson's own, or a Preview v2 clip a watch question plays`);
        else if (videos.has(video)) errors.push(`${where}: video ${video} is already lesson ${videos.get(video)}'s`);
        else videos.set(video, id);
        if (typeof video === 'string' && media?.poster !== undefined && media.poster !== v3Poster(video)) errors.push(`${where}: media.poster must be ${v3Poster(video)}`);
      } else if (media?.poster !== undefined) errors.push(`${where}: media.poster without media.video`);
      if (media?.caption_at !== undefined) {
        const at = media.caption_at;
        if (video === undefined) errors.push(`${where}: media.caption_at without media.video`);
        else if (typeof at !== 'number' || !(at >= 0 && at <= 10)) errors.push(`${where}: media.caption_at must be seconds between 0 and 10`);
      }
      if (media?.line !== undefined) {
        if (video === undefined) errors.push(`${where}: media.line without media.video`);
        else copy('media.line', media.line);
      }

      if (qs.length !== V3_QUESTIONS) errors.push(`${where}: needs ${V3_QUESTIONS} questions, has ${qs.length}`);
      qs.forEach((rawQ, i) => {
        const qAt = `question ${i + 1}`;
        if (!isObj(rawQ)) return void errors.push(`${where}: ${qAt} is not an object`);
        const q = rawQ;
        const last = i === V3_QUESTIONS - 1;
        if (last !== (q.type === 'bridge')) {
          errors.push(`${where}: ${last ? `${qAt} must be the bridge` : `${qAt} cannot be a bridge`}`);
          if (q.type === 'bridge') return;
        }
        if (q.type === 'bridge') {
          if (!isBridgeRoute(q.route)) errors.push(`${where}: bridge route ${String(q.route)} is not one of ${BRIDGE_ROUTES.join(', ')}`);
          copy('bridge action', q.action);
          copy('bridge recallNext', q.recallNext);
          if (placed) {
            const want = expectedNext(track, level as number, unit as number, n as number);
            if ((q.nextLessonId ?? null) !== want) errors.push(`${where}: bridge nextLessonId must be ${want ?? 'null'}`);
          }
          return;
        }
        if (!V3_QUESTION_TYPES.includes(q.type as never)) return void errors.push(`${where}: ${qAt} has unknown type ${String(q.type)}`);
        copy(`${qAt} q`, q.q);
        copy(`${qAt} why`, q.why);
        if (typeof q.source !== 'string' || !sources[q.source]) errors.push(`${where}: ${qAt} has no source in the file's sources`);
        const options = (min: number, max: number) => {
          const list = Array.isArray(q.options) ? q.options : [];
          if (list.length < min || list.length > max) errors.push(`${where}: ${qAt} needs ${min}–${max} options`);
          list.forEach((o, oi) => copy(`${qAt} option ${oi + 1}`, o));
          if (!isInt(q.answer, 0, Math.max(0, list.length - 1))) errors.push(`${where}: ${qAt} answer must be an option index`);
          if (new Set(list.map((o) => (isObj(o) ? o.en : o))).size !== list.length) errors.push(`${where}: ${qAt} options repeat`);
        };
        switch (q.type) {
          case 'choice':
            options(2, 4);
            break;
          case 'truefalse':
            if (typeof q.answer !== 'boolean') errors.push(`${where}: ${qAt} answer must be true or false`);
            break;
          case 'order': {
            const items = Array.isArray(q.items) ? q.items : [];
            if (items.length < 2 || items.length > 6) errors.push(`${where}: ${qAt} needs 2–6 items`);
            items.forEach((o, oi) => copy(`${qAt} item ${oi + 1}`, o));
            break;
          }
          case 'match': {
            const pairs = Array.isArray(q.pairs) ? q.pairs : [];
            if (pairs.length < 2 || pairs.length > 6) errors.push(`${where}: ${qAt} needs 2–6 pairs`);
            const lefts: unknown[] = [];
            pairs.forEach((p, pi) => {
              if (!Array.isArray(p) || p.length !== 2) return void errors.push(`${where}: ${qAt} pair ${pi + 1} must be two sides`);
              p.forEach((side) => copy(`${qAt} pair ${pi + 1}`, side));
              lefts.push(isObj(p[0]) ? p[0].en : p[0]);
            });
            if (new Set(lefts).size !== lefts.length) errors.push(`${where}: ${qAt} left sides repeat`);
            break;
          }
          case 'watch':
            options(2, 4);
            // A watch plays the lesson's own film, or a Preview v2 task clip when the lesson has no video.
            if (typeof video === 'string' ? q.video !== video : !TASK_CLIP.test(String(q.video)))
              errors.push(`${where}: ${qAt} must play the lesson's own media.video, or a task clip when there is none`);
            break;
        }
      });
    }
  });

  if (opts.complete) {
    for (const [key, count] of perLevel) if (count !== V3_LESSONS_PER_FILE) errors.push(`${key}: ${count} of ${V3_LESSONS_PER_FILE} lessons`);
  }
  return errors;
}
