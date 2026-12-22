import { Dimensions, PixelRatio } from 'react-native';

// Full-screen hero image width in device pixels, so the recipe photo is rendered
// at native resolution (crisp, not upscaled) while staying reasonably sized for
// fast loading. Capped to avoid oversized downloads on very high-DPI devices.
// Shared with the Recipes prefetch, which must ask for the same URL to warm it.
export const HERO_IMAGE_WIDTH = Math.min(
  Math.round(Dimensions.get('window').width * PixelRatio.get()),
  1600,
);
