/**
 * Prometheus Metrics
 * Persistent, scrape-friendly metrics that survive restarts (via Prometheus pull).
 * Exposed at GET /metrics for Prometheus, Grafana, Datadog, etc.
 */

import client from 'prom-client';

const register = new client.Registry();

client.collectDefaultMetrics({ register, prefix: 'holo_' });

export const httpRequestDuration = new client.Histogram({
  name: 'holo_http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'] as const,
  buckets: [0.05, 0.1, 0.3, 0.5, 1, 2, 5, 10],
  registers: [register],
});

export const httpRequestsTotal = new client.Counter({
  name: 'holo_http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code'] as const,
  registers: [register],
});

export const activeConnections = new client.Gauge({
  name: 'holo_active_connections',
  help: 'Number of active HTTP connections',
  registers: [register],
});

export const aiRequestDuration = new client.Histogram({
  name: 'holo_ai_request_duration_seconds',
  help: 'Duration of AI provider requests',
  labelNames: ['provider', 'operation', 'status'] as const,
  buckets: [0.5, 1, 2, 5, 10, 30, 60],
  registers: [register],
});

export const jobQueueSize = new client.Gauge({
  name: 'holo_job_queue_size',
  help: 'Number of jobs in each queue',
  labelNames: ['queue', 'state'] as const,
  registers: [register],
});

export async function getMetricsOutput(): Promise<string> {
  return register.metrics();
}

export function getContentType(): string {
  return register.contentType;
}
