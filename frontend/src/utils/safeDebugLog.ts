/**
 * Debug logging that avoids leaking full user identifiers in production telemetry.
 */

const maskId = (id: string | undefined | null): string => {
  if (!id) return '';
  if (id.length <= 8) return '***';
  return `…${id.slice(-4)}`;
};

/**
 * Detect transient connectivity failures (offline, dropped connection, DNS, etc.)
 * so callers can log them quietly instead of at ERROR level. These are expected
 * on flaky networks and are not application bugs.
 */
export function isTransientNetworkError(error: unknown): boolean {
  const msg =
    typeof error === 'string'
      ? error
      : (error as { message?: string } | null)?.message ?? '';
  const name = (error as { name?: string } | null)?.name ?? '';
  return (
    name === 'AuthRetryableFetchError' ||
    /Network request failed|Failed to fetch|Network Error|timed out|timeout/i.test(msg)
  );
}

export function safeDebugLog(scope: string, message: string, meta?: Record<string, unknown>): void {
  if (!__DEV__) return;
  const safe = meta
    ? Object.fromEntries(
        Object.entries(meta).map(([k, v]) => {
          if (k === 'user_id' || k === 'userId' || k.endsWith('UserId')) {
            return [k, typeof v === 'string' ? maskId(v) : v];
          }
          return [k, v];
        }),
      )
    : undefined;
  if (safe) {
    console.log(`[${scope}] ${message}`, safe);
  } else {
    console.log(`[${scope}] ${message}`);
  }
}
