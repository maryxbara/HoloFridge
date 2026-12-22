/**
 * Image Processing Job
 * Background worker for AI recipe image generation.
 * Moves heavy image generation (~10-40s per image) off the request thread.
 */

import { registerWorker, enqueueJob } from './queue.js';
import { supabase } from '../config/supabase.js';
import { logger } from '../utils/logger.js';
import { generateHoloRecipeImage } from '../services/holoImageService.js';
import { runWithAiUsageContext } from '../utils/aiUsageContext.js';

export const IMAGE_QUEUE = 'image-processing';

export interface ImageJobPayload {
  recipeId: string;
  recipeName: string;
  description: string;
  ingredients: Array<{ name: string; quantity?: number; unit?: string }>;
  mealType?: string;
  variationId: number;
  /**
   * Required, not optional. A job carrying no user is allowed to spend by the
   * guard — that is deliberate for our own cron and CLI runs, and wrong here:
   * this queue exists to move one user's image generation off their request
   * thread, so a payload without them is an unbilled image, not a system task.
   * Optional, it only took one new enqueue site forgetting the field.
   */
  userId: string;
}

async function handleImageJob(data: ImageJobPayload): Promise<void> {
  const { recipeId, recipeName, variationId } = data;
  logger.info({ recipeId, recipeName, variationId }, 'Image generation job started');

  try {
    // Runs on a worker, not in a request, so there is no billing context to
    // inherit — the queue payload carries the user who caused the job and we
    // open one here. Without this the image would generate and cost real money
    // against nobody's budget.
    return await runWithAiUsageContext(
      { userId: data.userId, featureKey: 'recipes.image_generate', origin: 'job' },
      () => generateAndStore(data),
    );
  } catch (err) {
    logger.error({ err, recipeId }, 'Image generation job failed');
    throw err;
  }
}

async function generateAndStore(data: ImageJobPayload): Promise<void> {
  const { recipeId, recipeName, variationId } = data;

  const imageResult = await generateHoloRecipeImage({
    recipeId,
    recipeName,
    description: data.description,
    ingredients: data.ingredients,
    mealType: data.mealType,
    variationId,
  });

  if (variationId === 0 && !imageResult.cached) {
    await supabase
      .from('recipes')
      .update({ image_url: imageResult.imageUrl, updated_at: new Date().toISOString() })
      .eq('id', recipeId);
  }

  logger.info(
    { recipeId, imageUrl: imageResult.imageUrl, cached: imageResult.cached },
    'Image generation job completed',
  );
}

export function registerImageWorker(): void {
  registerWorker<ImageJobPayload>(IMAGE_QUEUE, handleImageJob, { concurrency: 2 });
}

export async function enqueueImageJob(payload: ImageJobPayload): Promise<void> {
  await enqueueJob(IMAGE_QUEUE, payload, {
    jobId: `img:${payload.recipeId}:${payload.variationId}`,
  });
}
