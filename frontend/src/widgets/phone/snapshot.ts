/**
 * Snapshot writer (S12, B5.15): `write()` with coalescing (at most one write
 * per key per 60 s, trailing write kept), `flush()` on app → background, and
 * `clear()` on sign-out (immediate, bypasses coalescing).
 *
 * iOS: App Group UserDefaults via `ExtensionStorage` (@bacons/apple-targets)
 *      + `WidgetCenter.reloadTimelines` for every kind. iOS budgets roughly
 *      40–70 reloads a day, hence the coalescing.
 * Android: app storage (the widget task handler reads it; it runs the app's
 *      JS headlessly and renders RemoteViews, no network import on that path)
 *      + `requestWidgetUpdate` per widget name.
 *
 * The platform I/O sits behind `Sink` so the coalescing is testable.
 */

import { Platform } from 'react-native';
import { signedOutSnapshots } from './build';
import { APP_GROUP, IOS_ONLY_KEYS, IOS_WIDGET_NAMES, SNAPSHOT_KEYS, WIDGETS_FOR_KEY, type SnapshotKey, type Snapshots } from './types';

export const COALESCE_MS = 60_000;

export interface Sink {
  set(key: SnapshotKey, json: string): Promise<void>;
  reload(key: SnapshotKey): Promise<void>;
}

const KEYS = Object.keys(SNAPSHOT_KEYS) as SnapshotKey[];

let sink: Sink | null = null;
let pending: Partial<Snapshots> = {};
const lastWriteAt: Partial<Record<SnapshotKey, number>> = {};
let timer: ReturnType<typeof setTimeout> | null = null;
let nowFn: () => number = () => Date.now();

export function setSnapshotSinkForTests(s: Sink | null, now?: () => number): void {
  sink = s;
  pending = {};
  for (const k of KEYS) delete lastWriteAt[k];
  if (timer) clearTimeout(timer);
  timer = null;
  nowFn = now ?? (() => Date.now());
}

async function storageSet(key: string, json: string): Promise<void> {
  try {
    const AsyncStorage = require('@react-native-async-storage/async-storage').default;
    await AsyncStorage.setItem(key, json);
  } catch {
    /* storage unavailable (tests / web) */
  }
}

function defaultSink(): Sink {
  if (Platform.OS === 'ios') {
    let storage: any = null;
    let ExtensionStorage: any = null;
    try {
      ExtensionStorage = require('@bacons/apple-targets').ExtensionStorage;
      storage = new ExtensionStorage(APP_GROUP);
    } catch {
      storage = null;
    }
    return {
      async set(key, json) {
        storage?.set(SNAPSHOT_KEYS[key], json);
        await storageSet(SNAPSHOT_KEYS[key], json);
      },
      async reload(key) {
        for (const name of WIDGETS_FOR_KEY[key]) ExtensionStorage?.reloadWidget?.(name);
      },
    };
  }
  if (Platform.OS === 'android') {
    const iosNames: readonly string[] = Object.values(IOS_WIDGET_NAMES);
    return {
      async set(key, json) {
        if (IOS_ONLY_KEYS.includes(key)) return;
        await storageSet(SNAPSHOT_KEYS[key], json);
      },
      async reload(key) {
        if (IOS_ONLY_KEYS.includes(key)) return;
        try {
          const { requestWidgetUpdate } = require('react-native-android-widget');
          const { loadWidgetBundle, renderAndroidWidget } = require('./android/render');
          for (const name of WIDGETS_FOR_KEY[key].filter((n) => !iosNames.includes(n))) {
            await requestWidgetUpdate({
              widgetName: name,
              renderWidget: async (info: any) => renderAndroidWidget(name, info, await loadWidgetBundle()),
              widgetNotFound: () => {},
            });
          }
        } catch {
          /* module missing in Expo Go / tests */
        }
      },
    };
  }
  return { async set() {}, async reload() {} };
}

function getSink(): Sink {
  if (!sink) sink = defaultSink();
  return sink;
}

async function commit(keys: SnapshotKey[]): Promise<void> {
  const s = getSink();
  const now = nowFn();
  for (const key of keys) {
    const snap = pending[key];
    if (!snap) continue;
    delete pending[key];
    lastWriteAt[key] = now;
    await s.set(key, JSON.stringify(snap));
    await s.reload(key);
  }
}

function schedule(delay: number): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    void flush();
  }, Math.max(0, delay));
}

/** Queue snapshots; each key is written at most once per 60 s, the newest value wins. */
export function write(partial: Partial<Snapshots>): Promise<void> {
  const now = nowFn();
  const ready: SnapshotKey[] = [];
  let soonest = Infinity;
  for (const key of KEYS) {
    const snap = partial[key];
    if (!snap) continue;
    (pending as any)[key] = snap;
    const wait = (lastWriteAt[key] ?? -Infinity) + COALESCE_MS - now;
    if (wait <= 0) ready.push(key);
    else soonest = Math.min(soonest, wait);
  }
  if (Number.isFinite(soonest)) schedule(soonest);
  return ready.length ? commit(ready) : Promise.resolve();
}

/** Write everything queued now (app → background). */
export function flush(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  return commit(KEYS.filter((k) => pending[k]));
}

/** Sign-out: drop the queue and write the signed-out state immediately. */
export async function clear(locale: string): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const empty = signedOutSnapshots(new Date(nowFn()), locale);
  pending = { ...empty };
  for (const k of KEYS) delete lastWriteAt[k];
  await commit(KEYS);
}

/** Pending keys, for tests and the background flush decision. */
export function pendingKeys(): SnapshotKey[] {
  return KEYS.filter((k) => pending[k]);
}
