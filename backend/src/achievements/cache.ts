/**
 * Sixty-second per-user cache for the v2 progress summary. TTL only: the
 * client writes user_events straight to Supabase, so the server has no hook
 * to invalidate on a new XP-relevant event. Without Redis it computes every
 * time; a failing cache never fails the request.
 */

export const V2_CACHE_TTL_SECONDS = 60;

export interface CacheClient {
  get(key: string): Promise<string | null>;
  setEx(key: string, seconds: number, value: string): Promise<unknown>;
}

export function v2CacheKey(userId: string, offsetMinutes: number, currency: string): string {
  return `achv2:${userId}:${offsetMinutes}:${currency}`;
}

export async function withV2Cache<T>(redis: CacheClient | null, key: string, compute: () => Promise<T>, ttl = V2_CACHE_TTL_SECONDS): Promise<T> {
  if (redis) {
    try {
      const hit = await redis.get(key);
      if (hit) return JSON.parse(hit) as T;
    } catch {
      // cache read failed: compute
    }
  }
  const data = await compute();
  if (redis) {
    try {
      await redis.setEx(key, ttl, JSON.stringify(data));
    } catch {
      // cache write failed: the response is still correct
    }
  }
  return data;
}
