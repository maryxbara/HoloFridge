/**
 * Request Deduplication Utility
 * Prevents duplicate API calls for the same endpoint within a short time window
 */

interface PendingRequest {
  promise: Promise<any>;
  timestamp: number;
}

const pendingRequests = new Map<string, PendingRequest>();
const DEDUPE_WINDOW_MS = 1000; // 1 second deduplication window

/**
 * Deduplicates requests by caching pending promises
 * If the same request is made within the dedupe window, returns the existing promise
 */
export function dedupeRequest<T>(
  key: string,
  requestFn: () => Promise<T>
): Promise<T> {
  const now = Date.now();
  const existing = pendingRequests.get(key);

  // If request exists and is recent, return existing promise
  if (existing && (now - existing.timestamp) < DEDUPE_WINDOW_MS) {
    return existing.promise;
  }

  // Create new request
  const promise = requestFn().finally(() => {
    // Clean up after request completes
    setTimeout(() => {
      pendingRequests.delete(key);
    }, DEDUPE_WINDOW_MS);
  });

  pendingRequests.set(key, { promise, timestamp: now });
  return promise;
}

/**
 * Generate a deduplication key from endpoint and params
 */
export function getDedupeKey(endpoint: string, params?: Record<string, any>): string {
  const paramsStr = params ? JSON.stringify(params) : '';
  return `${endpoint}:${paramsStr}`;
}

