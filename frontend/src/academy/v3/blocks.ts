/**
 * Lessons in parts (14 Dec 2026, Mariia: "nobody will answer 36 questions non stop").
 * A long lesson or exam is played in parts of BLOCK questions; after each part a calm
 * pause: "Part 2 of 6 done", next part or later. "Later" keeps the place on this device,
 * and the lesson opens there next time. Short lessons (up to SPLIT_ABOVE) stay whole.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** The app's storage, loaded on first use so tests and the lesson screen do not load AsyncStorage at import. */
function appStorage() {
  try {
    return (require('@/utils/storage') as typeof import('@/utils/storage')).zustandStorage;
  } catch {
    return null;
  }
}
const lazyStorage = {
  getItem: (name: string) => appStorage()?.getItem(name as never) ?? null,
  setItem: (name: string, value: unknown) => appStorage()?.setItem(name as never, value as never),
  removeItem: (name: string) => appStorage()?.removeItem(name as never),
};

export const BLOCK = 6;
export const SPLIT_ABOVE = 8;

/** Questions only: a bridge (the lesson's real-app task) is never a question. */
export function questionCount(types: readonly string[]): number {
  return types.filter((t) => t !== 'bridge').length;
}

export function isSplit(total: number): boolean {
  return total > SPLIT_ABOVE;
}

export function partCount(total: number): number {
  return isSplit(total) ? Math.ceil(total / BLOCK) : 1;
}

/** The part (0-based) the step at `index` belongs to. */
export function partOf(index: number, total: number): number {
  return isSplit(total) ? Math.min(partCount(total) - 1, Math.floor(index / BLOCK)) : 0;
}

/** Where the step sits in its part, and how many steps the part has. */
export function inPart(index: number, total: number): { done: number; size: number } {
  if (!isSplit(total)) return { done: index, size: total };
  const part = partOf(index, total);
  const start = part * BLOCK;
  return { done: index - start, size: Math.min(BLOCK, total - start) };
}

/** True when moving on from `index` ends a part and more questions follow. */
export function endsPart(index: number, total: number): boolean {
  return isSplit(total) && (index + 1) % BLOCK === 0 && index + 1 < total;
}

interface BlockState {
  /** Lesson id → the step to open at. */
  at: Record<string, number>;
  keep: (id: string, index: number) => void;
  clear: (id: string) => void;
}

export const useLessonBlocks = create<BlockState>()(
  persist(
    (set) => ({
      at: {},
      keep: (id, index) => set((s) => ({ at: { ...s.at, [id]: index } })),
      clear: (id) =>
        set((s) => {
          if (!(id in s.at)) return s;
          const at = { ...s.at };
          delete at[id];
          return { at };
        }),
    }),
    { name: 'holo-lesson-blocks', storage: lazyStorage as never },
  ),
);
