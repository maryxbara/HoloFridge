/**
 * Holo Chef Images utility
 * Provides deterministic Holo chef images for recipes based on recipe ID
 */

const HOLO_CHEF_IMAGES = [
  require('@/assets/holo-chef/Holo_with_gruzine_cuisine_accents_202605081857.jpeg'),
  require('@/assets/holo-chef/Holo_with_indian_cuisine_accents_202605081901.jpeg'),
  require('@/assets/holo-chef/Holo_with_indian_cuisine_accents_202605081902-2.jpeg'),
  require('@/assets/holo-chef/Holo_with_indian_cuisine_accents_202605081902.jpeg'),
  require('@/assets/holo-chef/Holo_with_thai__indonesian_cuisine_202605081901-2.jpeg'),
  require('@/assets/holo-chef/Holo_with_thai__indonesian_cuisine_202605081901-3.jpeg'),
  require('@/assets/holo-chef/Holo_with_thai__indonesian_cuisine_202605081901.jpeg'),
  require('@/assets/holo-chef/better_background_lux_turquoise_for_202605081843-3.jpeg'),
  require('@/assets/holo-chef/better_background_lux_turquoise_for_202605081843.jpeg'),
  require('@/assets/holo-chef/holo_should_be_with_some_202605081852.jpeg'),
  require('@/assets/holo-chef/make_Holo_with_some_asian_202605081853.jpeg'),
  require('@/assets/holo-chef/more_similar_to_these_4K_202605081848-2.jpeg'),
  require('@/assets/holo-chef/more_similar_to_these_4K_202605081848.jpeg'),
  require('@/assets/holo-chef/remove_flags_4K_202605081859.jpeg'),
  require('@/assets/holo-chef/remove_text_4K_202605081856.jpeg'),
];

// Where Holo himself stands in each artwork above, as a fraction of the image
// width (same order as HOLO_CHEF_IMAGES). He is rarely at 0.5, so a plain
// centre crop pushes him against the edge of a narrow thumbnail.
const HOLO_CHEF_FOCUS_X = [
  0.71, 0.7, 0.69, 0.71, 0.69, 0.69, 0.7, 0.55, 0.69, 0.69, 0.55, 0.48, 0.48, 0.69, 0.7,
];

// Every artwork is 1200 × 669.
const HOLO_CHEF_ASPECT = 1200 / 669;

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash);
}

/**
 * Returns a deterministic Holo chef image based on recipe ID.
 * Same recipe ID always returns the same image.
 */
export function getHoloChefImage(recipeId: string): number {
  const index = hashString(recipeId) % HOLO_CHEF_IMAGES.length;
  return HOLO_CHEF_IMAGES[index];
}

/**
 * `contentPosition` for a `contentFit="cover"` box of the given aspect ratio
 * (width / height) that keeps Holo in the middle of the visible crop.
 */
export function getHoloChefContentPosition(
  recipeId: string,
  boxAspect: number
): { top: string; left: string } {
  const focus = HOLO_CHEF_FOCUS_X[hashString(recipeId) % HOLO_CHEF_IMAGES.length];
  // Fraction of the artwork's width that survives the cover crop. Wider boxes
  // than the artwork crop vertically instead, so the position is irrelevant.
  const visible = boxAspect / HOLO_CHEF_ASPECT;
  if (visible >= 1) return { top: '50%', left: '50%' };
  // object-position aligns the same percentage point of image and box, so the
  // crop window's centre lands on `focus` when left = (focus - visible/2) / (1 - visible).
  const left = (focus - visible / 2) / (1 - visible);
  const clamped = Math.max(0, Math.min(1, left));
  return { top: '50%', left: `${Math.round(clamped * 100)}%` };
}

/**
 * Returns a random Holo chef image (for cases without a recipe ID).
 */
export function getRandomHoloChefImage(): number {
  const index = Math.floor(Math.random() * HOLO_CHEF_IMAGES.length);
  return HOLO_CHEF_IMAGES[index];
}
