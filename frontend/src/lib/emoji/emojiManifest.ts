/**
 * Emoji Manifest - typed access to the emoji manifest data
 * Imports the generated manifest JSON and provides typed helpers.
 */

import { EMOJI_ASSETS, EMOJI_COUNT } from './emojiAssets';

// ─── Types ────────────────────────────────────────────────────────────

export interface EmojiEntry {
  id: string;
  filename: string;
  sourceFilename: string;
  label: string;
  aliases: string[];
  category: string;
  bbox: { x: number; y: number; w: number; h: number };
  flags: string[];
}

export type EmojiCategory =
  | 'fruits'
  | 'vegetables'
  | 'meat'
  | 'fish'
  | 'dairy'
  | 'drinks'
  | 'fast_food'
  | 'desserts'
  | 'sweets'
  | 'grains'
  | 'pantry'
  | 'prepared_food'
  | 'kitchen_icons'
  | 'other';

// ─── Manifest data ───────────────────────────────────────────────────

// We import the JSON manifest at build time.
// The file may not exist until the pipeline has been run.
let manifestData: EmojiEntry[] = [];
try {
  manifestData = require('../../assets/holo_emoji_normalized/emoji_manifest.json') as EmojiEntry[];
} catch {
  console.warn('[EmojiManifest] emoji_manifest.json not found. Run "npm run emoji:all" first.');
}

// Filter to only entries that have assets (not FAIL)
const validEntries = manifestData.filter(
  (e) => !e.flags.includes('FAIL') && EMOJI_ASSETS[e.id]
);

// ─── Public API ──────────────────────────────────────────────────────

/** All valid (non-FAIL) emoji entries */
export const allEmojis: EmojiEntry[] = validEntries;

/** Total emoji count available in the app */
export const emojiCount: number = EMOJI_COUNT;

/** Get asset source for an emoji by id */
export function getEmojiAsset(id: string): any | null {
  return EMOJI_ASSETS[id] ?? null;
}

/** Get emoji entry by id */
export function getEmojiById(id: string): EmojiEntry | undefined {
  return validEntries.find((e) => e.id === id);
}

/** Get all emojis in a category */
export function getEmojisByCategory(category: string): EmojiEntry[] {
  return validEntries.filter((e) => e.category === category);
}

/** Search emojis by query (matches label + aliases) */
export function searchEmojis(query: string): EmojiEntry[] {
  if (!query || query.length === 0) return validEntries;
  const q = query.toLowerCase().trim();
  return validEntries.filter(
    (e) =>
      e.label.includes(q) ||
      e.aliases.some((a) => a.includes(q)) ||
      e.category.includes(q)
  );
}

/** Get all unique categories from the manifest */
export function getAllCategories(): string[] {
  const cats = new Set(validEntries.map((e) => e.category));
  return Array.from(cats).sort();
}

/** Map of category → emoji entries */
export function getEmojisByCategories(): Record<string, EmojiEntry[]> {
  const map: Record<string, EmojiEntry[]> = {};
  for (const e of validEntries) {
    if (!map[e.category]) map[e.category] = [];
    map[e.category].push(e);
  }
  return map;
}
