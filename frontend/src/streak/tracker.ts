/**
 * Counts an app open for the streak at launch and whenever the app comes back
 * to the foreground. Installed once from App.tsx; idempotent.
 *
 * Waits for the saved streak to load first, or the open would be counted on an
 * empty streak and then overwritten by the saved one.
 */

import { AppState, type AppStateStatus } from 'react-native';
import { useStreakStore } from './useStreakStore';

let installed = false;

export function installStreakTracker(): () => void {
  if (installed) return () => {};
  installed = true;
  const record = () => useStreakStore.getState().recordOpen();
  const persistApi = (useStreakStore as unknown as { persist?: { hasHydrated: () => boolean; onFinishHydration: (fn: () => void) => () => void } }).persist;

  let unhydrated: (() => void) | null = null;
  if (!persistApi || persistApi.hasHydrated()) record();
  else unhydrated = persistApi.onFinishHydration(record);

  const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
    if (state === 'active') record();
  });

  return () => {
    unhydrated?.();
    sub.remove();
    installed = false;
  };
}
