/**
 * Three of our own library recipe photos bundled with the app (Mariia, 15 Oct):
 * what an empty Recipes card and an unplanned Meal plan slot show before the
 * For-you rail has loaded, offline, or when the rail is empty for a new user.
 * They are small (320px) copies of library photos, so the first Home a user
 * sees is colourful without a network round-trip.
 */

import type { ImageSourcePropType } from 'react-native';
import type { PlanSlot } from '@/plan/types';

export const BASE_RECIPE_PHOTOS: Readonly<Record<PlanSlot, ImageSourcePropType>> = {
  breakfast: require('@/assets/recipes/base-breakfast.jpg'),
  lunch: require('@/assets/recipes/base-lunch.jpg'),
  dinner: require('@/assets/recipes/base-dinner.jpg'),
};

/** The photo an empty Recipes card shows when no For-you photo is in yet. */
export const BASE_RECIPE_PHOTO: ImageSourcePropType = BASE_RECIPE_PHOTOS.lunch;
