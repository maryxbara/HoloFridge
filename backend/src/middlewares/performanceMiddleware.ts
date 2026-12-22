/**
 * Performance Monitoring Middleware
 * Tracks request times and identifies slow queries
 */

import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger.js';

interface PerformanceMetrics {
  endpoint: string;
  method: string;
  duration: number;
  timestamp: number;
}

// In-memory metrics store (in production, consider using a metrics service)
const metricsStore: PerformanceMetrics[] = [];
const MAX_METRICS_STORED = 1000; // Keep last 1000 requests

// Thresholds for slow queries (in milliseconds)
const SLOW_QUERY_THRESHOLD = 1000; // 1 second
const VERY_SLOW_QUERY_THRESHOLD = 3000; // 3 seconds

/**
 * Performance monitoring middleware
 * Tracks request duration and logs slow queries
 */
export function performanceMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const startTime = Date.now();
  const endpoint = req.path;
  const method = req.method;

  // Track response finish
  res.on('finish', () => {
    const duration = Date.now() - startTime;

    // Store metric
    metricsStore.push({
      endpoint,
      method,
      duration,
      timestamp: Date.now(),
    });

    // Keep only last N metrics
    if (metricsStore.length > MAX_METRICS_STORED) {
      metricsStore.shift();
    }

    // Log slow queries
    if (duration >= VERY_SLOW_QUERY_THRESHOLD) {
      logger.warn({
        endpoint,
        method,
        duration,
        statusCode: res.statusCode,
        userId: (req as any).user?.id,
      }, 'Very slow query detected');
    } else if (duration >= SLOW_QUERY_THRESHOLD) {
      logger.info({
        endpoint,
        method,
        duration,
        statusCode: res.statusCode,
        userId: (req as any).user?.id,
      }, 'Slow query detected');
    }
  });

  next();
}

/**
 * Get performance metrics
 */
export function getPerformanceMetrics(limit: number = 100): PerformanceMetrics[] {
  return metricsStore.slice(-limit);
}

/**
 * Get average response time for an endpoint
 */
export function getAverageResponseTime(endpoint: string, method?: string): number | null {
  const filtered = metricsStore.filter(m => {
    if (method) {
      return m.endpoint === endpoint && m.method === method;
    }
    return m.endpoint === endpoint;
  });

  if (filtered.length === 0) return null;

  const sum = filtered.reduce((acc, m) => acc + m.duration, 0);
  return Math.round(sum / filtered.length);
}

/**
 * Get slowest endpoints
 */
export function getSlowestEndpoints(limit: number = 10): Array<{ endpoint: string; method: string; avgDuration: number; count: number }> {
  const endpointMap = new Map<string, { total: number; count: number; method: string }>();

  metricsStore.forEach(metric => {
    const key = `${metric.method} ${metric.endpoint}`;
    const existing = endpointMap.get(key);
    if (existing) {
      existing.total += metric.duration;
      existing.count += 1;
    } else {
      endpointMap.set(key, {
        total: metric.duration,
        count: 1,
        method: metric.method,
      });
    }
  });

  return Array.from(endpointMap.entries())
    .map(([key, data]) => ({
      endpoint: key.split(' ').slice(1).join(' '),
      method: data.method,
      avgDuration: Math.round(data.total / data.count),
      count: data.count,
    }))
    .sort((a, b) => b.avgDuration - a.avgDuration)
    .slice(0, limit);
}

/**
 * Clear metrics
 */
export function clearMetrics(): void {
  metricsStore.length = 0;
}
