/**
 * Asset Preloader
 * Preloads images and assets for instant display
 */

import { Image as RNImage } from 'react-native';
import { Image } from 'expo-image';
import * as Font from 'expo-font';

// Common images to preload
const commonImages = [
  // Add common image paths here
  require('@/assets/holo/holo.png'),
];

// Track preload status
let preloadComplete = false;
let preloadPromise: Promise<void> | null = null;

/**
 * Preload all common images in parallel
 */
async function preloadImages(): Promise<void> {
  try {
    // Resolve bundled asset → URI with RN, then warm expo-image's cache (the
    // cache actually read at render time) for instant display.
    const imagePromises = commonImages.map(image => {
      const uri = RNImage.resolveAssetSource(image).uri;
      return Image.prefetch(uri, { cachePolicy: 'memory-disk' });
    });
    
    await Promise.allSettled(imagePromises);
  } catch (error) {
    console.log('Image preload failed:', error);
    // Continue anyway - images will load on demand
  }
}

/**
 * Preload fonts if needed
 */
async function preloadFonts(): Promise<void> {
  try {
    // Only load if fonts directory has custom fonts
    // Font loading is handled by expo-font in the main app
    // This is a placeholder for any custom font preloading
    await Promise.resolve();
  } catch (error) {
    console.log('Font preload failed:', error);
  }
}

/**
 * Main preload function - call this on app start
 * Returns immediately if already preloaded
 */
export async function preloadAssets(): Promise<void> {
  // Return existing promise if preload is in progress
  if (preloadPromise) {
    return preloadPromise;
  }
  
  // Return immediately if already complete
  if (preloadComplete) {
    return Promise.resolve();
  }
  
  // Start preloading
  preloadPromise = (async () => {
    try {
      // Preload in parallel for maximum speed
      await Promise.allSettled([
        preloadImages(),
        preloadFonts(),
      ]);
      
      preloadComplete = true;
      console.log('✅ Assets preloaded successfully');
    } catch (error) {
      console.log('Asset preload error:', error);
      // Don't throw - app should work even if preload fails
    } finally {
      preloadPromise = null;
    }
  })();
  
  return preloadPromise;
}

/**
 * Preload a specific image on demand
 */
export async function preloadImage(uri: string): Promise<boolean> {
  try {
    await Image.prefetch(uri, { cachePolicy: 'memory-disk' });
    return true;
  } catch (error) {
    console.log('Failed to preload image:', uri, error);
    return false;
  }
}

/**
 * Preload multiple images on demand
 */
export async function preloadImageBatch(uris: string[]): Promise<void> {
  const promises = uris.map(uri => preloadImage(uri));
  await Promise.allSettled(promises);
}

/**
 * Check if assets are preloaded
 */
export function areAssetsPreloaded(): boolean {
  return preloadComplete;
}

/**
 * Reset preload status (useful for testing)
 */
export function resetPreloadStatus(): void {
  preloadComplete = false;
  preloadPromise = null;
}

