/**
 * Recipe image cache busting for CDN / expo-image disk cache.
 * When the DB picks a new matched image or updates metadata, the URL path may stay
 * similar; appending a stable revision query param forces clients to refetch bytes.
 */

export function getRecipeImageCacheRev(recipe: {
  matched_image_id?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
}): string | null {
  const v = recipe.matched_image_id || recipe.updated_at || recipe.created_at;
  if (v == null || v === '') return null;
  return String(v);
}

/**
 * Appends a non-enumerating cache key to image URLs. Skips if already present.
 */
export function appendRecipeImageCacheBuster(
  url: string,
  recipe: {
    matched_image_id?: string | null;
    updated_at?: string | null;
    created_at?: string | null;
  },
): string {
  if (!url) return url;
  const rev = getRecipeImageCacheRev(recipe);
  if (!rev) return url;
  if (/[?&]ic=/.test(url)) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}ic=${encodeURIComponent(rev)}`;
}
