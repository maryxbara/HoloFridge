/**
 * Holo picks the winner — pure flow state machine.
 *
 * Drives the mini-moment: ask → picking → reveal → accept/reject → (re-pick) →
 * close. Kept free of React/React Native so the whole flow is unit-testable and
 * provably network-free. The UI layer owns timing/animation and calls these
 * transitions; the winner is chosen by the local weighted-random helper.
 */

import {
  pickWeightedId,
  type HoloPickWeightInput,
  type WeightedCandidate,
} from './weightedPick';

export type HoloPickPhase = 'ask' | 'picking' | 'reveal' | 'closed';

export interface HoloPickFlowState {
  phase: HoloPickPhase;
  /** Candidate ids still in the running. */
  remaining: string[];
  /** Candidate ids the user rejected. */
  excluded: string[];
  /** Current winner (set in the `reveal` phase). */
  winnerId: string | null;
  /** User accepted the winner. */
  accepted: boolean;
  /** Winner won because it was the last candidate standing. */
  autoWin: boolean;
  /** User said "No" at the ask card. */
  declined: boolean;
}

/** Weights keyed by candidate id, used when resolving a pick. */
export type WeightsById = Record<string, HoloPickWeightInput>;

/** Start the flow on the ask card with the given candidates. */
export function initFlow(candidateIds: string[]): HoloPickFlowState {
  return {
    phase: 'ask',
    remaining: [...candidateIds],
    excluded: [],
    winnerId: null,
    accepted: false,
    autoWin: false,
    declined: false,
  };
}

/** "No" on the ask card — close quietly, nothing changes. */
export function declineFlow(state: HoloPickFlowState): HoloPickFlowState {
  return { ...state, phase: 'closed', declined: true };
}

/** Enter the picking (animation) phase; clears any previous winner. */
export function beginPick(state: HoloPickFlowState): HoloPickFlowState {
  return { ...state, phase: 'picking', winnerId: null };
}

/**
 * Resolve the winner among the remaining candidates and move to reveal.
 * A single remaining candidate wins automatically. `rng` is injectable.
 */
export function resolvePick(
  state: HoloPickFlowState,
  weightsById: WeightsById,
  rng: () => number = Math.random,
): HoloPickFlowState {
  const { remaining, excluded } = state;

  if (remaining.length === 0) {
    return { ...state, phase: 'closed', winnerId: null };
  }

  if (remaining.length === 1) {
    return {
      ...state,
      phase: 'reveal',
      winnerId: remaining[0],
      // Only an "automatic" win when it got here by elimination.
      autoWin: excluded.length > 0,
    };
  }

  const candidates: WeightedCandidate[] = remaining.map((id) => ({
    id,
    weight: weightsById[id] ?? {},
  }));
  const winnerId = pickWeightedId(candidates, rng);

  return { ...state, phase: 'reveal', winnerId, autoWin: false };
}

/**
 * Accept the current winner. Non-destructive: remaining/excluded are untouched
 * so every other candidate stays exactly as it was planned.
 */
export function acceptFlow(state: HoloPickFlowState): HoloPickFlowState {
  if (!state.winnerId) return state;
  return { ...state, accepted: true, phase: 'closed' };
}

/**
 * Reject the current winner: exclude it, then:
 *  - nothing left      → close quietly ("Your call, chef.")
 *  - exactly one left  → it wins automatically, straight to reveal (no re-guess)
 *  - two or more left  → move to picking so Holo re-picks among the rest
 *    (follow with `resolvePick` once the re-pick animation finishes).
 */
export function rejectFlow(state: HoloPickFlowState): HoloPickFlowState {
  if (!state.winnerId) return state;
  const rejected = state.winnerId;
  const remaining = state.remaining.filter((id) => id !== rejected);
  const excluded = [...state.excluded, rejected];

  if (remaining.length === 0) {
    return { ...state, remaining, excluded, winnerId: null, phase: 'closed' };
  }
  if (remaining.length === 1) {
    // Only one candidate left — no need to guess again, it just wins.
    return {
      ...state,
      remaining,
      excluded,
      winnerId: remaining[0],
      autoWin: true,
      phase: 'reveal',
    };
  }
  return { ...state, remaining, excluded, winnerId: null, phase: 'picking' };
}

// ─── Reveal attribution (family plan only) ────────────────────────────────────

export interface HoloPickCandidateMeta {
  id: string;
  title: string;
  /** True for a shared family-plan entry that carries member attribution. */
  isFamily?: boolean;
  memberName?: string | null;
}

export interface HoloPickRevealInfo {
  id: string;
  title: string;
  /**
   * Member whose recipe won — present only when member attribution exists on the
   * winning entry (i.e. a shared family-plan entry). Solo entries resolve to null.
   */
  memberName: string | null;
}

export function getRevealInfo(
  winnerId: string | null,
  candidates: HoloPickCandidateMeta[],
): HoloPickRevealInfo | null {
  if (!winnerId) return null;
  const winner = candidates.find((c) => c.id === winnerId);
  if (!winner) return null;
  const memberName =
    winner.isFamily && winner.memberName ? winner.memberName : null;
  return { id: winner.id, title: winner.title, memberName };
}
