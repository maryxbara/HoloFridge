/**
 * Keeps the native appearance (alerts, share sheets, pickers, the status bar)
 * on the user's appearance choice.
 *
 * Light and Dark pin it. System hands it back to the phone ('unspecified'),
 * which is also what lets `useColorScheme` report the phone's real appearance
 * and follow it while the app runs. Applied from a store subscription rather
 * than an effect, so the override has already changed by the time a screen
 * re-renders with the new choice.
 */

import { Appearance } from 'react-native';
import { useUserStore, type UserSettings } from '@/store/useUserStore';

type NativeScheme = 'light' | 'dark' | 'unspecified';

export const nativeSchemeFor = (appearance: UserSettings['appearance'] | undefined): NativeScheme => {
  if (appearance === 'light') return 'light';
  if (appearance === 'system') return 'unspecified';
  return 'dark';
};

export function installAppearanceSync(): () => void {
  let applied: NativeScheme | null = null;
  const apply = (appearance: UserSettings['appearance'] | undefined) => {
    const next = nativeSchemeFor(appearance);
    if (next === applied) return;
    applied = next;
    try {
      Appearance.setColorScheme(next);
    } catch {
      // No native Appearance module (tests, some web builds).
    }
  };

  apply(useUserStore.getState().settings?.appearance);
  return useUserStore.subscribe((state) => apply(state.settings?.appearance));
}
