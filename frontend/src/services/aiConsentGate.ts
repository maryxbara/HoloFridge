/**
 * AI Consent Gate
 *
 * One explicit answer, asked once, before anything the user types or photographs
 * is sent to a model. This module is the only place that knows three things, and
 * everything else asks it:
 *
 *   - which endpoints are AI endpoints (`isAiEndpoint`)
 *   - what the current answer is, wherever it happens to live (`hasAiConsent`)
 *   - what to do when a request is refused for want of it (`handleAiConsentRefusal`)
 *
 * The answer lives in `user_settings.ai_consent_accepted`, since the server
 * refuses AI routes on it and cannot ask the device. There is no guest mode, so
 * without a signed-in user there is no answer and no AI.
 *
 * Deliberately not part of services/limitErrorToast.ts. Everything that module
 * surfaces is news about an allowance the user cannot do anything about right
 * now, so a toast is the whole response. This is a question, and the answer is a
 * screen; putting it in the toast list would reduce it to a notification about
 * something the user was never given the chance to decide.
 */

import { navigate, navigationRef } from '@/navigation/navigationRef';

/**
 * The refusal code, shared with the server (see
 * backend/src/middlewares/entitlementMiddleware.ts `requireAiConsent`). The same
 * code is used for the local gate below so that both refusals arrive at the
 * client's one handler looking identical — the screen the user needs is the same
 * either way, and a caller should not have to know which side turned it down.
 */
export const AI_CONSENT_REQUIRED = 'AI_CONSENT_REQUIRED';

/**
 * The AI endpoints, mirroring exactly what `requireAiConsent` guards on the
 * backend routers. Matched on method and full path rather than by prefix,
 * because on three of these routers the AI endpoints sit alongside deterministic
 * ones that must keep working for someone who declined:
 *
 *   POST /api/scan/item/photo is a model call; /item/barcode is a lookup
 *   POST /api/recipes/:id/image draws an image; GET the same path reads one
 *   POST /api/shopping-list/ai-suggestions is; the rest of that router is not
 *
 * A prefix list would take the whole router with it and break the app for the
 * user who said no, which is the one user this gate exists to serve properly.
 *
 * Endpoints whose *branch* decides — chat, and the three endpoints that reach a
 * model only to embellish a deterministic result — are absent by the same logic
 * taken one step further: the client cannot know which branch the server will
 * take, so guessing here would refuse work that was never going to leave the
 * device. Those are the server's to refuse, and its 403 arrives at the same
 * handler as a local refusal.
 */
const AI_ROUTES: readonly { method: string; pattern: RegExp }[] = [
  // OCR — every door here sends an image to Google Vision except /barcode.
  { method: 'POST', pattern: /^\/api\/ocr\/(product-photo|nutrition-label|receipt|image|product-text)$/ },

  // Scan — vision, in both generations of the endpoint. /item/barcode excluded.
  { method: 'POST', pattern: /^\/api\/scan\/?$/ },
  { method: 'POST', pattern: /^\/api\/scan\/photo$/ },
  { method: 'POST', pattern: /^\/api\/scan\/item$/ },
  { method: 'POST', pattern: /^\/api\/scan\/item\/(photo|receipt|multi-photo)$/ },

  // Voice — transcription, and the endpoints behind the production switches.
  { method: 'POST', pattern: /^\/api\/voice\/(stt|parse-items|tts)$/ },
  { method: 'POST', pattern: /^\/api\/voice\/realtime\/session$/ },
  { method: 'POST', pattern: /^\/api\/voice\/cook-mode\/read-step$/ },

  // Chat, only where the endpoint is model-only. /api/chat, /api/chat/stream
  // and /api/holo-chat/respond all answer non-Premium callers from the
  // deterministic pipeline, so they are left to the server; /plan-swap has no
  // such branch — it is Premium-only and always reaches the model.
  { method: 'POST', pattern: /^\/api\/holo-chat\/plan-swap$/ },

  // Recipes — generation, on-demand translation, image generation.
  { method: 'POST', pattern: /^\/api\/recipes\/(generate|generate-from-query|localize)$/ },
  { method: 'POST', pattern: /^\/api\/recipes\/[^/]+\/image(\/regenerate)?$/ },

  { method: 'POST', pattern: /^\/api\/shopping-list\/(ai-suggestions|dish-ingredients)$/ },

  { method: 'POST', pattern: /^\/api\/gemini\/(generate-recipe|translate-recipe-names)$/ },

  { method: 'POST', pattern: /^\/api\/ai\/holo\/?$/ },
  { method: 'POST', pattern: /^\/api\/ai\/holo\/chat$/ },

  { method: 'POST', pattern: /^\/api\/meal-plans\/generate$/ },
  { method: 'POST', pattern: /^\/api\/meal-plans\/[^/]+\/meals\/[^/]+\/complete$/ },
  { method: 'GET', pattern: /^\/api\/meal-plans\/debug\/budget-ai$/ },
];

/** Does this request reach a model, and so need the user's permission first? */
export function isAiEndpoint(endpoint: string, method: string | undefined): boolean {
  // Query strings and fragments are not part of the route.
  const path = endpoint.split(/[?#]/)[0];
  const verb = (method ?? 'GET').toUpperCase();
  return AI_ROUTES.some((route) => route.method === verb && route.pattern.test(path));
}

/**
 * The stores, read lazily. `useUserStore` and `useAuthStore` both sit above the
 * api client in the import graph, so importing either at module scope would
 * close a cycle — the same reason limitErrorToast.ts reaches for its stores this
 * way.
 */
function getAuthState(): { userId?: string } {
  try {
    const { useAuthStore } = require('@/store/useAuthStore');
    return { userId: useAuthStore.getState().user?.id };
  } catch {
    return {};
  }
}

/**
 * Whether AI may be used right now.
 *
 * Only `true` is a yes. "Never asked" and "declined" both answer false, because
 * neither is consent — the difference between them matters to the copy on the
 * screen, never to whether a request may be sent.
 */
export async function hasAiConsent(): Promise<boolean> {
  const { userId } = getAuthState();

  if (!userId) return false;

  try {
    const { useUserStore } = require('@/store/useUserStore');
    return useUserStore.getState().settings.aiConsentAccepted === true;
  } catch {
    return false;
  }
}

/**
 * Record the user's answer.
 *
 * The server write goes through `PUT /api/users/settings` like every other
 * setting, which is also what stamps `ai_consent_at` — the timestamp is the
 * server's clock on purpose, since a consent record is only worth keeping if the
 * time on it is not the device's to choose.
 *
 * The local store is updated first and regardless of the write. The user has
 * answered; the switch and the gate must reflect that immediately, and a failed
 * sync should not leave them looking at a screen that ignored them. A `true`
 * that failed to reach the server costs one more 403 and one more visit here.
 *
 * Resolves true when the server has the answer.
 */
export async function setAiConsent(accepted: boolean): Promise<boolean> {
  const { userId } = getAuthState();

  try {
    const { useUserStore } = require('@/store/useUserStore');
    useUserStore.getState().updateSettings({ aiConsentAccepted: accepted });
  } catch {
    // Store unavailable; the writes below are still worth attempting.
  }

  if (!userId) return false;

  try {
    const { useAuthStore } = require('@/store/useAuthStore');
    const token = useAuthStore.getState().session?.access_token;
    if (!token) return false;

    // S8: the versioned consent route records which text was answered. The
    // settings PUT stays as the fallback for a server that predates it.
    const { postAiConsent } = require('./consentApi');
    const result = await postAiConsent(accepted);
    if (result.ok) return true;
    const { apiClient } = require('./api');
    const res = await apiClient.put('/api/users/settings', { ai_consent_accepted: accepted }, token);
    return res?.success === true;
  } catch (error) {
    console.warn('[AIConsent] Could not sync consent to the server:', error);
    return false;
  }
}

/** Recognise the refusal, from the local gate or from the server's 403. */
export function isAiConsentRefusal(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const raw = body as Record<string, unknown>;
  return raw.code === AI_CONSENT_REQUIRED || raw.error === AI_CONSENT_REQUIRED;
}

/**
 * Open the consent screen, once, however many requests were refused.
 *
 * A single tap can fan out into several AI calls — the recipe screen asks for
 * suggestions and localisation together — and each of them is refused. Without
 * this the screen would be pushed once per refusal and the user would have to
 * dismiss a stack of them.
 */
export function handleAiConsentRefusal(): void {
  if (navigationRef.isReady() && navigationRef.getCurrentRoute()?.name === 'AIConsent') return;
  navigate('AIConsent');
}
