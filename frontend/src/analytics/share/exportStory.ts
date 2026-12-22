/**
 * Turning a story card on screen into a picture and handing it on: capture at
 * 1080 × 1920 (react-native-view-shot), the system share sheet (expo-sharing)
 * or the photo library (expo-media-library, add-only permission).
 *
 * The three native modules arrive with the next development build. They are
 * required lazily and every failure is a plain result, so a build without them
 * still opens the page and falls back to sharing the report as text instead of
 * crashing at import.
 */

import type { Component } from 'react';
import { Platform } from 'react-native';

export const STORY_EXPORT = { width: 1080, height: 1920 } as const;

export type SaveResult = 'saved' | 'denied' | 'unavailable';

type Capturable = number | Component | React.RefObject<Component | null>;

// Metro bundles only literal requires, so each module gets its own guarded call;
// a native module that is not in this build throws here, not at app start.
function load<T>(req: () => T): T | null {
  try {
    return req();
  } catch {
    return null;
  }
}

/** A PNG of the view at story size in the app cache, or null when the capture module is missing. */
export async function captureStory(view: Capturable, fileName: string): Promise<string | null> {
  const shot = load<{ captureRef: (v: Capturable, o: Record<string, unknown>) => Promise<string> }>(() => require('react-native-view-shot'));
  if (!shot?.captureRef) return null;
  try {
    return await shot.captureRef(view, { format: 'png', quality: 1, result: 'tmpfile', width: STORY_EXPORT.width, height: STORY_EXPORT.height, fileName });
  } catch {
    return null;
  }
}

/** The system share sheet with the picture; false when sharing files is not available here. */
export async function shareStoryFile(uri: string, dialogTitle: string): Promise<boolean> {
  const sharing = load<{ isAvailableAsync: () => Promise<boolean>; shareAsync: (u: string, o: Record<string, unknown>) => Promise<void> }>(() => require('expo-sharing'));
  if (!sharing?.shareAsync) return false;
  try {
    if (!(await sharing.isAvailableAsync())) return false;
    await sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle });
    return true;
  } catch {
    return false;
  }
}

/** Saves the picture to the photo library (add-only on iOS, no read access anywhere). */
export async function saveStoryFile(uri: string): Promise<SaveResult> {
  // Off on iOS until 1.1.2, whose Info.plist carries every photo-library key;
  // the screen then points to Share, whose sheet has its own Save Image.
  if (Platform.OS === 'ios') return 'unavailable';
  const lib = load<{ requestPermissionsAsync: (writeOnly?: boolean) => Promise<{ granted: boolean }>; saveToLibraryAsync: (u: string) => Promise<void> }>(() => require('expo-media-library/legacy'));
  if (!lib?.saveToLibraryAsync) return 'unavailable';
  try {
    const { granted } = await lib.requestPermissionsAsync(true);
    if (!granted) return 'denied';
    await lib.saveToLibraryAsync(uri);
    return 'saved';
  } catch {
    return 'unavailable';
  }
}
