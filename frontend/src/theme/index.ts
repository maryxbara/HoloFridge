/**
 * Holo Fridge Theme System
 * Centralized theme export
 */

import { colors, getColors, type ColorScheme } from './colors';
import { typography, textStyles } from './typography';
import { spacing, layout } from './spacing';
import { shadows, getShadows } from './shadows';
import { borderRadius } from './borderRadius';

export { colors, getColors };
export type { ColorScheme };
export { typography, textStyles };
export { spacing, layout };
export { shadows, getShadows };
export { borderRadius };

// Don't re-export useTheme here to avoid circular dependency
// Import useTheme directly from '@/hooks/useTheme' where needed

export interface Theme {
  colors: ReturnType<typeof getColors>;
  typography: typeof typography;
  textStyles: typeof textStyles;
  spacing: typeof spacing;
  layout: typeof layout;
  shadows: ReturnType<typeof getShadows>;
  borderRadius: typeof borderRadius;
}

export const createTheme = (scheme: ColorScheme = 'light'): Theme => ({
  colors: getColors(scheme),
  typography,
  textStyles,
  spacing,
  layout,
  shadows: getShadows(scheme),
  borderRadius,
});

