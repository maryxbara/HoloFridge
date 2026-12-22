/**
 * Backend API Client
 * Handles all API requests to the Express backend
 */

import Constants from 'expo-constants';
import { PixelRatio, Platform } from 'react-native';
import { dedupeRequest, getDedupeKey } from '@/utils/requestDeduplication';
import { parseLimitError, surfaceLimitError, type LimitError } from './limitErrorToast';
import { LIMIT_NOTICE_HEADER, surfaceLimitNotices } from './limitNotices';
import {
  AI_CONSENT_REQUIRED,
  handleAiConsentRefusal,
  hasAiConsent,
  isAiConsentRefusal,
  isAiEndpoint,
} from './aiConsentGate';

// Backend port - must match backend/src/config/env.ts PORT
const BACKEND_PORT = 3030;

// Try to detect the dev server hostname from Expo constants
const getDevHostname = (): string | null => {
  try {
    if (Constants.expoConfig?.hostUri) {
      const hostname = Constants.expoConfig.hostUri.split(':')[0];
      if (hostname && hostname !== 'localhost') return hostname;
    }
    if (Constants.manifest2?.extra?.expoGo?.debuggerHost) {
      const hostname = Constants.manifest2.extra.expoGo.debuggerHost.split(':')[0];
      if (hostname && hostname !== 'localhost') return hostname;
    }
    if ((Constants as any).manifest?.debuggerHost) {
      const hostname = (Constants as any).manifest.debuggerHost.split(':')[0];
      if (hostname && hostname !== 'localhost') return hostname;
    }
  } catch {}
  return null;
};

// Production backend URL (set via eas.json env or EXPO_PUBLIC_API_URL).
// A custom domain rather than the Render hostname, so the backend can move
// region or provider without shipping a binary. holo-fridge-backend.onrender.com
// must stay reachable regardless: builds already in the field are pinned to it.
const PRODUCTION_API_URL = 'https://api.holofridge.com';
/** Supabase Storage / CDN base for recipe + user images (never rewrite to API origin). */
const IMAGE_CDN_BASE = process.env.EXPO_PUBLIC_IMAGE_CDN_URL?.replace(/\/$/, '') ?? '';

// Get the API URL - use environment variable or detect from dev server
const getApiUrl = (): string => {
  // If explicitly set in env, use it
  if (process.env.EXPO_PUBLIC_API_URL) {
    const envUrl = process.env.EXPO_PUBLIC_API_URL;
    // In dev mode, localhost won't work on physical devices (iOS & Android)
    // Replace with the dev server's LAN hostname so the device can reach the backend
    if (__DEV__ && envUrl.includes('localhost')) {
      const devHostname = getDevHostname();
      if (devHostname) {
        return envUrl.replace('localhost', devHostname);
      }
      // Fallback for Android emulator (10.0.2.2 maps to host loopback)
      if (Platform.OS === 'android') {
        return envUrl.replace('localhost', '10.0.2.2');
      }
    }
    // In production, never use localhost - use deployed backend
    if (!__DEV__ && (envUrl.includes('localhost') || envUrl.includes('192.168.'))) {
      return PRODUCTION_API_URL;
    }
    return envUrl;
  }

  // In production, always use the deployed backend
  if (!__DEV__) {
    return PRODUCTION_API_URL;
  }

  // In development, try to detect the dev server hostname
  const devHostname = getDevHostname();
  if (devHostname) {
    return `http://${devHostname}:${BACKEND_PORT}`;
  }

  // Fallback to localhost (for simulator/web)
  return `http://localhost:${BACKEND_PORT}`;
};

const API_URL = getApiUrl();

// Export API URL for use in image URLs
export const getApiBaseUrl = (): string => API_URL;

// Helper to convert relative image URLs to absolute
export const resolveImageUrl = (url: string | undefined | null): string => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url.includes(' ') ? url.replace(/ /g, '%20') : url;
  }
  // Storage-relative paths (/storage/v1/object/public/...) — serve from CDN, not API origin.
  if (url.startsWith('/storage/') && IMAGE_CDN_BASE) {
    return `${IMAGE_CDN_BASE}${url}`;
  }
  if (url.startsWith('/')) {
    // Legacy recipe photos still on API origin during migration; prefer CDN env when set.
    if (IMAGE_CDN_BASE && url.startsWith('/api/recipe-photos')) {
      return `${IMAGE_CDN_BASE}${url}`;
    }
    return `${API_URL}${url}`;
  }
  return url;
};

/**
 * Widths a render may actually be requested at.
 *
 * Every distinct `width=` value is a separate CDN cache entry, so deriving the
 * width from each layout box — and from whether the device is 2x or 3x — shatters
 * a single photo into dozens of barely-shared objects. Snapping every request
 * onto a short ladder collapses those onto a handful of URLs that many screens
 * and devices share, which is what makes the cache useful on a photo library
 * that never changes. These rungs are also the sizes worth pre-generating at
 * upload time.
 */
const RENDER_WIDTH_LADDER = [320, 480, 720, 1080, 1440];

/**
 * Rounds a desired width up to the next rung. Rounding up rather than to the
 * nearest keeps a render from ever being smaller than the box that displays it,
 * which would upscale and soften the image.
 */
const snapToRenderWidth = (width: number): number =>
  RENDER_WIDTH_LADDER.find((rung) => rung >= width) ??
  RENDER_WIDTH_LADDER[RENDER_WIDTH_LADDER.length - 1];

/**
 * Whether the pre-generated variants (see `backend/src/services/recipeImageVariants.ts`)
 * exist for the whole catalogue yet.
 *
 * The client cannot probe storage, so it addresses variants by string
 * manipulation and a missing object is a broken image rather than a fallback.
 * It therefore only became safe to turn on once the backfill had covered the
 * whole library: 5,925 originals, all ten rungs each, verified by sampling the
 * public CDN. Anything added after that gets its variants at generation time.
 */
export const RECIPE_VARIANTS_READY = true;

/**
 * Path segments of the buckets holding recipe photography, as they appear in a
 * public URL. Anything else — avatars, user uploads — is deliberately absent
 * and keeps its existing behaviour.
 */
const RECIPE_BUCKET_SEGMENTS = [
  '/storage/v1/object/public/Recipes%20Photos/',
  '/storage/v1/object/public/recipe-images/',
];

/**
 * Rewrites a public recipe image URL to the pre-generated variant for a tier
 * and ladder rung, or returns null when the URL is not a recipe image (so the
 * caller can fall back to its previous behaviour).
 *
 * The original object name is carried across untouched, percent-encoding and
 * all. Catalogue filenames are recipe titles containing spaces, `+`, brackets,
 * apostrophes and — in over half the library — a space before the extension, so
 * decoding and re-encoding them risks producing a key that differs by a byte
 * from the one the backfill wrote. Splicing a prefix into the already-encoded
 * string cannot drift; only the extension, which is plain ASCII, is rewritten.
 */
const getRecipeVariantUrl = (
  resolved: string,
  quality: 70 | 90,
  width: number,
): string | null => {
  const segment = RECIPE_BUCKET_SEGMENTS.find((candidate) => resolved.includes(candidate));
  if (!segment) return null;

  const index = resolved.indexOf(segment) + segment.length;
  const head = resolved.slice(0, index);
  const tail = resolved.slice(index);

  // Generated photos carry a `?v=` cache-buster; it belongs after the new name.
  const queryAt = tail.indexOf('?');
  const encodedName = queryAt === -1 ? tail : tail.slice(0, queryAt);
  const query = queryAt === -1 ? '' : tail.slice(queryAt);
  if (!encodedName) return null;

  // A URL that already addresses a variant has to be re-pointed at the tier and
  // rung being asked for, not nested inside a second prefix: splicing one in
  // front of `v1/q90/w320/…` names a key that was never written, and the CDN
  // answers 400 rather than falling back to the original. Callers legitimately
  // hand on a display URL they were given — the recipe chat attachment carries
  // the detail screen's hero URL — so this has to be idempotent.
  const bareName = encodedName.replace(/^v1\/q\d+\/w\d+\//, '');
  if (!bareName) return null;
  // Photos uploaded after the variant backfill (Flow occasion recipes, custom recipes, step photos,
  // collection covers) have no pre-made variants: a variant URL is a 400 and a blank card
  // (27 Nov 2026). They go through on-the-fly rendering instead.
  if (/^(hol-|xmas-|advent\/|films\/|custom\/|steps\/|collections\/)/.test(bareName)) return null;

  const webpName = bareName.replace(/\.[A-Za-z0-9]+$/, '.webp');
  return `${head}v1/q${quality}/w${width}/${webpName}${query}`;
};

/**
 * Returns a smaller, faster-loading variant of a recipe image URL for use in
 * list/card thumbnails. Recipe photos are stored/served at ~1920px, which is far
 * larger than a card needs and is slow to download + decode on Android. This
 * rewrites the request to the target pixel width for CDNs that support on-the-fly
 * resizing (Supabase Storage, Pexels, Unsplash). Unknown hosts are returned
 * unchanged, so it is always safe to call.
 */
export const getThumbnailImageUrl = (
  url: string | undefined | null,
  width = 720,
): string => {
  const resolved = resolveImageUrl(url);
  if (!resolved || !resolved.startsWith('http')) return resolved;

  const renderWidth = snapToRenderWidth(width);

  try {
    // Pre-generated variant: same width and quality the render endpoint was
    // asked for, encoded once at ingest instead of per request.
    if (RECIPE_VARIANTS_READY) {
      const variant = getRecipeVariantUrl(resolved, 70, renderWidth);
      if (variant) return variant;
    }

    // Supabase Storage: use the image transform (render) endpoint.
    // Use resize=contain so the image is scaled DOWN proportionally and the whole
    // photo is preserved (same aspect ratio / framing as the full-size hero).
    // resize=cover (or width-only) crops the width, zooming into the dish.
    if (resolved.includes('/storage/v1/object/public/')) {
      const rendered = resolved.replace(
        '/storage/v1/object/public/',
        '/storage/v1/render/image/public/',
      );
      const sep = rendered.includes('?') ? '&' : '?';
      return `${rendered}${sep}width=${renderWidth}&resize=contain&quality=70`;
    }

    // Pexels & Unsplash: both honour a `w` query param for server-side resizing.
    if (
      resolved.includes('images.pexels.com') ||
      resolved.includes('images.unsplash.com')
    ) {
      if (/[?&]w=\d+/i.test(resolved)) {
        return resolved.replace(/([?&])w=\d+/i, `$1w=${renderWidth}`);
      }
      return `${resolved}${resolved.includes('?') ? '&' : '?'}w=${renderWidth}`;
    }
  } catch {
    return resolved;
  }

  return resolved;
};

// The widest recipe photo we expect to be handed (16:9). Used to work out how
// wide a `resize=contain` render has to be before it is also tall enough.
const WIDEST_SOURCE_ASPECT = 16 / 9;

// Ceiling on a thumbnail request, so an unexpectedly large box can never ask
// the CDN for more than the stored photo is worth. Taken from the ladder's top
// rung so the two cannot drift apart.
const MAX_THUMBNAIL_WIDTH = RENDER_WIDTH_LADDER[RENDER_WIDTH_LADDER.length - 1];

/**
 * Returns a thumbnail sized for a layout box that the image will `cover`, in
 * device pixels.
 *
 * Two things make the obvious `getThumbnailImageUrl(url, boxWidth * scale)`
 * wrong for square/portrait boxes:
 *
 *  - a point is 2–3 device pixels, so a 110pt-wide card needs a 330px image;
 *  - `resize=contain` keeps the photo's aspect ratio, so a `width=W` render of
 *    a landscape photo comes back only W/1.5..W/1.78 tall. Under `cover` the
 *    box height is then the binding dimension, and the image gets upscaled.
 *
 * So the width asked for is whichever of the two box dimensions needs more
 * pixels. Requesting more than the box needs only costs bytes: the render is
 * still the whole photo and the caller still does the cropping, so the framing
 * is unchanged however far the box's real height is from the one passed here.
 */
export const getCoverThumbnailImageUrl = (
  url: string | undefined | null,
  boxWidthPt: number,
  boxHeightPt: number = boxWidthPt,
): string => {
  const widthPx = PixelRatio.getPixelSizeForLayoutSize(boxWidthPt);
  const heightPx = PixelRatio.getPixelSizeForLayoutSize(boxHeightPt);
  const needed = Math.max(widthPx, Math.ceil(heightPx * WIDEST_SOURCE_ASPECT));
  return getThumbnailImageUrl(url, Math.min(needed, MAX_THUMBNAIL_WIDTH));
};

/**
 * Returns a full-resolution, high-quality variant of a recipe image URL for use
 * in hero images (e.g. the recipe detail screen). Unlike the raw stored file —
 * which is decoded/upscaled client-side and looks soft when stretched to full
 * screen width — this asks the CDN to render the photo at the exact display
 * width with near-lossless quality. `resize=contain` keeps the whole photo (no
 * crop / no zoom), and the smaller, device-sized payload also loads faster.
 * Unknown hosts are returned unchanged, so it is always safe to call.
 */
export const getFullImageUrl = (
  url: string | undefined | null,
  width = 1280,
): string => {
  const resolved = resolveImageUrl(url);
  if (!resolved || !resolved.startsWith('http')) return resolved;

  const renderWidth = snapToRenderWidth(width);

  try {
    // Pre-generated variant at the hero tier's quality.
    if (RECIPE_VARIANTS_READY) {
      const variant = getRecipeVariantUrl(resolved, 90, renderWidth);
      if (variant) return variant;
    }

    // Supabase Storage: render at the display width, near-lossless quality.
    if (resolved.includes('/storage/v1/object/public/')) {
      const rendered = resolved.replace(
        '/storage/v1/object/public/',
        '/storage/v1/render/image/public/',
      );
      const sep = rendered.includes('?') ? '&' : '?';
      return `${rendered}${sep}width=${renderWidth}&resize=contain&quality=90`;
    }

    // Pexels & Unsplash: honour the `w` query param for server-side resizing.
    if (
      resolved.includes('images.pexels.com') ||
      resolved.includes('images.unsplash.com')
    ) {
      if (/[?&]w=\d+/i.test(resolved)) {
        return resolved.replace(/([?&])w=\d+/i, `$1w=${renderWidth}`);
      }
      return `${resolved}${resolved.includes('?') ? '&' : '?'}w=${renderWidth}`;
    }
  } catch {
    return resolved;
  }

  return resolved;
};

// Log API URL in development for debugging
if (__DEV__) {
  console.log('🔗 API URL:', API_URL);
  console.log('💡 To override, set EXPO_PUBLIC_API_URL in .env file');
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  message?: string;
  code?: string;
  /**
   * Machine-readable failure code as sent by the server, from either `error`
   * (middlewares) or `code` (controllers). `code` is left exactly as it was so
   * existing callers keep their behaviour.
   */
  errorCode?: string;
  upgradeRequired?: boolean;
  /**
   * The refusal that was toasted, kept whole. Callers that re-raise a failure as
   * an exception need it: `errorCode` alone cannot say which window was spent, so
   * rebuilding the refusal downstream would guess the reset date and contradict
   * the toast the user is already reading.
   */
  limitError?: LimitError;
}

/**
 * Endpoints that already explain a limit/entitlement refusal themselves. The
 * shared toast is skipped for these so the user is not told the same thing twice.
 */
const LOCALLY_HANDLED_LIMIT_ENDPOINTS = [
  // HoloScreen shows its own Voice Mode upgrade prompt on PREMIUM_REQUIRED.
  '/api/voice/tts',
  // The Chef's Table dish page shows its own Premium state (17 Nov).
  '/api/recipes/chefs-table',
];

/**
 * Per-request hints that never leave the client — they are not sent to the
 * server, they only tell this module how to treat the response.
 */
export interface RequestMeta {
  /**
   * This request is a direct answer to a tap, rather than something automatic
   * like a prefetch, an auto-refresh or a mount-time load. Only a tap raises
   * the Premium-feature upsell; spent limits are announced either way (see
   * services/limitErrorToast.ts).
   */
  userAction?: boolean;
  /**
   * Extra request headers, e.g. `Idempotency-Key` on a mutation (Holo upgrade
   * B4.5: every write that creates something carries one). Authorization and
   * Content-Type are set by the client and cannot be overridden here.
   */
  headers?: Record<string, string>;
}

class ApiClient {
  private baseUrl: string;
  private healthCheckCache: { timestamp: number; isHealthy: boolean } | null = null;
  private readonly HEALTH_CHECK_CACHE_MS = 30000; // 30 seconds for healthy status (increased to reduce checks)
  private readonly HEALTH_CHECK_CACHE_UNHEALTHY_MS = 10000; // 10 seconds for unhealthy (increased to reduce retries)
  private healthCheckPromise: Promise<boolean> | null = null; // Deduplicate concurrent calls
  
  // Response cache for GET requests - optimized caching for instant loading
  private responseCache: Map<string, { data: any; timestamp: number; cacheVersion?: number }> = new Map();
  private readonly RESPONSE_CACHE_MS = 120000;
  private readonly RESPONSE_CACHE_MAX_SIZE = 200;
  private currentCacheVersion: number = Date.now();

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  /**
   * Get the base URL for the API
   */
  getBaseUrl(): string {
    return this.baseUrl;
  }
  
  /**
   * Clear response cache (useful for forced refresh)
   */
  clearCache(pattern?: string) {
    if (pattern) {
      // Clear specific cache entries matching pattern
      for (const key of this.responseCache.keys()) {
        if (key.includes(pattern)) {
          this.responseCache.delete(key);
        }
      }
    } else {
      // Clear all cache
      this.responseCache.clear();
    }
  }

  /**
   * Invalidate cache by incrementing version
   * This marks all cached entries as stale
   */
  invalidateCache(): void {
    this.currentCacheVersion = Date.now();
    // Optionally clear all cache entries
    // this.responseCache.clear();
  }

  async checkHealth(): Promise<boolean> {
    const now = Date.now();
    
    // Deduplicate concurrent health checks
    if (this.healthCheckPromise) {
      return this.healthCheckPromise;
    }
    
    // Use cached result if still valid (different TTL for healthy vs unhealthy)
    if (this.healthCheckCache) {
      const cacheAge = now - this.healthCheckCache.timestamp;
      const cacheTTL = this.healthCheckCache.isHealthy 
        ? this.HEALTH_CHECK_CACHE_MS 
        : this.HEALTH_CHECK_CACHE_UNHEALTHY_MS;
      
      if (cacheAge < cacheTTL) {
        return this.healthCheckCache.isHealthy;
      }
    }

    // Create new health check promise
    this.healthCheckPromise = (async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => {
          controller.abort();
        }, 5000); // Reduced to 5 seconds for faster failure detection

        const healthUrl = `${this.baseUrl}/healthcheck`;
        
        if (__DEV__) {
          console.log('🏥 Health check:', healthUrl);
        }

        const response = await fetch(healthUrl, {
          method: 'GET',
          signal: controller.signal,
        });

        clearTimeout(timeoutId);
        const isHealthy = response.ok;
        
        if (__DEV__) {
          console.log(isHealthy ? '✅ Backend is healthy' : `❌ Backend health check failed: ${response.status}`);
        }
        
        this.healthCheckCache = {
          timestamp: Date.now(),
          isHealthy,
        };
        
        return isHealthy;
      } catch (error: any) {
        // Health check failures are expected when backend is unavailable
        // Log as info/warning, not error, to avoid alarming users
        if (__DEV__) {
          const isNetworkError = error?.message?.includes('Network request failed') || 
                                 error?.message?.includes('Failed to fetch') ||
                                 error?.name === 'TypeError';
          
          if (isNetworkError) {
            // Network errors are expected - backend is simply unavailable
            console.log('ℹ️  Backend unavailable (using local storage)');
          } else {
            // Other errors might be worth logging for debugging
            console.warn('⚠️  Backend health check failed:', error.message);
            console.log('💡 Make sure:');
            console.log('   1. Backend server is running: cd backend && npm run dev');
            console.log('   2. Backend is accessible at:', this.baseUrl);
            console.log('   3. If on physical device, check EXPO_PUBLIC_API_URL in frontend/.env');
          }
        }
        
        this.healthCheckCache = {
          timestamp: Date.now(),
          isHealthy: false,
        };
        return false;
      } finally {
        // Clear promise after completion
        this.healthCheckPromise = null;
      }
    })();

    return this.healthCheckPromise;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
    useCache: boolean = true,
    timeoutMs: number = 30000,
    meta: RequestMeta = {}
  ): Promise<ApiResponse<T>> {
    // Check cache for GET requests
    const cacheKey = `${endpoint}:${JSON.stringify(options.headers || {})}`;
    if (options.method === 'GET' && useCache) {
      const cached = this.responseCache.get(cacheKey);
      if (cached) {
        // Check if cache is still valid (TTL and version)
        const isWithinTTL = (Date.now() - cached.timestamp) < this.RESPONSE_CACHE_MS;
        const isVersionValid = !cached.cacheVersion || cached.cacheVersion >= this.currentCacheVersion;
        
        if (isWithinTTL && isVersionValid) {
          // Return cached response immediately
          return { success: true, data: cached.data };
        } else {
          // Remove stale cache entry
          this.responseCache.delete(cacheKey);
        }
      }
    }
    
    // Nothing reaches a model before the user has said it may. The server
    // refuses these routes too (see requireAiConsent in
    // backend/src/middlewares/entitlementMiddleware.ts), and that refusal is the
    // one that counts; this is here so the request never leaves the device in
    // the first place. Consent is a promise about what we send, not only about
    // what we act on, and the round trip would already have sent it.
    //
    // Answered with the same code the server uses, so the caller cannot tell
    // which side refused and does not have to care.
    if (isAiEndpoint(endpoint, options.method) && !(await hasAiConsent())) {
      handleAiConsentRefusal();
      return {
        success: false,
        message: 'AI features are turned off.',
        code: AI_CONSENT_REQUIRED,
        errorCode: AI_CONSENT_REQUIRED,
      };
    }

    // Only idempotent GETs may be safely retried. POST/PUT/PATCH/DELETE are
    // never auto-retried to avoid duplicate writes (e.g. double purchases).
    const isIdempotent = !options.method || options.method === 'GET';
    const maxAttempts = isIdempotent ? 3 : 1;
    let lastErrorMessage = 'Network error';

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const controller = new AbortController();
        // Use custom timeout or default
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

        const response = await fetch(`${this.baseUrl}${endpoint}`, {
          ...options,
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            ...options.headers,
          },
          // Add cache hints for GET requests
          cache: options.method === 'GET' ? 'default' : 'no-cache',
        });

        clearTimeout(timeoutId);

        // Retry transient upstream errors (load-balancer / autoscale churn)
        // for idempotent requests with exponential backoff.
        if ((response.status === 502 || response.status === 503 || response.status === 504)
          && isIdempotent && attempt < maxAttempts) {
          lastErrorMessage = `Server temporarily unavailable (${response.status})`;
          await new Promise(r => setTimeout(r, 200 * 2 ** (attempt - 1) + Math.random() * 100));
          continue;
        }

        // Check if response is JSON before parsing
        const contentType = response.headers.get('content-type');
        let data;

        if (contentType && contentType.includes('application/json')) {
          data = await response.json();
        } else {
          const text = await response.text();
          if (text.trim() === '') {
            // A 204 has no body by definition, so there is nothing to parse and
            // nothing missing — the status is the whole answer. Deleting an
            // account (DELETE /api/users/me) replies this way, and treating it as
            // a broken response told the user their account could not be deleted
            // when it already had been.
            data = {};
          } else {
            try {
              data = JSON.parse(text);
            } catch {
              throw new Error(`Server returned non-JSON response: ${text.substring(0, 100)}`);
            }
          }
        }

        if (!response.ok) {
          // A consent refusal opens the screen rather than raising a toast: the
          // user has not been told no, they have been asked. Handled before the
          // limit parsing below and never added to its code list, so the two
          // never both answer the same failure.
          if (isAiConsentRefusal(data)) {
            handleAiConsentRefusal();
          }

          // Limit/entitlement refusals get a Holo toast here, once, for every
          // caller. The request still resolves as a normal failure, so callers
          // keep settling their own loading state and nothing hangs.
          const limitError = parseLimitError(data);
          if (limitError && !LOCALLY_HANDLED_LIMIT_ENDPOINTS.some(p => endpoint.startsWith(p))) {
            surfaceLimitError(limitError, { userAction: meta.userAction === true });
          }

          return {
            success: false,
            message: data.message || `Server error: ${response.status} ${response.statusText}`,
            code: data.code,
            errorCode: typeof data.error === 'string' ? data.error : data.code,
            upgradeRequired: data.upgradeRequired,
            limitError: limitError ?? undefined,
          };
        }

        void surfaceLimitNotices(response.headers.get(LIMIT_NOTICE_HEADER));

        // Extract data from server response if it exists
        // Server returns { success: true, data: <actual data> }
        const result = {
          success: true,
          data: data.data !== undefined ? data.data : data,
        };

        // Cache successful GET responses
        if (options.method === 'GET' && useCache) {
          // Get cache version from response header or use current version
          const responseCacheVersion = response.headers.get('X-Cache-Version');
          const cacheVersion = responseCacheVersion ? parseInt(responseCacheVersion, 10) : this.currentCacheVersion;

          if (this.responseCache.size >= this.RESPONSE_CACHE_MAX_SIZE) {
            const oldestKey = this.responseCache.keys().next().value;
            if (oldestKey !== undefined) this.responseCache.delete(oldestKey);
          }
          this.responseCache.set(cacheKey, {
            data: result.data,
            timestamp: Date.now(),
            cacheVersion,
          });
        }

        return result;
      } catch (error: any) {
        if (error.name === 'AbortError') {
          lastErrorMessage = 'Request timed out. Please check your connection and try again.';
        } else if (error.message?.includes('Network request failed')) {
          lastErrorMessage = 'Unable to connect to the server. Please ensure the backend server is running and check your network connection.';
        } else if (error.message) {
          lastErrorMessage = error.message;
        }

        // Retry transient network/timeout errors for idempotent requests.
        const isTransient = error.name === 'AbortError'
          || !!error.message?.includes('Network request failed');
        if (isIdempotent && isTransient && attempt < maxAttempts) {
          await new Promise(r => setTimeout(r, 200 * 2 ** (attempt - 1) + Math.random() * 100));
          continue;
        }

        return {
          success: false,
          message: lastErrorMessage,
        };
      }
    }

    return {
      success: false,
      message: lastErrorMessage,
    };
  }

  async get<T>(endpoint: string, token?: string, useCache: boolean = true, timeoutMs?: number, meta?: RequestMeta): Promise<ApiResponse<T>> {
    // Deduplicate GET requests to prevent duplicate calls
    const dedupeKey = getDedupeKey(endpoint, { token: token ? 'auth' : 'anon' });
    // Use provided timeout or default (10 seconds for most requests)
    const effectiveTimeout = timeoutMs ?? 10000;
    return dedupeRequest(dedupeKey, () => 
      this.request<T>(endpoint, {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }, useCache, effectiveTimeout, meta)
    );
  }

  async post<T>(
    endpoint: string,
    body: any,
    token?: string,
    timeoutMs?: number,
    meta?: RequestMeta
  ): Promise<ApiResponse<T>> {
    // Invalidate cache on mutations
    this.invalidateCache();
    // Clear relevant cache entries on POST (data might be stale)
    this.clearCache(endpoint.split('?')[0]);
    
    // Use provided timeout or default (10 seconds for most requests)
    const effectiveTimeout = timeoutMs ?? 10000;
    
    return this.request<T>(endpoint, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { ...(meta?.headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    }, false, effectiveTimeout, meta);
  }

  /** Partial update; `meta.headers` carries the Idempotency-Key like `post`. */
  async patch<T>(
    endpoint: string,
    body: any,
    token?: string,
    timeoutMs?: number,
    meta?: RequestMeta
  ): Promise<ApiResponse<T>> {
    this.invalidateCache();
    this.clearCache(endpoint.split('?')[0]);
    return this.request<T>(endpoint, {
      method: 'PATCH',
      body: JSON.stringify(body),
      headers: { ...(meta?.headers ?? {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    }, false, timeoutMs ?? 10000, meta);
  }

  async put<T>(
    endpoint: string,
    body: any,
    token?: string,
    meta?: RequestMeta
  ): Promise<ApiResponse<T>> {
    // Invalidate cache on mutations
    this.invalidateCache();
    // Clear relevant cache entries on PUT (data might be stale)
    this.clearCache(endpoint.split('?')[0]);
    
    return this.request<T>(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body),
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }, false, 30000, meta);
  }

  async delete<T>(endpoint: string, token?: string, meta?: RequestMeta): Promise<ApiResponse<T>> {
    // Invalidate cache on mutations
    this.invalidateCache();
    // Clear relevant cache entries on DELETE (data might be stale)
    this.clearCache(endpoint.split('?')[0]);
    
    return this.request<T>(endpoint, {
      method: 'DELETE',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }, false, 30000, meta);
  }

  /**
   * Create AI Suggestions session
   * Returns sessionId for subsequent next calls
   */
  async createSuggestionSession(
    token?: string,
    options?: { fromPantry?: boolean; tags?: string[] }
  ): Promise<ApiResponse<{ sessionId: string }>> {
    return this.post('/api/recipes/suggestions/session', options || {}, token, 10000);
  }

  /**
   * Get next batch of AI Suggestions (5 new recipes)
   * Must not repeat recipes within the same session
   */
  async getNextSuggestions(
    sessionId: string,
    token?: string,
    count: number = 5
  ): Promise<ApiResponse<{
    items: any[];
    sessionId: string;
    hasMore: boolean;
    totalExcluded: number;
  }>> {
    return this.post('/api/recipes/suggestions/next', { sessionId, count }, token, 30000);
  }
}

export const apiClient = new ApiClient(API_URL);

