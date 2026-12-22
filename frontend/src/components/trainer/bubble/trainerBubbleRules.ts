/**
 * Where a message from the trainer (LEGRAM) shows up as a bubble, and what it
 * says. Pure, so the routing table is testable without a screen.
 *
 *   recipe          → Recipes tab, and that recipe's page
 *   meal_plan       → Meal plan
 *   shopping_items  → Shopping list
 *   product_advice  → that product's page when it is in the fridge, otherwise the Fridge
 *   workout_note    → Home
 *   text            → Home
 *
 * Only trainer messages bubble. A message the user has read, acted on, or seen
 * as a bubble once is handled and never comes back.
 */

import type { TFunction } from 'i18next';
import type { ThreadMessage, ThreadState } from '@/services/trainerApi';
import { cardDayLabel, parseBody } from '../thread/trainerThreadFormat';

export type BubblePlace = 'home' | 'recipes' | 'recipe' | 'mealPlan' | 'shopping' | 'fridge' | 'fridgeItem';

export interface BubblePage {
  place: BubblePlace;
  /** On a recipe page: the recipe shown. */
  recipeId?: string | null;
  /** On a fridge item page: the item's name. */
  itemName?: string | null;
}

/** How long a page is open before its bubble may appear. */
export const BUBBLE_DELAY_MS = 1000;

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/** The fridge item a product advice is about, matched by name either way round. */
export function productInFridge(product: string | null | undefined, fridgeNames: readonly string[]): string | null {
  const p = norm(product);
  if (!p) return null;
  for (const name of fridgeNames) {
    const n = norm(name);
    if (n && (n === p || n.includes(p) || p.includes(n))) return name;
  }
  return null;
}

/** Every page this message belongs on. */
export function pagesFor(message: ThreadMessage, fridgeNames: readonly string[]): BubblePage[] {
  if (message.kind === 'text') return [{ place: 'home' }];
  const body = parseBody(message);
  switch (message.cardType) {
    case 'recipe': {
      const ids = [body.holo_recipe_id, body.recipe_id].filter((v): v is string => typeof v === 'string' && v.length > 0);
      return [{ place: 'recipes' }, ...ids.map((recipeId) => ({ place: 'recipe' as const, recipeId }))];
    }
    case 'meal_plan':
      return [{ place: 'mealPlan' }];
    case 'shopping_items':
      return [{ place: 'shopping' }];
    case 'product_advice': {
      const hit = productInFridge(body.title, fridgeNames);
      return hit ? [{ place: 'fridgeItem', itemName: hit }] : [{ place: 'fridge' }];
    }
    default:
      return [{ place: 'home' }];
  }
}

export function belongsOn(message: ThreadMessage, page: BubblePage, fridgeNames: readonly string[]): boolean {
  return pagesFor(message, fridgeNames).some((p) => {
    if (p.place !== page.place) return false;
    if (p.place === 'recipe') return !!page.recipeId && p.recipeId === page.recipeId;
    if (p.place === 'fridgeItem') return !!page.itemName && norm(p.itemName) === norm(page.itemName);
    return true;
  });
}

export function isUnhandled(message: ThreadMessage, handled: readonly string[]): boolean {
  return message.sender === 'trainer'
    && !message.readAt
    && !message.clientAction
    && !handled.includes(message.btMessageId);
}

/** The newest unhandled trainer message for this page, or null. Nothing after unlink. */
export function pickBubble(
  thread: ThreadState | null,
  handled: readonly string[],
  page: BubblePage,
  fridgeNames: readonly string[],
): ThreadMessage | null {
  if (!thread?.link) return null;
  const messages = thread.messages ?? [];
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m && isUnhandled(m, handled) && belongsOn(m, page, fridgeNames)) return m;
  }
  return null;
}

/** "Anna: a new recipe, Red lentil soup." The trainer's name opens the line. */
export function bubbleLine(t: TFunction, message: ThreadMessage, name: string, language?: string): string {
  const body = parseBody(message);
  const title = body.title?.trim() || '';
  if (message.kind === 'text') return t('trainer.bubble.message', { name, text: body.text?.trim() ?? '' });
  switch (message.cardType) {
    case 'recipe': {
      const day = cardDayLabel(body.day, language);
      if (title && day) return t('trainer.bubble.recipeForDay', { name, day, title });
      return title ? t('trainer.bubble.recipe', { name, title }) : t('trainer.bubble.recipeUntitled', { name });
    }
    case 'meal_plan':
      return title ? t('trainer.bubble.plan', { name, title }) : t('trainer.bubble.planUntitled', { name });
    case 'shopping_items': {
      const items = (body.items ?? []).map((i) => i.name?.trim()).filter((n): n is string => !!n);
      return t('trainer.bubble.items', { name, count: items.length, items: items.slice(0, 3).join(', ') });
    }
    default: {
      const text = body.note?.trim() || body.text?.trim() || title;
      return t('trainer.bubble.message', { name, text });
    }
  }
}
