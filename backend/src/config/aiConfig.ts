/**
 * AI Service Configuration
 * Centralized configuration for all AI services with priority routing
 */

import { env } from './env.js';

export type AIProvider = 'openai' | 'gemini' | 'groq' | 'google-vision';
export type AITask = 'recipe' | 'chat' | 'image-analysis' | 'ocr' | 'barcode' | 'receipt' | 'translation';

export interface AIServiceConfig {
  provider: AIProvider;
  available: boolean;
  priority: number; // Lower = higher priority
  costTier: 'free' | 'low' | 'medium' | 'high';
  speedTier: 'ultra-fast' | 'fast' | 'medium' | 'slow';
  qualityTier: 'excellent' | 'good' | 'fair';
  capabilities: AITask[];
  rateLimit?: {
    requestsPerMinute: number;
    requestsPerDay: number;
  };
}

/**
 * Check if AI service is available based on API key.
 *
 * 'gemini' and 'groq' are never available since Holo upgrade S2: Gemini 2.5
 * Flash is retired and Groq was removed from every user path (A12). The
 * identifiers stay in the union so the `provider === 'gemini'` branches in the
 * older services type-check as dead code; `executeWithFallback` never hands
 * either of them to an executor.
 */
export function isServiceAvailable(provider: AIProvider): boolean {
  switch (provider) {
    case 'openai':
      return !!env.OPENAI_API_KEY;
    case 'gemini':
    case 'groq':
      return false;
    case 'google-vision':
      return !!(env.GOOGLE_CLOUD_PROJECT_ID && (env.GOOGLE_CLOUD_KEY_FILE || env.GOOGLE_CLOUD_API_KEY));
    default:
      return false;
  }
}

/**
 * AI Service Configurations
 */
export const AI_SERVICES: Record<AIProvider, AIServiceConfig> = {
  'gemini': {
    provider: 'gemini',
    available: isServiceAvailable('gemini'),
    priority: 3, // Not used for chat - GPT/GROQ only
    costTier: 'free',
    speedTier: 'fast',
    qualityTier: 'excellent',
    capabilities: ['recipe', 'image-analysis', 'ocr', 'translation'], // Removed 'chat' - GPT/GROQ only
    rateLimit: {
      requestsPerMinute: 15,
      requestsPerDay: 1500,
    },
  },
  'groq': {
    provider: 'groq',
    available: isServiceAvailable('groq'),
    priority: 2, // Fallback for chat after GPT
    costTier: 'free',
    speedTier: 'ultra-fast',
    qualityTier: 'good',
    capabilities: ['chat', 'recipe'],
    rateLimit: {
      requestsPerMinute: 500,
      requestsPerDay: 14000,
    },
  },
  'openai': {
    provider: 'openai',
    available: isServiceAvailable('openai'),
    priority: 1, // Primary for chat - GPT quality
    costTier: 'medium',
    speedTier: 'fast',
    qualityTier: 'excellent',
    capabilities: ['recipe', 'chat', 'image-analysis', 'ocr', 'translation'],
  },
  'google-vision': {
    provider: 'google-vision',
    available: isServiceAvailable('google-vision'),
    priority: 1, // Best for OCR/barcode
    costTier: 'low',
    speedTier: 'fast',
    qualityTier: 'excellent',
    capabilities: ['ocr', 'barcode', 'image-analysis'],
    rateLimit: {
      requestsPerMinute: 600,
      requestsPerDay: 1000,
    },
  },
};

/**
 * Get available services for a specific task, sorted by priority
 */
export function getAvailableServicesForTask(task: AITask): AIServiceConfig[] {
  return Object.values(AI_SERVICES)
    .filter(service => service.available && service.capabilities.includes(task))
    .sort((a, b) => a.priority - b.priority);
}

/**
 * Get primary service for a task
 */
export function getPrimaryService(task: AITask): AIServiceConfig | null {
  const services = getAvailableServicesForTask(task);
  return services.length > 0 ? services[0] : null;
}

/**
 * Get fallback services for a task (excluding primary)
 */
export function getFallbackServices(task: AITask): AIServiceConfig[] {
  const services = getAvailableServicesForTask(task);
  return services.slice(1); // Return all except primary
}

/**
 * Performance thresholds for operations
 */
export const PERFORMANCE_THRESHOLDS = {
  simple: 1000, // 1 second for simple operations
  complex: 3000, // 3 seconds for complex operations
  timeout: {
    fast: 5000, // 5 seconds for fast operations
    standard: 15000, // 15 seconds for standard operations
    complex: 30000, // 30 seconds for complex operations
  },
};

/**
 * Retry configuration
 */
export const RETRY_CONFIG = {
  maxRetries: 3,
  initialDelay: 1000, // 1 second
  maxDelay: 10000, // 10 seconds
  backoffMultiplier: 2, // Exponential backoff
};

/**
 * Cache TTL configuration (in milliseconds)
 */
export const CACHE_TTL = {
  recipe: 60 * 60 * 1000, // 1 hour
  ocr: 30 * 60 * 1000, // 30 minutes
  chat: 10 * 60 * 1000, // 10 minutes
  userContext: 5 * 60 * 1000, // 5 minutes
  imageAnalysis: 30 * 60 * 1000, // 30 minutes
};

/**
 * Log AI service status on startup
 */
export function logAIServiceStatus(): void {
  console.log('\n🤖 AI Services Status:');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  
  Object.values(AI_SERVICES).forEach(service => {
    const status = service.available ? '✅' : '❌';
    const capabilities = service.capabilities.join(', ');
    console.log(`${status} ${service.provider.toUpperCase()}: ${service.available ? 'Available' : 'Not configured'}`);
    if (service.available) {
      console.log(`   Priority: ${service.priority} | Cost: ${service.costTier} | Speed: ${service.speedTier} | Quality: ${service.qualityTier}`);
      console.log(`   Capabilities: ${capabilities}`);
      if (service.rateLimit) {
        console.log(`   Rate Limit: ${service.rateLimit.requestsPerMinute}/min, ${service.rateLimit.requestsPerDay}/day`);
      }
    }
  });
  
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
  
  // Log recommendations
  if (!AI_SERVICES.openai.available) {
    console.warn('⚠️  No AI services configured for recipes and chat!');
    console.warn('💡 Set OPENAI_API_KEY');
  }
  
  if (!AI_SERVICES['google-vision'].available) {
    console.warn('⚠️  Google Vision not configured - barcode/OCR scanning will use fallback data');
    console.warn('💡 Set GOOGLE_CLOUD_PROJECT_ID and GOOGLE_CLOUD_KEY_FILE or GOOGLE_CLOUD_API_KEY');
  }
}

