/**
 * What finishes each first-week day, saved once per account (`quest.ts`).
 *
 * Days 1, 3 and 4 are read from what the account already records: products
 * added (`user_events` inventory_added), mission rescues (`rescue_outcomes`)
 * and shopping list rows, all since signup. Days 2, 5 and 6 are noted as they
 * happen: the Inventory page, the Achievements page, and a recipe that uses
 * something from the fridge. Nothing is tracked outside the first week.
 */

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/services/supabase';
import { useTourStore } from '@/features/tour/useTourStore';
import { navigationRef } from '@/navigation/navigationRef';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { isSameOrVariantProduct } from '@/utils/productDetection';
import { fetchRescuedCount } from '@/rescue/outcomes';
import { DISMISSED_ID, FILL_TARGET, currentDay, dayDoneId, doneDays, homeCardVisible, inFirstWeek } from './quest';

const EMPTY: string[] = [];

/**
 * Saves a finished day. Waits for the account's seen set: a mark made before
 * it loads is replaced by the first server read (as `markSoftPaywallSeen`).
 */
function markDay(day: number): void {
  markOnce(dayDoneId(day));
}

/** Home's card "Hide": the card does not come back on any device. */
export function hideFirstWeekCard(): void {
  markOnce(DISMISSED_ID);
}

function markOnce(id: string): void {
  const store = useTourStore.getState();
  if (store.initialized) {
    store.markSeen(id);
    return;
  }
  const unsubscribe = useTourStore.subscribe((s) => {
    if (!s.initialized) return;
    unsubscribe();
    s.markSeen(id);
  });
}

/** Marks the day when the signed-in account is in its first week. */
export function noteDay(day: number, now: Date = new Date()): void {
  const user = useAuthStore.getState().user as { created_at?: string } | null;
  if (!user || !inFirstWeek(user.created_at, now)) return;
  if (useTourStore.getState().seenStepIds.includes(dayDoneId(day))) return;
  markDay(day);
}

/** Day 6: an opened recipe with at least one ingredient that is in the fridge. */
export function usesFridge(ingredients: readonly { name?: string | null }[] | null | undefined, fridgeNames: readonly string[]): boolean {
  if (!ingredients?.length || !fridgeNames.length) return false;
  return ingredients.some((ing) => {
    const name = cleanIngredientName(ing?.name ?? '');
    return !!name && fridgeNames.some((item) => isSameOrVariantProduct(item, name));
  });
}

export function noteRecipeOpened(recipe: { ingredients?: readonly { name?: string | null }[] | null } | null | undefined): void {
  if (!recipe) return;
  if (usesFridge(recipe.ingredients, useInventoryStore.getState().items.map((i) => i.name))) noteDay(6);
}

const ROUTE_DAYS: Record<string, number> = { Inventory: 2, Achievements: 5 };

let installed = false;

/** Notes days 2 and 5 when their page opens. Installed once from Home; idempotent. */
export function installFirstWeekTracker(): () => void {
  if (installed) return () => {};
  installed = true;
  const onState = () => {
    if (!navigationRef.isReady()) return;
    const day = ROUTE_DAYS[navigationRef.getCurrentRoute()?.name ?? ''];
    if (day) noteDay(day);
  };
  const unsubscribe = navigationRef.addListener('state', onState);
  return () => {
    unsubscribe();
    installed = false;
  };
}

async function countAdded(userId: string, since: string): Promise<number | null> {
  const { count, error } = await supabase
    .from('user_events')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('event_type', 'inventory_added')
    .gte('occurred_at', since);
  return error ? null : count ?? 0;
}

async function countListed(userId: string, since: string): Promise<number | null> {
  const { data: lists, error } = await supabase.from('shopping_lists').select('id').eq('user_id', userId);
  if (error) return null;
  const ids = (lists ?? []).map((l: { id: string }) => l.id);
  if (!ids.length) return 0;
  const { count, error: itemsError } = await supabase
    .from('shopping_list_items')
    .select('*', { count: 'exact', head: true })
    .in('shopping_list_id', ids)
    .gte('created_at', since);
  return itemsError ? null : count ?? 0;
}

/**
 * Reads days 1, 3 and 4 that are not done yet and saves the ones now reached.
 * Returns how many products were added since signup (Day 1's "3 of 5"), or
 * null when it was not read.
 */
export async function refreshFirstWeek(userId: string, since: string, done: ReadonlySet<number>): Promise<number | null> {
  const [added, rescued, listed] = await Promise.all([
    done.has(1) ? Promise.resolve(null) : countAdded(userId, since),
    done.has(3) ? Promise.resolve(null) : fetchRescuedCount(userId, since),
    done.has(4) ? Promise.resolve(null) : countListed(userId, since),
  ]);
  if (added !== null && added >= FILL_TARGET) noteDay(1);
  if (rescued !== null && rescued >= 1) noteDay(3);
  if (listed !== null && listed >= 1) noteDay(4);
  return added;
}

/** The account's first-week state; `seen` is empty and `ready` false until this account's set is loaded. */
export function useFirstWeek() {
  const user = useAuthStore((s) => s.user) as ({ id: string; created_at?: string } | null);
  const userId = user?.id ?? null;
  const ready = useTourStore((s) => !!userId && s.userKey === userId && s.initialized);
  const seen = useTourStore((s) => (userId && s.userKey === userId ? s.seenStepIds : EMPTY));
  const done = useMemo(() => doneDays(seen), [seen]);
  return { userId, createdAt: user?.created_at ?? null, ready, seen, done, day: currentDay(done) };
}

/**
 * Home's "Day X of 7" card is up, or may still come once this account's
 * progress loads: Home shows one progress card at a time, and the other
 * one never flashes in before it.
 */
export function useFirstWeekCardOn(): boolean {
  const { createdAt, ready, seen } = useFirstWeek();
  return inFirstWeek(createdAt) && (!ready || homeCardVisible(createdAt, seen));
}

/** Re-reads days 1, 3 and 4 while `active` (the page is focused) in the first week. */
export function useFirstWeekRefresh(active: boolean): number | null {
  const { userId, createdAt, done, day } = useFirstWeek();
  const [added, setAdded] = useState<number | null>(null);
  const open = active && !!userId && !!createdAt && day !== null && inFirstWeek(createdAt);
  useEffect(() => {
    if (!open || !userId || !createdAt) return;
    let live = true;
    void refreshFirstWeek(userId, createdAt, done).then((n) => {
      if (live && n !== null) setAdded(n);
    });
    return () => {
      live = false;
    };
    // `done` changes as days finish; one read per focus is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, userId, createdAt]);
  return added;
}
