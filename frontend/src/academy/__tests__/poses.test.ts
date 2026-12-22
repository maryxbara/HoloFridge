/**
 * Teacher poses (Academy v2 README): which pose each moment shows, the days
 * they run on (every lesson day), who teaches which track, Legram's stand-ins,
 * and the per-pose switches in content/poseArt.json.
 */

jest.mock('@/assets/holo/poses/holo_thinking.png', () => 'holo_thinking');
jest.mock('@/assets/holo/poses/holo_happy.png', () => 'holo_happy');
jest.mock('@/assets/holo/poses/holo_proud.png', () => 'holo_proud');
jest.mock('@/assets/holo/poses/holo_encouraging.png', () => 'holo_encouraging');
jest.mock('@/assets/holo/poses/holo_surprised.png', () => 'holo_surprised');
jest.mock('@/assets/holo/poses/holo_waiting.png', () => 'holo_waiting');
jest.mock('@/assets/holo/poses/legram_thinking.png', () => 'legram_thinking');
jest.mock('@/assets/holo/poses/legram_happy.png', () => 'legram_happy');
jest.mock('@/assets/holo/poses/legram_proud.png', () => 'legram_proud');
jest.mock('@/assets/holo/poses/legram_encouraging.png', () => 'legram_encouraging');
jest.mock('@/assets/holo/poses/legram_surprised.png', () => 'legram_surprised');
jest.mock('@/assets/holo/poses/legram_waiting.png', () => 'legram_waiting');

import config from '../content/poseArt.json';
import { HOLO_OUTFIT_POSES, POSE_CONFIG, poseArt, poseFor, posesOn, teacherFor, type Pose } from '../poses';

describe('poseFor', () => {
  const at = (template: string, correct: boolean | null, combo = 0, brokenRun = 0) => poseFor({ template, correct, combo, brokenRun });

  it('thinks while a question waits, and waits on a mission', () => {
    expect(at('L1', null)).toBe('thinking');
    expect(at('spot', null)).toBe('thinking');
    expect(at('mission', null)).toBe('waiting');
  });

  it('is happy on a right answer and proud from 3 in a row', () => {
    expect(at('L1', true, 1)).toBe('happy');
    expect(at('L1', true, 2)).toBe('happy');
    expect(at('L1', true, 3)).toBe('proud');
    expect(at('match', true, 5)).toBe('proud');
  });

  it('encourages a miss, and is surprised by a miss right after a run of 3 or more', () => {
    expect(at('L1', false, 0, 0)).toBe('encouraging');
    expect(at('L1', false, 0, 2)).toBe('encouraging');
    expect(at('L1', false, 0, 3)).toBe('surprised');
    expect(at('photo', false, 0, 7)).toBe('surprised');
  });
});

describe('posesOn', () => {
  it('runs on every lesson day with academy_v2 on, and never otherwise', () => {
    expect([1, 2, 6, 7, 8, 17, 21].map((d) => posesOn(true, d))).toEqual([true, true, true, true, true, true, true]);
    expect(posesOn(true, 0)).toBe(false);
    expect(posesOn(false, 2)).toBe(false);
    expect(posesOn(false, 10)).toBe(false);
    expect(posesOn(true, null)).toBe(false);
  });
});

describe('teachers', () => {
  it('Legram teaches the nutrition track only', () => {
    expect(teacherFor('nutrition')).toBe('legram');
    for (const track of ['fridge', 'kitchen', 'market', 'save', 'plan']) expect(teacherFor(track)).toBe('holo');
  });

  it('has Holo and Legram art for every pose', () => {
    const poses: Pose[] = ['thinking', 'happy', 'proud', 'encouraging', 'surprised', 'waiting'];
    expect(poses.map((p) => poseArt('holo', p))).toEqual(poses.map((p) => `holo_${p}`));
    expect(poses.map((p) => poseArt('legram', p))).toEqual(poses.map((p) => `legram_${p}`));
  });
});

describe('poseArt.json switches', () => {
  const off = POSE_CONFIG;
  const holoOn = { ...off, holoOutfitPoses: { ...off.holoOutfitPoses, thinking: true } };

  it('ships with outfits off (plain Holo on every day) and Legram on his own surprised and waiting art', () => {
    expect(Object.values(config.holoOutfitPoses).every((v) => v === false)).toBe(true);
    expect(config.legramPoses).toEqual({ surprised: true, waiting: true });
    for (const day of [1, 7, 14, 21]) expect(poseArt('holo', 'thinking', day)).toBe('holo_thinking');
  });

  it("Legram's surprised and waiting fall back to encouraging when switched off", () => {
    const fallback = { ...off, legramPoses: { surprised: false, waiting: false } };
    expect(poseArt('legram', 'surprised', 9, fallback)).toBe('legram_encouraging');
    expect(poseArt('legram', 'waiting', 9, fallback)).toBe('legram_encouraging');
  });

  it('a Holo switch without its outfit art stays plain, and days 1–6 are plain anyway', () => {
    expect(poseArt('holo', 'thinking', 9, holoOn)).toBe('holo_thinking');
    expect(poseArt('holo', 'thinking', 3, holoOn)).toBe('holo_thinking');
  });

  it('every Holo pose switched on has art for all three outfits', () => {
    for (const [pose, on] of Object.entries(config.holoOutfitPoses)) {
      if (on) expect(Object.keys(HOLO_OUTFIT_POSES[pose as Pose] ?? {}).sort()).toEqual(['jacket', 'jacket_cap', 'maitre']);
    }
  });
});
