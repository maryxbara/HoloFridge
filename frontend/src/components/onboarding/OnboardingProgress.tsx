/**
 * Three-segment progress bar at the top of the intro and setup steps, with an
 * optional "Skip" on the right (intro) or a back chevron on the left (setup).
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { spacing } from '@/theme';
import { onbType, useOnboardingPalette } from './palette';

interface Props {
  /** 1-based step that is lit, together with every step before it. */
  current: number;
  total: number;
  skipLabel?: string;
  onSkip?: () => void;
  onBack?: () => void;
  backLabel?: string;
}

export const OnboardingProgress: React.FC<Props> = ({ current, total, skipLabel, onSkip, onBack, backLabel }) => {
  const p = useOnboardingPalette();
  return (
    <View style={styles.row} testID="onb-progress">
      {onBack ? (
        <TouchableOpacity
          onPress={onBack}
          hitSlop={12}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          testID="onb-back"
        >
          <Ionicons name="chevron-back" size={22} color={p.muted} />
        </TouchableOpacity>
      ) : (
        <View style={styles.back} />
      )}
      <View style={styles.segments}>
        {Array.from({ length: total }, (_, i) => {
          const on = i < current;
          return (
            <View
              key={i}
              testID={on ? 'onb-segment-on' : 'onb-segment-off'}
              style={[
                styles.segment,
                { backgroundColor: on ? p.progressOn : p.progressOff },
                on && styles.segmentGlow,
              ]}
            />
          );
        })}
      </View>
      {onSkip ? (
        <TouchableOpacity onPress={onSkip} hitSlop={12} style={styles.skip} accessibilityRole="button" testID="onb-skip">
          <Text style={[onbType.link, { color: p.faint }]}>{skipLabel}</Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.skip} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    height: 44,
  },
  back: {
    width: 28,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  segments: {
    flex: 1,
    flexDirection: 'row',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
  },
  segment: {
    flex: 1,
    height: 3,
    borderRadius: 2,
  },
  segmentGlow: {
    shadowColor: '#2EC5B6',
    shadowOpacity: 0.8,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  skip: {
    minWidth: 40,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
});
