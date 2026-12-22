/**
 * Thumbnails asked for by layout box must come back at least as big as the box
 * renders in device pixels — including its height, which is what a `cover` fit
 * binds on for the square/portrait boxes across the app. Getting this wrong is
 * invisible in code review and shows up as a blurry card on device.
 *
 * The fixtures use a real recipe bucket segment. A made-up bucket name looks
 * harmless but takes every assertion down the "host without a resize API"
 * branch, so the suite would pass no matter what the recipe path did.
 */

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { hostUri: 'localhost:8081' } },
}));

jest.mock('@/utils/requestDeduplication', () => ({
  dedupeRequest: (_key: string, run: () => Promise<any>) => run(),
  getDedupeKey: (endpoint: string) => endpoint,
}));

import { PixelRatio } from 'react-native';
import { getCoverThumbnailImageUrl, RECIPE_VARIANTS_READY } from '../api';

const BUCKET_SEGMENT = '/storage/v1/object/public/Recipes%20Photos/';
const SUPABASE_PHOTO = `https://xyz.supabase.co${BUCKET_SEGMENT}sardines.jpg`;

/**
 * The width the URL asks for, whichever way it asks. Pre-generated variants
 * carry it in the path (`/w720/`); the transformation endpoint carries it in
 * the query (`?width=720`). Reading both keeps every size assertion below
 * meaningful across the switch instead of silently matching nothing.
 */
const requestedWidth = (url: string): number =>
  Number(/[?&]width=(\d+)/.exec(url)?.[1] ?? /\/w(\d+)\//.exec(url)?.[1]);

// The photo library is landscape, so a width-bound render is only width/aspect
// tall. 16:9 is the flattest source we expect to be handed.
const requestedHeight = (url: string): number => requestedWidth(url) / (16 / 9);

/** Every box a Bundle 7 call site renders a recipe photo into, in points. */
const BOXES: Array<[label: string, widthPt: number, heightPt: number]> = [
  ['CookingPlanView plan card', 110, 176],
  ['HoloScreen week-plan row', 44, 44],
  ['AddToPlanModal preview', 48, 48],
  ['HoloPickModal candidate thumb', 62, 62],
  ['HoloPickModal winner', 132, 132],
  ['RecipeAttachmentCard thumb', 40, 40],
  ['RecipeAttachmentCard accent thumb', 60, 60],
];

it.each(BOXES)('%s asks for at least the pixels it renders', (_label, widthPt, heightPt) => {
  const url = getCoverThumbnailImageUrl(SUPABASE_PHOTO, widthPt, heightPt);

  expect(requestedWidth(url)).toBeGreaterThanOrEqual(
    PixelRatio.getPixelSizeForLayoutSize(widthPt),
  );
  expect(requestedHeight(url)).toBeGreaterThanOrEqual(
    PixelRatio.getPixelSizeForLayoutSize(heightPt),
  );
});

it('scales the request with the device pixel ratio', () => {
  const spy = jest.spyOn(PixelRatio, 'getPixelSizeForLayoutSize');

  spy.mockImplementation((size: number) => size * 2);
  const at2x = requestedWidth(getCoverThumbnailImageUrl(SUPABASE_PHOTO, 110, 176));

  spy.mockImplementation((size: number) => size * 3);
  const at3x = requestedWidth(getCoverThumbnailImageUrl(SUPABASE_PHOTO, 110, 176));

  expect(at3x).toBeGreaterThan(at2x);
  spy.mockRestore();
});

it('caps the request so an oversized box cannot ask for an unbounded render', () => {
  expect(requestedWidth(getCoverThumbnailImageUrl(SUPABASE_PHOTO, 4000, 4000))).toBe(1440);
});

it('addresses a recipe photo, not an unrecognised host', () => {
  // Guards the fixture itself: if the bucket segment stops being recognised,
  // the URL comes back untouched and every size assertion above goes vacuous.
  expect(getCoverThumbnailImageUrl(SUPABASE_PHOTO, 110, 176)).not.toBe(SUPABASE_PHOTO);
});

it('leaves hosts without a resize API untouched', () => {
  const url = 'https://example.com/photos/sardines.jpg';
  expect(getCoverThumbnailImageUrl(url, 110, 176)).toBe(url);
});

it('is safe to call with no image', () => {
  expect(getCoverThumbnailImageUrl(null, 110, 176)).toBe('');
  expect(getCoverThumbnailImageUrl(undefined, 44)).toBe('');
});

/**
 * Catalogue filenames are recipe titles, and over half the library has a space
 * before the extension (`… (No Sugar) .jpeg`). The client splices a prefix into
 * the already-encoded URL rather than decoding it, because a decode/re-encode
 * round trip can produce a key differing by a byte from the one the backfill
 * wrote — and a one-byte difference is a 404, not a fallback.
 */
describe('awkward catalogue filenames', () => {
  const AWKWARD = 'American%20Berry%20Vanilla%20Protein%20Cups%20(No%20Sugar)%20.jpeg';
  const photo = `https://xyz.supabase.co${BUCKET_SEGMENT}${AWKWARD}`;

  it('carries the encoded name through untouched', () => {
    const url = getCoverThumbnailImageUrl(photo, 110, 176);
    const stem = 'American%20Berry%20Vanilla%20Protein%20Cups%20(No%20Sugar)%20.';
    expect(url).toContain(stem);
  });

  if (RECIPE_VARIANTS_READY) {
    it('resolves to a pre-generated variant object, not a transformation', () => {
      const url = getCoverThumbnailImageUrl(photo, 44, 44);
      expect(url).toBe(
        `https://xyz.supabase.co${BUCKET_SEGMENT}v1/q70/w320/` +
          'American%20Berry%20Vanilla%20Protein%20Cups%20(No%20Sugar)%20.webp',
      );
      expect(url).not.toContain('/render/image/');
      expect(url).not.toContain('quality=');
    });
  } else {
    it('still renders on demand while the backfill is incomplete', () => {
      // A variant that has not been written yet is a broken image, so the
      // transformation endpoint stays in use until the whole library is covered.
      const url = getCoverThumbnailImageUrl(photo, 44, 44);
      expect(url).toContain('/storage/v1/render/image/public/');
      expect(url).toContain('resize=contain');
      expect(url).toContain('quality=70');
    });
  }
});
