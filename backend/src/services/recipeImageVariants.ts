/**
 * Pre-generated recipe image variants.
 *
 * Recipe photos used to be resized on demand by Supabase's `/render/image`
 * endpoint. That endpoint bills per *distinct origin file* transformed per
 * billing cycle, and the library holds ~4,900 of them, so the catalogue alone
 * exhausted the quota every cycle regardless of traffic. Rendering every size
 * once, up front, and serving the results as ordinary public objects removes
 * that cost entirely and lets the CDN cache them for a year instead of an hour.
 *
 * The variants are byte-for-byte equivalents of what the render endpoint
 * returned, not a re-encode at new settings: same ladder widths, same quality
 * per tier, same codec as the negotiated response (see FORMAT below).
 */

import sharp from 'sharp';

/**
 * Widths a variant is generated at. Must stay identical to the ladder the
 * client snaps to (`RENDER_WIDTH_LADDER` in `frontend/src/services/api.ts`);
 * a rung present in one and missing from the other is a 404.
 */
export const RECIPE_VARIANT_WIDTHS = [320, 480, 720, 1080, 1440] as const;

/**
 * Quality tiers, named after the `quality=` the render endpoint was asked for.
 * 70 backs the thumbnail helper, 90 the hero helper. Both tiers carry the full
 * ladder because either helper can be called at any width — the recipe detail
 * screen asks the hero helper for 200px, which snaps to the 320 rung.
 */
export const RECIPE_VARIANT_QUALITIES = [70, 90] as const;

export type RecipeVariantQuality = (typeof RECIPE_VARIANT_QUALITIES)[number];

/**
 * Namespace for a generation of variants. Objects are served with a one-year
 * cache lifetime, so re-encoding at different settings can never be done in
 * place — it is done by writing a `v2` tree and switching the clients over.
 */
export const RECIPE_VARIANT_PREFIX = 'v1';

/**
 * WebP, because the render endpoint already content-negotiated to it: a 720px
 * render came back as 17KB of WebP to a client sending `Accept: image/webp`
 * and 29KB of JPEG to one sending a wildcard Accept. A static object can only
 * be one of the two, and picking the smaller branch means no client ever
 * receives more bytes than it does today.
 */
export const RECIPE_VARIANT_FORMAT = 'webp';
export const RECIPE_VARIANT_CONTENT_TYPE = 'image/webp';

/** One year. These objects are immutable — a new encode gets a new prefix. */
export const RECIPE_VARIANT_CACHE_CONTROL = '31536000';

/**
 * Buckets holding recipe photography. `Recipes Photos` is the live catalogue;
 * `recipe-images` is where the generation queue writes new photos. Deliberately
 * excludes `avatars` and every other bucket: user uploads are out of scope.
 */
export const RECIPE_IMAGE_BUCKETS = ['Recipes Photos', 'recipe-images'] as const;

/**
 * Rewrites the extension to the variant codec.
 *
 * Kept as its own step because catalogue filenames are recipe titles and carry
 * things that look like structure but are not: `Salmon + Broccoli.jpeg`,
 * `Protein Cups (No Sugar) .jpeg` — note the space *before* the dot, which 2,673
 * of the 4,897 files have. Anchoring to the final dot leaves all of that intact.
 */
export function toVariantExtension(objectKey: string): string {
  return objectKey.replace(/\.[A-Za-z0-9]+$/, `.${RECIPE_VARIANT_FORMAT}`);
}

/**
 * Storage key for one variant of one original.
 *
 * The original's key is preserved verbatim under a width/quality prefix rather
 * than being replaced by a recipe id: the client derives this path from an
 * image URL and never has the recipe id to hand, and 5,023 recipes share only
 * 4,896 photos, so an id-keyed layout would duplicate the shared ones.
 */
export function recipeVariantObjectKey(
  originalKey: string,
  quality: RecipeVariantQuality,
  width: number,
): string {
  return `${RECIPE_VARIANT_PREFIX}/q${quality}/w${width}/${toVariantExtension(originalKey)}`;
}

/** Every variant key for one original, in generation order. */
export function allRecipeVariantKeys(originalKey: string): string[] {
  const keys: string[] = [];
  for (const quality of RECIPE_VARIANT_QUALITIES) {
    for (const width of RECIPE_VARIANT_WIDTHS) {
      keys.push(recipeVariantObjectKey(originalKey, quality, width));
    }
  }
  return keys;
}

export interface BuiltRecipeVariant {
  quality: RecipeVariantQuality;
  /** Ladder rung this satisfies — always the requested width, not the encoded one. */
  rung: number;
  /** Width actually encoded, capped at the original so nothing is upscaled. */
  encodedWidth: number;
  body: Buffer;
}

/**
 * Encodes every ladder rung of one photo.
 *
 * A rung wider than the source is encoded at the source's width instead of
 * being skipped. Skipping would leave a hole the client cannot detect — it
 * derives URLs by string manipulation and has no way to probe for a missing
 * object — and every catalogue photo is 1408px wide, so the 1440 rung would be
 * missing for the entire library. Capping keeps all ten keys addressable while
 * still never upscaling, and preserves today's hero exactly, since the render
 * endpoint was likewise capped at the source width.
 */
export async function buildRecipeImageVariants(original: Buffer): Promise<BuiltRecipeVariant[]> {
  const metadata = await sharp(original).metadata();
  const sourceWidth = metadata.width;
  if (!sourceWidth) {
    throw new Error('Could not read source image width');
  }

  const variants: BuiltRecipeVariant[] = [];
  for (const quality of RECIPE_VARIANT_QUALITIES) {
    for (const rung of RECIPE_VARIANT_WIDTHS) {
      const body = await sharp(original)
        .resize(rung, null, { withoutEnlargement: true })
        .webp({ quality })
        .toBuffer();
      variants.push({
        quality,
        rung,
        encodedWidth: Math.min(rung, sourceWidth),
        body,
      });
    }
  }
  return variants;
}

export interface EnsureVariantsResult {
  written: number;
  skipped: number;
  failed: Array<{ key: string; error: string }>;
}

/**
 * Writes any variants of `originalKey` that are not already present.
 *
 * `existingKeys`, when supplied, is consulted instead of asking storage
 * per object — the backfill lists each variant directory once up front, which
 * turns ~49,000 existence checks into ~50 list calls.
 */
export async function ensureRecipeImageVariants(
  supabase: any,
  bucket: string,
  originalKey: string,
  original: Buffer,
  options: { existingKeys?: Set<string>; force?: boolean } = {},
): Promise<EnsureVariantsResult> {
  const { existingKeys, force = false } = options;
  const result: EnsureVariantsResult = { written: 0, skipped: 0, failed: [] };

  const missing = allRecipeVariantKeys(originalKey).filter(
    (key) => force || !existingKeys?.has(key),
  );
  result.skipped = allRecipeVariantKeys(originalKey).length - missing.length;
  if (missing.length === 0) return result;

  const built = await buildRecipeImageVariants(original);
  const byKey = new Map(
    built.map((v) => [recipeVariantObjectKey(originalKey, v.quality, v.rung), v]),
  );

  for (const key of missing) {
    const variant = byKey.get(key);
    if (!variant) continue;
    const { error } = await supabase.storage.from(bucket).upload(key, variant.body, {
      contentType: RECIPE_VARIANT_CONTENT_TYPE,
      cacheControl: RECIPE_VARIANT_CACHE_CONTROL,
      upsert: force,
    });
    if (error) {
      // A concurrent writer winning the race is success, not failure.
      if (!force && /exists/i.test(error.message)) {
        result.skipped++;
        continue;
      }
      result.failed.push({ key, error: error.message });
      continue;
    }
    result.written++;
  }

  return result;
}
