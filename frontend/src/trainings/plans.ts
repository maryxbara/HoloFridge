/**
 * Trainings (boards G1–G2, 17 Nov 2026): the Legram plan the person started,
 * kept on the phone, and the library call. The plans themselves are the
 * backend's (`/api/plans/library/training`, Premium), built from the Legram
 * exercise library; nothing about a plan is invented here.
 */
import { create } from 'zustand';
import { appLanguage } from '@/i18n/appLanguage';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface PlanItem {
  ref: string;
  name: string;
  sets: number;
  reps: string;
  rest_s: number;
  finisher?: boolean;
}
export interface TrainingPlan {
  id: string;
  goal: 'strength' | 'muscle' | 'fat_loss' | 'fitness' | 'mobility';
  level: 'beginner' | 'intermediate' | 'advanced';
  place: 'bodyweight' | 'dumbbells' | 'gym';
  days_per_week: number;
  weeks: number;
  split?: string[];
  days: { kind: string; items: PlanItem[]; minutes: number }[];
  progression?: string;
}
export interface PlanSource {
  title: string;
  count: number;
}

/** Weekday spread for N days a week (Mon = 0): 3 → Mon, Wed, Fri. */
export const WEEKDAYS_FOR: Record<number, number[]> = { 1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };

export function weekdayOf(dayIndex: number, daysPerWeek: number): number {
  const spread = WEEKDAYS_FOR[daysPerWeek] ?? WEEKDAYS_FOR[3];
  return spread[dayIndex % spread.length];
}

/** Short weekday name in the app language (Mon = weekday 0). */
export function weekdayName(weekday: number, locale: string, style: 'short' | 'long' = 'short'): string {
  // 2026-11-16 is a Monday.
  const d = new Date(2026, 10, 16 + weekday, 12);
  return d.toLocaleDateString(locale, { weekday: style });
}

interface ActivePlanState {
  plan: TrainingPlan | null;
  source: PlanSource | null;
  startedAt: number | null;
  /** Completed sessions: `${week}-${day}` → done item indexes. */
  sessions: Record<string, number[]>;
  start: (plan: TrainingPlan, source?: PlanSource | null) => void;
  stop: () => void;
  setDone: (key: string, done: number[]) => void;
  /** Plans kept for later (Trainings → Saved), newest first. */
  saved: { plan: TrainingPlan; source: PlanSource | null; savedAt: number }[];
  toggleSaved: (plan: TrainingPlan, source?: PlanSource | null) => void;
}

export const useActivePlan = create<ActivePlanState>()(
  persist(
    (set, get) => ({
      plan: null,
      source: null,
      startedAt: null,
      sessions: {},
      start: (plan, source) => set({ plan, source: source ?? null, startedAt: Date.now(), sessions: get().plan?.id === plan.id ? get().sessions : {} }),
      stop: () => set({ plan: null, source: null, startedAt: null, sessions: {} }),
      setDone: (key, done) => set({ sessions: { ...get().sessions, [key]: done } }),
      saved: [],
      toggleSaved: (plan, source) => {
        const list = get().saved ?? [];
        set({ saved: list.some((x) => x.plan.id === plan.id) ? list.filter((x) => x.plan.id !== plan.id) : [{ plan, source: source ?? null, savedAt: Date.now() }, ...list] });
      },
    }),
    // Required here, not at the top: the chat card imports this module, and the
    // storage and API modules need native pieces that tests of the chat do not mock.
    { name: 'holo-active-plan', storage: createJSONStorage(() => require('@/utils/storage').zustandStorage) },
  ),
);

/** The plan's current week (1-based), from the day it was started; capped at its length. */
export function currentWeek(startedAt: number | null, weeks: number, now: number = Date.now()): number {
  if (!startedAt) return 1;
  return Math.min(weeks, Math.max(1, Math.floor((now - startedAt) / (7 * 86_400_000)) + 1));
}

export type LibraryResult = { ok: true; plan: TrainingPlan; source: PlanSource } | { ok: false; reason: 'premium' | 'none' | 'network' };

export async function fetchTrainingPlan(q: { goal?: string; level?: string; days?: number; place?: string }): Promise<LibraryResult> {
  const params = Object.entries(q)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');
  const { useAuthStore } = require('@/store/useAuthStore');
  const { apiClient } = require('@/services/api');
  const token = useAuthStore.getState().session?.access_token;
  const res: any = await apiClient.get(`/api/plans/library/training${params ? `?${params}` : ''}`, token, false);
  if (res?.success && res.data?.plan) return { ok: true, plan: res.data.plan, source: res.data.source };
  if (res?.code === 'PREMIUM_REQUIRED' || res?.status === 403) return { ok: false, reason: 'premium' };
  if (res?.code === 'NO_PLAN' || res?.status === 404) return { ok: false, reason: 'none' };
  return { ok: false, reason: 'network' };
}

// The Legram exercise names in the 15 app languages (17 Nov 2026): the 210
// exercises the library plans use. Another exercise keeps its English name.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const EXERCISE_NAMES: Record<string, Record<string, string>> = require('./exerciseNames.json');

export function exerciseName(item: Pick<PlanItem, 'ref' | 'name'>, language: string | null | undefined): string {
  // 23 Nov 2026: i18next runs Ukrainian as 'uk'; the names file keys it 'ua'.
  const lang = appLanguage(language);
  return EXERCISE_NAMES[item.ref]?.[lang] ?? item.name;
}

// 23 Nov 2026 (Mariia): a trainer's own exercise title (Coach Space, Legram plans)
// is English as the trainer typed it. When it is one of the 210 library names,
// the user sees it in their language; any other title stays as written.
// 24 Nov 2026: matched on letters only and singular, so "Goblet Squats", "goblet-squat" and
// "Goblet squat " all find the library name.
const exerciseKey = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/(es|s)$/, '');
const BY_ENGLISH: Record<string, string> = Object.fromEntries(Object.entries(EXERCISE_NAMES).map(([ref, names]) => [exerciseKey(names.en), ref]));
// 3 Dec 2026: Legram sends the title in the trainer's language ("Планка"), so a
// title is also matched against the library names in all 15 languages.
const anyKey = (title: string) => title.toLocaleLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '');
const BY_ANY_NAME: Record<string, string> = {};
for (const [ref, names] of Object.entries(EXERCISE_NAMES)) for (const n of Object.values(names)) { const k = anyKey(n); if (k && !BY_ANY_NAME[k]) BY_ANY_NAME[k] = ref; }
const refOfTitle = (title: string): string | undefined => BY_ENGLISH[exerciseKey(title)] || BY_ANY_NAME[anyKey(title)];

/** The library exercise a trainer's title names (3 Dec 2026: for its photos), or null. */
export function exerciseRef(title: string | null | undefined): string | null {
  return title ? refOfTitle(title) ?? null : null;
}

export function exerciseTitle(title: string, language: string | null | undefined, knownRef?: string | null): string {
  const ref = (knownRef && EXERCISE_NAMES[knownRef] ? knownRef : undefined) ?? refOfTitle(title);
  return ref ? exerciseName({ ref, name: title }, language) : title;
}

/**
 * "8–10 min" / "30–45 s" from the plan data with the unit in the app language;
 * plain rep ranges ("10–12") pass through unchanged.
 */
export function repsLabel(reps: string | number | null | undefined, t: (key: string) => string): string {
  const raw = reps == null ? '' : String(reps);
  return raw.replace(/\s*min$/i, ` ${t('trainings.unit.min')}`).replace(/\s*s$/i, ` ${t('trainings.unit.s')}`);
}
