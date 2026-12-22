/**
 * Holo's suggestion bubbles on the fridge page (10 Oct), the fridge's version
 * of the Shopping List ones (`shopping/redesign.ts`). Built on the device from
 * the counts the hero card already shows; no server, no model.
 *
 * - `pastDate`: products past their date → Review opens the Expiring sheet.
 * - `expiring`: products expiring within `EXPIRING_SOON_DAYS` → Review.
 * - `cook`: a suggested action, find a recipe for what expires first.
 * - `fill`: an empty fridge, add products or scan a receipt.
 *
 * Ids carry the local day so each day brings a fresh red dot; seen and
 * dismissed marks live in the same `BubbleState` the shopping bubbles use.
 */

import { isDismissed, localDay, type BubbleState } from '@/shopping/redesign';

export type FridgeBubbleKind = 'pastDate' | 'expiring' | 'cook' | 'fill';

export interface FridgeBubble {
  id: string;
  kind: FridgeBubbleKind;
  /** Products the sentence counts; 0 for the suggested actions. */
  count: number;
}

export const MAX_FRIDGE_BUBBLES = 3;

/** Order on screen when Holo is tapped, and which one flies out by itself. */
const ORDER: FridgeBubbleKind[] = ['pastDate', 'expiring', 'cook', 'fill'];

const byOrder = (a: FridgeBubble, b: FridgeBubble) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind);

export interface FridgeBubbleInput {
  expiringCount: number;
  expiredCount: number;
  totalItems: number;
}

export function buildFridgeBubbles(input: FridgeBubbleInput, now: Date): FridgeBubble[] {
  const day = localDay(now);
  const out: FridgeBubble[] = [];
  if (input.expiredCount > 0) out.push({ id: `pastDate:${day}`, kind: 'pastDate', count: input.expiredCount });
  if (input.expiringCount > 0) {
    out.push({ id: `expiring:${day}`, kind: 'expiring', count: input.expiringCount });
    out.push({ id: `cook:${day}`, kind: 'cook', count: 0 });
  }
  if (input.totalItems === 0) out.push({ id: `fill:${day}`, kind: 'fill', count: 0 });
  return out.sort(byOrder);
}

/** Up to three bubbles for the tapped state. */
export function tappedFridgeBubbles(all: readonly FridgeBubble[]): FridgeBubble[] {
  return [...all].sort(byOrder).slice(0, MAX_FRIDGE_BUBBLES);
}

/** Red dot: a current bubble the user has not opened and not dismissed. */
export function hasUnseenFridgeBubbles(bubbles: readonly FridgeBubble[], state: BubbleState, now: number): boolean {
  return bubbles.some((b) => state.seen[b.id] == null && !isDismissed(state, b.id, now));
}

/** The one bubble that may fly out today, or null (already shown today, or nothing eligible). */
export function pickDailyFridgeBubble(bubbles: readonly FridgeBubble[], state: BubbleState, now: Date): FridgeBubble | null {
  if (state.lastAutoDay === localDay(now)) return null;
  const t = now.getTime();
  return [...bubbles].filter((b) => !isDismissed(state, b.id, t)).sort(byOrder)[0] ?? null;
}
