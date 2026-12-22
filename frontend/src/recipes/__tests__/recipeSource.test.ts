import { recipeSourceOf, sourceCounts } from '../recipeSource';

describe('recipeSourceOf (26 Nov 2026)', () => {
  it('reads the link the recipe came from', () => {
    expect(recipeSourceOf({ source_url: 'https://www.instagram.com/reel/x' })).toBe('instagram');
    expect(recipeSourceOf({ original_recipe_snapshot: { url: 'https://vm.tiktok.com/x' } })).toBe('tiktok');
    expect(recipeSourceOf({ source_url: 'https://youtu.be/x' })).toBe('youtube');
    expect(recipeSourceOf({ source_url: 'https://www.bbcgoodfood.com/x' })).toBe('web');
    expect(recipeSourceOf({ tags: ['imported'] })).toBe('web');
    expect(recipeSourceOf({ tags: [] })).toBe('holo');
  });
  it('counts only the sources present, in order', () => {
    expect(sourceCounts([{ source_url: 'https://instagram.com/p' }, {}, { source_url: 'https://instagram.com/q' }])).toEqual([
      { key: 'instagram', count: 2 },
      { key: 'holo', count: 1 },
    ]);
  });
});
