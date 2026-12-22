/**
 * One photo per 21-day path node (16 Nov, Mariia: the path as in the mockups).
 * Taken from the V3 lesson covers closest to each day (bundled, 360 px webp),
 * so the path shows them at once, offline too.
 */

import type { ImageSourcePropType } from 'react-native';

const COVERS: Record<string, ImageSourcePropType> = {
  'u1.d1.fill': require('@/assets/academy/days/u1_d1_fill.webp'),
  'u1.d2.meet': require('@/assets/academy/days/u1_d2_meet.webp'),
  'u1.d2.sort': require('@/assets/academy/days/u1_d2_sort.webp'),
  'u1.d3.cook': require('@/assets/academy/days/u1_d3_cook.webp'),
  'u1.d4.list': require('@/assets/academy/days/u1_d4_list.webp'),
  'u1.d5.rescue': require('@/assets/academy/days/u1_d5_rescue.webp'),
  'u1.d6.shelf': require('@/assets/academy/days/u1_d6_shelf.webp'),
  'u1.d7.egg': require('@/assets/academy/days/u1_d7_egg.webp'),
  'u1.d7.video': require('@/assets/academy/days/u1_d7_video.webp'),
  'u1.test': require('@/assets/academy/days/u1_test.webp'),
  'u2.d8.oil': require('@/assets/academy/days/u2_d8_oil.webp'),
  'u2.d9.onion': require('@/assets/academy/days/u2_d9_onion.webp'),
  'u2.d10.protein': require('@/assets/academy/days/u2_d10_protein.webp'),
  'u2.d11.waste': require('@/assets/academy/days/u2_d11_waste.webp'),
  'u2.d11.video': require('@/assets/academy/days/u2_d11_video.webp'),
  'u2.d12.sauce': require('@/assets/academy/days/u2_d12_sauce.webp'),
  'u2.d13.plan': require('@/assets/academy/days/u2_d13_plan.webp'),
  'u2.d14.cook': require('@/assets/academy/days/u2_d14_cook.webp'),
  'u2.d14.video': require('@/assets/academy/days/u2_d14_video.webp'),
  'u2.test': require('@/assets/academy/days/u2_test.webp'),
  'u3.d15.audit': require('@/assets/academy/days/u3_d15_audit.webp'),
  'u3.d16.three': require('@/assets/academy/days/u3_d16_three.webp'),
  'u3.d17.plate': require('@/assets/academy/days/u3_d17_plate.webp'),
  'u3.d18.dough': require('@/assets/academy/days/u3_d18_dough.webp'),
  'u3.d19.nobuy': require('@/assets/academy/days/u3_d19_nobuy.webp'),
  'u3.d20.prep': require('@/assets/academy/days/u3_d20_prep.webp'),
  'u3.d21.dish': require('@/assets/academy/days/u3_d21_dish.webp'),
  'u3.d21.video': require('@/assets/academy/days/u3_d21_video.webp'),
  'u3.test': require('@/assets/academy/days/u3_test.webp'),
};

/** The node's photo, or null for an id the path does not have. */
export function dayCover(nodeId: string): ImageSourcePropType | null {
  return COVERS[nodeId] ?? null;
}

export const DAY_COVER_IDS = Object.keys(COVERS);
