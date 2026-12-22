/**
 * Holo's find data: the active tips (`holo_tips`, read again after six hours)
 * and the finds this account saved (`holo_tip_saves`), newest first. A save is keyed by
 * (user, tip), so repeating it changes nothing. A failed read is not kept;
 * the next open tries again. Every plan (`holo.find`, allowed on Free).
 */

import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore, getProductMergeKey, stemCanonicalKey } from '@/store/useInventoryStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { canUseFeature } from '@/features/subscription/entitlements';
import { dayKey } from '@/streak/useStreakStore';
import { findReason, pickFind, type FindReason, type HoloTip, type TodaysFind } from './find';

const TIPS_REFRESH_MS = 6 * 60 * 60 * 1000;

interface FindData {
  userId: string | null;
  tips: HoloTip[] | null;
  tipsAt: number;
  saved: string[] | null;
  load: (userId: string) => void;
  toggleSave: (userId: string, tipId: string) => Promise<boolean>;
}

/** Reached lazily: hosts are imported by screens whose tests have no Supabase. */
function db() {
  return require('@/services/supabase').supabase;
}

function toTip(row: { id: string; n: number; product_keys: string[] | null; category: string | null; text_i18n: Record<string, string> | null }): HoloTip {
  return { id: row.id, n: row.n, productKeys: row.product_keys ?? [], category: row.category, text: row.text_i18n ?? {} };
}

const inFlight = new Set<string>();

export const useHoloFind = create<FindData>((set, get) => ({
  userId: null,
  tips: null,
  tipsAt: 0,
  saved: null,
  load: (userId) => {
    if (get().userId !== userId) set({ userId, saved: null });
    if (Date.now() - get().tipsAt >= TIPS_REFRESH_MS && !inFlight.has('tips')) {
      inFlight.add('tips');
      void db()
        .from('holo_tips')
        .select('id, n, product_keys, category, text_i18n')
        .eq('active', true)
        .order('n')
        .then(({ data, error }: { data: any[] | null; error: unknown }) => {
          if (!error) set({ tips: (data ?? []).map(toTip), tipsAt: Date.now() });
        })
        .catch(() => undefined)
        .finally(() => inFlight.delete('tips'));
    }
    if (get().saved === null && !inFlight.has(`s|${userId}`)) {
      inFlight.add(`s|${userId}`);
      void db()
        .from('holo_tip_saves')
        .select('tip_id')
        .eq('user_id', userId)
        .order('saved_at', { ascending: false })
        .then(({ data, error }: { data: { tip_id: string }[] | null; error: unknown }) => {
          if (!error && get().userId === userId) set({ saved: (data ?? []).map((r) => r.tip_id) });
        })
        .catch(() => undefined)
        .finally(() => inFlight.delete(`s|${userId}`));
    }
  },
  toggleSave: async (userId, tipId) => {
    const before = get().saved ?? [];
    const wasSaved = before.includes(tipId);
    set({ saved: wasSaved ? before.filter((id) => id !== tipId) : [tipId, ...before] });
    const table = db().from('holo_tip_saves');
    const { error } = wasSaved
      ? await table.delete().eq('user_id', userId).eq('tip_id', tipId)
      : await table.upsert({ user_id: userId, tip_id: tipId }, { onConflict: 'user_id,tip_id', ignoreDuplicates: true });
    if (error) {
      if (get().userId === userId) set({ saved: before });
      return false;
    }
    return true;
  },
}));

export function useFindAllowed(): boolean {
  const planId = useSubscriptionStore((s) => s.planId);
  return canUseFeature(planId, 'holo.find').allowed;
}

/** Loads tips and saves for the signed-in account while `active`. */
export function useHoloFindData(active: boolean): { tips: HoloTip[] | null; saved: string[] | null } {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const allowed = useFindAllowed();
  const load = useHoloFind((s) => s.load);
  const owner = useHoloFind((s) => s.userId);
  const tips = useHoloFind((s) => s.tips);
  const saved = useHoloFind((s) => s.saved);
  useEffect(() => {
    if (active && allowed && userId) load(userId);
  }, [active, allowed, userId, load]);
  if (!allowed || !userId) return { tips: null, saved: null };
  return { tips, saved: owner === userId ? saved : null };
}

/** Today's find for this account and fridge; null while loading, without tips, or with no fit. */
export function useTodaysFind(active: boolean): TodaysFind | null {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const { tips } = useHoloFindData(active);
  const items = useInventoryStore((s) => s.items);
  const today = dayKey(new Date());
  return useMemo(
    () => (userId && tips && tips.length > 0 ? pickFind(tips, items, userId, today, getProductMergeKey, stemCanonicalKey) : null),
    [userId, tips, items, today],
  );
}

/** The reason line for any tip against the fridge now (a saved find opened from the collection). */
export function useFindReason(tip: HoloTip | null): FindReason {
  const items = useInventoryStore((s) => s.items);
  return useMemo(() => (tip ? findReason(tip, items, getProductMergeKey, stemCanonicalKey) : null), [tip, items]);
}
