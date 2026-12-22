/**
 * Glassmorphism Style Utilities
 * Apple 2026 style glassmorphic effects for chat UI
 */

import { StyleSheet, Platform } from 'react-native';

export interface GlassmorphicStyle {
  backgroundColor: string;
  borderWidth: number;
  borderColor: string;
  shadowColor: string;
  shadowOffset: { width: number; height: number };
  shadowOpacity: number;
  shadowRadius: number;
  elevation: number;
}

/**
 * Get glassmorphic style based on theme
 */
export function getGlassmorphicStyle(isLight: boolean): GlassmorphicStyle {
  return {
    backgroundColor: isLight
      ? 'rgba(255, 255, 255, 0.4)'
      : 'rgba(0, 0, 0, 0.3)',
    borderWidth: 1,
    borderColor: isLight
      ? 'rgba(255, 255, 255, 0.5)'
      : 'rgba(255, 255, 255, 0.1)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  };
}

/**
 * Get enhanced shadow style for depth
 */
export function getEnhancedShadow() {
  return {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 24,
    // Android: `elevation` on the translucent, rounded, overflow:'hidden' chat
    // bubbles/cards renders as a hard white-box artifact behind the text
    // (a known RN Android bug). The iOS shadow props above are ignored on
    // Android, so dropping elevation there removes the artifact without
    // affecting iOS depth.
    elevation: Platform.OS === 'android' ? 0 : 12,
  };
}

/**
 * Get subtle shadow for inner elements
 */
export function getSubtleShadow() {
  return {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  };
}

/**
 * Get glassmorphic card style
 * On Android use no border so cards match iOS (no grey borders)
 */
export function getGlassmorphicCardStyle(isLight: boolean) {
  const base = getGlassmorphicStyle(isLight);
  const noBorder = Platform.OS === 'android';
  return {
    ...base,
    backgroundColor: isLight
      ? 'rgba(255, 255, 255, 0.85)'
      : base.backgroundColor,
    borderWidth: noBorder ? 0 : base.borderWidth,
    borderColor: noBorder ? 'transparent' : (isLight ? 'rgba(50, 192, 181, 0.2)' : base.borderColor),
    borderRadius: 24,
    overflow: 'hidden' as const,
    ...(noBorder && { elevation: 0 }),
  };
}

/**
 * Light-theme fill and border for chat cards. The card is the brightest layer
 * in the chat so the tinted rows and chips inside it keep their contrast, and a
 * turquoise hairline separates it from the surface on both platforms (Android
 * has no shadow to lean on). Callers keep their own dark-theme surface.
 */
export const CHAT_CARD_SURFACE_LIGHT = {
  backgroundColor: 'rgba(250, 253, 253, 0.98)',
  borderColor: 'rgba(50, 192, 181, 0.4)',
  borderWidth: 1.5,
} as const;

/**
 * Get card style for structured cards inside the chat.
 */
export function getChatCardStyle(isLight: boolean) {
  const base = getGlassmorphicCardStyle(isLight);
  if (!isLight) return base;
  return {
    ...base,
    ...CHAT_CARD_SURFACE_LIGHT,
  };
}

/**
 * Get surface style for Holo's text message bubbles.
 * A pale turquoise wash keeps them on-brand and lighter than the user's own
 * bubbles; the card above stays brighter and carries a stronger hairline, so
 * the layers still read apart without the bubble turning grey.
 */
export function getChatBubbleStyle(isLight: boolean) {
  return {
    backgroundColor: isLight
      ? 'rgba(237, 248, 247, 0.96)'
      : 'rgba(0, 0, 0, 0.25)',
    borderColor: isLight
      ? 'rgba(50, 192, 181, 0.18)'
      : 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
  };
}

/**
 * Get glassmorphic button style
 */
export function getGlassmorphicButtonStyle(isLight: boolean, isPrimary: boolean = false) {
  const base = getGlassmorphicStyle(isLight);
  
  if (isPrimary) {
    return {
      ...base,
      backgroundColor: isLight
        ? '#32C0B5'
        : 'rgba(50, 192, 181, 0.8)',
      borderColor: isLight
        ? '#32C0B5'
        : 'rgba(50, 192, 181, 0.6)',
      borderWidth: 0,
    };
  }
  
  // Secondary button style; on Android no border to match iOS (no grey borders)
  const noBorder = Platform.OS === 'android';
  return {
    ...base,
    backgroundColor: isLight
      ? 'rgba(255, 255, 255, 0.85)'
      : base.backgroundColor,
    borderColor: noBorder ? 'transparent' : (isLight ? 'rgba(50, 192, 181, 0.35)' : base.borderColor),
    borderWidth: noBorder ? 0 : (isLight ? 1.5 : 1),
  };
}

/**
 * Get glassmorphic item style (for list items inside cards)
 * On Android use no border so inner items match iOS (no grey borders)
 */
export function getGlassmorphicItemStyle(isLight: boolean) {
  const noBorder = Platform.OS === 'android';
  const subtle = getSubtleShadow();
  return {
    backgroundColor: isLight
      ? 'rgba(50, 192, 181, 0.08)'
      : 'rgba(255, 255, 255, 0.08)',
    borderWidth: noBorder ? 0 : (isLight ? 1 : 0.5),
    borderColor: noBorder ? 'transparent' : (isLight ? 'rgba(50, 192, 181, 0.15)' : 'rgba(255, 255, 255, 0.05)'),
    borderRadius: 16,
    ...(noBorder ? { elevation: 0 } : subtle),
  };
}
