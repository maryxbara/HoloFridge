/**
 * The certificate card as a picture in the system share sheet (Academy v2).
 * The PNG is a temporary file that is deleted once the sheet closes; nothing
 * is uploaded or saved by the app. Native modules are required lazily, as in
 * analytics/share/exportStory, so a build without them only loses Share.
 */

import type { Component } from 'react';
import { shareStoryFile } from '@/analytics/share/exportStory';

type Capturable = number | Component | React.RefObject<Component | null>;

function load<T>(req: () => T): T | null {
  try {
    return req();
  } catch {
    return null;
  }
}

export async function shareCertificate(view: Capturable, dialogTitle: string): Promise<boolean> {
  const shot = load<{ captureRef: (v: Capturable, o: Record<string, unknown>) => Promise<string> }>(() => require('react-native-view-shot'));
  if (!shot?.captureRef) return false;
  let uri: string;
  try {
    uri = await shot.captureRef(view, { format: 'png', quality: 1, result: 'tmpfile', fileName: 'holo-academy-certificate' });
  } catch {
    return false;
  }
  try {
    return await shareStoryFile(uri, dialogTitle);
  } finally {
    const fs = load<{ deleteAsync: (u: string, o: { idempotent: boolean }) => Promise<void> }>(() => require('expo-file-system/legacy'));
    await fs?.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
  }
}
