/** Cook now's one-time question "Cooking for how many?" (14 Dec 2026): asked once per device, answered or dismissed. */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';

interface CookNowPrefsState {
  householdAsked: boolean;
  markAsked: () => void;
}

export const useCookNowPrefs = create<CookNowPrefsState>()(
  persist(
    (set) => ({
      householdAsked: false,
      markAsked: () => set({ householdAsked: true }),
    }),
    { name: 'holo-cook-now-prefs', storage: zustandStorage as any },
  ),
);

/** The answers offered; 4 stands for "4+" and sets four portions. */
export const HOUSEHOLD_CHOICES = [1, 2, 3, 4] as const;
