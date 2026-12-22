/**
 * Shopping ticks from the iOS widget (iOS 17+). The widget never reaches the
 * server, so a tick waits in the App Group. On the next open the widget's
 * checked value is written as it is (not a flip of what the app holds, and
 * without the lists loaded), and the tick leaves the queue only once the
 * server has answered for it: written, changed there after the tick
 * (superseded), or no longer there. A failed request keeps it for the next
 * open. A tick counts only for the account the widget showed; ticks queued
 * before the widget knew the account count for whoever is signed in. Ticks
 * older than 8 days, or not naming a real item, are let go. Until a tick is
 * written, the widget's list shows it as ticked.
 */

import { useShoppingListStore } from '@/store/useShoppingListStore';

export interface PendingShoppingTick {
  itemId: string;
  listId: string;
  checked: boolean;
  /** "" (or missing) for ticks queued before the widget knew the account. */
  owner?: string;
  /** Whole milliseconds since 1970. */
  timestamp: number;
}

export type TickWrite = 'written' | 'superseded' | 'gone';

export interface ShoppingTicksIO {
  peek(): PendingShoppingTick[];
  /** Keys are "owner|itemId|timestamp" (tickKey). */
  remove(keys: string[]): void;
  /** Sets the item's checked state unless the server changed it after `at`; null when the request failed. */
  write(itemId: string, checked: boolean, at: string): Promise<TickWrite | null>;
}

export const TICK_MAX_AGE_MS = 8 * 86_400_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Must match HoloWidgetSyncModule.toggleKey. */
export const tickKey = (tick: PendingShoppingTick): string => `${tick.owner ?? ''}|${tick.itemId}|${tick.timestamp}`;

const usable = (tick: PendingShoppingTick, now: number) =>
  UUID.test(tick.itemId) && typeof tick.checked === 'boolean' && Number.isFinite(tick.timestamp) && now - tick.timestamp <= TICK_MAX_AGE_MS;

const forAccount = (tick: PendingShoppingTick, userId: string) => !tick.owner || tick.owner === userId;

function defaultIO(): ShoppingTicksIO {
  const sync = require('../../../modules/holo-widget-sync');
  return {
    peek: () => sync.peekPendingToggles(),
    remove: (keys) => sync.removePendingToggles(keys),
    async write(itemId, checked, at) {
      try {
        const { supabase } = require('@/services/supabase');
        const { data, error } = await supabase.from('shopping_list_items').update({ is_checked: checked }).eq('id', itemId).lte('updated_at', at).select('id');
        if (error) throw error;
        if ((data ?? []).length > 0) return 'written';
        const { data: row, error: lookupError } = await supabase.from('shopping_list_items').select('id').eq('id', itemId).maybeSingle();
        if (lookupError) throw lookupError;
        return row ? 'superseded' : 'gone';
      } catch {
        return null;
      }
    },
  };
}

/** The waiting ticks; none when the native module is not there. */
export function peekShoppingTicks(io?: ShoppingTicksIO): PendingShoppingTick[] {
  try {
    return (io ?? defaultIO()).peek();
  } catch {
    return [];
  }
}

/** The account's latest usable tick per item. */
function latestTicks(ticks: readonly PendingShoppingTick[], userId: string, now: number): Map<string, PendingShoppingTick> {
  const latest = new Map<string, PendingShoppingTick>();
  for (const tick of ticks) {
    if (!usable(tick, now) || !forAccount(tick, userId)) continue;
    const seen = latest.get(tick.itemId);
    if (!seen || tick.timestamp > seen.timestamp) latest.set(tick.itemId, tick);
  }
  return latest;
}

/** The list as the widget should show it: a waiting tick wins over what the app last loaded. */
export function withQueuedTicks<T extends { id: string; is_checked: boolean }>(items: readonly T[], ticks: readonly PendingShoppingTick[], userId: string, now: number): T[] {
  const latest = latestTicks(ticks, userId, now);
  if (latest.size === 0) return [...items];
  return items.map((it) => {
    const tick = latest.get(it.id);
    return tick && tick.checked !== it.is_checked ? { ...it, is_checked: tick.checked } : it;
  });
}

let running: Promise<number> | null = null;

/** Writes the account's waiting ticks; resolves to how many left the queue. A second call while one runs joins it. */
export function syncShoppingTicks(userId: string | null | undefined, io?: ShoppingTicksIO, now: number = Date.now()): Promise<number> {
  if (!userId) return Promise.resolve(0);
  if (running) return running;
  running = run(userId, io, now).finally(() => {
    running = null;
  });
  return running;
}

async function run(userId: string, io: ShoppingTicksIO | undefined, now: number): Promise<number> {
  let port: ShoppingTicksIO;
  let ticks: PendingShoppingTick[];
  try {
    port = io ?? defaultIO();
    ticks = port.peek();
  } catch {
    return 0;
  }
  if (ticks.length === 0) return 0;

  const latest = latestTicks(ticks, userId, now);
  const drop: string[] = [];
  for (const tick of ticks) {
    // Unusable, or an earlier tick on an item ticked again since.
    if (!usable(tick, now) || (forAccount(tick, userId) && latest.get(tick.itemId) !== tick)) drop.push(tickKey(tick));
  }
  const written = new Map<string, boolean>();
  for (const tick of latest.values()) {
    const result = await port.write(tick.itemId, tick.checked, new Date(tick.timestamp).toISOString());
    if (result === null) continue;
    drop.push(tickKey(tick));
    if (result === 'written') written.set(tick.itemId, tick.checked);
  }

  if (written.size > 0) {
    const { lists } = useShoppingListStore.getState();
    if (lists.some((l) => l.items?.some((it) => written.has(it.id)))) {
      useShoppingListStore.setState({
        lists: lists.map((l) =>
          l.items?.some((it) => written.has(it.id)) ? { ...l, items: l.items.map((it) => (written.has(it.id) ? { ...it, is_checked: written.get(it.id) as boolean } : it)) } : l,
        ),
      });
    }
  }
  if (drop.length === 0) return 0;
  try {
    port.remove(drop);
  } catch {
    /* native module gone mid-run: the ticks stay for the next open */
  }
  return drop.length;
}
