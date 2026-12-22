/**
 * Training kit (boards L1–L6, 18 Nov 2026): the same plan in the gym, at home
 * or on the road. Each plan exercise knows its equipment, movement pattern and
 * main muscles (exerciseEquipment.json, from the Legram library). When the
 * chosen kit lacks an exercise's equipment, Holo swaps in the library move with
 * the same pattern that shares the most main muscles and needs only what the
 * kit has (no equipment first on a tie). No swap is invented: if nothing fits,
 * the exercise stays and says so. Pure, plus a small persisted choice.
 * "Mine" (21 Nov 2026): the person ticks the equipment they actually have.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import data from './exerciseEquipment.json';

export type KitMode = 'gym' | 'home' | 'travel' | 'mine';
type Ex = { equipment: string; pattern: string; primary: string[] };
const EX = (data as { exercises: Record<string, Ex> }).exercises;

/** What each place has. Gym: everything. */
export const KIT_PRESETS: Record<Exclude<KitMode, 'mine'>, readonly string[] | 'all'> = {
  gym: 'all',
  home: ['none', 'band', 'dumbbell', 'bench', 'box', 'foam_roller'],
  travel: ['none', 'band', 'suspension'],
};

/** Everything a person can tick under "Mine", most common first. Bodyweight ('none') is always there. */
export const KIT_ITEMS = ['dumbbell', 'kettlebell', 'barbell', 'bench', 'pullup_bar', 'band', 'box', 'cable', 'machine', 'suspension', 'dip_bars', 'medicine_ball', 'foam_roller', 'battle_rope', 'pool'] as const;
export type KitItemName = (typeof KIT_ITEMS)[number];

const has = (mode: KitMode, equipment: string, mine: readonly string[] = []) => {
  if (equipment === 'none') return true;
  // 'Mine' with nothing ticked yet swaps nothing (23 Nov 2026): the plan stays as written until the user picks.
  if (mode === 'mine') return mine.length === 0 || mine.includes(equipment);
  const kit = KIT_PRESETS[mode];
  return kit === 'all' || kit.includes(equipment);
};

/** The move to do instead of `ref` with this kit; `ref` itself when it fits; null when nothing fits. */
/** When no move of the same pattern fits, the nearest pattern that trains the same muscles. */
const NEAR: Record<string, string> = { pull_vertical: 'pull_horizontal', push_vertical: 'push_horizontal', push_horizontal: 'push_vertical', squat: 'lunge', hinge: 'squat' };

export function swapFor(ref: string, mode: KitMode, mine: readonly string[] = []): string | null {
  const ex = EX[ref];
  if (!ex || has(mode, ex.equipment, mine)) return ref;
  return pick(ref, ex, ex.pattern, mode, mine) ?? (NEAR[ex.pattern] ? pick(ref, ex, NEAR[ex.pattern], mode, mine) : null);
}

function pick(ref: string, ex: Ex, pattern: string, mode: KitMode, mine: readonly string[]): string | null {
  let best: { ref: string; score: number } | null = null;
  for (const [id, cand] of Object.entries(EX)) {
    if (id === ref || cand.pattern !== pattern || !has(mode, cand.equipment, mine)) continue;
    const overlap = cand.primary.filter((m) => ex.primary.includes(m)).length;
    if (ex.primary.length > 0 && overlap === 0) continue;
    const score = overlap * 10 + (cand.equipment === 'none' ? 1 : 0);
    if (!best || score > best.score || (score === best.score && id < best.ref)) best = { ref: id, score };
  }
  return best?.ref ?? null;
}

export interface KitItem<T> {
  item: T;
  /** The plan's original move when Holo swapped it. */
  swappedFrom: string | null;
  /** True when the kit lacks the equipment and no swap exists. */
  needsKit: boolean;
}

export function applyKit<T extends { ref: string; name: string }>(items: readonly T[], mode: KitMode, mine: readonly string[] = []): KitItem<T>[] {
  return items.map((it) => {
    const to = swapFor(it.ref, mode, mine);
    if (to === it.ref) return { item: it, swappedFrom: null, needsKit: false };
    if (to == null) return { item: it, swappedFrom: null, needsKit: true };
    return { item: { ...it, ref: to, name: it.name }, swappedFrom: it.ref, needsKit: false };
  });
}

export const useTrainingKit = create<{ mode: KitMode; mine: string[]; setMode: (m: KitMode) => void; toggleItem: (item: string) => void }>()(
  persist(
    (set) => ({
      mode: 'gym',
      mine: [],
      setMode: (mode) => set({ mode }),
      toggleItem: (item) => set((s) => ({ mine: (s.mine ?? []).includes(item) ? s.mine.filter((x) => x !== item) : [...(s.mine ?? []), item] })),
    }),
    {
      name: 'holo.trainings.kit.v1',
      storage: zustandStorage,
    },
  ),
);
