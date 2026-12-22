/**
 * Week card (reference `shopping/01-main-week-card.jpg`): the ring, the item
 * count, one summary line and the family line. Replaces the Budget / Family
 * chips and both "Estimated total" rows. Every tap is handed back to the
 * screen, which runs the same handler the old control ran.
 */

import React from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { BudgetRing } from './BudgetRing';

export interface WeekCardFamily {
  text: string;
  active: boolean;
  /** Shows the small gold dot the Family chip had for non-Premium plans. */
  locked: boolean;
  onPress: () => void;
  anchor?: React.ReactNode;
}

export interface WeekCardActual {
  text: string;
  onPress: () => void;
  infoRef?: React.Ref<View>;
  onInfoPress?: () => void;
  infoA11y?: string;
}

export interface ShoppingWeekCardProps {
  ringLabel: string;
  ringSublabel?: string | null;
  ringShare: number;
  ringOver?: boolean;
  ringLoading?: boolean;
  ringA11y: string;
  onRingPress: () => void;
  ringAnchor?: React.ReactNode;
  /** One action under the ring ("Calculate"), with an icon; never inside the ring, where it would shrink. */
  ringCaption?: string | null;
  title: string;
  subline?: string | null;
  actual?: WeekCardActual | null;
  family?: WeekCardFamily | null;
  testID?: string;
}

export const ShoppingWeekCard: React.FC<ShoppingWeekCardProps> = ({
  ringLabel,
  ringSublabel,
  ringShare,
  ringOver,
  ringLoading,
  ringA11y,
  onRingPress,
  ringAnchor,
  ringCaption,
  title,
  subline,
  actual,
  family,
  testID = 'shopping-week-card',
}) => {
  const colors = useTheme().colors;
  return (
    <Card style={styles.card} padding={15}>
      <View style={styles.row} testID={testID}>
        <TouchableOpacity onPress={onRingPress} disabled={ringLoading} activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={ringA11y} testID={`${testID}-ring`}>
          {ringAnchor}
          <BudgetRing share={ringShare} over={ringOver} label={ringLabel} sublabel={ringSublabel} loading={ringLoading} />
          {ringCaption ? (
            <View style={styles.ringCaption} testID={`${testID}-ring-caption`}>
              <Ionicons name="calculator-outline" size={14} color={colors.deepTurquoise} />
              <Text style={[styles.ringCaptionText, { color: colors.deepTurquoise }]} numberOfLines={1}>{ringCaption}</Text>
            </View>
          ) : null}
        </TouchableOpacity>
        <View style={styles.body}>
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          {subline ? <Text style={[styles.subline, { color: colors.textSecondary }]}>{subline}</Text> : null}
          {actual ? (
            <View style={styles.actualRow}>
              <TouchableOpacity onPress={actual.onPress} accessibilityRole="button" style={styles.actualTouch} testID={`${testID}-actual`}>
                <Text style={[styles.subline, { color: colors.textTertiary }]}>{actual.text}</Text>
              </TouchableOpacity>
              {actual.onInfoPress ? (
                <Pressable ref={actual.infoRef} onPress={actual.onInfoPress} hitSlop={8} accessibilityRole="button" accessibilityLabel={actual.infoA11y}>
                  <View style={[styles.info, { borderColor: colors.mintTeal }]}>
                    <Text style={[styles.infoText, { color: colors.mintTeal }]}>i</Text>
                  </View>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {family ? (
            <TouchableOpacity
              onPress={family.onPress}
              accessibilityRole="switch"
              accessibilityState={{ checked: family.active }}
              style={styles.familyRow}
              testID={`${testID}-family`}
            >
              {family.anchor}
              <Ionicons name="person" size={12} color={family.active ? colors.deepTurquoise : colors.mintTeal} />
              <Text style={[styles.family, { color: family.active ? colors.deepTurquoise : colors.textSecondary }]}>{family.text}</Text>
              {family.locked ? <View style={[styles.lockDot, { backgroundColor: colors.gold }]} /> : null}
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </Card>
  );
};

const styles = StyleSheet.create({
  card: { marginBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center' },
  body: { flex: 1, marginLeft: spacing.base },
  ringCaption: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', marginTop: spacing.xs },
  ringCaptionText: { ...textStyles.caption, fontWeight: '600', marginLeft: 4 },
  // The count at the Fridge widget's scale ("28 products": h2 · 700); sublines caption.
  title: { ...textStyles.h2, fontWeight: '700' },
  subline: { ...textStyles.caption, marginTop: 2 },
  actualRow: { flexDirection: 'row', alignItems: 'center' },
  actualTouch: { flexShrink: 1, marginRight: spacing.xs },
  info: { width: 14, height: 14, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  infoText: { fontSize: 9, fontWeight: '700', lineHeight: 11 },
  familyRow: { flexDirection: 'row', alignItems: 'center', minHeight: 22 },
  family: { ...textStyles.caption, marginLeft: spacing.xs, flexShrink: 1 },
  lockDot: { width: 6, height: 6, borderRadius: borderRadius.round, marginLeft: spacing.xs },
});
