/**
 * Envato Elements Image Provider Adapter
 * 
 * Fetches images from Envato Elements API.
 * License: Envato Elements License (requires subscription, commercial use allowed)
 * 
 * Note: Envato Elements requires a subscription and has different licensing terms.
 * This adapter is optional and will only work if ENVATO_API_KEY is configured.
 */

import { ImageProviderAdapter, ImageCandidate, LicenseInfo } from '../types.js';

interface EnvatoItem {
  id: string;
  name: string;
  description: string;
  preview_url: string;
  thumbnail_url: string;
  author_username: string;
  author_url: string;
  url: string;
  tags: string[];
  attributes?: {
    resolution?: string;
    orientation?: string;
  };
}

interface EnvatoSearchResponse {
  matches: EnvatoItem[];
  total_hits: number;
}

export class EnvatoAdapter implements ImageProviderAdapter {
  name = 'envato';
  private apiKey: string | null;
  private baseUrl = 'https://api.elements.envato.com/v1';
  
  constructor() {
    this.apiKey = process.env.ENVATO_API_KEY || null;
  }
  
  isConfigured(): boolean {
    return !!this.apiKey;
  }
  
  getLicenseInfo(): LicenseInfo {
    return {
      type: 'Envato Elements License',
      url: 'https://elements.envato.com/license-terms',
      attributionRequired: false, // Not required with Elements subscription
      commercialUse: true,
    };
  }
  
  async search(query: string, limit: number = 20): Promise<ImageCandidate[]> {
    if (!this.apiKey) {
      // Envato is optional, don't warn
      return [];
    }
    
    try {
      // Envato Elements API endpoint for photos
      const params = new URLSearchParams({
        term: query,
        page_size: String(Math.min(limit, 50)),
        item_type: 'photos',
        sort_by: 'relevance',
      });
      
      const response = await fetch(
        `${this.baseUrl}/search/photos?${params}`,
        {
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            Accept: 'application/json',
          },
        }
      );
      
      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[ENVATO] API error: ${response.status} ${errorText}`);
        return [];
      }
      
      const data = await response.json() as EnvatoSearchResponse;
      
      return data.matches.map(item => this.mapToCandidate(item));
    } catch (error) {
      console.error('[ENVATO] Search error:', error);
      return [];
    }
  }
  
  private mapToCandidate(item: EnvatoItem): ImageCandidate {
    // Parse resolution if available
    let width = 1920;
    let height = 1080;
    if (item.attributes?.resolution) {
      const match = item.attributes.resolution.match(/(\d+)\s*x\s*(\d+)/i);
      if (match) {
        width = parseInt(match[1], 10);
        height = parseInt(match[2], 10);
      }
    }
    
    return {
      providerId: this.name,
      providerAssetId: item.id,
      urlFull: item.preview_url,
      urlThumb: item.thumbnail_url,
      width,
      height,
      tags: item.tags.map(t => t.toLowerCase()),
      altText: item.name,
      description: item.description || item.name,
      authorName: item.author_username,
      sourceUrl: item.url,
      licenseType: 'Envato Elements License',
      licenseUrl: 'https://elements.envato.com/license-terms',
      attributionRequired: false,
      rawMetadata: {
        authorUrl: item.author_url,
        attributes: item.attributes,
      },
    };
  }
}
