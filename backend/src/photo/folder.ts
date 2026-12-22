/**
 * Meal photos live in the private `meal-photos` bucket under `{userId}/`
 * (photoRoutes). Deleting the account or the data must take the folder with it
 * (S11 acceptance; the auth cascade removes rows, never storage objects).
 *
 * Best effort by design: a storage hiccup must not keep an account alive, so
 * the caller logs the result and continues. The 30-day purge job
 * (`jobs/mealPhotoPurge.ts`) is the backstop for anything left behind.
 */

import { logger } from '../utils/logger.js';

export const MEAL_PHOTO_BUCKET = 'meal-photos';
const PAGE = 1000;

export interface PhotoFolderResult {
  removed: number;
  failed: boolean;
}

export async function removeUserPhotoFolder(db: any, userId: string): Promise<PhotoFolderResult> {
  const bucket = db.storage.from(MEAL_PHOTO_BUCKET);
  let removed = 0;
  // Storage lists at most one page per call; loop until a page comes back short.
  for (let round = 0; round < 50; round++) {
    const { data, error } = await bucket.list(userId, { limit: PAGE, offset: 0 });
    if (error) {
      logger.warn({ userId, code: error.statusCode ?? error.code }, 'photo folder: list failed');
      return { removed, failed: true };
    }
    const names: string[] = (data ?? []).map((o: any) => o?.name).filter((n: unknown): n is string => typeof n === 'string' && n.length > 0);
    if (names.length === 0) break;
    const { error: rmErr } = await bucket.remove(names.map((n) => `${userId}/${n}`));
    if (rmErr) {
      logger.warn({ userId, count: names.length }, 'photo folder: remove failed');
      return { removed, failed: true };
    }
    removed += names.length;
    if (names.length < PAGE) break;
  }
  if (removed > 0) logger.info({ userId, removed }, 'photo folder removed');
  return { removed, failed: false };
}
