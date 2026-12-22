/**
 * Holo Fridge Typography System
 * Complete typography scale using system fonts
 * iOS: San Francisco (SF Pro)
 * Android: Roboto
 * Web: System default
 */

export const typography = {
  // Using system fonts (San Francisco on iOS, Roboto on Android)
  // System fonts are optimized for each platform and provide the best native experience

  // Font Sizes
  fontSize: {
    display: 48,
    hero: 38,
    h1: 30,
    h2: 24,
    h3: 20,
    bodyLarge: 18,
    body: 16,
    caption: 13,
    micro: 11,
  },

  // Font Weights (system fonts support these weights natively)
  fontWeight: {
    regular: '400' as const,
    medium: '500' as const,
    semiBold: '600' as const,
    bold: '700' as const,
  },

  // Line Heights (140-160% of font size)
  lineHeight: {
    display: 67, // 140% of 48
    hero: 53, // 140% of 38
    h1: 42, // 140% of 30
    h2: 34, // 140% of 24
    h3: 28, // 140% of 20
    bodyLarge: 25, // 140% of 18
    body: 22, // 140% of 16
    caption: 18, // 140% of 13
    micro: 15, // 140% of 11
  },
};

export const textStyles = {
  display: {
    fontSize: typography.fontSize.display,
    fontWeight: typography.fontWeight.bold,
    lineHeight: typography.lineHeight.display,
  },
  hero: {
    fontSize: typography.fontSize.hero,
    fontWeight: typography.fontWeight.bold,
    lineHeight: typography.lineHeight.hero,
  },
  h1: {
    fontSize: typography.fontSize.h1,
    fontWeight: typography.fontWeight.semiBold,
    lineHeight: typography.lineHeight.h1,
  },
  h2: {
    fontSize: typography.fontSize.h2,
    fontWeight: typography.fontWeight.semiBold,
    lineHeight: typography.lineHeight.h2,
  },
  h3: {
    fontSize: typography.fontSize.h3,
    fontWeight: typography.fontWeight.medium,
    lineHeight: typography.lineHeight.h3,
  },
  bodyLarge: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.regular,
    lineHeight: typography.lineHeight.bodyLarge,
  },
  body: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.regular,
    lineHeight: typography.lineHeight.body,
  },
  caption: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.regular,
    lineHeight: typography.lineHeight.caption,
  },
  micro: {
    fontSize: typography.fontSize.micro,
    fontWeight: typography.fontWeight.regular,
    lineHeight: typography.lineHeight.micro,
  },
  // Redesign (7 Oct 2026): card / row / section titles at the size the legacy
  // lists use (Inventory `categoryName`), and chip / link / pill labels — so the
  // v2 blocks sit at the same scale as the screens around them.
  cardTitle: {
    fontSize: 15,
    fontWeight: typography.fontWeight.semiBold,
    lineHeight: 20,
  },
  action: {
    fontSize: 14,
    fontWeight: typography.fontWeight.semiBold,
    lineHeight: 20,
  },
};

