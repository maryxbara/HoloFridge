/**
 * Holo Recipe Chat — pure logic
 *
 * Keeping the gating and attachment assembly as pure functions makes the feature
 * trivially testable and keeps the screens thin. None of this touches the chat
 * request/response pipeline itself.
 */

import type { PlanId } from '@/features/subscription/plans';
import { canUseFeature } from '@/features/subscription/entitlements';
import type {
  RecipeChatAttachment,
  RecipeChatContextInput,
  RecipeChatDetails,
} from './types';

/**
 * Whether the current plan may open Holo chat about a recipe.
 *
 * Derived from the existing plan-gating matrix (`chat.premium_holo`), which is
 * allowed for Premium only. Usage counters are intentionally not passed:
 * visibility depends on the PLAN, not on the monthly message cap.
 */
export function canUseHoloRecipeChat(planId: PlanId): boolean {
  return canUseFeature(planId, 'chat.premium_holo').allowed;
}

/**
 * Assemble the attachment that is passed to the Holo chat screen.
 */
export function buildRecipeChatAttachment(params: {
  recipeId: string;
  title: string;
  imageUrl?: string | null;
  context: RecipeChatContextInput;
}): RecipeChatAttachment {
  const details: RecipeChatDetails = {
    servings: params.context.servings ?? null,
    timeMinutes: params.context.timeMinutes ?? null,
    calories: params.context.calories ?? null,
    ingredients: (params.context.ingredients || []).filter(Boolean),
    steps: (params.context.steps || []).filter(Boolean),
  };
  return {
    recipeId: params.recipeId,
    title: params.title,
    imageUrl: params.imageUrl ?? null,
    details,
  };
}