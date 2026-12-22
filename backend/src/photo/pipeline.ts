/**
 * Upload path → grounded preview, with every gate in one place.
 *
 * Two callers run a meal photo: the photo screen (`routes/photoRoutes.ts`,
 * POST /photo/analyze) and a chat turn that carries a photo
 * (`services/holoPhotoChatService.ts`). Both must refuse in the same way —
 * own path only, AI consent, Premium quota reserved before the model call and
 * released when nothing confirmable came back — so the checks live here and
 * the callers only decide how to present the outcome.
 *
 * A refusal carries the HTTP status and body the photo route has always
 * returned, so the route stays byte-for-byte compatible.
 */

import { supabase as defaultSupabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { hasAiConsent as defaultHasAiConsent } from '../utils/aiConsent.js';
import { isAiCallError } from '../ai/errors.js';
import { mealTotal, type MealEstimate } from '../nutrition/math.js';
import { analyzePhoto, type AnalyzeDeps, type InventoryName } from './analyze.js';
import { previewStore as defaultPreviewStore, newPreviewId, PREVIEW_TTL_SECONDS, type PreviewStore, type StoredPreview } from './previewStore.js';
import { releasePhotoQuota, reservePhotoQuota, type QuotaDeps } from './quota.js';
import { fitBufferForVision } from '../utils/imageProcessor.js';
import { canModifyOthersProduct as defaultCanModify } from '../services/familyInventoryService.js';

export const PHOTO_BUCKET = 'meal-photos';
const SIGNED_URL_TTL_SECONDS = 300;

export interface PhotoPipelineDeps {
  supabase?: any;
  previewStore?: PreviewStore;
  hasAiConsent?: (userId: string) => Promise<boolean>;
  analyze?: typeof analyzePhoto;
  analyzeDeps?: AnalyzeDeps;
  quota?: QuotaDeps;
  now?: () => Date;
  canModifyOthersProduct?: (actorId: string, ownerId: string) => Promise<boolean>;
}

const INVENTORY_LIMIT = 200;

/**
 * Fridge items a plate item may link to: the user's own, then — when the app
 * shows family items — those of accepted family members whose products the
 * user may use up (the consume rule in routes/stockRoutes.ts), so Update fridge
 * never offers a row it would refuse. Empty rows are left out.
 */
export async function photoInventory(
  db: any,
  userId: string,
  includeFamily: boolean,
  canModify: (actorId: string, ownerId: string) => Promise<boolean> = defaultCanModify,
): Promise<InventoryName[]> {
  const usable = (r: any) => r?.id && r?.name && !(Number(r.quantity) <= 0);
  // Sealed before an open remainder, the same order Used Ingredients picks in.
  const sealedFirst = (rows: any[]) => [...rows.filter((r) => r.category !== 'just_used'), ...rows.filter((r) => r.category === 'just_used')];
  const { data: inv } = await db.from('inventory_items').select('id, name, quantity, category').eq('user_id', userId).limit(INVENTORY_LIMIT);
  const own: InventoryName[] = sealedFirst((inv ?? []).filter(usable)).map((r: any) => ({ id: r.id, name: r.name }));
  if (!includeFamily) return own;

  try {
    const { data: groups } = await db.from('family_members').select('family_group_id').eq('user_id', userId).eq('status', 'accepted').limit(5);
    const groupIds = (groups ?? []).map((g: any) => g.family_group_id).filter(Boolean);
    if (groupIds.length === 0) return own;
    const { data: members } = await db.from('family_members').select('user_id').in('family_group_id', groupIds).eq('status', 'accepted');
    const others = [...new Set<string>((members ?? []).map((m: any) => m.user_id).filter((id: string) => id && id !== userId))];
    const allowed: string[] = [];
    for (const id of others) if (await canModify(userId, id)) allowed.push(id);
    if (allowed.length === 0) return own;
    const { data: rows } = await db.from('inventory_items').select('id, name, quantity, category').in('user_id', allowed).limit(INVENTORY_LIMIT);
    return [...own, ...sealedFirst((rows ?? []).filter(usable)).map((r: any) => ({ id: r.id, name: r.name, family: true }))];
  } catch (err) {
    logger.warn({ err: (err as Error)?.name }, 'meal photo family inventory not read');
    return own;
  }
}

/** `tokens_used`: what the photo call read and wrote, when it ran. */
export type PhotoPipelineResult =
  | {
      status: 'ok';
      preview: StoredPreview;
      totals: ReturnType<typeof mealTotal>;
      /** Range and recommended figure for the counted rows; null when none counted. */
      estimate: MealEstimate | null;
      expires_in: number;
      tokens_used: number;
    }
  | { status: 'refused'; http: number; body: Record<string, unknown>; tokens_used?: number };

/**
 * The stored photo as a data URL fitted by `fitBufferForVision`. The app
 * uploads at 1,280 px and the model bills the image by size, so the upload as
 * stored would take most of the photo action's 3,000 tokens. Null when it
 * cannot be read; the photo is then not sent at all.
 */
async function visionSizedPhoto(db: any, path: string): Promise<string | null> {
  try {
    const { data, error } = await db.storage.from(PHOTO_BUCKET).download(path);
    if (error || !data) return null;
    const fitted = await fitBufferForVision(Buffer.from(await data.arrayBuffer()));
    return `data:image/jpeg;base64,${fitted.toString('base64')}`;
  } catch {
    return null;
  }
}

/** `{userId}/{uuid}.jpg`, and only under the caller's own folder. */
export function ownPath(userId: string, path: string): boolean {
  return /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/i.test(path) && path.startsWith(`${userId}/`);
}

export async function analyzeMealPhoto(
  input: { userId: string; path: string; language?: string | null; includeFamily?: boolean },
  deps: PhotoPipelineDeps = {},
): Promise<PhotoPipelineResult> {
  const { userId, path } = input;
  const db = deps.supabase ?? defaultSupabase;
  const store = deps.previewStore ?? defaultPreviewStore();
  const consent = deps.hasAiConsent ?? defaultHasAiConsent;
  const analyze = deps.analyze ?? analyzePhoto;
  const now = deps.now ?? (() => new Date());

  if (!ownPath(userId, path)) {
    return { status: 'refused', http: 400, body: { success: false, code: 'INVALID_PATH', message: 'path must be your own meal-photos object' } };
  }
  if (!(await consent(userId))) {
    return { status: 'refused', http: 403, body: { success: false, code: 'AI_CONSENT_REQUIRED', message: 'AI consent is required for photo meals' } };
  }

  const quota = await reservePhotoQuota(userId, deps.quota);
  if (!quota.allowed) {
    if (quota.reason === 'plan_locked') {
      return { status: 'refused', http: 403, body: { success: false, error: 'feature_locked', featureKey: 'meal.photo', requiredPlan: quota.requiredPlan } };
    }
    if (quota.reason === 'limit_reached') {
      return { status: 'refused', http: 429, body: { success: false, code: 'AI_LIMIT_REACHED', message: 'Your photo limit refreshes soon.', limit: quota.limit, period: quota.period } };
    }
    return { status: 'refused', http: 503, body: { success: false, code: 'PROVIDER_UNAVAILABLE', message: quota.message ?? 'Try again in a minute.' } };
  }
  const planId = quota.planId ?? 'premium';
  const release = () => releasePhotoQuota(userId, planId, deps.quota);

  const { data: signed, error: signErr } = await db.storage.from(PHOTO_BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (signErr || !signed?.signedUrl) {
    await release();
    return { status: 'refused', http: 404, body: { success: false, code: 'PHOTO_NOT_FOUND', message: 'Upload the photo first' } };
  }

  const inventory = await photoInventory(db, userId, input.includeFamily === true, deps.canModifyOthersProduct);
  const imageUrl = await visionSizedPhoto(db, path);
  if (!imageUrl) {
    await release();
    return { status: 'refused', http: 503, body: { success: false, code: 'PROVIDER_UNAVAILABLE', message: 'Try again in a minute.' } };
  }

  let outcome;
  try {
    outcome = await analyze({ userId, imageUrl, inventory, language: input.language ?? null }, deps.analyzeDeps);
  } catch (err) {
    await release();
    if (isAiCallError(err)) {
      logger.warn({ code: err.code }, 'meal photo analyze failed');
    } else {
      logger.error({ err: (err as Error)?.name }, 'meal photo analyze threw');
    }
    return { status: 'refused', http: 503, body: { success: false, code: 'PROVIDER_UNAVAILABLE', message: 'Try again in a minute.' } };
  }

  if (outcome.status === 'not_food') {
    await release();
    return { status: 'refused', http: 422, body: { success: false, code: 'NOT_FOOD', message: "That doesn't look like food." }, tokens_used: outcome.tokens_used };
  }

  const preview: StoredPreview = {
    preview_id: newPreviewId(),
    user_id: userId,
    photo_path: path,
    created_at: now().toISOString(),
    model: outcome.model,
    items: outcome.items,
  };
  await store.save(preview);

  return { status: 'ok', preview, totals: outcome.totals, estimate: outcome.estimate ?? null, expires_in: PREVIEW_TTL_SECONDS, tokens_used: outcome.tokens_used };
}
