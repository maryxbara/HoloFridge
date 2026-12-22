/**
 * Spec 15.1 content check: how many valid L1, L2 and L3 questions the facts
 * give, per template, track and level, which products are left out and why,
 * and samples. A question counts once per source food, so synonyms that share
 * a FoodKeeper or FDC id (courgette, zucchini) are one question, not two.
 */
import {
  groupFacts,
  l1,
  l2,
  l3Pair,
  l3Product,
  L3_NUTRIENTS,
  type FactRow,
  type L3Product,
  type Level,
  type Nutrient,
} from './rules.js';

export const MINIMUM = { L1: 60, L2: 60, L3: 80 } as const;
export type Template = keyof typeof MINIMUM;
export const LEVELS: readonly Level[] = ['easy', 'medium', 'hard', 'pro'];

export interface PathNode {
  id: string;
  track: string;
  level: Level;
  templates?: string[];
  questions?: number;
  products?: 'own';
}

export interface Sample {
  products: string[];
  answer: string;
  detail?: string;
  source_ref: string;
}

export interface ContentReport {
  /** Valid questions per template and level (the pool a node of that level draws from). */
  pool: Record<Template, Record<Level, number>>;
  /** Same, counted per product key instead of per source food. */
  poolByProductKey: Record<Template, Record<Level, number>>;
  l1WithNote: number;
  l3ByNutrient: Record<Nutrient, number>;
  /** One line per path node that uses a generated template. */
  nodes: { id: string; template: Template; track: string; level: Level; asks?: number; products: 'own' | 'all'; pool: number }[];
  /** reason -> product keys (L3 pairs: reason -> count). */
  excluded: { L1: Record<string, string[]>; L2: Record<string, string[]>; L3: Record<string, string[]>; L3pairs: Record<string, number> };
  samples: Record<Template, Sample[]>;
  belowMinimum: string[];
}

const push = (m: Record<string, string[]>, k: string, v: string) => (m[k] ??= []).push(v);
const levelMap = (): Record<Level, number> => ({ easy: 0, medium: 0, hard: 0, pro: 0 });

/** Deterministic spread of samples, so reruns print the same lines. */
function pick<T>(items: readonly T[], n: number): T[] {
  if (items.length <= n) return [...items];
  const step = items.length / n;
  return Array.from({ length: n }, (_, i) => items[Math.floor(i * step)]);
}

/** `common`: see l3Product. */
export function contentCheck(rows: readonly FactRow[], nodes: readonly PathNode[], common: ReadonlySet<string>, samplesPer = 5): ContentReport {
  const facts = [...groupFacts(rows)].sort(([a], [b]) => a.localeCompare(b));
  const pool = { L1: levelMap(), L2: levelMap(), L3: levelMap() };
  const poolByProductKey = { L1: levelMap(), L2: levelMap(), L3: levelMap() };
  const excluded: ContentReport['excluded'] = { L1: {}, L2: {}, L3: {}, L3pairs: {} };
  const samples: Record<Template, Sample[]> = { L1: [], L2: [], L3: [] };

  // L1, per level: Freezer joins from Medium.
  let l1WithNote = 0;
  for (const level of LEVELS) {
    const foods = new Map<string, Sample>();
    let keys = 0;
    for (const [key, f] of facts) {
      const r = l1(f, level);
      if (!r.ok) {
        if (level === 'easy') push(excluded.L1, r.reason, key);
        continue;
      }
      keys += 1;
      if (!foods.has(r.source_ref)) foods.set(r.source_ref, { products: [key], answer: r.answer, source_ref: r.source_ref });
      else foods.get(r.source_ref)!.products.push(key);
      if (level === 'easy' && r.hasNote) l1WithNote += 1;
    }
    pool.L1[level] = foods.size;
    poolByProductKey.L1[level] = keys;
    if (level === 'medium') samples.L1 = pick([...foods.values()], samplesPer);
  }

  // L2 does not change by level.
  const l2Foods = new Map<string, Sample>();
  let l2Keys = 0;
  for (const [key, f] of facts) {
    const r = l2(f);
    if (!r.ok) {
      push(excluded.L2, r.reason, key);
      continue;
    }
    l2Keys += 1;
    if (!l2Foods.has(r.source_ref)) {
      l2Foods.set(r.source_ref, { products: [key], answer: r.bucket, detail: `distractors ${r.distractors.join(', ')}`, source_ref: r.source_ref });
    } else l2Foods.get(r.source_ref)!.products.push(key);
  }
  for (const level of LEVELS) {
    pool.L2[level] = l2Foods.size;
    poolByProductKey.L2[level] = l2Keys;
  }
  samples.L2 = pick([...l2Foods.values()], samplesPer);

  // L3: products first, then every pair inside a compare group, per nutrient.
  const byGroup = new Map<string, L3Product[]>();
  for (const [key, f] of facts) {
    const r = l3Product(key, f, common);
    if (!r.ok) {
      if (f.fdc_ref || f.compare_group) push(excluded.L3, r.reason, key);
      continue;
    }
    const list = byGroup.get(r.product.group) ?? [];
    list.push(r.product);
    byGroup.set(r.product.group, list);
  }
  const l3ByNutrient = Object.fromEntries(L3_NUTRIENTS.map((n) => [n, 0])) as Record<Nutrient, number>;
  const l3Foods = new Map<string, Sample>();
  let l3Keys = 0;
  for (const [group, list] of [...byGroup].sort(([a], [b]) => a.localeCompare(b))) {
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        for (const nutrient of L3_NUTRIENTS) {
          const r = l3Pair(list[i], list[j], nutrient);
          if (!r.ok) {
            excluded.L3pairs[r.reason] = (excluded.L3pairs[r.reason] ?? 0) + 1;
            continue;
          }
          l3Keys += 1;
          const ids = [list[i].fdc_id, list[j].fdc_id].sort((a, b) => a - b);
          const id = `${ids.join('/')}:${nutrient}`;
          if (l3Foods.has(id)) continue;
          l3ByNutrient[nutrient] += 1;
          l3Foods.set(id, {
            products: [list[i].product_key, list[j].product_key],
            answer: r.more,
            detail: `${nutrient} ×${r.ratio.toFixed(2)} → ${r.wording.key} n=${r.wording.n} · ${group}`,
            source_ref: `fdc:${ids.join('/')}`,
          });
        }
      }
    }
  }
  for (const level of LEVELS) {
    pool.L3[level] = l3Foods.size;
    poolByProductKey.L3[level] = l3Keys;
  }
  samples.L3 = pick([...l3Foods.values()], samplesPer);

  const generated = new Set<string>(Object.keys(MINIMUM));
  const nodeLines: ContentReport['nodes'] = [];
  for (const n of nodes) {
    for (const t of n.templates ?? []) {
      if (!generated.has(t)) continue;
      const template = t as Template;
      nodeLines.push({ id: n.id, template, track: n.track, level: n.level, asks: n.questions, products: n.products ?? 'all', pool: pool[template][n.level] });
    }
  }

  const belowMinimum = (Object.keys(MINIMUM) as Template[])
    .filter((t) => pool[t].easy < MINIMUM[t])
    .map((t) => `${t}: ${pool[t].easy} valid, needs ${MINIMUM[t]}`);

  return { pool, poolByProductKey, l1WithNote, l3ByNutrient, nodes: nodeLines, excluded, samples, belowMinimum };
}
