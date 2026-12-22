/**
 * Photo meal previews (A6 step 5): the analyzed, grounded draft lives for
 * 15 minutes so the user can adjust grams and confirm. Redis when available
 * (shared across instances), an in-memory map otherwise (dev / single node).
 * The photo is never re-sent to the model; expiry means a fresh analyze.
 *
 * Keys are scoped to the user, so one user can never confirm another's preview.
 */

import { randomUUID } from 'node:crypto';
import { getRedisClient, isRedisAvailable } from '../config/redis.js';

export const PREVIEW_TTL_SECONDS = 15 * 60;

export interface PreviewItem {
  idx: number;
  name: string;
  name_en: string;
  grams: number;
  confidence: 'low' | 'med' | 'high';
  /** 'ai': no database had it; counted from the model's checked per-100 g estimate (`per_100g`). */
  db_source: 'fatsecret' | 'off' | 'catalog' | 'ai' | 'unmatched';
  db_ref: string | null;
  food_name: string | null;
  inventory_item_id: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  /** -25 %, estimate, +25 % */
  presets: [number, number, number];
  /**
   * Photo rows: the realistic weight range around `grams` and the weight the
   * recommended figure counts (nutrition/math.ts `portionRange`). Confirming
   * with `grams_recommended` logs the recommended meal.
   */
  grams_min?: number;
  grams_max?: number;
  grams_recommended?: number;
  /** The whole dish's grams, once the user said they ate a share of it (photo/adjust.ts); shares are of this. */
  grams_full?: number;
  /**
   * Counted as the closest everyday food (`food_name`) because the database
   * has nothing for the dish itself; always low confidence.
   */
  estimate?: boolean;
  /**
   * A typed meal row whose kcal per 100 g the user copied from the pack; its
   * `per_100g` is that kcal with the matched food's macros.
   */
  from_label?: boolean;
  /** Only on 'ai' and `from_label` rows: what confirm counts from, kept server-side with the preview. */
  per_100g?: { kcal_100g: number; protein_100g: number; carbs_100g: number; fat_100g: number };
}

export interface StoredPreview {
  preview_id: string;
  user_id: string;
  /** Null for a meal the user typed out in chat; there is no picture to show or keep. */
  photo_path: string | null;
  created_at: string;
  model: string;
  items: PreviewItem[];
}

export interface PreviewStore {
  save(preview: StoredPreview): Promise<void>;
  load(userId: string, previewId: string): Promise<StoredPreview | null>;
  remove(userId: string, previewId: string): Promise<void>;
}

const key = (userId: string, previewId: string) => `meal_preview:${userId}:${previewId}`;

export function newPreviewId(): string {
  return randomUUID();
}

class MemoryStore implements PreviewStore {
  private readonly map = new Map<string, { value: StoredPreview; expiresAt: number }>();
  constructor(private readonly now: () => number = Date.now) {}
  async save(preview: StoredPreview) {
    this.sweep();
    this.map.set(key(preview.user_id, preview.preview_id), { value: preview, expiresAt: this.now() + PREVIEW_TTL_SECONDS * 1000 });
  }
  async load(userId: string, previewId: string) {
    const hit = this.map.get(key(userId, previewId));
    if (!hit) return null;
    if (hit.expiresAt <= this.now()) {
      this.map.delete(key(userId, previewId));
      return null;
    }
    return hit.value;
  }
  async remove(userId: string, previewId: string) {
    this.map.delete(key(userId, previewId));
  }
  private sweep() {
    if (this.map.size < 500) return;
    const t = this.now();
    for (const [k, v] of this.map) if (v.expiresAt <= t) this.map.delete(k);
  }
}

class RedisStore implements PreviewStore {
  constructor(private readonly client: any, private readonly fallback: PreviewStore) {}
  async save(preview: StoredPreview) {
    try {
      await this.client.set(key(preview.user_id, preview.preview_id), JSON.stringify(preview), { EX: PREVIEW_TTL_SECONDS });
    } catch {
      await this.fallback.save(preview);
    }
  }
  async load(userId: string, previewId: string) {
    try {
      const raw = await this.client.get(key(userId, previewId));
      if (raw) return JSON.parse(raw) as StoredPreview;
    } catch {
      /* fall through */
    }
    return this.fallback.load(userId, previewId);
  }
  async remove(userId: string, previewId: string) {
    try {
      await this.client.del(key(userId, previewId));
    } catch {
      /* ignore */
    }
    await this.fallback.remove(userId, previewId);
  }
}

let shared: PreviewStore | null = null;
const memory = new MemoryStore();

/** Process-wide store; picks Redis lazily so a late Redis connection is honoured. */
export function previewStore(): PreviewStore {
  if (isRedisAvailable()) {
    const client = getRedisClient();
    if (client) {
      if (!shared || !(shared instanceof RedisStore)) shared = new RedisStore(client, memory);
      return shared;
    }
  }
  return memory;
}

export function memoryPreviewStore(now?: () => number): PreviewStore {
  return new MemoryStore(now);
}
