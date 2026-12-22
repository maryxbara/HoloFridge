/**
 * Recipe Image Style Bar (Lux Food Photography, Apple 2026 Style)
 *
 * Single style bar for Recipes Photos, Pexels, and DB fallback.
 * Used by matching pipeline and style scoring.
 *
 * Target: clean, well-lit, dish as hero, soft shadows, premium feel,
 * no harsh contrast or stock look. Same visual language across list and detail.
 */

/** Positive style signals (lux / premium / editorial) */
export const LUX_STYLE_KEYWORDS = [
  'lux', 'luxury', 'luxurious', 'premium', 'editorial', 'professional',
  'soft lighting', 'soft light', 'natural light', 'well lit', 'well-lit',
  'clean', 'minimal', 'appetizing', 'styled', 'styling', 'food photography',
  'dish', 'plated', 'hero', 'fresh', 'gourmet', 'refined',
];

/** Negative style signals (down-rank dark, cluttered, stock) */
export const ANTI_STYLE_KEYWORDS = [
  'dark', 'moody', 'shadowy', 'cluttered', 'busy', 'stock', 'generic',
  'harsh', 'overexposed', 'underexposed', 'blurry', 'amateur',
];

/** Suffix to append to Pexels search for lux food photography */
export const LUX_QUERY_SUFFIX = 'lux food photography premium styling soft lighting editorial';

/**
 * Build dish + style search intent string for image search (e.g. Pexels).
 * Example: "mushroom risotto lux food photography premium styling"
 */
export function buildDishStyleIntent(dishQuery: string): string {
  const base = (dishQuery || '').trim();
  if (!base) return LUX_QUERY_SUFFIX;
  return `${base} ${LUX_QUERY_SUFFIX}`.trim();
}

/**
 * Heuristic style score from text (alt/description): +1 per lux keyword, -1 per anti keyword.
 * Returns a small bonus/penalty for scoring engine (e.g. -5 to +5).
 */
export function styleScoreFromText(text: string): number {
  if (!text || typeof text !== 'string') return 0;
  const lower = text.toLowerCase();
  let score = 0;
  for (const kw of LUX_STYLE_KEYWORDS) {
    if (lower.includes(kw)) score += 1;
  }
  for (const kw of ANTI_STYLE_KEYWORDS) {
    if (lower.includes(kw)) score -= 1;
  }
  return Math.max(-5, Math.min(5, score));
}
