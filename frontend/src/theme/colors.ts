/**
 * Holo Fridge Color System
 * Complete color tokens for light and dark modes
 */

export const colors = {
  // Primary Colors
  primary: {
    deepTurquoise: '#32C0B5',
    mintTeal: '#7EB7BF',
    glowTurquoise: '#A6F5E8',
  },

  // Luxury Accent Colors (for dark mode)
  luxury: {
    gold: '#FFD700',
    goldLight: '#FFE55C',
    goldDark: '#D4AF37',
    platinum: '#E5E4E2',
    silver: '#C0C0C0',
  },

  // Neutral Palette
  neutral: {
    whiteGlacier: '#FFFFFF',
    cloudGrayLight: '#F5F7FA',
    fogSilver: '#DDE3EA',
    graphiteNight: '#1E1E1E',
    charcoal: '#262626',
    luxuryBlack: '#0A0A0A',
    luxuryCharcoal: '#121212',
    luxuryGray: '#1A1A1A',
  },

  // Functional Colors
  functional: {
    fresh: '#3CCB7F',
    warning: '#F5C156',
    critical: '#FF6B6B',
    info: '#89D3FF',
  },

  // Light Mode
  light: {
    background: '#F5F7FA',
    surface: '#FFFFFF',
    card: 'rgba(255, 255, 255, 0.96)',
    cardBorder: 'rgba(0, 0, 0, 0.06)',
    text: '#262626',
    textSecondary: '#1E1E1E',
    textTertiary: '#6B7280',
    divider: '#DDE3EA',
  },

  // Dark Mode - Luxury Style
  dark: {
    background: '#0A0A0A', // Deep rich black
    surface: '#121212', // Rich charcoal
    card: 'rgba(255, 255, 255, 0.06)', // Subtle glassmorphism
    cardBorder: 'rgba(255, 255, 255, 0.1)', // Elegant border
    text: '#FFFFFF', // Pure white for contrast
    textSecondary: '#F5F5F5', // Bright white for secondary text (improved contrast for accessibility)
    textTertiary: 'rgba(255, 255, 255, 0.55)',
    divider: 'rgba(255, 255, 255, 0.08)', // Subtle dividers
    accent: '#FFD700', // Luxury gold accent
    accentSecondary: 'rgba(255, 215, 0, 0.15)', // Gold glow
  },
};

export type ColorScheme = 'light' | 'dark';

export const getColors = (scheme: ColorScheme = 'light') => {
  return {
    ...colors.primary,
    ...colors.neutral,
    ...colors.functional,
    ...colors.luxury,
    ...(scheme === 'light' ? colors.light : colors.dark),
    scheme,
  };
};

