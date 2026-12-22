/**
 * Chat v2 surfaces (mockups `docs/mockups/chat`, 9 Oct). One place for the
 * fills the redesigned Holo chat uses so the main chat, the topic chats and the
 * history read as one screen. Turquoise comes from the theme and is spent on
 * primary actions, the user's bubbles and the Holo discs only.
 */
import type { Theme } from '@/theme';

export type ThemeColors = Theme['colors'];

export interface ChatV2Palette {
  /** Card fill and hairline (hero, topic cards, question list, history rows). */
  surface: string;
  surfaceBorder: string;
  /** Holo's answer bubble. */
  holoBubble: string;
  holoBubbleBorder: string;
  /** The user's bubble: turquoise with dark text. */
  userBubble: string;
  userText: string;
  text: string;
  muted: string;
  faint: string;
  /** Emoji boxes, secondary buttons, chips, composer icon buttons. */
  rowSurface: string;
  rowSurfaceStrong: string;
  hairline: string;
  /** The soft turquoise disc behind every Holo picture. */
  disc: string;
  primary: string;
  warn: string;
  warnBorder: string;
  critical: string;
  composer: string;
  composerBorder: string;
  kicker: string;
  /** Text on a turquoise fill. */
  onPrimary: string;
}

export function chatV2Palette(colors: ThemeColors): ChatV2Palette {
  const isLight = colors.scheme === 'light';
  return isLight
    ? {
        surface: 'rgba(255, 255, 255, 0.92)',
        surfaceBorder: 'rgba(0, 0, 0, 0.06)',
        holoBubble: 'rgba(255, 255, 255, 0.95)',
        holoBubbleBorder: 'rgba(0, 0, 0, 0.06)',
        userBubble: colors.deepTurquoise,
        userText: colors.luxuryBlack,
        text: colors.text,
        muted: colors.textTertiary,
        faint: 'rgba(0, 0, 0, 0.35)',
        rowSurface: 'rgba(0, 0, 0, 0.05)',
        rowSurfaceStrong: 'rgba(0, 0, 0, 0.08)',
        hairline: 'rgba(0, 0, 0, 0.06)',
        disc: 'rgba(50, 192, 181, 0.16)',
        primary: colors.deepTurquoise,
        warn: '#C98A00',
        warnBorder: 'rgba(201, 138, 0, 0.35)',
        critical: colors.critical,
        composer: 'rgba(255, 255, 255, 0.95)',
        composerBorder: 'rgba(0, 0, 0, 0.08)',
        kicker: colors.mintTeal,
        onPrimary: colors.luxuryBlack,
      }
    : {
        surface: 'rgba(255, 255, 255, 0.06)',
        surfaceBorder: 'rgba(255, 255, 255, 0.10)',
        holoBubble: 'rgba(24, 24, 24, 0.82)',
        holoBubbleBorder: 'rgba(255, 255, 255, 0.10)',
        userBubble: colors.deepTurquoise,
        userText: colors.luxuryBlack,
        text: colors.text,
        muted: 'rgba(255, 255, 255, 0.62)',
        faint: 'rgba(255, 255, 255, 0.4)',
        rowSurface: 'rgba(255, 255, 255, 0.08)',
        rowSurfaceStrong: 'rgba(255, 255, 255, 0.12)',
        hairline: 'rgba(255, 255, 255, 0.08)',
        disc: 'rgba(50, 192, 181, 0.28)',
        primary: colors.deepTurquoise,
        warn: '#F5C156',
        warnBorder: 'rgba(245, 193, 86, 0.35)',
        critical: colors.critical,
        composer: 'rgba(18, 18, 18, 0.85)',
        composerBorder: 'rgba(255, 255, 255, 0.10)',
        kicker: colors.mintTeal,
        onPrimary: colors.luxuryBlack,
      };
}
