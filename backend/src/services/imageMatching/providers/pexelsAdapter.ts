/**
 * Pexels Image Provider Adapter
 * 
 * Fetches images from Pexels API with proper attribution handling.
 * License: Pexels License (free for commercial use, attribution not required but appreciated)
 */

import { ImageProviderAdapter, ImageCandidate, LicenseInfo } from '../types.js';
import { env } from '../../../config/env.js';
import { LUX_QUERY_SUFFIX } from '../../../config/recipeImageStyle.js';

interface PexelsPhoto {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  photographer_url: string;
  photographer_id: number;
  avg_color: string;
  src: {
    original: string;
    large2x: string;
    large: string;
    medium: string;
    small: string;
    portrait: string;
    landscape: string;
    tiny: string;
  };
  alt: string;
}

interface PexelsSearchResponse {
  total_results: number;
  page: number;
  per_page: number;
  photos: PexelsPhoto[];
  next_page?: string;
}

export class PexelsAdapter implements ImageProviderAdapter {
  name = 'pexels';
  private apiKey: string | null;
  private baseUrl = 'https://api.pexels.com/v1';
  
  constructor() {
    this.apiKey = env.PEXELS_API_KEY || process.env.PEXELS_API_KEY || null;
  }
  
  isConfigured(): boolean {
    return !!this.apiKey;
  }
  
  getLicenseInfo(): LicenseInfo {
    return {
      type: 'Pexels License',
      url: 'https://www.pexels.com/license/',
      attributionRequired: false, // Not required but appreciated
      commercialUse: true,
    };
  }
  
  async search(query: string, limit: number = 20): Promise<ImageCandidate[]> {
    if (!this.apiKey) {
      console.warn('[PEXELS] API key not configured');
      return [];
    }
    
    try {
      // Enhance query for food photography style
      const foodQuery = this.enhanceQueryForFoodPhotography(query);
      
      const params = new URLSearchParams({
        query: foodQuery,
        per_page: String(Math.min(limit, 80)), // Pexels max is 80
        orientation: 'landscape', // Prefer landscape for recipe images
      });
      
      const response = await fetch(
        `${this.baseUrl}/search?${params}`,
        {
          headers: {
            Authorization: this.apiKey,
          },
        }
      );
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[PEXELS] API error: ${response.status} ${errorText}`);
        return [];
      }
      
      const data = (await response.json()) as PexelsSearchResponse;
      
      // Filter for food photography style (plated dishes, close-up, appetizing)
      const foodPhotos = data.photos.filter(photo => this.isFoodPhotographyStyle(photo));
      
      return foodPhotos.map(photo => this.mapToCandidate(photo));
    } catch (error) {
      console.error('[PEXELS] Search error:', error);
      return [];
    }
  }
  
  /**
   * Enhance search query for lux food photography + Apple 2026 style (premium, soft lighting, editorial)
   */
  private enhanceQueryForFoodPhotography(query: string): string {
    const foodKeywords = ['food', 'dish', 'plate', 'meal', 'recipe'];
    const queryLower = query.toLowerCase();
    const hasFood = foodKeywords.some(kw => queryLower.includes(kw));
    const base = hasFood ? query : `${query} food dish`;
    return `${base} ${LUX_QUERY_SUFFIX}`.trim();
  }
  
  /**
   * Check if photo matches lux food photography style (clean, well-lit, appetizing; down-rank dark/stock)
   */
  private isFoodPhotographyStyle(photo: PexelsPhoto): boolean {
    const alt = (photo.alt || '').toLowerCase();
    
    const foodIndicators = [
      'food', 'dish', 'meal', 'plate', 'bowl', 'cuisine', 'recipe',
      'delicious', 'tasty', 'appetizing', 'homemade', 'fresh',
      'cooked', 'baked', 'grilled', 'fried', 'roasted',
      'breakfast', 'lunch', 'dinner', 'dessert', 'snack',
      'vegetable', 'fruit', 'meat', 'fish', 'chicken', 'beef',
      'pasta', 'rice', 'bread', 'soup', 'salad', 'cake', 'pie',
    ];
    const luxStyleIndicators = [
      'lux', 'luxury', 'premium', 'editorial', 'professional', 'styled',
      'soft light', 'natural light', 'clean', 'minimal', 'gourmet',
    ];
    const nonFoodIndicators = [
      'person eating', 'restaurant interior', 'kitchen equipment',
      'grocery store', 'supermarket', 'farm', 'garden', 'field',
      'raw ingredients only', 'packaging', 'label',
    ];
    const antiStyleIndicators = [
      'dark', 'moody', 'shadowy', 'cluttered', 'stock', 'generic', 'harsh',
    ];
    
    for (const neg of nonFoodIndicators) {
      if (alt.includes(neg)) return false;
    }
    for (const anti of antiStyleIndicators) {
      if (alt.includes(anti)) return false;
    }
    
    const hasFood = foodIndicators.some(pos => alt.includes(pos));
    const hasLux = luxStyleIndicators.some(pos => alt.includes(pos));
    if (hasLux && hasFood) return true;
    if (hasFood) return true;
    return true;
  }
  
  private mapToCandidate(photo: PexelsPhoto): ImageCandidate {
    // Pexels doesn't provide tags, so we extract from alt text
    const tags = this.extractTagsFromAlt(photo.alt);
    
    return {
      providerId: this.name,
      providerAssetId: String(photo.id),
      urlFull: photo.src.large2x || photo.src.large, // High quality
      urlThumb: photo.src.medium,
      width: photo.width,
      height: photo.height,
      tags,
      altText: photo.alt || '',
      description: photo.alt || '',
      authorName: photo.photographer,
      sourceUrl: photo.url,
      licenseType: 'Pexels License',
      licenseUrl: 'https://www.pexels.com/license/',
      attributionRequired: false,
      rawMetadata: {
        photographerId: photo.photographer_id,
        photographerUrl: photo.photographer_url,
        avgColor: photo.avg_color,
        originalUrl: photo.src.original,
        landscapeUrl: photo.src.landscape,
      },
    };
  }
  
  private extractTagsFromAlt(alt: string): string[] {
    if (!alt) return [];
    
    // Split by common separators and clean up
    const words = alt
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2);
    
    // Remove common stop words
    const stopWords = new Set([
      'the', 'and', 'for', 'with', 'from', 'this', 'that', 'are', 'was',
      'has', 'have', 'been', 'being', 'photo', 'image', 'picture',
    ]);
    
    return words.filter(w => !stopWords.has(w));
  }
}
