/**
 * V3 lesson pictures in the public academy-media bucket, beside the films
 * (LESSONS_SPEC.md): lessons/cover_<id>.jpg, lessons/video_<id>.mp4 and its
 * _poster.jpg. Paths in the lesson files are bucket paths ("academy-media/…")
 * except the cover, which is a file name. No Supabase URL means no picture.
 */

const BUCKET = 'academy-media';

function publicUrl(path: string, base: string): string | null {
  if (!base || !path) return null;
  const inBucket = path.startsWith(`${BUCKET}/`) ? path.slice(BUCKET.length + 1) : path;
  return `${base.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}/${inBucket}`;
}

export const v3CoverUrl = (cover: string, base = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '') => publicUrl(`lessons/${cover}`, base);
/**
 * Lesson films were replaced in place on 20 Nov 2026 (clean picture, music);
 * expo-video caches by URL, so the version keeps phones off the old copies.
 */
export const LESSON_FILM_VERSION = '20261120';

export const v3MediaUrl = (path: string, base = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '') => {
  const url = publicUrl(path, base);
  return url && /\/lessons\/video_[^/]+\.mp4$/.test(url) ? `${url}?v=${LESSON_FILM_VERSION}` : url;
};
