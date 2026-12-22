/**
 * product_facts rows without the database, for the CI content check:
 * FoodKeeper rows rebuilt from the pinned v128 file (the same code as the
 * import), FDC rows from a snapshot of production that keeps only what the
 * L3 rules read. `academyContentCheck.ts --write-snapshot` refreshes it.
 */
import { readFileSync } from 'node:fs';
import { foodkeeperFacts, parseFoodKeeper } from '../facts/foodkeeper.js';
import { FOODKEEPER_MAP } from '../facts/foodkeeperMap.js';
import { commonKeys, L3_COMMON_MIN_FRIDGES, type FactRow } from './rules.js';

export interface FdcSnapshotEntry {
  product_key: string;
  fdc_id: number;
  dataset: string;
  release: string;
  plain: boolean;
  group: string | null;
  kcal: number | null;
  protein_g: number | null;
  fat_g: number | null;
  carbs_g: number | null;
  fibre: number | null;
  sugars: number | null;
  /** In at least L3_COMMON_MIN_FRIDGES users' fridges when the snapshot was taken. */
  in_3_fridges: boolean;
}

export interface FdcSnapshot {
  from: 'public.product_facts';
  taken_at: string;
  products: FdcSnapshotEntry[];
}

export function foodkeeperRows(foodkeeperJson: unknown): FactRow[] {
  const fk = parseFoodKeeper(foodkeeperJson);
  return Object.entries(FOODKEEPER_MAP).flatMap(([key, id]) => foodkeeperFacts(key, fk.products.get(id)!) as FactRow[]);
}

export function snapshotEntry(
  productKey: string,
  byKey: Partial<Record<string, Record<string, unknown>>>,
  fridges: number,
): FdcSnapshotEntry | null {
  const ref = byKey.fdc_ref;
  if (!ref) return null;
  const per = (ref.per_100g ?? {}) as Record<string, number | null>;
  const num = (v: unknown) => (typeof v === 'number' ? v : null);
  return {
    product_key: productKey,
    fdc_id: Number(ref.fdc_id),
    dataset: String(ref.dataset),
    release: String(ref.release),
    plain: ref.plain === true,
    group: typeof byKey.compare_group?.group === 'string' ? (byKey.compare_group.group as string) : null,
    kcal: num(per.kcal),
    protein_g: num(per.protein_g),
    fat_g: num(per.fat_g),
    carbs_g: num(per.carbs_g),
    fibre: num(byKey.fibre?.g_per_100g),
    sugars: num(byKey.sugars?.g_per_100g),
    in_3_fridges: fridges >= L3_COMMON_MIN_FRIDGES,
  };
}

export function fdcRows(snapshot: FdcSnapshot): FactRow[] {
  return snapshot.products.flatMap((p) => {
    const base = { product_key: p.product_key, source: 'usda_fdc' as const, source_ref: `fdc:${p.fdc_id}` };
    const ref = { fdc_id: p.fdc_id, dataset: p.dataset, release: p.release, plain: p.plain };
    const out: FactRow[] = [
      { ...base, fact_key: 'fdc_ref', value_json: { ...ref, per_100g: { kcal: p.kcal, protein_g: p.protein_g, fat_g: p.fat_g, carbs_g: p.carbs_g } } },
    ];
    if (p.group) out.push({ ...base, fact_key: 'compare_group', value_json: { ...ref, group: p.group } });
    if (p.fibre !== null) out.push({ ...base, fact_key: 'fibre', value_json: { ...ref, g_per_100g: p.fibre } });
    if (p.sugars !== null) out.push({ ...base, fact_key: 'sugars', value_json: { ...ref, g_per_100g: p.sugars } });
    return out;
  });
}

export function localSources(foodkeeperFile: string, snapshotFile: string): { rows: FactRow[]; common: Set<string> } {
  const snapshot = JSON.parse(readFileSync(snapshotFile, 'utf8')) as FdcSnapshot;
  const fridges = new Map(snapshot.products.filter((p) => p.in_3_fridges).map((p) => [p.product_key, L3_COMMON_MIN_FRIDGES]));
  return {
    rows: [...foodkeeperRows(JSON.parse(readFileSync(foodkeeperFile, 'utf8'))), ...fdcRows(snapshot)],
    common: commonKeys(fridges),
  };
}
