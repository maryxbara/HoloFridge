/**
 * Mirrors frontend recipe image cache-busting rules (kept in sync manually).
 */
function appendRecipeImageCacheBuster(
  url: string,
  recipe: { matched_image_id?: string | null; updated_at?: string | null; created_at?: string | null },
): string {
  if (!url) return url;
  const rev = recipe.matched_image_id || recipe.updated_at || recipe.created_at;
  if (rev == null || rev === '') return url;
  if (/[?&]ic=/.test(url)) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}ic=${encodeURIComponent(String(rev))}`;
}

describe('recipeImageCacheBuster', () => {
  it('appends ic from matched_image_id', () => {
    const u = appendRecipeImageCacheBuster('https://cdn.example.com/a.jpg', {
      matched_image_id: 'img-42',
    });
    expect(u).toContain('ic=');
    expect(decodeURIComponent(u.split('ic=')[1]?.split('&')[0] || '')).toBe('img-42');
  });

  it('does not double-append', () => {
    const once = appendRecipeImageCacheBuster('https://x.com/a.jpg?ic=1', { matched_image_id: 'b' });
    expect(once).toBe('https://x.com/a.jpg?ic=1');
  });
});
