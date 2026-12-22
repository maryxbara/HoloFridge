/**
 * Academy V3 lessons: the shipped track files pass the check (units 1 to 10
 * of Easy and 1 to 6 of Middle, copied from the delivered files, each Middle
 * unit with its 35 media paths), the bridge allow-list is the 12 keys and the app's copy
 * of it, every rule of the check rejects what it should, and the loader gives a
 * lesson in EN or UA with its sources and poster.
 */
import fs from 'node:fs';
import path from 'node:path';
import { V3_FILES, pick, v3Lesson, v3LessonView, v3Lessons } from '../../src/academy/content/v3/load';
import { BRIDGE_ROUTES, V3_LEVELS, V3_TRACKS } from '../../src/academy/content/v3/schema';
import { V3_MAP } from '../../src/academy/content/v3/map';
import { V3_LAB_LESSON } from '../../src/academy/v3';
import { expectedNext, v3Poster, validateV3 } from '../../src/academy/content/v3/validate';

const root = path.join(__dirname, '../../..');
const shipped = Object.values(V3_FILES).flatMap((levels) => Object.values(levels ?? {}));
const deliveredPaths = fs.existsSync(path.join(root, 'handoff/academy-content'))
  ? fs.readdirSync(path.join(root, 'handoff/academy-content')).filter((f) => /^(pilot|batch)\d*_level\d_unit\d+\.json$/.test(f)).map((f) => path.join(root, `handoff/academy-content/${f}`))
  : [];

/** A copy of the fridge file to break one rule at a time. */
const fridge = () => JSON.parse(JSON.stringify(V3_FILES.fridge!.easy));
const errorsOf = (mutate: (f: any) => void) => {
  const f = fridge();
  mutate(f);
  return validateV3([f]);
};

describe('shipped V3 lessons', () => {
  it('pass the check', () => {
    expect(validateV3(shipped)).toEqual([]);
  });

  it('are units 1 to 10 of all 4 levels, five lessons each, in order', () => {
    const prefix = { fridge: 'fh', kitchen: 'ks', shopping: 'sh', nutrition: 'nu', sport: 'sp' } as const;
    for (const t of V3_TRACKS) {
      for (let level = 1; level <= 4; level++) {
        expect(v3Lessons(t, level).map((l) => l.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((u) => [1, 2, 3, 4, 5].map((n) => `${prefix[t]}${level}-${u}-${n}`)));
      }
    }
  });

  it('Middle units 1–6 each have 35 media paths: 25 covers, 5 films, 5 posters', () => {
    const middle = V3_TRACKS.flatMap((t) => v3Lessons(t, 2));
    for (const unit of [1, 2, 3, 4, 5, 6]) {
      const media = middle.filter((l) => l.unit === unit).map((l) => l.media);
      const paths = media.flatMap((m) => [m.cover, m.video, m.poster].filter(Boolean));
      expect([unit, paths.length, new Set(paths).size]).toEqual([unit, 35, 35]);
      expect([media.filter((m) => m.cover).length, media.filter((m) => m.video).length, media.filter((m) => m.poster).length]).toEqual([25, 5, 5]);
    }
  });

  it('are copied unchanged from the delivered files', () => {
    const delivered = deliveredPaths.map((p) => JSON.parse(fs.readFileSync(p, 'utf8')));
    if (!delivered.length) return;
    const lessons = new Map(delivered.flatMap((d) => d.lessons.map((l: { id: string }) => [l.id, l])));
    const sources = Object.assign({}, ...delivered.map((d) => d.sources));
    expect(shipped.reduce((n, f) => n + f.lessons.length, 0)).toBe(1000);
    expect(lessons.size).toBe(1000);
    // 19 Nov 2026: shipped files carry 15 languages (and media.caption_at, added 20 Nov); the delivered batches are EN and UA, so compare those two.
    const enUa = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(enUa)
      : v && typeof v === 'object' ? ('en' in v && 'ua' in v ? { en: (v as any).en, ua: (v as any).ua } : Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'caption_at' && k !== 'line').map(([k, x]) => [k, enUa(x)])))
      : v;
    for (const f of shipped) {
      for (const l of f.lessons) expect(enUa(l)).toEqual(enUa(lessons.get(l.id)));
      for (const [k, s] of Object.entries(f.sources)) expect(s).toEqual(sources[k]);
    }
  });

  it('mark Premium only the Lab lesson, lesson 5 of a Lab unit, in the shipped and every delivered file', () => {
    const dir = path.join(root, 'handoff/academy-content');
    const delivered = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^(pilot|batch)\w*\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))) : [];
    const labUnits = new Set(V3_MAP.units.filter((u) => u.premiumLabLesson).map((u) => `${u.track}:${u.level}:${u.unit}`));
    for (const f of [...shipped, ...delivered]) {
      for (const l of f.lessons) expect([l.id, l.premium]).toEqual([l.id, l.n === V3_LAB_LESSON && labUnits.has(`${l.track}:${V3_LEVELS[l.level - 1]}:${l.unit}`)]);
    }
  });
});

describe('bridge allow-list', () => {
  it('is exactly the 12 keys, the same list as the app', () => {
    expect(BRIDGE_ROUTES).toEqual([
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
    ]);
    const app = fs.readFileSync(path.join(root, 'frontend/src/academy/v3/bridgeRoutes.ts'), 'utf8');
    const list = app.match(/BRIDGE_ROUTES = \[([\s\S]*?)\] as const/)![1];
    expect([...list.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...BRIDGE_ROUTES]);
  });

  it('rejects any other route', () => {
    expect(errorsOf((f) => (f.lessons[0].questions[4].route = 'shopping.missing'))).toEqual([expect.stringContaining('bridge route shopping.missing is not one of')]);
  });
});

describe('the V3 check rejects', () => {
  const q = (f: any, i: number) => f.lessons[0].questions[i];

  it.each<[string, (f: any) => void, string]>([
    ['a bridge before question 5', (f) => f.lessons[0].questions.unshift(f.lessons[0].questions.pop()), 'question 1 cannot be a bridge'],
    ['no bridge at question 5', (f) => (f.lessons[0].questions[4] = q(f, 0)), 'question 5 must be the bridge'],
    ['four questions', (f) => f.lessons[0].questions.splice(1, 1), 'needs 5 questions, has 4'],
    ['a fact without a source', (f) => delete q(f, 0).source, "question 1 has no source in the file's sources"],
    ['a source not in the file', (f) => (q(f, 0).source = 'nowhere'), "question 1 has no source in the file's sources"],
    ['a source url that is not https', (f) => (f.sources.fs4.url = 'http://x.org'), 'source fs4 needs an https url'],
    ['a question without why', (f) => delete q(f, 1).why, 'question 2 why is missing'],
    ['missing UA', (f) => delete f.lessons[0].title.ua, 'title has no ua'],
    ['an exclamation mark', (f) => (q(f, 0).q.en = 'Cold!'), 'question 1 q (en) has an exclamation mark'],
    ['"unlimited"', (f) => (f.lessons[0].title.ua = 'Безлімітний холод.'), 'title (ua) says "unlimited"'],
    ['a medical word', (f) => (q(f, 0).why.en = 'This will cure it.'), 'question 1 why (en) uses a medical word'],
    ['an unknown type', (f) => (q(f, 0).type = 'photo'), 'question 1 has unknown type photo'],
    ['a choice answer off the options', (f) => (q(f, 0).answer = 7), 'question 1 answer must be an option index'],
    ['a true or false answer that is not', (f) => (q(f, 2).answer = 'yes'), 'question 3 answer must be true or false'],
    ['a match with a repeated left side', (f) => (q(f, 3).pairs[1][0] = q(f, 3).pairs[0][0]), 'question 4 left sides repeat'],
    ['a wrong id', (f) => (f.lessons[0].id = 'fr1-1-1'), 'id must be fh1-1-1'],
    ['a unit past 10', (f) => (f.lessons[0].unit = 11), 'unit must be 1–10'],
    ['a bridge to the wrong next lesson', (f) => (q(f, 4).nextLessonId = 'fh1-1-3'), 'bridge nextLessonId must be fh1-1-2'],
    ['a bridge without its action', (f) => delete q(f, 4).action, 'bridge action is missing'],
    ['a cover not its own', (f) => (f.lessons[0].media.cover = 'cover_ks1-1-1.jpg'), 'media.cover must be cover_fh1-1-1.jpg'],
    ['a film not its own', (f) => (f.lessons[0].media.video = 'academy-media/lessons/video_nu1-1-1.mp4'), 'media.video must be academy-media/lessons/video_fh1-1-1.mp4'],
    ['a Preview clip with no watch question', (f) => (f.lessons[0].media.video = 'academy-media/tasks/preview.mp4'), 'or a Preview v2 clip a watch question plays'],
    ['a poster without a film', (f) => (f.lessons[0].media.poster = 'academy-media/lessons/video_fh1-1-1_poster.jpg'), 'media.poster without media.video'],
  ])('%s', (_name, mutate, message) => {
    expect(errorsOf(mutate)).toEqual(expect.arrayContaining([expect.stringContaining(message)]));
  });

  it('a lesson twice, a shared cover and a watch that plays another film', () => {
    const a = fridge();
    expect(validateV3([a, fridge()])).toEqual(expect.arrayContaining([expect.stringContaining('id repeats'), expect.stringContaining('is already lesson fh1-1-1')]));
    const k = JSON.parse(JSON.stringify(V3_FILES.kitchen!.easy));
    k.lessons[0].media.video = 'academy-media/tasks/spare.mp4';
    k.lessons[0].questions[0] = { ...k.lessons[0].questions[0], type: 'watch', video: 'academy-media/tasks/other.mp4' };
    expect(validateV3([k])).toEqual([expect.stringContaining("question 1 must play the lesson's own media.video")]);
  });

  it('a level short of 50 lessons only when asked for a complete file', () => {
    const easy = V3_TRACKS.map((t) => V3_FILES[t]!.easy!);
    expect(validateV3(easy, { complete: true })).toEqual([]);
    expect(validateV3(shipped, { complete: true })).toEqual([]);
    const short = easy.map((f) => ({ ...f, lessons: f.lessons.slice(0, 30) }));
    expect(validateV3(short)).toEqual([]);
    expect(validateV3(short, { complete: true })).toEqual(V3_TRACKS.map((t) => `${t}/easy: 30 of 50 lessons`));
  });
});

describe('the V3 check accepts', () => {
  it('every delivered file, all 40 batches (a Preview clip a watch plays, a fact about the app, a match with a shared right side)', () => {
    if (!deliveredPaths.length) return;
    expect(validateV3(deliveredPaths.map((p) => JSON.parse(fs.readFileSync(p, 'utf8'))))).toEqual([]);
  });

  it('the next lesson in the unit, the next unit, the next level, then none', () => {
    expect(expectedNext('fridge', 1, 1, 1)).toBe('fh1-1-2');
    expect(expectedNext('sport', 2, 3, 5)).toBe('sp2-4-1');
    expect(expectedNext('fridge', 1, 10, 5)).toBe('fh2-1-1');
    expect(expectedNext('kitchen', 4, 10, 5)).toBeNull();
  });
});

describe('V3 loader', () => {
  it('gives a lesson in UA, EN for a language the file does not hold, and null for an unknown id', () => {
    const ua = v3LessonView('fh1-1-1', 'uk')!;
    expect(ua.title).toBe(v3Lesson('fh1-1-1')!.title.ua);
    // German is held since 18 Nov 2026; a language no file holds still falls back to EN.
    expect(v3LessonView('fh1-1-1', 'de')!.title).toBe((v3Lesson('fh1-1-1')!.title as Record<string, string>).de);
    expect(v3LessonView('fh1-1-1', 'ja' as any)!.title).toBe(v3Lesson('fh1-1-1')!.title.en);
    expect(v3LessonView('nope', 'en')).toBeNull();
    expect(pick({ en: 'Cold.', ua: ' ' }, 'ua')).toBe('Cold.');
  });

  it('puts the source on each fact, its title up to " — ", and keeps the bridge as written', () => {
    const view = v3LessonView('fh1-1-1', 'en')!;
    const facts = view.questions.slice(0, 4) as { source: { title: string; url: string | null } }[];
    for (const f of facts) {
      expect(f.source.title).not.toContain(' — ');
      expect(f.source.url).toMatch(/^https:\/\//);
    }
    expect(view.questions[4]).toEqual(expect.objectContaining({ type: 'bridge', route: 'home.inventory.add', nextLessonId: 'fh1-1-2' }));
    expect(typeof (view.questions[4] as { action: unknown }).action).toBe('string');
  });

  it('gives a film its poster', () => {
    expect(v3LessonView('nu1-3-3', 'en')!.media).toEqual({
      cover: 'cover_nu1-3-3.jpg',
      video: 'academy-media/lessons/video_nu1-3-3.mp4',
      poster: 'academy-media/lessons/video_nu1-3-3_poster.jpg',
      caption_at: expect.any(Number),
      line: expect.any(String),
    });
    expect(v3Poster('academy-media/tasks/preview.mp4')).toBe('academy-media/tasks/preview.jpg');
    expect(v3LessonView('fh1-1-1', 'en')!.media).toEqual({ cover: 'cover_fh1-1-1.jpg' });
  });
});
