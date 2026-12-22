import { AppState, type AppStateStatus } from 'react-native';
import { navigationRef } from '@/navigation/navigationRef';
import { useAuthStore } from '@/store/useAuthStore';
import { dayKey } from '@/checkin/checkin';
import { useRitualsStore } from './useRitualsStore';

let installed = false;

/**
 * Notes "Look inside" when the Inventory page opens, and brings Today with Holo
 * back each time the app is opened again from the background. Installed once
 * from Home; idempotent.
 */
export function installRitualTracker(): () => void {
  if (installed) return () => {};
  installed = true;
  const onState = () => {
    if (!navigationRef.isReady() || navigationRef.getCurrentRoute()?.name !== 'Inventory') return;
    if (!useAuthStore.getState().user) return;
    const today = dayKey(new Date());
    if (useRitualsStore.getState().lookedDay !== today) useRitualsStore.getState().markLooked(today);
  };
  const unsubscribe = navigationRef.addListener('state', onState);
  // Only a real trip to the background counts; Control Center or a system sheet is only 'inactive'.
  let wasAway = false;
  const onAppState = (status: AppStateStatus) => {
    if (status === 'background') wasAway = true;
    else if (status === 'active' && wasAway) {
      wasAway = false;
      useRitualsStore.getState().reopened();
    }
  };
  const appState = AppState.addEventListener('change', onAppState);
  return () => {
    unsubscribe();
    appState.remove();
    installed = false;
  };
}
