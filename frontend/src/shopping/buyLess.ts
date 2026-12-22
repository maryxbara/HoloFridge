/**
 * Buy less (14 Dec 2026, Mariia): a usual the user threw away at least twice in
 * the last 30 days gets one quiet line in Buy again, "Thrown away 3× this
 * month · Buy 4", and one tap makes that smaller amount the one Buy again adds
 * from then on. "Keep as is" hides the line until the product is thrown away
 * again. Rules only, no AI, every plan; kept on the device.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import type { UsualSize } from './buyAgain';

/** Thrown away this many times in 30 days before Holo says anything. */
export const BUY_LESS_MIN = 2;

const PIECES = new Set(['', 'pcs', 'pc', 'piece', 'pieces']);

/**
 * About a third less, in amounts a shop sells: whole pieces (6 → 4, 2 → 1),
 * grams and millilitres to the next 50, kilograms and litres to the next 0.25.
 * Null when there is nothing smaller to suggest (one piece, or under 100 g).
 */
export function lessSize(size: UsualSize | null): UsualSize | null {
  if (!size || !(size.quantity > 0)) return null;
  const unit = size.unit.toLowerCase().trim();
  const q = size.quantity;
  if (PIECES.has(unit)) {
    if (q <= 1) return null;
    return { quantity: Math.max(1, Math.round((q * 2) / 3)), unit: size.unit };
  }
  if (unit === 'g' || unit === 'ml') {
    if (q < 100) return null;
    const next = Math.max(50, Math.round((q * 2) / 3 / 50) * 50);
    return next < q ? { quantity: next, unit: size.unit } : null;
  }
  if (unit === 'kg' || unit === 'l') {
    const next = Math.max(0.25, Math.round(((q * 2) / 3) * 4) / 4);
    return next < q ? { quantity: next, unit: size.unit } : null;
  }
  return null;
}

/** The line to show for a usual, or null. `dismissedAt` is the waste count the user said "Keep as is" to. */
export function buyLessLine(thrown: number, size: UsualSize | null, override: UsualSize | null, dismissedAt: number | undefined): UsualSize | null {
  if (thrown < BUY_LESS_MIN || override) return null;
  if (dismissedAt !== undefined && thrown <= dismissedAt) return null;
  return lessSize(size);
}

interface BuyLessState {
  /** The smaller amount Buy again adds, by usual key. */
  sizes: Record<string, UsualSize>;
  /** "Keep as is": the waste count at that moment, by usual key. */
  dismissed: Record<string, number>;
  setSize: (key: string, size: UsualSize) => void;
  clearSize: (key: string) => void;
  dismiss: (key: string, thrown: number) => void;
}

export const useBuyLessStore = create<BuyLessState>()(
  persist(
    (set) => ({
      sizes: {},
      dismissed: {},
      setSize: (key, size) => set((s) => ({ sizes: { ...s.sizes, [key]: size } })),
      clearSize: (key) =>
        set((s) => {
          const { [key]: _gone, ...rest } = s.sizes;
          return { sizes: rest };
        }),
      dismiss: (key, thrown) => set((s) => ({ dismissed: { ...s.dismissed, [key]: thrown } })),
    }),
    { name: 'holo-buy-less', storage: zustandStorage as any },
  ),
);
