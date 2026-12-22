/**
 * The kcal ring (S15, Part C2 / C4): eaten over target, turquoise track on
 * the card border colour. Turquoise is allowed here — it is a ring (brand
 * rule). Pure presentation; the numbers come from the kcal store, never a model.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '@/hooks/useTheme';
import { textStyles } from '@/theme';
import { TourAnchor } from '@/features/tour/TourAnchor';

export interface KcalRingProps {
  eaten: number;
  target: number;
  size?: number;
  strokeWidth?: number;
  testID?: string;
  /** When set, renders a TourAnchor with this id on the ring (Home widget only). */
  tourAnchorId?: string;
}

/** 0–1 share of the ring to fill; over-target stays at a full ring. */
export function ringShare(eaten: number, target: number): number {
  if (!Number.isFinite(eaten) || !Number.isFinite(target) || target <= 0) return 0;
  return Math.max(0, Math.min(1, eaten / target));
}

export const KcalRing: React.FC<KcalRingProps> = ({ eaten, target, size = 84, strokeWidth = 8, testID, tourAnchorId }) => {
  const colors = useTheme().colors;
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const share = ringShare(eaten, target);
  return (
    <View style={{ width: size, height: size }} testID={testID} accessibilityLabel={`${Math.round(eaten)} / ${Math.round(target)} kcal`}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.cardBorder} strokeWidth={strokeWidth} fill="none" />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={colors.deepTurquoise}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - share)}
          rotation={-90}
          origin={`${size / 2}, ${size / 2}`}
        />
      </Svg>
      <View style={styles.center} pointerEvents="none">
        <Text style={[styles.eaten, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
          {Math.round(eaten)}
        </Text>
        <Text style={[styles.target, { color: colors.textTertiary }]} numberOfLines={1}>
          / {Math.round(target)}
        </Text>
      </View>
      {tourAnchorId ? <TourAnchor id={tourAnchorId} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  eaten: { ...textStyles.body, fontWeight: '700' },
  target: { ...textStyles.micro },
});
