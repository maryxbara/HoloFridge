/**
 * Colours and type for the first-run screens (docs/mockups/introduction).
 *
 * The mockups are dark; values below are sampled from them. Light mode keeps
 * the same layout and swaps the surfaces for the theme's light tokens. One
 * place, so every first-run screen reads identically.
 */

import { useTheme } from '@/hooks/useTheme';

export const ONB_TURQUOISE = '#2EC5B6';
/** Text on a turquoise fill (CTA, "Cook", the ticked radio). */
export const ONB_ON_TURQUOISE = '#002425';
/** The Holo orb fill; a brand surface, identical in both themes. */
export const ONB_ORB_FILL = '#83C6BB';
export const ONB_ORB_RING = 'rgba(166, 245, 232, 0.28)';

export interface OnboardingPalette {
  isDark: boolean;
  text: string;
  /** Subtitles and option descriptions. */
  muted: string;
  /** Faded wheel rows, "Skip", the hint under the wheel. */
  faint: string;
  kicker: string;
  card: string;
  cardBorder: string;
  divider: string;
  selectedCard: string;
  selectedBorder: string;
  chip: string;
  chipText: string;
  chipSelected: string;
  chipSelectedBorder: string;
  chipSelectedText: string;
  iconTile: string;
  iconTileBorder: string;
  iconTint: string;
  radioBorder: string;
  progressOff: string;
  progressOn: string;
  /** The grey "Use" pill on the intro card. */
  softButton: string;
}

export function useOnboardingPalette(): OnboardingPalette {
  const { colors } = useTheme();
  const isDark = colors.scheme === 'dark';
  if (isDark) {
    return {
      isDark,
      text: '#FFFFFF',
      muted: 'rgba(255, 255, 255, 0.64)',
      faint: 'rgba(255, 255, 255, 0.38)',
      kicker: ONB_TURQUOISE,
      card: 'rgba(255, 255, 255, 0.07)',
      cardBorder: 'rgba(255, 255, 255, 0.08)',
      divider: 'rgba(255, 255, 255, 0.07)',
      selectedCard: 'rgba(46, 197, 182, 0.10)',
      selectedBorder: 'rgba(46, 197, 182, 0.85)',
      chip: 'rgba(255, 255, 255, 0.10)',
      chipText: '#FFFFFF',
      chipSelected: 'rgba(46, 197, 182, 0.18)',
      chipSelectedBorder: 'rgba(46, 197, 182, 0.70)',
      chipSelectedText: '#D6F7F2',
      iconTile: 'rgba(46, 197, 182, 0.12)',
      iconTileBorder: 'rgba(46, 197, 182, 0.30)',
      iconTint: '#8FE3D9',
      radioBorder: 'rgba(255, 255, 255, 0.25)',
      progressOff: 'rgba(255, 255, 255, 0.18)',
      progressOn: ONB_TURQUOISE,
      softButton: 'rgba(255, 255, 255, 0.14)',
    };
  }
  return {
    isDark,
    text: colors.text,
    muted: colors.textTertiary,
    faint: 'rgba(38, 38, 38, 0.38)',
    kicker: colors.deepTurquoise,
    card: colors.card,
    cardBorder: colors.cardBorder,
    divider: colors.divider,
    selectedCard: 'rgba(50, 192, 181, 0.10)',
    selectedBorder: colors.deepTurquoise,
    chip: 'rgba(0, 0, 0, 0.06)',
    chipText: colors.text,
    chipSelected: 'rgba(50, 192, 181, 0.14)',
    chipSelectedBorder: colors.deepTurquoise,
    chipSelectedText: colors.text,
    iconTile: 'rgba(50, 192, 181, 0.12)',
    iconTileBorder: 'rgba(50, 192, 181, 0.30)',
    iconTint: colors.deepTurquoise,
    radioBorder: 'rgba(38, 38, 38, 0.25)',
    progressOff: 'rgba(38, 38, 38, 0.15)',
    progressOn: colors.deepTurquoise,
    softButton: 'rgba(0, 0, 0, 0.08)',
  };
}

/** Type scale measured off the 3x mockups and scaled to a 390pt screen. */
export const onbType = {
  introTitle: { fontSize: 34, lineHeight: 40, fontWeight: '700' as const, letterSpacing: -0.5 },
  setupTitle: { fontSize: 30, lineHeight: 36, fontWeight: '700' as const, letterSpacing: -0.4 },
  pageTitle: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const, letterSpacing: -0.4 },
  subtitle: { fontSize: 17, lineHeight: 24, fontWeight: '400' as const },
  kicker: { fontSize: 12, lineHeight: 16, fontWeight: '600' as const, letterSpacing: 3 },
  sectionLabel: { fontSize: 12, lineHeight: 16, fontWeight: '600' as const, letterSpacing: 2.4 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: '600' as const },
  rowSubtitle: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  chip: { fontSize: 15, lineHeight: 20, fontWeight: '500' as const },
  cta: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const },
  link: { fontSize: 15, lineHeight: 20, fontWeight: '500' as const },
};
