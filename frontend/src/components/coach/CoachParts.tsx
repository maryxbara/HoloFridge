/**
 * Building blocks for the Coach space, made only of existing pieces: Card,
 * the Academy widget text styles and the round turquoise action of the
 * Academy trainer card. No new visual tokens.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';

export const GO = 44;

export function CoachCard({ eyebrow, children, testID }: { eyebrow?: string; children: React.ReactNode; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={parts.wrap} testID={testID}>
      <Card padding={spacing.base}>
        {eyebrow ? <Text style={[parts.eyebrow, { color: colors.textTertiary }]}>{eyebrow.toUpperCase()}</Text> : null}
        {children}
      </Card>
    </View>
  );
}

export function CoachRow({ icon, title, sub, right, onPress, testID }: { icon?: keyof typeof Ionicons.glyphMap; title: string; sub?: string | null; right?: React.ReactNode; onPress?: () => void; testID?: string }) {
  const { colors } = useTheme();
  const body = (
    <View style={parts.row}>
      {icon ? <Ionicons name={icon} size={20} color={colors.textSecondary} /> : null}
      <View style={parts.body}>
        <Text style={[parts.title, { color: colors.text }]} numberOfLines={2}>
          {title}
        </Text>
        {sub ? <Text style={[parts.sub, { color: colors.textSecondary }]}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
  if (!onPress) return <View style={parts.rowWrap} testID={testID}>{body}</View>;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={parts.rowWrap} accessibilityRole="button" accessibilityLabel={[title, sub].filter(Boolean).join(', ')} testID={testID}>
      {body}
    </TouchableOpacity>
  );
}

/** `small`: the outlined pill that sits in a card header or at the end of a row. */
export function CoachAction({ label, onPress, secondary, small, disabled, testID }: { label: string; onPress: () => void; secondary?: boolean; small?: boolean; disabled?: boolean; testID?: string }) {
  const { colors } = useTheme();
  const outlined = secondary || small;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.85}
      style={[small ? parts.small : parts.button, outlined ? { borderWidth: 1, borderColor: colors.cardBorder } : { backgroundColor: colors.deepTurquoise }, disabled ? parts.disabled : null]}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      hitSlop={small ? { top: 4, bottom: 4, left: 4, right: 4 } : undefined}
      testID={testID}
    >
      <Text style={[small ? parts.smallText : parts.buttonText, { color: outlined ? colors.text : colors.luxuryBlack }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

export function CoachPill({ label, testID }: { label: string; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[parts.pill, { borderColor: colors.cardBorder }]} testID={testID}>
      <Text style={[parts.pillText, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

export const parts = StyleSheet.create({
  wrap: { marginBottom: spacing.base },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, marginBottom: spacing.sm },
  rowWrap: { paddingVertical: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  body: { flex: 1 },
  title: { ...textStyles.body, fontWeight: '600' },
  heading: { ...textStyles.cardTitle },
  sub: { ...textStyles.caption, marginTop: 2 },
  text: { ...textStyles.body },
  buttons: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  button: { flex: 1, height: GO, borderRadius: GO / 2, alignItems: 'center', justifyContent: 'center' },
  buttonText: { ...textStyles.body, fontWeight: '600' },
  small: { height: 36, borderRadius: 18, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center' },
  smallText: { ...textStyles.action },
  disabled: { opacity: 0.5 },
  pill: { borderWidth: 1, borderRadius: borderRadius.round, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  pillText: { ...textStyles.caption, fontWeight: '600' },
});
