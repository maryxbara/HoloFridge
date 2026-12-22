/**
 * The full-width pill button at the bottom of every first-run screen
 * (turquoise fill, dark label), plus the quiet text link under it on the
 * ready screen ("I'll do it later").
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { spacing } from '@/theme';
import { ONB_ON_TURQUOISE, ONB_TURQUOISE, onbType, useOnboardingPalette } from './palette';

interface CtaProps {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const OnboardingCta: React.FC<CtaProps> = ({ title, onPress, disabled, style, testID }) => (
  <TouchableOpacity
    onPress={onPress}
    disabled={disabled}
    activeOpacity={0.85}
    accessibilityRole="button"
    accessibilityState={{ disabled: !!disabled }}
    style={[styles.cta, disabled && styles.ctaDisabled, style]}
    testID={testID}
  >
    <Text style={[onbType.cta, styles.ctaText]}>{title}</Text>
  </TouchableOpacity>
);

interface LinkProps {
  title: string;
  onPress: () => void;
  testID?: string;
}

export const OnboardingTextLink: React.FC<LinkProps> = ({ title, onPress, testID }) => {
  const p = useOnboardingPalette();
  return (
    <TouchableOpacity onPress={onPress} hitSlop={10} accessibilityRole="button" style={styles.link} testID={testID}>
      <Text style={[onbType.link, { color: p.muted }]}>{title}</Text>
    </TouchableOpacity>
  );
};

/** Bottom area shared by every step: the CTA pinned above the home indicator. */
export const OnboardingFooter: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <View style={styles.footer}>{children}</View>
);

const styles = StyleSheet.create({
  cta: {
    height: 58,
    borderRadius: 29,
    backgroundColor: ONB_TURQUOISE,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  ctaDisabled: {
    opacity: 0.4,
  },
  ctaText: {
    color: ONB_ON_TURQUOISE,
  },
  link: {
    alignSelf: 'center',
    paddingVertical: spacing.md,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.base,
    paddingBottom: spacing.sm,
  },
});
