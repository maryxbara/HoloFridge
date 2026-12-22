/**
 * Streak flame colours (Mariia, 9 Oct): the app's yellow (`warning`) in dark
 * theme, the "+" button's turquoise in light theme. Used only by streak UI.
 */
import { useTheme } from '@/hooks/useTheme';

/** Lock on a blurred, still-locked recipe photo. */
export const LOCK_ICON = '#FFFFFF';

export interface FlameColors {
  flame: string;
  /** Top and bottom of the flame icon's gradient, around `flame`. */
  light: string;
  deep: string;
  tint: string;
  border: string;
  /** Icon and text on a solid flame fill (the "+" button's icon colour). */
  ink: string;
}

export function flameColors(colors: { scheme: string; warning: string; deepTurquoise: string; glowTurquoise: string; luxuryBlack: string }): FlameColors {
  return colors.scheme === 'light'
    // 19 Nov (Mariia): turquoise in light again, as it was.
    ? { flame: colors.deepTurquoise, light: colors.glowTurquoise, deep: '#1C8A82', tint: 'rgba(50, 192, 181, 0.12)', border: 'rgba(50, 192, 181, 0.45)', ink: colors.luxuryBlack }
    : { flame: colors.warning, light: '#FFF1C9', deep: '#B9862C', tint: 'rgba(245, 193, 86, 0.14)', border: 'rgba(245, 193, 86, 0.4)', ink: colors.luxuryBlack };
}

export function useFlameColors(): FlameColors {
  return flameColors(useTheme().colors as Parameters<typeof flameColors>[0]);
}
