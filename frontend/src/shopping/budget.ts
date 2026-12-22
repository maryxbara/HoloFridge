/**
 * Holo upgrade S18: budget preview (C6). The client sums server prices; it
 * never prices anything itself. `POST /api/shopping/budget-preview` returns
 * the swaps, the Review sheet shows them, and only Apply writes — line by
 * line through the existing store, after the user's tap.
 */

import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';

export interface BudgetSwap {
  item_id: string;
  from: string;
  to: string;
  from_minor: number;
  to_minor: number;
  ratio: number;
  save_minor: number;
}

export interface BudgetPreview {
  currency: string;
  total_minor: number;
  budget_minor: number;
  over_minor: number;
  after_minor: number;
  swaps: BudgetSwap[];
}

export interface PreviewLine {
  id: string;
  name: string;
  quantity: number;
  unit: string;
}

export type PreviewResult = { ok: true; preview: BudgetPreview } | { ok: false; reason: 'locked' | 'unavailable' | 'network' };

export async function fetchBudgetPreview(items: PreviewLine[], country: string, currency: string, budget: number): Promise<PreviewResult> {
  const token = useAuthStore.getState().session?.access_token;
  try {
    const res = await apiClient.post<BudgetPreview>('/api/shopping/budget-preview', { items, country, currency, budget }, token, 15000, { userAction: true });
    if (res.success && res.data) return { ok: true, preview: res.data };
    if (res.errorCode === 'feature_locked' || res.upgradeRequired) return { ok: false, reason: 'locked' };
    return { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'network' };
  }
}

/** Share of the budget used, clamped to [0, 1]; null without a budget. */
export function budgetShare(totalMinor: number | null | undefined, budgetMinor: number | null | undefined): number | null {
  if (totalMinor == null || budgetMinor == null || budgetMinor <= 0) return null;
  return Math.max(0, Math.min(1, totalMinor / budgetMinor));
}

/** Over-budget delta in minor units (0 when under). */
export function overBy(totalMinor: number | null | undefined, budgetMinor: number | null | undefined): number {
  if (totalMinor == null || budgetMinor == null) return 0;
  return Math.max(0, totalMinor - budgetMinor);
}

/** Sum of the selected swaps' savings — the number Apply promises. */
export function totalSaving(swaps: readonly BudgetSwap[], selected: ReadonlySet<string>): number {
  return swaps.filter((s) => selected.has(s.item_id)).reduce((sum, s) => sum + s.save_minor, 0);
}

/** Quantity of the replacement line: the original scaled by the rule ratio, 2 decimals. */
export function swapQuantity(quantity: number, ratio: number): number {
  return Math.round(quantity * (ratio || 1) * 100) / 100;
}
