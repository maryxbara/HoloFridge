/**
 * The photo meal's likely range, recommended figure and least certain row,
 * for the result screen and the chat card. Pure: every number is a server row
 * value scaled by grams, like the rest of the photo result (S6b).
 */

import type { PhotoPreview, PreviewItem } from './photoApi';

export interface PreviewEstimate {
  /** Likely kcal for what is on screen; null when the amounts leave no range (all set by hand). */
  range: { low: number; high: number } | null;
  /** kcal at every row's recommended grams. */
  recommended: number;
  /** Every row is at its recommended grams, and at least one of them differs from the estimate. */
  usingRecommended: boolean;
  /** Some row's recommended grams differ from its estimate. */
  canRecommend: boolean;
}

/**
 * The range and recommended figure for the meal as the user has it on screen.
 * A row still at its estimate or its recommended amount spans its likely
 * grams; a row the user set by hand counts at that amount. Untouched, the
 * range is the server's own, so the chat card and this screen show the same
 * one. Null for a preview without gram ranges (older or typed).
 */
export interface EstimateOpts {
  removed?: Record<number, boolean>;
  kcalPer100?: Record<number, number | null | undefined>;
  portion?: number;
  /** Rows the kcal line set: still counted across their likely grams, like a row at its estimate. */
  slid?: Record<number, boolean>;
}

const liveRows = (items: readonly PreviewItem[], removed: Record<number, boolean>, per100: Record<number, number | null | undefined>) =>
  items.filter((i) => !removed[i.idx] && (i.db_source !== 'unmatched' || per100[i.idx] != null));

const rawKcal = (per100: Record<number, number | null | undefined>) => (i: PreviewItem, g: number) => {
  const p = per100[i.idx];
  return p != null ? (p * g) / 100 : i.grams > 0 ? (i.kcal * g) / i.grams : 0;
};

const isFree = (i: PreviewItem, g: number, slid: Record<number, boolean>) => !!slid[i.idx] || g === i.grams || g === (i.grams_recommended ?? i.grams);

export function previewEstimate(preview: Pick<PhotoPreview, 'items' | 'range'>, grams: Record<number, number>, opts: EstimateOpts = {}): PreviewEstimate | null {
  const removed = opts.removed ?? {};
  const per100 = opts.kcalPer100 ?? {};
  const portion = opts.portion ?? 1;
  const slid = opts.slid ?? {};
  const rows = liveRows(preview.items, removed, per100);
  if (!rows.some((i) => i.grams_min != null && i.grams_max != null)) return null;

  const raw = rawKcal(per100);
  const kcalAt = (i: PreviewItem, g: number) => Math.round(raw(i, g));
  let low = 0;
  let high = 0;
  let recommended = 0;
  let allFree = true;
  let allRecommended = true;
  let canRecommend = false;
  for (const i of rows) {
    const g = grams[i.idx] ?? i.grams;
    const rec = i.grams_recommended ?? i.grams;
    const free = isFree(i, g, slid);
    allFree &&= free;
    allRecommended &&= g === rec;
    canRecommend ||= rec !== i.grams;
    low += kcalAt(i, free ? i.grams_min ?? i.grams : g);
    high += kcalAt(i, free ? i.grams_max ?? i.grams : g);
    recommended += kcalAt(i, rec);
  }
  const counted = preview.items.filter((i) => i.db_source !== 'unmatched').length;
  const pristine = allFree && portion === 1 && rows.length === counted && Object.keys(per100).length === 0;
  const [lo, hi] = pristine && preview.range ? [preview.range.kcal_min, preview.range.kcal_max] : [Math.round(low * portion), Math.round(high * portion)];
  return {
    range: hi > lo ? { low: lo, high: hi } : null,
    recommended: Math.round(recommended * portion),
    usingRecommended: canRecommend && allRecommended,
    canRecommend,
  };
}

/**
 * Grams that bring the meal to `target` kcal (for the whole serving). Only the
 * rows still across their likely grams move (at the estimate, the recommended
 * amount, or set by the kcal line); a row set by hand keeps its amount. Inside
 * the range every moving row goes from its estimate toward its low or high end
 * by the same share, the way one photo misjudges every item the same way; past
 * the ends they all scale by the same factor. Null when nothing can move.
 */
export function gramsForKcal(preview: Pick<PhotoPreview, 'items'>, grams: Record<number, number>, target: number, opts: EstimateOpts = {}): Record<number, number> | null {
  const removed = opts.removed ?? {};
  const per100 = opts.kcalPer100 ?? {};
  const portion = opts.portion ?? 1;
  const slid = opts.slid ?? {};
  const raw = rawKcal(per100);
  let fixed = 0;
  let lo = 0;
  let mid = 0;
  let hi = 0;
  let fixedShown = 0;
  const moving: { i: PreviewItem; min: number; max: number }[] = [];
  for (const i of liveRows(preview.items, removed, per100)) {
    const g = grams[i.idx] ?? i.grams;
    if (i.grams_min == null || i.grams_max == null || !isFree(i, g, slid)) {
      fixed += raw(i, g);
      fixedShown += Math.round(raw(i, g));
      continue;
    }
    moving.push({ i, min: i.grams_min, max: i.grams_max });
    lo += raw(i, i.grams_min);
    mid += raw(i, i.grams);
    hi += raw(i, i.grams_max);
  }
  if (!moving.length || hi <= 0 || !(target > 0) || !(portion > 0)) return null;

  const want = target / portion - fixed;
  const out: Record<number, number> = {};
  for (const { i, min, max } of moving) {
    let g: number;
    if (want <= lo) g = lo > 0 ? (min * Math.max(0, want)) / lo : min;
    else if (want <= mid) g = min + ((i.grams - min) * (want - lo)) / (mid - lo);
    else if (want <= hi) g = i.grams + ((max - i.grams) * (want - mid)) / (hi - mid);
    else g = (max * want) / hi;
    out[i.idx] = Math.max(1, Math.round(g));
  }

  // The screen totals rounded rows (as `previewTotals` and the server do), so whole grams
  // can miss the asked figure by a few kcal: the largest moving row takes up the
  // difference in 0.1 g steps, fine enough for anything under 10 kcal/g.
  const rowKcal = (i: PreviewItem, g: number) => Math.round(raw(i, g));
  const shownWith = (sum: number) => Math.round(portion * sum);
  const movingShown = moving.reduce((s, m) => s + rowKcal(m.i, out[m.i.idx]), 0);
  const adj = moving.filter((m) => raw(m.i, 1) > 0).sort((a, b) => out[b.i.idx] - out[a.i.idx])[0];
  if (adj && shownWith(fixedShown + movingShown) !== target) {
    const per = raw(adj.i, 1);
    const others = fixedShown + movingShown - rowKcal(adj.i, out[adj.i.idx]);
    let best = out[adj.i.idx];
    let bestErr = Math.abs(shownWith(fixedShown + movingShown) - target);
    const k0 = Math.round(target / portion - others);
    for (const k of [k0, k0 - 1, k0 + 1]) {
      for (const d of [0, -0.1, 0.1]) {
        const g = Math.round((k / per + d) * 10) / 10;
        if (g < 0.1) continue;
        const err = Math.abs(shownWith(others + rowKcal(adj.i, g)) - target);
        if (err < bestErr) {
          best = g;
          bestErr = err;
        }
      }
    }
    out[adj.i.idx] = best;
  }
  return out;
}

/** The row whose amount is least sure: low confidence first, then the widest gram range. Null when every row is sure. */
export function leastCertainItem(items: readonly PreviewItem[], removed: Record<number, boolean> = {}): PreviewItem | null {
  const rank = { low: 2, med: 1, high: 0 } as const;
  let best: PreviewItem | null = null;
  let bestScore = 0;
  for (const i of items) {
    if (removed[i.idx] || i.db_source === 'unmatched' || i.grams_min == null || i.grams_max == null || !(i.grams_max > i.grams_min)) continue;
    const score = rank[i.confidence] * 100 + i.grams_max / Math.max(1, i.grams_min);
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}
