/**
 * The teacher in a pose beside his line (Academy v2, board 3): the figure at
 * 74 pt, no disc, and the same bubble as HoloLine. Lessons with academy_v2 on
 * use this in place of HoloLine; `day` picks the outfit where poseArt.json allows.
 */

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { poseArt, type Pose, type Teacher } from '@/academy/poses';

export const COACH_SIZE = 74;

export function HoloCoach({ pose, teacher = 'holo', line, day }: { pose: Pose; teacher?: Teacher; line: string; day?: number | null }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row} testID="academy-holo-coach">
      <Image
        source={poseArt(teacher, pose, day)}
        style={styles.figure}
        contentFit="contain"
        accessible={false}
        accessibilityIgnoresInvertColors
        testID={`academy-pose-${teacher}-${pose}`}
      />
      <View style={[styles.bubble, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
        <Text style={[styles.text, { color: colors.textSecondary }]}>{line}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.base },
  figure: { width: COACH_SIZE, height: COACH_SIZE },
  bubble: { flexShrink: 1, borderWidth: 1, borderRadius: borderRadius.medium, paddingHorizontal: spacing.base, paddingVertical: spacing.md },
  text: { ...textStyles.body },
});
