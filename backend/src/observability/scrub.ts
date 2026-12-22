/**
 * Sentry scrubbing (B4.7). Pure function, called from `config/sentry.ts`
 * `beforeSend`, unit-tested on its own.
 *
 * - Drops request bodies on the nutrition / health / consent / adapt routes.
 * - Strips `photo_path`, signed storage URLs and inline image bytes anywhere in
 *   the event (extra, contexts, breadcrumbs, request).
 * - Leaves everything else alone: task, model, latency, token counts, outcome.
 */

const BODY_DROP_PATHS = [/^\/api\/meals(\/|$|\?)/, /^\/api\/nutrition(\/|$|\?)/, /^\/api\/health(\/|$|\?)/, /^\/api\/consent(\/|$|\?)/, /^\/api\/recipes\/[^/]+\/adapt(\/|$|\?)/];

const SENSITIVE_KEYS = new Set(['photo_path', 'photoPath', 'signedUrl', 'signed_url', 'image', 'images', 'base64', 'imageUrl', 'image_url', 'grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'weight_kg', 'height_cm', 'steps', 'active_kcal', 'activity', 'steps_rounded', 'active_kcal_rounded']);
const SIGNED_URL_RE = /https?:\/\/[^\s"']*\/storage\/v1\/object\/(sign|upload\/sign)\/[^\s"']*/gi;
const TOKEN_QUERY_RE = /(\btoken=)[^&\s"']+/gi;
const DATA_IMAGE_RE = /data:image\/[a-z+.-]+;base64,[A-Za-z0-9+/=]+/gi;
const PHOTO_PATH_RE = /meal-photos\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg/gi;

export const REDACTED = '[redacted]';

export function scrubString(s: string): string {
  return s.replace(SIGNED_URL_RE, REDACTED).replace(TOKEN_QUERY_RE, `$1${REDACTED}`).replace(DATA_IMAGE_RE, REDACTED).replace(PHOTO_PATH_RE, REDACTED);
}

export function scrubValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return REDACTED;
  if (typeof value === 'string') return scrubString(value);
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEYS.has(k) ? REDACTED : scrubValue(v, depth + 1);
    }
    return out;
  }
  return value;
}

function pathOf(url: string | undefined): string {
  if (!url) return '';
  try {
    return new URL(url, 'http://local').pathname;
  } catch {
    return url;
  }
}

export function shouldDropBody(url: string | undefined): boolean {
  const p = pathOf(url);
  return BODY_DROP_PATHS.some((re) => re.test(p));
}

/** Returns a scrubbed copy of a Sentry event. Never throws. */
export function scrubSentryEvent<T extends Record<string, any>>(event: T): T {
  try {
    const out: Record<string, any> = { ...event };
    if (out.request) {
      const req = { ...out.request };
      if (shouldDropBody(req.url)) {
        delete req.data;
      } else if (req.data !== undefined) {
        req.data = scrubValue(req.data);
      }
      if (typeof req.url === 'string') req.url = scrubString(req.url);
      if (req.query_string) req.query_string = scrubValue(req.query_string);
      out.request = req;
    }
    if (out.extra) out.extra = scrubValue(out.extra);
    if (out.contexts) out.contexts = scrubValue(out.contexts);
    if (out.tags) out.tags = scrubValue(out.tags);
    if (typeof out.message === 'string') out.message = scrubString(out.message);
    if (Array.isArray(out.breadcrumbs)) {
      out.breadcrumbs = out.breadcrumbs.map((b: any) => ({
        ...b,
        message: typeof b?.message === 'string' ? scrubString(b.message) : b?.message,
        data: b?.data ? scrubValue(b.data) : b?.data,
      }));
    }
    if (out.exception?.values) {
      out.exception = {
        ...out.exception,
        values: out.exception.values.map((v: any) => ({ ...v, value: typeof v?.value === 'string' ? scrubString(v.value) : v?.value })),
      };
    }
    return out as T;
  } catch {
    return event;
  }
}
