/**
 * Image Provider Registry
 * 
 * Manages and provides access to all configured image providers.
 */

import { ImageProviderAdapter } from '../types.js';
import { PexelsAdapter } from './pexelsAdapter.js';
import { EnvatoAdapter } from './envatoAdapter.js';

// Singleton instances
let pexelsAdapter: PexelsAdapter | null = null;
let envatoAdapter: EnvatoAdapter | null = null;

/**
 * Get all available (configured) providers
 */
export function getAvailableProviders(): ImageProviderAdapter[] {
  const providers: ImageProviderAdapter[] = [];
  
  // Initialize adapters lazily
  if (!pexelsAdapter) pexelsAdapter = new PexelsAdapter();
  if (!envatoAdapter) envatoAdapter = new EnvatoAdapter();
  
  // Add configured providers
  if (pexelsAdapter.isConfigured()) providers.push(pexelsAdapter);
  if (envatoAdapter.isConfigured()) providers.push(envatoAdapter);
  
  return providers;
}

/**
 * Get a specific provider by name
 */
export function getProvider(name: string): ImageProviderAdapter | null {
  const providers = getAvailableProviders();
  return providers.find(p => p.name.toLowerCase() === name.toLowerCase()) || null;
}

/**
 * Get provider names that are configured
 */
export function getConfiguredProviderNames(): string[] {
  return getAvailableProviders().map(p => p.name);
}

/**
 * Check if any providers are configured
 */
export function hasConfiguredProviders(): boolean {
  return getAvailableProviders().length > 0;
}

// Re-export adapters for direct use
export { PexelsAdapter } from './pexelsAdapter.js';
export { EnvatoAdapter } from './envatoAdapter.js';
