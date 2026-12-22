/**
 * Pure layout operations shared by the Edit Home screen and the layout store.
 * Every function returns a new, normalised array (positions 0..n-1 in order)
 * and never throws on unknown keys — a layout stored by a newer app version
 * must not crash an older one.
 */

import { CURRENT_PHASE, WIDGETS, isWidgetKey, sizeAllowed, tierAtLeast, type Tier, type UserWidget, type WidgetKey, type WidgetSize, visibleWidgetKeys } from './registry';

/** Drop unknown / later-phase keys, sort by position, renumber. */
export function normalizeLayout(input: readonly Partial<UserWidget>[] | null | undefined): UserWidget[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<WidgetKey>();
  const rows: UserWidget[] = [];
  for (const raw of input) {
    const key = raw?.widget_key;
    if (!isWidgetKey(key) || WIDGETS[key].phase > CURRENT_PHASE || seen.has(key)) continue;
    seen.add(key);
    const size: WidgetSize = raw.size && sizeAllowed(key, raw.size) ? raw.size : WIDGETS[key].sizes[0];
    rows.push({ widget_key: key, position: typeof raw.position === 'number' ? raw.position : rows.length, enabled: raw.enabled !== false, size });
  }
  return rows.sort((a, b) => a.position - b.position).map((r, i) => ({ ...r, position: i }));
}

/** Widgets shown on Home, in order. Locked ones stay (rendered locked), disabled ones do not. */
export function onHome(layout: readonly UserWidget[]): UserWidget[] {
  return layout.filter((w) => w.enabled);
}

/** Widgets available to add: visible in this phase and not already enabled. */
export function more(layout: readonly UserWidget[]): WidgetKey[] {
  const enabled = new Set(layout.filter((w) => w.enabled).map((w) => w.widget_key));
  return visibleWidgetKeys().filter((k) => !enabled.has(k));
}

export function isLocked(key: WidgetKey, tier: Tier): boolean {
  return !tierAtLeast(tier, WIDGETS[key].minTier);
}

export function moveWidget(layout: readonly UserWidget[], key: WidgetKey, direction: -1 | 1): UserWidget[] {
  const home = onHome(layout);
  const idx = home.findIndex((w) => w.widget_key === key);
  const target = idx + direction;
  if (idx < 0 || target < 0 || target >= home.length) return [...layout];
  const reordered = [...home];
  [reordered[idx], reordered[target]] = [reordered[target], reordered[idx]];
  return reorderHome(layout, reordered.map((w) => w.widget_key));
}

/** Apply a new order for the enabled widgets (from drag or move up/down); disabled rows follow. */
export function reorderHome(layout: readonly UserWidget[], orderedKeys: readonly WidgetKey[]): UserWidget[] {
  const byKey = new Map(layout.map((w) => [w.widget_key, w]));
  const enabled = orderedKeys.map((k) => byKey.get(k)).filter((w): w is UserWidget => !!w && w.enabled);
  const rest = layout.filter((w) => !orderedKeys.includes(w.widget_key) || !w.enabled);
  return normalizeLayout([...enabled, ...rest].map((w, i) => ({ ...w, position: i })));
}

export function toggleSize(layout: readonly UserWidget[], key: WidgetKey): UserWidget[] {
  return normalizeLayout(
    layout.map((w) => {
      if (w.widget_key !== key) return w;
      const sizes = WIDGETS[key].sizes;
      if (sizes.length < 2) return w;
      const next: WidgetSize = w.size === 'small' ? 'large' : 'small';
      return { ...w, size: next };
    }),
  );
}

export function removeWidget(layout: readonly UserWidget[], key: WidgetKey): UserWidget[] {
  // Keep the row, disabled, so size and position survive a re-add.
  const home = onHome(layout).filter((w) => w.widget_key !== key);
  const rest = layout.filter((w) => !w.enabled || w.widget_key === key).map((w) => (w.widget_key === key ? { ...w, enabled: false } : w));
  return normalizeLayout([...home, ...rest].map((w, i) => ({ ...w, position: i })));
}

export function addWidget(layout: readonly UserWidget[], key: WidgetKey): UserWidget[] {
  if (!isWidgetKey(key) || WIDGETS[key].phase > CURRENT_PHASE) return [...layout];
  const existing = layout.find((w) => w.widget_key === key);
  const home = onHome(layout).filter((w) => w.widget_key !== key);
  const added: UserWidget = existing ? { ...existing, enabled: true } : { widget_key: key, position: 0, enabled: true, size: WIDGETS[key].sizes[0] };
  const rest = layout.filter((w) => !w.enabled && w.widget_key !== key);
  return normalizeLayout([...home, added, ...rest].map((w, i) => ({ ...w, position: i })));
}

export function sameLayout(a: readonly UserWidget[], b: readonly UserWidget[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((w, i) => {
    const o = b[i];
    return o && w.widget_key === o.widget_key && w.position === o.position && w.enabled === o.enabled && w.size === o.size;
  });
}

/** Home v3 blocks that start on. A stored layout from before them has no row for them. */
const BLOCKS_ON: readonly WidgetKey[] = ['academy', 'today', 'coach'];

/**
 * Puts the Home v3 blocks the layout has no row for on Home, on: Holo Academy
 * first (4 Dec 2026, Mariia: "Holo Academy needs to show first"), the others
 * after Recipes · Shopping (after Fridge when neither is on). A row the user
 * switched off stays off. An empty layout stays empty, so the first load still
 * seeds the defaults.
 */
export function withHomeBlocks(layout: readonly UserWidget[]): UserWidget[] {
  const missing = BLOCKS_ON.filter((k) => !layout.some((w) => w.widget_key === k));
  if (layout.length === 0 || missing.length === 0) return [...layout];
  const home = onHome(layout);
  const rest = layout.filter((w) => !w.enabled);
  const pair = Math.max(home.findIndex((w) => w.widget_key === 'recipes'), home.findIndex((w) => w.widget_key === 'shopping'));
  const at = (pair >= 0 ? pair : home.findIndex((w) => w.widget_key === 'fridge')) + 1;
  const row = (k: WidgetKey): UserWidget => ({ widget_key: k, position: 0, enabled: true, size: WIDGETS[k].sizes[0] });
  const first = missing.filter((k) => k === 'academy').map(row);
  const added = missing.filter((k) => k !== 'academy').map(row);
  return normalizeLayout([...first, ...home.slice(0, at), ...added, ...home.slice(at), ...rest].map((w, i) => ({ ...w, position: i })));
}

/** Edit Home shows Recipes and Shopping as one row: one switch, one place. */
const PAIR: readonly WidgetKey[] = ['recipes', 'shopping'];

/** The order switched-off rows are listed in, under the ones on Home. */
const OFF_ORDER: readonly WidgetKey[] = ['fridge', 'recipes', 'shopping', 'academy', 'today', 'coach', 'analytics', 'use_soon', 'meal_plan', 'kcal', 'activity'];

export interface EditRow {
  /** The first key; 'recipes' for the pair. */
  id: WidgetKey;
  keys: WidgetKey[];
  on: boolean;
}

/** Edit Home's list: the rows on Home in their order, then every other visible widget, off. */
export function editRows(layout: readonly UserWidget[]): EditRow[] {
  const visible = new Set(visibleWidgetKeys());
  const pairOf = (k: WidgetKey): WidgetKey[] => (PAIR.includes(k) ? PAIR.filter((p) => visible.has(p)) : [k]);
  const rows: EditRow[] = [];
  const seen = new Set<WidgetKey>();
  for (const w of onHome(layout)) {
    if (!visible.has(w.widget_key) || seen.has(w.widget_key)) continue;
    const keys = pairOf(w.widget_key);
    keys.forEach((k) => seen.add(k));
    rows.push({ id: keys[0], keys, on: true });
  }
  const rank = (k: WidgetKey) => (OFF_ORDER.includes(k) ? OFF_ORDER.indexOf(k) : OFF_ORDER.length);
  const off = [...visible].filter((k) => !seen.has(k)).sort((a, b) => rank(a) - rank(b));
  for (const k of off) {
    if (seen.has(k)) continue;
    const keys = pairOf(k);
    keys.forEach((p) => seen.add(p));
    rows.push({ id: keys[0], keys, on: false });
  }
  return rows;
}

/** Switches every key of a row on (added at the end of Home) or off (row kept, so its place survives). */
export function setRowOn(layout: readonly UserWidget[], keys: readonly WidgetKey[], on: boolean): UserWidget[] {
  return keys.reduce<UserWidget[]>((acc, k) => {
    const enabled = acc.some((w) => w.widget_key === k && w.enabled);
    if (on === enabled) return acc;
    return on ? addWidget(acc, k) : removeWidget(acc, k);
  }, [...layout]);
}

/** The new order of the rows on Home, the pair kept together. */
export function reorderRows(layout: readonly UserWidget[], rows: readonly EditRow[]): UserWidget[] {
  return reorderHome(layout, rows.filter((r) => r.on).flatMap((r) => r.keys));
}

/** Rows of a two-column grid: a large widget takes a full row, small ones pair up. */
export function gridRows<T extends { size: WidgetSize }>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  let pending: T | null = null;
  for (const item of items) {
    if (item.size === 'large') {
      if (pending) {
        rows.push([pending]);
        pending = null;
      }
      rows.push([item]);
    } else if (pending) {
      rows.push([pending, item]);
      pending = null;
    } else {
      pending = item;
    }
  }
  if (pending) rows.push([pending]);
  return rows;
}
