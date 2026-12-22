/**
 * Holo picks the winner — public surface for the Plan-page mini-moment.
 */

export { HoloPickModal } from './HoloPickModal';
export type { HoloPickCandidateView } from './HoloPickModal';
export { useHoloPickStore } from './useHoloPickStore';
export {
  computeCandidateWeight,
  pickWeightedId,
  HOLO_PICK_WEIGHTS,
} from './weightedPick';
export type { HoloPickWeightInput, WeightedCandidate } from './weightedPick';
export {
  initFlow,
  declineFlow,
  beginPick,
  resolvePick,
  acceptFlow,
  rejectFlow,
  getRevealInfo,
} from './flow';
export type {
  HoloPickFlowState,
  HoloPickPhase,
  HoloPickCandidateMeta,
  HoloPickRevealInfo,
  WeightsById,
} from './flow';
