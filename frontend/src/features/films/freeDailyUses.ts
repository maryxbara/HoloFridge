/**
 * 3 Dec 2026 (Mariia: "users on Free watched a film to unblock a feature and nothing unblocked"):
 * Free has a small daily allowance of some features the server does not count
 * (matching recipes to selected products: `recipes.base_match_from_products`, 5 a day),
 * and a Holo film adds to it (filmBonus). The screens used to open them for Standard and
 * Premium only, so Free never got its allowance and a watched film opened nothing.
 * This counts those uses on the device, per local day, against the Free allowance + films.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import { getFeatureLimit } from '@/features/subscription/entitlements';
import type { FeatureKey } from '@/features/subscription/plans';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

interface DailyUses {
  day: string;
  used: Record<string, number>;
}

export const useFreeDailyUses = create<DailyUses>()(persist(() => ({ day: today(), used: {} }), { name: 'holo-free-daily-uses', storage: zustandStorage as any }));

function usedToday(key: string): number {
  const s = useFreeDailyUses.getState();
  return s.day === today() ? s.used[key] ?? 0 : 0;
}

/** Uses left today on Free (allowance + films). */
export function freeUsesLeft(key: FeatureKey): number {
  const limit = getFeatureLimit('free', key);
  if (limit == null) return Number.POSITIVE_INFINITY;
  return Math.max(0, limit - usedToday(key));
}

/** Takes one Free use if any is left; false when today's allowance is spent. */
export function takeFreeUse(key: FeatureKey): boolean {
  if (freeUsesLeft(key) <= 0) return false;
  const s = useFreeDailyUses.getState();
  const d = today();
  const used = s.day === d ? { ...s.used } : {};
  used[key] = (used[key] ?? 0) + 1;
  useFreeDailyUses.setState({ day: d, used });
  return true;
}
