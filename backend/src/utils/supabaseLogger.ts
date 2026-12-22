/**
 * Strict error logging wrapper for Supabase queries
 * Logs: table/schema, query params, user_id, locale, returned row counts, and errors
 */

interface LogContext {
  userId?: string;
  locale?: string;
  table?: string;
  schema?: string;
  operation?: string;
  params?: Record<string, unknown>;
}

/**
 * Log Supabase query with full context
 */
export function logSupabaseQuery(
  context: LogContext,
  result: { data: any; error: any; count?: number | null }
): void {
  const { userId, locale, table, schema, operation, params } = context;
  const { data, error, count } = result;

  const logData = {
    timestamp: new Date().toISOString(),
    schema: schema || 'public',
    table: table || 'unknown',
    operation: operation || 'query',
    userId: userId || 'unknown',
    locale: locale || 'unknown',
    params: params || {},
    rowCount: Array.isArray(data) ? data.length : (data ? 1 : 0),
    count: count ?? null,
    hasError: !!error,
    error: error ? {
      message: error.message,
      code: error.code,
      details: error.details,
      hint: error.hint,
    } : null,
  };

  if (error) {
    console.error('[Supabase Query Error]', JSON.stringify(logData, null, 2));
  } else {
    console.log('[Supabase Query]', JSON.stringify(logData, null, 2));
  }
}

/**
 * Wrap a Supabase query with logging
 * Accepts a function that returns a Supabase query builder (which is thenable)
 */
export async function withLogging<T>(
  context: LogContext,
  queryFn: () => any // Supabase query builder (thenable)
): Promise<{ data: T | null; error: any; count?: number | null }> {
  try {
    const queryBuilder = queryFn();
    // Supabase query builders are thenable, so we can await them directly
    const result = await queryBuilder;
    logSupabaseQuery(context, result);
    return result;
  } catch (err: any) {
    const errorResult = {
      data: null,
      error: {
        message: err?.message || 'Unknown error',
        code: err?.code || 'UNKNOWN',
        details: err?.details || null,
        hint: err?.hint || null,
      },
      count: null,
    };
    logSupabaseQuery(context, errorResult);
    return errorResult;
  }
}
