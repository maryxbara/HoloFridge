/**
 * One training session from the chat (25 Nov 2026, Mariia: "plan for my back for
 * one day" got an 8-week full-body plan). When the person names a muscle group
 * (back, chest, legs, glutes, shoulders, arms, core) and does not ask for a
 * multi-week programme, Holo builds one session from the Legram exercise
 * library: exercises whose main muscles are that group, that the place allows,
 * big movements first, one or two per movement pattern. Sets, reps and rest
 * follow the goal. Every item names its Legram exercise id; nothing is invented.
 */

// @ts-ignore TS2823 under tsconfig.test.json, as in planLibrary.ts
import data from './data/exercises.json' with { type: 'json' };
import type { Goal, Level, Place, PlanItem, TrainingPlan } from './planLibrary.js';

export type Focus = 'back' | 'chest' | 'legs' | 'glutes' | 'shoulders' | 'arms' | 'core';
type Ex = { equipment: string; pattern: string; primary: string[]; name: string };
const EX = (data as unknown as { exercises: Record<string, Ex> }).exercises;

export const FOCUS_MUSCLES: Record<Focus, string[]> = {
  back: ['back', 'traps'],
  chest: ['chest'],
  legs: ['quads', 'hamstrings', 'legs', 'glutes', 'calves', 'adductors'],
  glutes: ['glutes', 'hips', 'hamstrings'],
  shoulders: ['shoulders', 'rotators'],
  arms: ['biceps', 'triceps'],
  core: ['abs', 'core'],
};

/** Words for each group in the 15 app languages (stems). Order matters: the first match wins. */
export const FOCUS_WORDS: [Focus, RegExp][] = [
  ['glutes', /glute|\bbutt|сідниц|ягодиц|gesäß|\bpo-?training|fessier|glúteo|gluteo|gluteu|pośladk|sėdmen|\bbilen|\bbillen|\bballer|pakara|pakaroi|fesier/i],
  ['back', /\bback\b|спин|rücken|\bdos\b|espalda|costas|schiena|plec(y|ów|ach)|nugar|\brug\b|\brygg|\bryg\b|selkä|selän|\bspate/i],
  ['chest', /chest|\bpecs?\b|груд|brust|poitrine|pecho|peito|petto|klat|krūtin|\bborst|bröst|bryst|rinta|piept/i],
  ['shoulders', /shoulder|\bdelts?\b|плеч|schulter|épaule|hombro|ombro|spall|bark(i|ów)|pečių|peči|schouder|axlar|skulder|olkap|umeri/i],
  ['arms', /\barms?\b|biceps|triceps|біцепс|бицепс|трицепс|руки|рукам|руках|\barme\b|\bbras\b|brazos|braços|bracci|ramion|rankų|\barmen\b|\barmar\b|käsivar|brațe/i],
  ['core', /\babs\b|\bcore\b|прес|кор |живіт|живот|bauch|abdo|addomin|brzuch|pilvo|\bbuik|\bmage\b|\bmave\b|vatsa|abdomen/i],
  ['legs', /\blegs?\b|quads?\b|hamstring|ноги|ніг|ног |ногам|стегн|бедр|\bbeine?\b|jambe|pierna|pernas|gambe|\bnogi|\bnóg|kojų|kojos|\bbenen\b|\bben\b|jalat|jalko|picioare/i],
];

export function detectFocus(text: string): Focus | null {
  return FOCUS_WORDS.find(([, re]) => re.test(text))?.[0] ?? null;
}

/** "for one day", "today", "one workout", "a session" — and the absence of weeks / times per week. */
const ONE_DAY = /one\s*(day|workout|session)|single (workout|session)|for today|today|\bsession\b|на (один|1|одне)\s*(день|тренуван|заняття)|на сьогодні|на сегодня|одн[ае] тренуван|одну тренировк|один день|heute|aujourd|\bhoy\b|\boggi\b|dziś|dzisiaj|šiandien|vandaag|\bidag\b|\bi dag\b|tänään|\bazi\b|eine einheit|une séance|una sesión|una sessione|uma sessão|jeden trening/i;
const MULTI = /week|тижн|недел|woche|semaine|semana|settimana|tydz|savait|vecka|\buge|viikko|săptămân|\d\s*(x|×|times|раз)/i;

export function isSingleSession(text: string, focus: Focus | null): boolean {
  if (ONE_DAY.test(text)) return true;
  return focus !== null && !MULTI.test(text);
}

const ALLOWED: Record<Place, Set<string> | null> = {
  gym: null,
  dumbbells: new Set(['none', 'dumbbell', 'bench', 'band', 'kettlebell']),
  bodyweight: new Set(['none', 'band']),
};
const BODYWEIGHT_EXTRA = new Set(['pullup_bar', 'suspension', 'dip_bars']);
const PATTERN_RANK = ['squat', 'hinge', 'pull_vertical', 'push_horizontal', 'pull_horizontal', 'push_vertical', 'lunge', 'carry', 'core'];
const DOSE: Record<Goal, { sets: number; reps: string; rest: number }> = {
  strength: { sets: 4, reps: '5–6', rest: 150 },
  muscle: { sets: 3, reps: '8–12', rest: 90 },
  fat_loss: { sets: 3, reps: '12–15', rest: 45 },
  fitness: { sets: 3, reps: '10–12', rest: 75 },
  mobility: { sets: 2, reps: '10', rest: 30 },
};

export function buildSession(q: { focus: Focus; goal?: Goal | null; level?: Level | null; place?: Place | null }): TrainingPlan | null {
  const goal: Goal = q.goal && q.goal !== 'mobility' ? q.goal : 'fitness';
  const level: Level = q.level ?? 'beginner';
  const place: Place = q.place ?? 'gym';
  const want = FOCUS_MUSCLES[q.focus];
  const fits = (e: Ex, extra = false) => {
    const allowed = ALLOWED[place];
    return allowed === null || allowed.has(e.equipment) || (extra && place === 'bodyweight' && BODYWEIGHT_EXTRA.has(e.equipment));
  };
  const pick = (extra: boolean) =>
    Object.entries(EX)
      .filter(([, e]) => e.pattern !== 'cardio' && e.pattern !== 'mobility' && e.primary.some((m) => want.includes(m)) && fits(e, extra))
      .map(([ref, e]) => {
        const first = e.primary.findIndex((m) => want.includes(m));
        // The group's main muscle first (back before traps), then where it sits in the move, then big patterns.
        const best = Math.min(...e.primary.map((m) => want.indexOf(m)).filter((i) => i >= 0));
        const pr = PATTERN_RANK.indexOf(e.pattern);
        return { ref, e, score: best * 30 + first * 10 + (pr < 0 ? 9 : pr) };
      })
      .sort((a, b) => a.score - b.score || a.ref.localeCompare(b.ref));
  let pool = pick(false);
  if (pool.length < 4 && place === 'bodyweight') pool = pick(true);
  if (pool.length < 3) return null;

  const count = level === 'advanced' ? 7 : level === 'intermediate' ? 6 : 5;
  const perPattern = new Map<string, number>();
  const chosen: typeof pool = [];
  for (const x of pool) {
    if (chosen.length >= count) break;
    const n = perPattern.get(x.e.pattern) ?? 0;
    if (n >= 2) continue;
    perPattern.set(x.e.pattern, n + 1);
    chosen.push(x);
  }
  // Too few distinct patterns: fill from what is left.
  for (const x of pool) if (chosen.length < Math.min(count, pool.length) && !chosen.includes(x)) chosen.push(x);

  const dose = DOSE[goal];
  const items: PlanItem[] = chosen.map((x, i) => ({
    ref: x.ref,
    name: x.e.name,
    sets: i < 2 ? dose.sets + (goal === 'muscle' ? 1 : 0) : dose.sets,
    reps: x.e.pattern === 'core' && goal !== 'strength' ? '30–45 s' : dose.reps,
    rest_s: dose.rest,
  }));
  const minutes = 8 + Math.round(items.reduce((s, it) => s + it.sets * (45 + it.rest_s), 0) / 60);
  return {
    id: `session_${q.focus}_${place}_${goal}_${level}`,
    goal,
    level,
    place,
    days_per_week: 1,
    weeks: 1,
    split: [q.focus],
    days: [{ kind: q.focus, items, minutes: Math.round(minutes / 5) * 5 }],
    progression: 'double',
    session: true,
  } as TrainingPlan & { session: true };
}
