/**
 * Bundled task art (assets/academy/tasks), by the name taskQuestions.json
 * uses. The content check fails on a name with no file unless the task lists
 * it in `waitsFor`; such a task is never sent, and the app hides any task
 * whose art is not here. A delivered file needs its line below and its name
 * taken out of `waitsFor`.
 */

import type { Question } from './lesson';

const IMAGES: Readonly<Record<string, number>> = {
  cover_balanced_plate: require('@/assets/academy/tasks/cover_balanced_plate.jpg'),
  cover_plan_plate: require('@/assets/academy/tasks/cover_plan_plate.jpg'),
  cover_protein_plate: require('@/assets/academy/tasks/cover_protein_plate.jpg'),
  cover_veg_plate: require('@/assets/academy/tasks/cover_veg_plate.jpg'),
  pq_onions_1_pale: require('@/assets/academy/tasks/pq_onions_1_pale.jpg'),
  pq_onions_2_golden: require('@/assets/academy/tasks/pq_onions_2_golden.jpg'),
  pq_onions_3_dark: require('@/assets/academy/tasks/pq_onions_3_dark.jpg'),
  pq_plate_1_balanced: require('@/assets/academy/tasks/pq_plate_1_balanced.jpg'),
  pq_plate_2_pasta: require('@/assets/academy/tasks/pq_plate_2_pasta.jpg'),
  pq_plate_3_meat: require('@/assets/academy/tasks/pq_plate_3_meat.jpg'),
  spot_fridge_fifo: require('@/assets/academy/tasks/spot_fridge_fifo.jpg'),
  spot_fridge_milk_door: require('@/assets/academy/tasks/spot_fridge_milk_door.jpg'),
  spot_fridge_raw_top: require('@/assets/academy/tasks/spot_fridge_raw_top.jpg'),
  spot_stove_pan_handle: require('@/assets/academy/tasks/spot_stove_pan_handle.jpg'),
};

export const taskImage = (name: string): number | null => IMAGES[name] ?? null;

export const TASK_IMAGE_NAMES = Object.keys(IMAGES);

/**
 * False for a task whose picture is not bundled: it is left out, never shown
 * blank. A watch task has no content yet, so only a Preview lesson shows one.
 */
export function taskShown(q: Question, preview = false): boolean {
  switch (q.template) {
    case 'watch':
      return preview;
    case 'photo':
      return q.options.every((o) => taskImage(o.image) !== null);
    case 'spot':
      return taskImage(q.image) !== null;
    case 'build':
      return taskImage(q.cover) !== null;
    default:
      return true;
  }
}
