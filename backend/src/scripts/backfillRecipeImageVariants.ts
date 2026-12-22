/**
 * Backfills pre-generated variants for every recipe photo already in storage.
 *
 * New photos get their variants from the generation pipeline, but the existing
 * catalogue predates it. Until every original has all ten variants the client
 * cannot be switched over: it derives variant URLs by string manipulation and
 * has no way to probe for a missing object, so one gap is one broken image.
 *
 * Dry run by default. Nothing is written without `--apply`.
 *
 *   npx tsx src/scripts/backfillRecipeImageVariants.ts                  # plan only
 *   npx tsx src/scripts/backfillRecipeImageVariants.ts --limit 1 --apply # canary
 *   npx tsx src/scripts/backfillRecipeImageVariants.ts --apply          # full run
 */

import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';
import {
  RECIPE_IMAGE_BUCKETS,
  RECIPE_VARIANT_PREFIX,
  RECIPE_VARIANT_QUALITIES,
  RECIPE_VARIANT_WIDTHS,
  allRecipeVariantKeys,
  ensureRecipeImageVariants,
} from '../services/recipeImageVariants.js';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

/** Supabase caps a single list page at 1000 entries. */
const PAGE_SIZE = 1000;

const SOURCE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

interface Args {
  apply: boolean;
  limit: number | null;
  bucket: string | null;
  /** Named originals to process instead of the whole bucket. Repeatable. */
  keys: string[];
}

function parseArgs(argv: string[]): Args {
  const valueOf = (flag: string): string | null => {
    const i = argv.indexOf(flag);
    return i !== -1 && argv[i + 1] ? argv[i + 1] : null;
  };
  const keys: string[] = [];
  argv.forEach((arg, i) => {
    if (arg === '--key' && argv[i + 1]) keys.push(argv[i + 1]);
  });
  const limitRaw = valueOf('--limit');
  return {
    apply: argv.includes('--apply'),
    limit: limitRaw ? Number(limitRaw) : null,
    bucket: valueOf('--bucket'),
    keys,
  };
}

function isSourceImage(name: string): boolean {
  const lower = name.toLowerCase();
  return SOURCE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Every object under `prefix`, descending into folders.
 *
 * A folder is reported by the storage API as an entry with a null `id`, which
 * is the only thing separating it from a file.
 */
async function listObjects(bucket: string, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let offset = 0;

  for (;;) {
    const { data, error } = await supabase.storage
      .from(bucket)
      .list(prefix, { limit: PAGE_SIZE, offset, sortBy: { column: 'name', order: 'asc' } });

    if (error) throw new Error(`list ${bucket}/${prefix}: ${error.message}`);
    if (!data || data.length === 0) break;

    for (const entry of data) {
      const key = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) {
        // The variant tree is itself made of objects; walking it would treat
        // already-generated WebP files as new originals to re-encode.
        if (key === RECIPE_VARIANT_PREFIX) continue;
        keys.push(...(await listObjects(bucket, key)));
      } else {
        keys.push(key);
      }
    }

    if (data.length < PAGE_SIZE) break;
    offset += data.length;
  }

  return keys;
}

/**
 * Which variants already exist, as one set of keys.
 *
 * Listing the ten variant directories once costs ten requests; asking storage
 * about each of ~49,000 individual objects would cost ~49,000.
 */
async function loadExistingVariantKeys(bucket: string): Promise<Set<string>> {
  const existing = new Set<string>();
  for (const quality of RECIPE_VARIANT_QUALITIES) {
    for (const width of RECIPE_VARIANT_WIDTHS) {
      const dir = `${RECIPE_VARIANT_PREFIX}/q${quality}/w${width}`;
      for (const key of await listObjects(bucket, dir)) existing.add(key);
    }
  }
  return existing;
}

async function download(bucket: string, key: string): Promise<Buffer> {
  const { data, error } = await supabase.storage.from(bucket).download(key);
  if (error || !data) throw new Error(error?.message || 'empty download');
  return Buffer.from(await data.arrayBuffer());
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  // Named keys exist in one bucket, and the same name can exist in both, so
  // there is no safe default to guess at here.
  if (args.keys.length > 0 && !args.bucket) {
    console.error('[variants] --key requires --bucket');
    process.exit(1);
  }
  const buckets = args.bucket ? [args.bucket] : [...RECIPE_IMAGE_BUCKETS];

  console.log(
    `[variants] mode=${args.apply ? 'APPLY' : 'DRY RUN'} buckets=${buckets.join(', ')}` +
      `${args.limit ? ` limit=${args.limit}` : ''}`,
  );

  let totalOriginals = 0;
  let totalComplete = 0;
  let totalWritten = 0;
  let totalSkipped = 0;
  const failures: Array<{ key: string; error: string }> = [];

  for (const bucket of buckets) {
    // Named originals skip discovery entirely: listing the variant tree is the
    // expensive half, and with a handful of keys the per-object `upsert: false`
    // rejection is a cheaper existence check than enumerating ten directories.
    const named = args.keys.length > 0;
    let originals: string[];
    let existingKeys: Set<string> | undefined;

    if (named) {
      originals = args.keys.filter(isSourceImage);
      console.log(`\n[variants] ${bucket}: ${originals.length} named original(s)`);
    } else {
      console.log(`\n[variants] ${bucket}: listing originals…`);
      const all = await listObjects(bucket, '');
      originals = all.filter(isSourceImage);
      console.log(`[variants] ${bucket}: ${originals.length} original(s) of ${all.length} object(s)`);

      console.log(`[variants] ${bucket}: listing existing variants…`);
      existingKeys = await loadExistingVariantKeys(bucket);
      console.log(`[variants] ${bucket}: ${existingKeys.size} variant(s) already present`);
    }

    const pending = existingKeys
      ? originals.filter((key) =>
          allRecipeVariantKeys(key).some((variantKey) => !existingKeys!.has(variantKey)),
        )
      : originals;
    totalOriginals += originals.length;
    totalComplete += originals.length - pending.length;
    console.log(
      `[variants] ${bucket}: ${pending.length} need work, ` +
        `${originals.length - pending.length} already complete`,
    );

    const queue = args.limit == null ? pending : pending.slice(0, args.limit);
    if (!args.apply) {
      for (const key of queue.slice(0, 5)) {
        const missing = allRecipeVariantKeys(key).filter((k) => !existingKeys?.has(k));
        console.log(`[variants]   would write ${missing.length} for ${key}`);
        for (const m of missing.slice(0, 2)) console.log(`[variants]     e.g. ${m}`);
      }
      if (queue.length > 5) console.log(`[variants]   … and ${queue.length - 5} more`);
      continue;
    }

    let index = 0;
    for (const key of queue) {
      index++;
      try {
        const original = await download(bucket, key);
        const result = await ensureRecipeImageVariants(supabase, bucket, key, original, {
          existingKeys,
        });
        totalWritten += result.written;
        totalSkipped += result.skipped;
        failures.push(...result.failed);
        // Keep the in-memory set current so a re-listed key is not re-encoded.
        for (const variantKey of allRecipeVariantKeys(key)) existingKeys?.add(variantKey);
        console.log(
          `[variants] ${bucket} ${index}/${queue.length} ${key}: ` +
            `+${result.written} skipped ${result.skipped}` +
            `${result.failed.length ? ` FAILED ${result.failed.length}` : ''}`,
        );
      } catch (error: any) {
        failures.push({ key, error: error?.message || String(error) });
        console.error(`[variants] ${bucket} ${index}/${queue.length} ${key}: ERROR ${error?.message}`);
      }
    }
  }

  console.log(
    `\n[variants] done. originals=${totalOriginals} alreadyComplete=${totalComplete} ` +
      `written=${totalWritten} skipped=${totalSkipped} failed=${failures.length}`,
  );
  if (failures.length > 0) {
    console.log('[variants] failures:');
    for (const f of failures.slice(0, 50)) console.log(`  ${f.key}: ${f.error}`);
    if (failures.length > 50) console.log(`  … and ${failures.length - 50} more`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error('[variants] fatal', error);
  process.exit(1);
});
