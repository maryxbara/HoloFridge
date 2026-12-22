/**
 * Holo Fridge Spacing System
 * Universal spacing scale: 4, 8, 12, 16, 20, 24, 32, 40, 48, 64
 */

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  '2xl': 32,
  '3xl': 40,
  '4xl': 48,
  '5xl': 64,
};

/** 14 Dec 2026: one rhythm between every card and widget on Home (and the fridge page). */
export const HOME_GAP = spacing.base;

export const layout = {
  // Card padding
  cardPadding: spacing.xl, // 24px
  cardPaddingLarge: spacing['2xl'], // 32px

  // Section spacing
  sectionSpacing: spacing['3xl'], // 40px minimum

  // Holo avatar spacing
  holoSpacing: spacing['5xl'], // 64px free space

  // Screen padding
  screenPadding: spacing.base, // 16px
  screenPaddingLarge: spacing.xl, // 24px

  // Component spacing
  componentSpacing: spacing.md, // 12px
  componentSpacingLarge: spacing.xl, // 24px
};

