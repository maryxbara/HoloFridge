/**
 * The week card's ring (reference `shopping/01-main-week-card.jpg`): spend over
 * budget, or picked over total when there is no budget. Turquoise is allowed —
 * it is a ring. Pure presentation, same drawing as `KcalRing`.
 */

import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '@/hooks/useTheme';
export interface BudgetRingProps {
  /** 0–1 share of the ring to fill. */
  share: number;
  /** Over budget: the arc turns critical instead of turquoise. */
  over?: boolean;
  label: string;
  sublabel?: string | null;
  loading?: boolean;
  size?: number;
  strokeWidth?: number;
  testID?: string;
}

export const BudgetRing: React.FC<BudgetRingProps> = ({ share, over = false, label, sublabel, loading = false, size = 76, strokeWidth = 8, testID }) => {
  const colors = useTheme().colors;
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const s = Number.isFinite(share) ? Math.max(0, Math.min(1, share)) : 0;
  return (
    <View style={{ width: size, height: size }} testID={testID}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.cardBorder} strokeWidth={strokeWidth} fill="none" />
        {s > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={over ? colors.critical : colors.deepTurquoise}
            strokeWidth={strokeWidth}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={c * (1 - s)}
            rotation={-90}
            origin={`${size / 2}, ${size / 2}`}
          />
        ) : null}
      </Svg>
      <View style={styles.center} pointerEvents="none">
        {loading ? (
          <ActivityIndicator size="small" color={colors.deepTurquoise} />
        ) : (
          <>
            <Text style={[styles.label, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
              {label}
            </Text>
            {sublabel ? (
              <Text style={[styles.sublabel, { color: colors.textTertiary }]} numberOfLines={1} adjustsFontSizeToFit>
                {sublabel}
              </Text>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  label: { fontSize: 18, lineHeight: 22, fontWeight: '700' },
  sublabel: { fontSize: 10, lineHeight: 13 },
});
