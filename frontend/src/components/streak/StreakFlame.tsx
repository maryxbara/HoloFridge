/**
 * Streak flame pieces (references in `docs/mockups/streak-holo-recipe/`):
 * the pill with the count (Home greeting, Holo's recipes header, Profile
 * avatar) and the round flame (sheet header, week row, unlock card).
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { FlameIcon } from '@/components/streak/FlameIcon';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { useFlameColors } from '@/streak/palette';

export interface FlamePillProps {
  count: number;
  size?: 'small' | 'medium';
  /** Solid background, for sitting on top of a photo or avatar. */
  solid?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  /** Text instead of the bare count ("12 days" on the Profile level card). */
  label?: string;
  /** When set, renders a TourAnchor with this id on the pill (Home header only). */
  tourAnchorId?: string;
}

export const FlamePill: React.FC<FlamePillProps> = ({ count, size = 'small', solid = false, onPress, accessibilityLabel, testID, style, label, tourAnchorId }) => {
  const colors = useTheme().colors;
  const flame = useFlameColors();
  const medium = size === 'medium';
  const body = (
    <View style={[styles.pill, medium ? styles.pillMedium : styles.pillSmall, { backgroundColor: solid ? colors.surface : flame.tint, borderColor: flame.border }, style]}>
      <FlameIcon size={medium ? 16 : 12} />
      <Text style={[medium ? styles.countMedium : styles.countSmall, { color: flame.flame }]}>{label ?? count}</Text>
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </View>
  );
  if (!onPress) {
    return (
      <View accessible accessibilityLabel={accessibilityLabel} testID={testID}>
        {body}
      </View>
    );
  }
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={accessibilityLabel} hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }} testID={testID}>
      {body}
    </TouchableOpacity>
  );
};

export type FlameCircleVariant = 'soft' | 'tinted' | 'solid' | 'dashed' | 'muted';

export interface FlameCircleProps {
  size: number;
  variant?: FlameCircleVariant;
  testID?: string;
}

/**
 * soft: neutral disc with a flame (headers). tinted: done day.
 * solid: today. dashed: a day still to come. muted: a day that was missed.
 */
export const FlameCircle: React.FC<FlameCircleProps> = ({ size, variant = 'soft', testID }) => {
  const colors = useTheme().colors;
  const flame = useFlameColors();
  const light = colors.scheme === 'light';
  const icon = Math.round(size * 0.46);
  const frame: ViewStyle = { width: size, height: size, borderRadius: borderRadius.round };
  const look: ViewStyle =
    variant === 'solid'
      ? { backgroundColor: flame.flame }
      : variant === 'tinted'
      ? { backgroundColor: flame.tint, borderWidth: 1, borderColor: flame.border }
      : variant === 'dashed'
      ? { borderWidth: 1, borderStyle: 'dashed', borderColor: colors.textTertiary }
      : variant === 'muted'
      ? light
        ? { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.divider }
        : { backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.cardBorder }
      : { backgroundColor: colors.card };
  const showIcon = variant === 'soft' || variant === 'tinted' || variant === 'solid';
  return (
    <View style={[styles.circle, frame, look]} testID={testID}>
      {showIcon ? <FlameIcon size={icon} color={variant === 'solid' ? flame.ink : undefined} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.round, borderWidth: 1 },
  pillSmall: { height: 24, paddingHorizontal: spacing.sm, gap: 3 },
  pillMedium: { height: 36, paddingHorizontal: spacing.md, gap: spacing.xs },
  countSmall: { ...textStyles.caption, fontWeight: '700' },
  countMedium: { ...textStyles.body, fontWeight: '600' },
  circle: { alignItems: 'center', justifyContent: 'center' },
});
