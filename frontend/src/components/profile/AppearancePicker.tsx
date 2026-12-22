/**
 * Appearance tiles (reference `docs/mockups/profile/profile-tabs-04-settings-scrolled.jpg`):
 * three small previews — Dark, Light, System (half and half) — each a tiny
 * page with two bars and a turquoise dot; the chosen one has a turquoise frame
 * and label.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';

export type Appearance = 'dark' | 'light' | 'system';

export interface AppearancePickerProps {
  value: Appearance;
  onChange: (next: Appearance) => void;
}

const DARK = { page: '#1A1A1A', bar: '#3A3A3A' };
const LIGHT = { page: '#F3F3F1', bar: '#D9D9D6' };

const Preview: React.FC<{ scheme: 'dark' | 'light' | 'system'; accent: string }> = ({ scheme, accent }) => {
  const half = (look: typeof DARK, key: string) => (
    <View key={key} style={[styles.half, { backgroundColor: look.page }]}>
      <View style={[styles.barShort, { backgroundColor: look.bar }]} />
      <View style={[styles.bar, { backgroundColor: look.bar }]} />
      <View style={[styles.bar, { backgroundColor: look.bar }]} />
      <View style={[styles.dot, { backgroundColor: accent }]} />
    </View>
  );
  if (scheme === 'system') {
    return <View style={styles.preview}>{[half(DARK, 'd'), half(LIGHT, 'l')]}</View>;
  }
  return <View style={styles.preview}>{half(scheme === 'dark' ? DARK : LIGHT, scheme)}</View>;
};

export const AppearancePicker: React.FC<AppearancePickerProps> = ({ value, onChange }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const options: Appearance[] = ['dark', 'light', 'system'];
  return (
    <View style={styles.row} testID="appearance-picker">
      {options.map((opt) => {
        const on = opt === value;
        return (
          <TouchableOpacity
            key={opt}
            onPress={() => onChange(opt)}
            activeOpacity={0.8}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={styles.option}
            testID={`appearance-${opt}`}
          >
            <View style={[styles.frame, { borderColor: on ? colors.deepTurquoise : colors.divider }, on ? { shadowColor: colors.deepTurquoise, shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } } : null]}>
              <Preview scheme={opt} accent={colors.deepTurquoise} />
            </View>
            <Text style={[styles.label, { color: on ? colors.deepTurquoise : colors.textSecondary }]}>{t(`profile.${opt}`)}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.base },
  option: { flex: 1, alignItems: 'center' },
  frame: { width: '100%', aspectRatio: 1.15, borderRadius: borderRadius.medium, borderWidth: 1.5, overflow: 'hidden' },
  preview: { flex: 1, flexDirection: 'row' },
  half: { flex: 1, padding: 8, gap: 6 },
  barShort: { height: 5, width: '45%', borderRadius: borderRadius.round },
  bar: { flex: 1, borderRadius: 6 },
  dot: { height: 5, width: '35%', borderRadius: borderRadius.round },
  label: { ...textStyles.caption, fontWeight: '600', marginTop: spacing.sm },
});
