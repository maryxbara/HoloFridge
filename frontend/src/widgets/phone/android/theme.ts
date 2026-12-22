/**
 * Phone-widget palette (13 Oct mockups in `docs/widgets for phone`).
 * Same hex values as `targets/widgets/expo-target.config.js` so Android
 * matches the iOS cards in light and in dark.
 */

export type WidgetScheme = 'light' | 'dark';

export interface WidgetPalette {
  scheme: WidgetScheme;
  bg: `#${string}`;
  ink: `#${string}`;
  muted: `#${string}`;
  accent: `#${string}`;
  warm: `#${string}`;
  tile: `#${string}`;
  onAccent: `#${string}`;
  track: `rgba(${number}, ${number}, ${number}, ${number})`;
  accentSoft: `rgba(${number}, ${number}, ${number}, ${number})`;
  warmSoft: `rgba(${number}, ${number}, ${number}, ${number})`;
}

export const ACCENT = '#40E0D0' as const;
/** The disc Holo stands on in every card corner, both schemes (`holoDisc` on iOS). */
export const HOLO_DISC = '#81C5BC' as const;

const LIGHT: WidgetPalette = {
  scheme: 'light',
  bg: '#FFFFFF',
  ink: '#1A1F1E',
  muted: '#7A8580',
  accent: ACCENT,
  warm: '#D99A2B',
  tile: '#F3F6F5',
  onAccent: '#1A1F1E',
  track: 'rgba(122, 133, 128, 0.22)',
  accentSoft: 'rgba(64, 224, 208, 0.18)',
  warmSoft: 'rgba(217, 154, 43, 0.14)',
};

const DARK: WidgetPalette = {
  scheme: 'dark',
  bg: '#171B1B',
  ink: '#F2F4F3',
  muted: '#96A09B',
  accent: ACCENT,
  warm: '#F2B84B',
  tile: '#232928',
  onAccent: '#1A1F1E',
  track: 'rgba(150, 160, 155, 0.22)',
  accentSoft: 'rgba(64, 224, 208, 0.18)',
  warmSoft: 'rgba(242, 184, 75, 0.14)',
};

export function palette(scheme: WidgetScheme): WidgetPalette {
  return scheme === 'dark' ? DARK : LIGHT;
}

/** 4-cell / medium cards are ≥ 250 dp in app.config.ts. */
export const MEDIUM_MIN_DP = 250;

export function isMedium(width: number): boolean {
  return width >= MEDIUM_MIN_DP;
}
