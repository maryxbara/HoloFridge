/**
 * On-device kcal display prefs. The Holo grade can be hidden; nothing here
 * reaches the server. Cleared on sign-out with the other user stores.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';

interface KcalPrefs {
  /** Show the A–E Holo grade on meal rows, edit meal and the photo result. */
  showGrade: boolean;
  setShowGrade: (on: boolean) => void;
  reset: () => void;
}

const EMPTY = { showGrade: true };

export const useKcalPrefs = create<KcalPrefs>()(
  persist(
    (set) => ({
      ...EMPTY,
      setShowGrade: (showGrade) => set({ showGrade }),
      reset: () => set({ ...EMPTY }),
    }),
    {
      name: 'holo-kcal-prefs',
      storage: zustandStorage,
      partialize: (s) => ({ showGrade: s.showGrade }),
    },
  ),
);
