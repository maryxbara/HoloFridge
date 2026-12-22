/**
 * Progress photos stay on this phone. The camera's file is copied into the
 * app's own folder (the camera cache can be cleared) and only its path and day
 * are kept here. Nothing in the Coach space uploads them, and the bridge
 * refuses photos by design (contract DENIED: photos).
 */

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';

export interface ProgressPhoto {
  /** Local day, YYYY-MM-DD. */
  date: string;
  uri: string;
}

interface ProgressPhotosState {
  photos: ProgressPhoto[];
  add: (photo: ProgressPhoto) => void;
  reset: () => void;
}

export const useProgressPhotos = create<ProgressPhotosState>()(
  persist(
    (set) => ({
      photos: [],
      add: (photo) => set((s) => ({ photos: [...s.photos, photo].sort((a, b) => a.date.localeCompare(b.date)) })),
      reset: () => set({ photos: [] }),
    }),
    { name: 'holo-coach-progress-photos', storage: createJSONStorage(() => zustandStorage) },
  ),
);

/** Copies a camera file into the app's documents; returns the kept path, or null. */
export async function keepPhoto(cacheUri: string, date: string): Promise<string | null> {
  try {
    const FileSystem = require('expo-file-system/legacy');
    const dir = `${FileSystem.documentDirectory}coach-photos/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
    const to = `${dir}${date}-${Date.now().toString(36)}.jpg`;
    await FileSystem.copyAsync({ from: cacheUri, to });
    return to;
  } catch {
    return null;
  }
}
