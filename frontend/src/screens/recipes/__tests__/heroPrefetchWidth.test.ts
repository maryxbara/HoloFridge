/**
 * Opening a recipe warms its hero photo. The warm-up only helps if it asks for
 * the URL the recipe page then requests; a different width is a second download.
 */

import fs from 'fs';
import path from 'path';

const PHOTO = 'https://x.supabase.co/storage/v1/object/public/recipe-images/r-1.jpg';

/** The hero URL and the prefetch URL on a phone `widthPt` wide at `scale`. */
function urlsOn(widthPt: number, scale: number) {
  let out = { hero: '', prefetchBefore: '', prefetchAfter: '' };
  jest.isolateModules(() => {
    const { Dimensions, PixelRatio } = require('react-native');
    jest.spyOn(Dimensions, 'get').mockReturnValue({ width: widthPt, height: 800, scale, fontScale: 1 });
    jest.spyOn(PixelRatio, 'get').mockReturnValue(scale);
    const { getFullImageUrl } = require('@/services/api');
    const { HERO_IMAGE_WIDTH } = require('@/screens/recipes/heroImage');
    out = {
      hero: getFullImageUrl(PHOTO, HERO_IMAGE_WIDTH),
      prefetchBefore: getFullImageUrl(PHOTO),
      prefetchAfter: getFullImageUrl(PHOTO, HERO_IMAGE_WIDTH),
    };
  });
  jest.restoreAllMocks();
  return out;
}

const width = (url: string) => url.match(/\/w(\d+)\//)?.[1];

it.each([
  ['a 2x iPhone (375pt)', 375, 2, '1080'],
  ['a 2x iPhone (414pt)', 414, 2, '1080'],
  ['a 1080px Android (360dp @3x)', 360, 3, '1080'],
  ['a 3x iPhone (393pt)', 393, 3, '1440'],
])('on %s the warm-up asks for the hero URL', (_name, w, scale, heroWidth) => {
  const u = urlsOn(w, scale);
  expect(width(u.hero)).toBe(heroWidth);
  expect(u.prefetchAfter).toBe(u.hero);
});

it('before: on a 2x phone the warm-up fetched 1440 while the page asked for 1080', () => {
  const u = urlsOn(375, 2);
  expect(width(u.prefetchBefore)).toBe('1440');
  expect(width(u.hero)).toBe('1080');
});

it('the Recipes screen warms the hero at HERO_IMAGE_WIDTH', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'RecipesScreen.tsx'), 'utf8');
  expect(src).toContain('Image.prefetch(getFullImageUrl(recipe.image_url, HERO_IMAGE_WIDTH)');
  expect(src).not.toMatch(/Image\.prefetch\(getFullImageUrl\([^,)]*\)/);
});
