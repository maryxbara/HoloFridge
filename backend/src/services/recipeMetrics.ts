/**
 * Recipe Generation Metrics and Logging
 * Tracks AI model usage, timing, costs, and tier-based routing
 */

export interface RecipeGenerationMetrics {
  userTier: 'guest' | 'free' | 'standard' | 'premium';
  textModelUsed: string;
  imageModelUsed: string | null;
  fallbackUsed: boolean;
  personalizationEnabled: boolean;
  responseTime: number;
  generationCost?: number;
  timestamp: number;
  query: string;
  success: boolean;
  error?: string;
}

// In-memory metrics store (in production, use a database or metrics service)
const metricsStore: RecipeGenerationMetrics[] = [];
const MAX_METRICS_STORED = 1000; // Keep last 1000 generations

/**
 * Log recipe generation metrics
 */
export function logRecipeGeneration(metrics: RecipeGenerationMetrics): void {
  // Store metrics
  metricsStore.push(metrics);
  if (metricsStore.length > MAX_METRICS_STORED) {
    metricsStore.shift(); // Remove oldest
  }

  // Console logging with structured format
  const logLevel = metrics.success ? '✅' : '❌';
  console.log(`[RECIPE METRICS] ${logLevel} Tier: ${metrics.userTier} | Text: ${metrics.textModelUsed} | Image: ${metrics.imageModelUsed || 'none'} | Fallback: ${metrics.fallbackUsed} | Time: ${metrics.responseTime}ms | Personalization: ${metrics.personalizationEnabled}`);
  
  if (metrics.generationCost) {
    console.log(`[RECIPE METRICS] 💰 Cost: $${metrics.generationCost.toFixed(6)}`);
  }
  
  if (metrics.error) {
    console.error(`[RECIPE METRICS] Error: ${metrics.error}`);
  }
}

/**
 * Get recent metrics for a user tier
 */
export function getMetricsForTier(tier: 'guest' | 'free' | 'premium', limit: number = 10): RecipeGenerationMetrics[] {
  return metricsStore
    .filter(m => m.userTier === tier)
    .slice(-limit)
    .reverse();
}

/**
 * Get all recent metrics
 */
export function getAllMetrics(limit: number = 100): RecipeGenerationMetrics[] {
  return metricsStore.slice(-limit).reverse();
}

/**
 * Calculate average response time for a tier
 */
export function getAverageResponseTime(tier: 'guest' | 'free' | 'premium'): number {
  const tierMetrics = metricsStore.filter(m => m.userTier === tier && m.success);
  if (tierMetrics.length === 0) return 0;
  const total = tierMetrics.reduce((sum, m) => sum + m.responseTime, 0);
  return total / tierMetrics.length;
}

/**
 * Estimate cost for a model (rough estimates)
 */
export function estimateCost(model: string, tokensUsed: number): number {
  // Rough cost estimates per 1K tokens (input + output averaged)
  const costPer1K: Record<string, number> = {
    'llama-3.1-70b': 0.00059, // GROQ 70B
    'llama-3.1-8b-instant': 0.00007, // GROQ 8B
    'gpt-4o': 0.005, // GPT-4o
    'gpt-4-turbo-preview': 0.01, // GPT-4 Turbo
    'gpt-4o-mini': 0.00015, // GPT-4o-mini
    'o1-preview': 0.015, // o1 (premium reasoning)
    'o1-mini': 0.003, // o1-mini
    'gemini-1.5-flash-latest': 0.000075, // Gemini Flash 1.5
    'gemini-2.0-flash-exp': 0.000075, // Gemini Flash 2.0 (deprecated)
    'gemini-2.1-flash-exp': 0.000075, // Gemini Flash 2.1 (deprecated)
    'dall-e-3': 0.04, // DALL-E 3 per image
  };

  const cost = costPer1K[model] || 0.001; // Default fallback
  return (tokensUsed / 1000) * cost;
}

