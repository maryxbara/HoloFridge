/**
 * Unified AI Service Router
 *
 * Since Holo upgrade S2 every model call made through this file reaches the
 * provider via `src/ai/aiCall.ts`: `callGemini`, `callGeminiVision` and
 * `callOpenAI` keep their signatures — around fifteen services call them — but
 * are thin adapters over the router, which picks the model from
 * `AI_PRIMARY_MODEL` and applies the task timeout and retry. OpenAI is the only
 * model provider: Gemini over the Developer API and Groq left in S2, the Vertex
 * text fallback on 12 Oct 2026. The `groq` export is kept as a typed `null` so
 * the dead branches in the older services compile until they are removed with
 * those services.
 */

import { env } from '../config/env.js';
import {
  AITask,
  AIProvider,
  getAvailableServicesForTask,
  getPrimaryService,
  getFallbackServices,
  RETRY_CONFIG,
  PERFORMANCE_THRESHOLDS,
} from '../config/aiConfig.js';
import OpenAI from 'openai';
import { installAiBilling } from '../utils/aiBilling.js';
import { isPaidCallBlocked } from '../utils/paidCallGuard.js';
import { PAID_CALL_LIMITS } from '../config/costGuard.js';
import { aiCall } from '../ai/aiCall.js';
import { installPrimaryModelRouting } from '../ai/providers/openai.js';

/**
 * The client almost every service in this codebase uses. It is exported at the
 * bottom of this file and called directly by around twenty services, so this is
 * the one place where billing can be attached to all of them at once —
 * `installAiBilling` wraps the SDK methods in place, and every existing call
 * site is billed without being touched. `installPrimaryModelRouting` sits on
 * top of the billing wrapper for the same reason: while the primary is
 * gpt-6-luna, every gpt-4o-mini request made through this client is answered
 * by Luna, or by gpt-4o-mini if Luna fails, without those call sites changing.
 */
const openai = env.OPENAI_API_KEY
  ? installPrimaryModelRouting(
      installAiBilling(new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 30_000 }), 'openai'),
    )!
  : null;

/**
 * Groq was removed from every user path in S2 (R-answers Q8, A12 "Providers
 * removed from user paths"). No client is constructed anywhere; this stays
 * exported, always `null`, so the `if (groq) { … }` branches still present in
 * the legacy chat and recipe services type-check as the dead code they are.
 */
export interface RetiredChatClient {
  chat: { completions: { create: (params: any, ...rest: any[]) => Promise<any> } };
}
const groq: RetiredChatClient | null = null;

// Request deduplication
const pendingRequests = new Map<string, Promise<any>>();

// Performance metrics
interface PerformanceMetric {
  provider: AIProvider;
  task: AITask;
  duration: number;
  success: boolean;
  timestamp: number;
}

const performanceMetrics: PerformanceMetric[] = [];

/**
 * Circuit breaker for failing services
 */
class CircuitBreaker {
  private failures: Map<AIProvider, number> = new Map();
  private lastFailureTime: Map<AIProvider, number> = new Map();
  private readonly maxFailures = 5;
  private readonly resetTimeout = 60000; // 1 minute

  recordFailure(provider: AIProvider): void {
    const currentFailures = this.failures.get(provider) || 0;
    this.failures.set(provider, currentFailures + 1);
    this.lastFailureTime.set(provider, Date.now());
  }

  recordSuccess(provider: AIProvider): void {
    this.failures.set(provider, 0);
  }

  isOpen(provider: AIProvider): boolean {
    const failures = this.failures.get(provider) || 0;
    const lastFailure = this.lastFailureTime.get(provider) || 0;
    
    // Reset if timeout passed
    if (Date.now() - lastFailure > this.resetTimeout) {
      this.failures.set(provider, 0);
      return false;
    }
    
    return failures >= this.maxFailures;
  }
}

const circuitBreaker = new CircuitBreaker();

/**
 * Retry with exponential backoff.
 *
 * Attempts are capped by `PAID_CALL_LIMITS.maxAttemptsPerPaidCall`, not by
 * `RETRY_CONFIG.maxRetries`. The two disagreed badly: `maxRetries: 3` in a loop
 * running `attempt <= maxRetries` is four attempts, each one a separately billed
 * model call, for a request the caller made once. Retrying a paid call is not free
 * the way retrying a database read is, so the ceiling belongs with the other spend
 * limits. `RETRY_CONFIG` still supplies the backoff shape.
 */
async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  provider: AIProvider,
  maxAttempts: number = PAID_CALL_LIMITS.maxAttemptsPerPaidCall
): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const result = await fn();
      circuitBreaker.recordSuccess(provider);
      return result;
    } catch (error: any) {
      // A spend refusal is a verdict, not a transient failure. Retrying it cannot
      // change the answer, and each attempt spends a rate-limit slot on a call the
      // guard has already declined to make.
      if (isPaidCallBlocked(error)) throw error;

      lastError = error;

      if (attempt < maxAttempts - 1) {
        const delay = Math.min(
          RETRY_CONFIG.initialDelay * Math.pow(RETRY_CONFIG.backoffMultiplier, attempt),
          RETRY_CONFIG.maxDelay
        );

        console.log(`[AI Service] Retry ${attempt + 1}/${maxAttempts - 1} for ${provider} after ${delay}ms`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  circuitBreaker.recordFailure(provider);
  throw lastError || new Error(`Failed after ${maxAttempts} attempts`);
}

/**
 * Record performance metric
 */
function recordMetric(metric: PerformanceMetric): void {
  performanceMetrics.push(metric);
  
  // Keep only last 100 metrics
  if (performanceMetrics.length > 100) {
    performanceMetrics.shift();
  }
  
  // Log slow operations
  if (metric.duration > PERFORMANCE_THRESHOLDS.complex) {
    console.warn(`[Performance] Slow ${metric.task} operation with ${metric.provider}: ${metric.duration}ms`);
  }
}

/**
 * Execute AI request with fallback chain
 */
export async function executeWithFallback<T>(
  task: AITask,
  executor: (provider: AIProvider) => Promise<T>,
  cacheKey?: string
): Promise<T> {
  // Check for pending request (deduplication)
  if (cacheKey && pendingRequests.has(cacheKey)) {
    console.log(`[AI Service] Returning pending request for ${task}`);
    return pendingRequests.get(cacheKey)!;
  }
  
  const services = getAvailableServicesForTask(task);
  
  if (services.length === 0) {
    throw new Error(`No AI services available for task: ${task}`);
  }
  
  const requestPromise = (async () => {
    let lastError: Error | null = null;
    
    for (const service of services) {
      // Skip if circuit breaker is open
      if (circuitBreaker.isOpen(service.provider)) {
        console.log(`[AI Service] Circuit breaker open for ${service.provider}, skipping`);
        continue;
      }
      
      const startTime = Date.now();
      
      try {
        console.log(`[AI Service] Attempting ${task} with ${service.provider} (priority: ${service.priority})`);
        
        const result = await retryWithBackoff(
          () => executor(service.provider),
          service.provider
        );
        
        const duration = Date.now() - startTime;
        recordMetric({
          provider: service.provider,
          task,
          duration,
          success: true,
          timestamp: Date.now(),
        });
        
        console.log(`[AI Service] ✅ ${task} completed with ${service.provider} in ${duration}ms`);
        return result;
        
      } catch (error: any) {
        const duration = Date.now() - startTime;
        recordMetric({
          provider: service.provider,
          task,
          duration,
          success: false,
          timestamp: Date.now(),
        });

        // The fallback chain exists for a provider that is down. It must not be
        // walked after a spend refusal: the guard said no to this user, not to this
        // vendor, so trying the next one would spend at OpenAI what was just
        // declined at Groq. Multiplied by the retries inside each attempt, this was
        // the one path where a user at their cap could still cost us money.
        if (isPaidCallBlocked(error)) throw error;

        lastError = error;
        console.error(`[AI Service] ❌ ${service.provider} failed for ${task}:`, error.message);
        
        // Continue to next service in fallback chain
        continue;
      }
    }
    
    throw lastError || new Error(`All AI services failed for task: ${task}`);
  })();
  
  // Store pending request for deduplication
  if (cacheKey) {
    pendingRequests.set(cacheKey, requestPromise);
    requestPromise.finally(() => pendingRequests.delete(cacheKey));
  }
  
  return requestPromise;
}

/**
 * Free-form text through the router.
 *
 * Named for the provider it used to reach: around fifteen services call
 * `callGemini` for translation, categorisation, expiry prediction and recipe
 * drafts, and they parse the returned string themselves. The signature is kept
 * so none of them changes; the model behind it is whatever `AI_PRIMARY_MODEL`
 * says, with the task timeout, one retry and gpt-4o-mini behind Luna.
 */
export async function callGemini(
  prompt: string,
  options?: {
    temperature?: number;
    maxTokens?: number;
    jsonMode?: boolean;
  }
): Promise<string> {
  const result = await aiCall('legacy_text', {
    user: prompt,
    jsonMode: options?.jsonMode,
    temperature: options?.temperature ?? 0.7,
    maxOutputTokens: options?.maxTokens ?? 2048,
  });
  return result.text;
}

/**
 * Text with an optional system prompt through the router, on the primary model.
 */
export async function callOpenAI(
  prompt: string,
  options?: {
    system?: string;
    temperature?: number;
    maxTokens?: number;
    jsonMode?: boolean;
  }
): Promise<string> {
  const result = await aiCall('legacy_text', {
    system: options?.system,
    user: prompt,
    jsonMode: options?.jsonMode,
    temperature: options?.temperature ?? 0.3,
    maxOutputTokens: options?.maxTokens ?? 2000,
  });
  return result.text;
}

/**
 * An image plus a prompt through the router.
 *
 * No fallback: the fallback model is served outside EU residency and an image
 * never goes there. When the primary is down this throws
 * `AiCallError('PROVIDER_UNAVAILABLE')`.
 */
export async function callGeminiVision(
  prompt: string,
  imageBase64: string,
  options?: {
    temperature?: number;
    maxTokens?: number;
  }
): Promise<string> {
  const result = await aiCall('legacy_vision', {
    user: prompt,
    images: [{ base64: imageBase64, mimeType: 'image/jpeg' }],
    temperature: options?.temperature ?? 0.7,
    maxOutputTokens: options?.maxTokens ?? 2048,
  });
  return result.text;
}

/**
 * Get performance statistics
 */
export function getPerformanceStats(): {
  byProvider: Record<AIProvider, { success: number; failure: number; avgDuration: number }>;
  byTask: Record<AITask, { success: number; failure: number; avgDuration: number }>;
} {
  const byProvider: any = {};
  const byTask: any = {};
  
  performanceMetrics.forEach(metric => {
    // By provider
    if (!byProvider[metric.provider]) {
      byProvider[metric.provider] = { success: 0, failure: 0, totalDuration: 0, count: 0 };
    }
    if (metric.success) {
      byProvider[metric.provider].success++;
    } else {
      byProvider[metric.provider].failure++;
    }
    byProvider[metric.provider].totalDuration += metric.duration;
    byProvider[metric.provider].count++;
    
    // By task
    if (!byTask[metric.task]) {
      byTask[metric.task] = { success: 0, failure: 0, totalDuration: 0, count: 0 };
    }
    if (metric.success) {
      byTask[metric.task].success++;
    } else {
      byTask[metric.task].failure++;
    }
    byTask[metric.task].totalDuration += metric.duration;
    byTask[metric.task].count++;
  });
  
  // Calculate averages
  Object.keys(byProvider).forEach(provider => {
    const stats = byProvider[provider];
    stats.avgDuration = stats.count > 0 ? Math.round(stats.totalDuration / stats.count) : 0;
    delete stats.totalDuration;
    delete stats.count;
  });
  
  Object.keys(byTask).forEach(task => {
    const stats = byTask[task];
    stats.avgDuration = stats.count > 0 ? Math.round(stats.totalDuration / stats.count) : 0;
    delete stats.totalDuration;
    delete stats.count;
  });
  
  return { byProvider, byTask };
}

/**
 * Export AI clients for direct use
 */
export { openai, groq };

