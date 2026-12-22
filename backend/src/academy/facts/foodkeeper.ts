/**
 * USDA FSIS FoodKeeper (data version 128, CC0) → product_facts rows.
 *
 * FoodKeeper gives, per product and place, a "from date of purchase" window
 * (DOP_*), a plain window, and an after-opening window, each as min/max plus a
 * unit, or as a status (When Ripe, Indefinitely, Not Recommended, Package
 * use-by date). Numbers are kept in the source's own unit; *_days is derived
 * (week 7, month 30, year 365) for bucketing only.
 *
 * A tip can change what a window means ("applies to cooked product"), so every
 * shelf fact says whether its place has a tip (`qualified`), and the tip text
 * itself is the storage_note fact. Tips are English as published.
 */
import type { ProductFactKey } from '../types.js';

export const FOODKEEPER_VERSION = 128;
export const FOODKEEPER_SOURCE = 'usda_fsis_foodkeeper';

export type Place = 'pantry' | 'fridge' | 'freezer';
export type FkRow = Record<string, string | number | null>;

export type WindowStatus = 'range' | 'when_ripe' | 'indefinitely' | 'not_recommended' | 'package_date';

export interface FkWindow {
  status: WindowStatus;
  min: number | null;
  max: number | null;
  unit: 'hours' | 'days' | 'weeks' | 'months' | 'years' | null;
  min_days: number | null;
  max_days: number | null;
}

export interface FactRowDraft {
  product_key: string;
  fact_key: ProductFactKey;
  value_json: Record<string, unknown>;
  source: 'usda_fsis_foodkeeper' | 'usda_fdc';
  source_ref: string;
}

const COLUMN: Record<Place, string> = { pantry: 'Pantry', fridge: 'Refrigerate', freezer: 'Freeze' };
const OPENED_COLUMN: Partial<Record<Place, string>> = {
  pantry: 'Pantry_After_Opening',
  fridge: 'Refrigerate_After_Opening',
};
const TIP_COLUMNS: Record<Place, readonly string[]> = {
  pantry: ['Pantry_tips', 'DOP_Pantry_tips'],
  fridge: ['Refrigerate_tips', 'DOP_Refrigerate_tips'],
  freezer: ['Freeze_Tips', 'DOP_Freeze_Tips'],
};
const SHELF_FACT: Record<Place, ProductFactKey> = {
  pantry: 'shelf_pantry',
  fridge: 'shelf_fridge',
  freezer: 'shelf_freezer',
};
const UNIT: Record<string, { unit: NonNullable<FkWindow['unit']>; days: number }> = {
  Hours: { unit: 'hours', days: 1 / 24 },
  Days: { unit: 'days', days: 1 },
  Weeks: { unit: 'weeks', days: 7 },
  Months: { unit: 'months', days: 30 },
  Year: { unit: 'years', days: 365 },
  Years: { unit: 'years', days: 365 },
};
const STATUS: Record<string, WindowStatus> = {
  'When Ripe': 'when_ripe',
  Indefinitely: 'indefinitely',
  'Not Recommended': 'not_recommended',
  'Package use-by date': 'package_date',
};

/** The published file stores each row as a list of one-key objects. */
export function parseFoodKeeper(json: unknown): { version: number; products: Map<number, FkRow> } {
  const sheets = (json as { sheets: { name: string; data: Record<string, unknown>[][] }[] }).sheets;
  const rows = (name: string): FkRow[] =>
    (sheets.find((s) => s.name === name)?.data ?? []).map((cells) => Object.assign({}, ...cells) as FkRow);
  const current = rows('Version').find((v) => v.Current_Version === 'Yes');
  const products = new Map<number, FkRow>();
  for (const p of rows('Product')) products.set(Number(p.ID), p);
  return { version: Number(current?.Data_Version_Number), products };
}

export function fkName(row: FkRow): string {
  const name = String(row.Name ?? '').trim();
  const subtitle = String(row.Name_subtitle ?? '').trim();
  return subtitle ? `${name} (${subtitle})` : name;
}

export function readWindow(row: FkRow, column: string): FkWindow | null {
  const metric = row[`${column}_Metric`];
  if (typeof metric !== 'string' || !metric.trim()) return null;
  const status = STATUS[metric.trim()];
  if (status) return { status, min: null, max: null, unit: null, min_days: null, max_days: null };
  const unit = UNIT[metric.trim()];
  const min = row[`${column}_Min`];
  const max = row[`${column}_Max`];
  if (!unit || typeof min !== 'number' || typeof max !== 'number' || min <= 0 || max < min) return null;
  return {
    status: 'range',
    min,
    max,
    unit: unit.unit,
    min_days: Math.round(min * unit.days * 100) / 100,
    max_days: Math.round(max * unit.days * 100) / 100,
  };
}

function tip(row: FkRow, place: Place): string | null {
  const parts = TIP_COLUMNS[place]
    .map((c) => row[c])
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .map((t) => t.trim());
  return parts.length ? parts.join(' ') : null;
}

/** The unopened window for a place: from purchase when given, else the plain one. */
export function shelf(row: FkRow, place: Place) {
  const purchase = readWindow(row, `DOP_${COLUMN[place]}`);
  const listed = readWindow(row, COLUMN[place]);
  const primary = purchase ?? listed;
  if (!primary) return null;
  const openedColumn = OPENED_COLUMN[place];
  return {
    ...primary,
    basis: purchase ? ('purchase' as const) : ('listed' as const),
    opened: openedColumn ? readWindow(row, openedColumn) : null,
    qualified: tip(row, place) !== null,
  };
}

const KEEPS: ReadonlySet<WindowStatus> = new Set(['range', 'when_ripe', 'indefinitely', 'package_date']);

/**
 * Where the product is kept unopened. FoodKeeper has no such field, so it is
 * read from the source alone: the place whose tip calls it "the recommended
 * storage method", else the only place (pantry or fridge) with a window, else
 * the freezer for frozen-only products. Both places listed → 'either'.
 */
export function storagePlace(row: FkRow) {
  const has = (p: Place) => {
    const s = shelf(row, p);
    return s !== null && KEEPS.has(s.status);
  };
  const counter: Place[] = (['pantry', 'fridge'] as const).filter(has);
  const recommended = (['pantry', 'fridge'] as const).filter((p) =>
    /recommended storage method/i.test(tip(row, p) ?? ''),
  );
  if (recommended.length === 1) return { place: recommended[0], listed: counter, rule: 'recommended_tip' };
  if (counter.length === 1) return { place: counter[0], listed: counter, rule: 'only_window' };
  if (counter.length === 2) return { place: 'either', listed: counter, rule: 'both_windows' };
  if (has('freezer')) return { place: 'freezer', listed: ['freezer'], rule: 'only_window' };
  return null;
}

export function foodkeeperFacts(productKey: string, row: FkRow, version = FOODKEEPER_VERSION): FactRowDraft[] {
  const id = Number(row.ID);
  const base = {
    product_key: productKey,
    source: FOODKEEPER_SOURCE as typeof FOODKEEPER_SOURCE,
    source_ref: `foodkeeper:v${version}:${id}`,
  };
  const name = fkName(row);
  const out: FactRowDraft[] = [];

  const place = storagePlace(row);
  if (place) out.push({ ...base, fact_key: 'storage_place', value_json: { ...place, fk_name: name } });

  const tips = Object.fromEntries((['pantry', 'fridge', 'freezer'] as const).map((p) => [p, tip(row, p)]));
  if (Object.values(tips).some((t) => t !== null)) {
    out.push({ ...base, fact_key: 'storage_note', value_json: { ...tips, lang: 'en', fk_name: name } });
  }

  for (const p of ['pantry', 'fridge', 'freezer'] as const) {
    const s = shelf(row, p);
    if (s) out.push({ ...base, fact_key: SHELF_FACT[p], value_json: { ...s, fk_name: name } });
  }
  return out;
}
