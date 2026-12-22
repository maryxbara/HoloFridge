/**
 * Milestone videos live in the public academy-media bucket (spec 10.1): one
 * master MP4 per milestone plus its JPG poster under milestones/v2/ (with
 * music), named after the node's video id (d7.mp4, d7.jpg). Nothing is bundled;
 * the player caches on first play.
 */

const BUCKET = 'academy-media';
const PREFIX = 'milestones/v2/';
const VIDEO_ID = /^d\d{1,2}$/;

export type MilestoneMedia = { video: string; poster: string };

export function milestoneMedia(videoId: string | undefined, base = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? ''): MilestoneMedia | null {
  if (!videoId || !VIDEO_ID.test(videoId) || !/^https:\/\//.test(base)) return null;
  const root = `${base.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}/${PREFIX}${videoId}`;
  return { video: `${root}.mp4`, poster: `${root}.jpg` };
}

const TASK_VIDEO_ID = /^[a-z0-9_]{1,64}$/;

/** A watch task's clip and poster, under tasks/ in the same bucket. */
export function taskVideoMedia(videoId: string | undefined, base = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? ''): MilestoneMedia | null {
  if (!videoId || !TASK_VIDEO_ID.test(videoId) || !/^https:\/\//.test(base)) return null;
  const root = `${base.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}/tasks/${videoId}`;
  return { video: `${root}.mp4`, poster: `${root}.jpg` };
}

/** A milestone counts as watched from 95% of its length (or its end). */
export const WATCHED_AT = 0.95;

const VIDEO_XP = 5;
const PATH_BONUS = 50;

/** Whether a video completion already holds its 5 XP, the day-21 bonus aside (rows are 0, 5, 50 or 55). */
export function videoPaid(xp: number | undefined): boolean {
  const n = xp ?? 0;
  return (n >= PATH_BONUS ? n - PATH_BONUS : n) >= VIDEO_XP;
}

/** "0:07" for the time left; never negative. */
export function clockShort(seconds: number): string {
  const s = Math.max(0, Math.ceil(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
