/**
 * Read the on-device snapshot documents the app writes (snapshot.ts).
 * The widget task runs in the app process, so AsyncStorage is the same store.
 */

import { SNAPSHOT_KEYS, type SnapshotKey } from '../types';

export async function readSnapshot<T>(key: SnapshotKey): Promise<T | null> {
  try {
    const AsyncStorage = require('@react-native-async-storage/async-storage').default;
    const raw = await AsyncStorage.getItem(SNAPSHOT_KEYS[key]);
    if (typeof raw !== 'string' || !raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
