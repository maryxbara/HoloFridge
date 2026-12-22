/**
 * Meal pictures for the phone widgets (13 Oct, `docs/widgets for phone`).
 *
 * A widget process may not download, and `ExtensionStorage` has no file path
 * into the App Group container, so the app itself shrinks each dish picture to
 * a ≈ 200 px JPEG and carries it inside the snapshot as base64 (≈ 10–20 KB a
 * meal, three meals a day). Library photos come from the recipe's resized
 * variant; dishes without one get the same Holo chef artwork RecipeDetail
 * draws, so the card is never an empty box. Results are cached per source
 * for the session; a miss resolves to null and the card shows the title alone.
 */

import { Platform } from 'react-native';
import { getFullImageUrl } from '@/services/api';
import { getHoloChefImage } from '@/utils/holoChefImages';

export const PHOTO_WIDTH = 200;
const JPEG_QUALITY = 0.7;

const cache = new Map<string, Promise<string | null>>();

async function toBase64(uri: string): Promise<string | null> {
  const ImageManipulator = require('expo-image-manipulator');
  const out = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: PHOTO_WIDTH } }], {
    compress: JPEG_QUALITY,
    format: ImageManipulator.SaveFormat.JPEG,
    base64: true,
  });
  return typeof out?.base64 === 'string' && out.base64.length > 0 ? out.base64 : null;
}

async function remote(url: string): Promise<string | null> {
  const FileSystem = require('expo-file-system/legacy');
  const dir = FileSystem.cacheDirectory;
  if (!dir) return null;
  const target = `${dir}holo-widget-${hash(url)}.jpg`;
  const info = await FileSystem.getInfoAsync(target);
  if (!info.exists) {
    const res = await FileSystem.downloadAsync(url, target);
    if (res.status !== 200) return null;
  }
  return toBase64(target);
}

async function bundled(moduleId: number): Promise<string | null> {
  const { Asset } = require('expo-asset');
  const asset = Asset.fromModule(moduleId);
  if (!asset.localUri) await asset.downloadAsync();
  return asset.localUri ? toBase64(asset.localUri) : null;
}

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * Base64 JPEG for a meal: the recipe photo when it has one, the Holo chef
 * picture keyed by `recipeKey` otherwise. Never throws.
 */
export function mealPhoto(imageUrl: string | null | undefined, recipeKey: string): Promise<string | null> {
  if (Platform.OS === 'web') return Promise.resolve(null);
  const key = imageUrl ? `url:${imageUrl}` : `chef:${recipeKey}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const job = (async () => {
    try {
      if (imageUrl) {
        const full = getFullImageUrl(imageUrl, PHOTO_WIDTH);
        if (full.startsWith('http')) return await remote(full);
        return await toBase64(full);
      }
      return await bundled(getHoloChefImage(recipeKey));
    } catch {
      return null;
    }
  })();
  cache.set(key, job);
  job.then((v) => {
    if (v === null) cache.delete(key);
  });
  return job;
}

export function resetPhotoCacheForTests(): void {
  cache.clear();
}
