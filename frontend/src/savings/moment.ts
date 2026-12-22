/**
 * A saving moment: an item used, cooked or frozen on or before its date while
 * it was ending soon. It refreshes Home's savings and, after enough of them,
 * may ask the store for its rating window (useFeedbackStore.requestSavingReview:
 * 3+ moments, at most once per 90 days, expo-store-review).
 *
 * A recipe cooked with three ending items is one moment, not three.
 */

import { refreshSavingsSoon } from './useSavingsStore';

/** Uses closer together than this are one moment. */
const MOMENT_GAP_MS = 10 * 60 * 1000;
let lastMomentAt = 0;

export function onSavingMoment(now: number = Date.now()): void {
  try {
    refreshSavingsSoon();
  } catch {}
  if (now - lastMomentAt < MOMENT_GAP_MS) return;
  lastMomentAt = now;
  try {
    const { requestSavingReview } = require('@/store/useFeedbackStore') as typeof import('@/store/useFeedbackStore');
    requestSavingReview();
  } catch {}
}
