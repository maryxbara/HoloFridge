/**
 * Teacher poses in a lesson (Academy v2, handoff/endless-game README):
 * thinking while a question is shown, happy on a right answer, proud at 3 in
 * a row and when the lesson is done, encouraging on a wrong answer, surprised
 * on a miss right after a run of 3 or more, waiting on a mission.
 *
 * Poses run on every lesson day. Legram teaches nutrition-track lessons, Holo
 * everything else. content/poseArt.json switches art on per pose:
 * - holoOutfitPoses: off, Holo is plain on every day; on, that pose wears the
 *   day's outfit (holoOutfit), from HOLO_OUTFIT_POSES below;
 * - legramPoses: off, Legram shows encouraging for surprised and waiting; on,
 *   his own legram_surprised.png / legram_waiting.png.
 */

import { COMBO_LABEL_FROM } from './answers';
import { holoOutfit, type HoloOutfit } from './outfit';
import config from './content/poseArt.json';

export type Pose = 'thinking' | 'happy' | 'proud' | 'encouraging' | 'surprised' | 'waiting';
export type Teacher = 'holo' | 'legram';

const HOLO: Readonly<Record<Pose, number>> = {
  thinking: require('@/assets/holo/poses/holo_thinking.png'),
  happy: require('@/assets/holo/poses/holo_happy.png'),
  proud: require('@/assets/holo/poses/holo_proud.png'),
  encouraging: require('@/assets/holo/poses/holo_encouraging.png'),
  surprised: require('@/assets/holo/poses/holo_surprised.png'),
  waiting: require('@/assets/holo/poses/holo_waiting.png'),
};

/**
 * Holo's poses in an outfit, by file name holo_<pose>_<outfit>.png. Empty
 * until that art lands; a pose switched on in poseArt.json needs all three.
 */
export const HOLO_OUTFIT_POSES: Readonly<Partial<Record<Pose, Readonly<Record<Exclude<HoloOutfit, 'plain'>, number>>>>> = {};

const LEGRAM_ENCOURAGING = require('@/assets/holo/poses/legram_encouraging.png');
const LEGRAM: Readonly<Record<Pose, number>> = {
  thinking: require('@/assets/holo/poses/legram_thinking.png'),
  happy: require('@/assets/holo/poses/legram_happy.png'),
  proud: require('@/assets/holo/poses/legram_proud.png'),
  encouraging: LEGRAM_ENCOURAGING,
  surprised: require('@/assets/holo/poses/legram_surprised.png'),
  waiting: require('@/assets/holo/poses/legram_waiting.png'),
};

/** Legram beside a lesson line: hands clasped, no raised arms. */
export const LEGRAM_AVATAR: number = LEGRAM.waiting;

export const POSE_CONFIG: { holoOutfitPoses: Record<Pose, boolean>; legramPoses: Record<'surprised' | 'waiting', boolean> } = config;

export const posesOn = (v2: boolean, day: number | null | undefined) => v2 && typeof day === 'number' && day >= 1;

export const teacherFor = (track: string): Teacher => (track === 'nutrition' ? 'legram' : 'holo');

export interface PoseInput {
  template: string;
  /** Null while the question waits for an answer. */
  correct: boolean | null;
  /** Right answers in a row, this one included. */
  combo: number;
  /** The run this miss ended; 0 after a right answer. */
  brokenRun: number;
}

export function poseFor({ template, correct, combo, brokenRun }: PoseInput): Pose {
  if (correct === null) return template === 'mission' ? 'waiting' : 'thinking';
  if (correct) return combo >= COMBO_LABEL_FROM ? 'proud' : 'happy';
  return brokenRun >= COMBO_LABEL_FROM ? 'surprised' : 'encouraging';
}

/** The picture for a pose; `day` picks Holo's outfit where that pose has outfit art switched on. */
export function poseArt(teacher: Teacher, pose: Pose, day?: number | null, cfg = POSE_CONFIG): number {
  if (teacher === 'legram') return pose === 'surprised' || pose === 'waiting' ? (cfg.legramPoses[pose] ? LEGRAM[pose] : LEGRAM_ENCOURAGING) : LEGRAM[pose];
  const outfit = holoOutfit(day ?? 1);
  const dressed = outfit !== 'plain' && cfg.holoOutfitPoses[pose] ? HOLO_OUTFIT_POSES[pose]?.[outfit] : undefined;
  return dressed ?? HOLO[pose];
}
