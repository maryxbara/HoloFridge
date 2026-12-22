/**
 * Generic circuit breaker — same semantics as aiRouting.CircuitBreaker but
 * not tied to AI provider types.
 */

export interface CircuitBreakerConfig {
  failureThreshold: number;
  resetTimeoutMs: number;
  halfOpenRequests: number;
}

type BreakerState = 'closed' | 'open' | 'half-open';

export class GenericCircuitBreaker {
  private failures = 0;
  private state: BreakerState = 'closed';
  private openedAt?: number;
  private halfOpenAttempts = 0;

  constructor(private config: CircuitBreakerConfig) {}

  canAttempt(): boolean {
    if (this.state === 'closed') return true;

    if (this.state === 'open') {
      const now = Date.now();
      if (this.openedAt && now - this.openedAt > this.config.resetTimeoutMs) {
        this.state = 'half-open';
        this.halfOpenAttempts = 0;
        return true;
      }
      return false;
    }

    return this.halfOpenAttempts < this.config.halfOpenRequests;
  }

  recordSuccess(): void {
    if (this.state === 'half-open') {
      this.state = 'closed';
      this.failures = 0;
    } else {
      this.failures = 0;
    }
  }

  recordFailure(): void {
    this.failures += 1;
    if (this.state === 'half-open') {
      this.halfOpenAttempts += 1;
    }
    if (this.failures >= this.config.failureThreshold) {
      this.state = 'open';
      this.openedAt = Date.now();
    }
  }

  getState(): BreakerState {
    return this.state;
  }
}
