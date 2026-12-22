/**
 * AI Routing Configuration
 * Intelligent provider selection with budget management and circuit breaker
 */

import { env } from './env.js';

export type Provider = 'gemini' | 'openai-mini' | 'openai' | 'groq';

export interface ProviderConfig {
  name: Provider;
  model: string;
  dailyBudget: number;  // tokens per day
  qps: number;          // queries per second
  enabled: boolean;
  priority: number;     // lower = higher priority
}

/**
 * Main AI routing configuration (legacy provider-level routing).
 *
 * Since Holo upgrade S2 the model behind a call is decided by `AI_PRIMARY_MODEL`
 * in src/ai/modelMap.ts. This table survives for the older free-tier recipe
 * loop in recipeService, which iterates providers; 'gemini' and 'groq' are kept
 * as identifiers but permanently disabled, so that loop only ever reaches
 * OpenAI. `AI_PRIMARY` stays provider-valued (R-answers Q6) and now defaults
 * to 'openai-mini'.
 */
export const AI_ROUTING_CONFIG = {
  // Primary provider (can be overridden via env)
  primary: (process.env.AI_PRIMARY as Provider) ?? 'openai-mini',
  
  // Provider configurations
  providers: {
    gemini: {
      name: 'gemini' as const,
      model: 'gemini-2.5-flash', // retired October 2026; never enabled
      dailyBudget: 0,
      qps: 0,
      enabled: false,
      priority: 99,
    },
    'openai-mini': {
      name: 'openai-mini' as const,
      model: 'gpt-4o-mini',
      dailyBudget: Number(process.env.OPENAI_MINI_DAILY_BUDGET ?? 50000),
      qps: Number(process.env.OPENAI_MINI_QPS ?? 60),
      enabled: !!env.OPENAI_API_KEY,
      priority: 2,
    },
    openai: {
      name: 'openai' as const,
      model: 'gpt-4o-mini', // gpt-4o retired; getProviderOrder never picks this entry
      dailyBudget: Number(process.env.OPENAI_DAILY_BUDGET ?? 200000),
      qps: Number(process.env.OPENAI_QPS ?? 60),
      enabled: !!env.OPENAI_API_KEY,
      priority: 3,
    },
    groq: {
      name: 'groq' as const,
      model: 'llama-3.1-70b-versatile', // removed from user paths in S2; never enabled
      dailyBudget: 0,
      qps: 0,
      enabled: false,
      priority: 99,
    },
  },
  
  // Circuit breaker settings
  circuitBreaker: {
    failureThreshold: Number(process.env.CIRCUIT_BREAKER_THRESHOLD ?? 5),
    resetTimeoutMs: Number(process.env.CIRCUIT_BREAKER_RESET_MS ?? 60000), // 1 minute
    halfOpenRequests: Number(process.env.CIRCUIT_BREAKER_HALF_OPEN ?? 3),
  },
  
  // Retry settings
  retry: {
    maxAttempts: Number(process.env.RETRY_MAX_ATTEMPTS ?? 3),
    initialDelayMs: Number(process.env.RETRY_INITIAL_DELAY_MS ?? 1000),
    maxDelayMs: Number(process.env.RETRY_MAX_DELAY_MS ?? 10000),
    backoffMultiplier: Number(process.env.RETRY_BACKOFF_MULTIPLIER ?? 2),
  },
} as const;

/**
 * Get provider order based on availability and configuration
 * Respects primary provider setting and falls back intelligently
 */
export function getProviderOrder(
  has: { gemini?: boolean; openai: boolean; groq?: boolean },
  userTier: 'guest' | 'free' | 'premium' = 'free'
): Provider[] {
  const order: Provider[] = [];
  const add = (p: Provider) => {
    if (!order.includes(p)) order.push(p);
  };

  // Gemini and Groq are gone from every user path (S2); `has.gemini` and
  // `has.groq` are accepted for signature compatibility and ignored.

  // Guests reach no model at all: the paid-call guard refuses a request with no
  // user (`no_attribution`) and the chat routes answer them deterministically.
  if (userTier === 'guest') {
    return order;
  }
  
  // Premium users: Best quality first
  if (userTier === 'premium') {
    if (has.openai) add('openai');
    if (has.openai) add('openai-mini');
    return order;
  }
  
  // Free users: cheapest first
  if (has.openai) add('openai-mini');
  if (has.openai) add('openai');
  
  return order;
}

/**
 * Circuit breaker state per provider
 * Prevents cascading failures by temporarily disabling failing providers
 */
export class CircuitBreaker {
  private state: Map<Provider, {
    failures: number;
    state: 'closed' | 'open' | 'half-open';
    openedAt?: number;
    halfOpenAttempts?: number;
  }> = new Map();
  
  constructor(
    private config = AI_ROUTING_CONFIG.circuitBreaker
  ) {}
  
  canAttempt(provider: Provider): boolean {
    const state = this.getState(provider);
    
    if (state.state === 'closed') {
      return true;
    }
    
    if (state.state === 'open') {
      // Check if we should transition to half-open
      const now = Date.now();
      if (state.openedAt && now - state.openedAt > this.config.resetTimeoutMs) {
        this.transitionToHalfOpen(provider);
        return true;
      }
      return false;
    }
    
    if (state.state === 'half-open') {
      return (state.halfOpenAttempts ?? 0) < this.config.halfOpenRequests;
    }
    
    return false;
  }
  
  recordSuccess(provider: Provider): void {
    const state = this.getState(provider);
    
    if (state.state === 'half-open') {
      // Success in half-open state -> close circuit
      this.state.set(provider, {
        failures: 0,
        state: 'closed',
      });
      console.log(`[CIRCUIT BREAKER] ${provider} circuit closed (recovered)`);
    } else {
      // Reset failure count on success
      state.failures = 0;
    }
  }
  
  recordFailure(provider: Provider): void {
    const state = this.getState(provider);
    state.failures += 1;
    
    if (state.failures >= this.config.failureThreshold) {
      // Open the circuit
      this.state.set(provider, {
        failures: state.failures,
        state: 'open',
        openedAt: Date.now(),
      });
      console.warn(`[CIRCUIT BREAKER] ${provider} circuit opened (${state.failures} failures)`);
    }
  }
  
  private getState(provider: Provider) {
    if (!this.state.has(provider)) {
      this.state.set(provider, {
        failures: 0,
        state: 'closed',
      });
    }
    return this.state.get(provider)!;
  }
  
  private transitionToHalfOpen(provider: Provider): void {
    this.state.set(provider, {
      failures: 0,
      state: 'half-open',
      halfOpenAttempts: 0,
    });
    console.log(`[CIRCUIT BREAKER] ${provider} circuit half-open (testing)`);
  }
  
  getStatus(): Record<Provider, { state: string; failures: number }> {
    const status: any = {};
    for (const provider of ['gemini', 'openai-mini', 'openai', 'groq'] as Provider[]) {
      const state = this.getState(provider);
      status[provider] = {
        state: state.state,
        failures: state.failures,
      };
    }
    return status;
  }
}

/**
 * Global circuit breaker instance
 */
export const circuitBreaker = new CircuitBreaker();

/**
 * Observability counters for monitoring
 */
export class AIMetrics {
  private counters = {
    requests: new Map<Provider, number>(),
    successes: new Map<Provider, number>(),
    failures: new Map<Provider, number>(),
    rateLimits: new Map<Provider, number>(),
    fallbacks: new Map<Provider, number>(),
  };
  
  recordRequest(provider: Provider): void {
    this.increment('requests', provider);
  }
  
  recordSuccess(provider: Provider): void {
    this.increment('successes', provider);
  }
  
  recordFailure(provider: Provider, isRateLimit: boolean = false): void {
    this.increment('failures', provider);
    if (isRateLimit) {
      this.increment('rateLimits', provider);
    }
  }
  
  recordFallback(from: Provider, to: Provider): void {
    this.increment('fallbacks', from);
    console.log(`[AI METRICS] Fallback: ${from} → ${to}`);
  }
  
  private increment(counter: keyof typeof this.counters, provider: Provider): void {
    const map = this.counters[counter];
    map.set(provider, (map.get(provider) ?? 0) + 1);
  }
  
  getMetrics(): Record<string, any> {
    const metrics: any = {};
    for (const [key, map] of Object.entries(this.counters)) {
      metrics[key] = Object.fromEntries(map);
    }
    return metrics;
  }
  
  reset(): void {
    for (const map of Object.values(this.counters)) {
      map.clear();
    }
  }
}

/**
 * Global metrics instance
 */
export const aiMetrics = new AIMetrics();

