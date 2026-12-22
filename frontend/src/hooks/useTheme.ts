/**
 * useTheme Hook
 * Provides theme access throughout the app
 */

import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { createTheme, type ColorScheme, type Theme } from '@/theme';
import { useUserStore, type UserSettings } from '@/store/useUserStore';

/**
 * The theme a saved appearance choice shows. "System" is the phone's own
 * appearance, read live; Dark is also the answer when there is no choice yet
 * or the phone reports none.
 */
export const resolveColorScheme = (
  appearance: UserSettings['appearance'] | undefined,
  systemScheme: string | null | undefined,
): ColorScheme => {
  if (appearance === 'light') return 'light';
  if (appearance === 'system') return systemScheme === 'light' ? 'light' : 'dark';
  return 'dark';
};

export const useTheme = (): Theme => {
  const appearance = useUserStore((state) => state.settings?.appearance);
  const systemScheme = useColorScheme();
  const scheme = resolveColorScheme(appearance, systemScheme);

  return useMemo(() => createTheme(scheme), [scheme]);
};
