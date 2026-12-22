import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { typography } from '@/theme/typography';
import { trainerInitials } from '@/components/trainer/thread/trainerThreadFormat';

type Props = {
  name: string | null | undefined;
  size: number;
  /** A 10 pt dot on the ring's top-right: there is something unread. */
  unread?: boolean;
  testID?: string;
};

/** The trainer's initials in a thin turquoise ring (Coach Line chat header and Home Coach card). */
export const TrainerAvatar: React.FC<Props> = ({ name, size, unread = false, testID }) => {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.ring, { width: size, height: size, borderRadius: size / 2, borderColor: colors.deepTurquoise }]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Text style={[styles.initials, { color: colors.text, fontSize: Math.round(size * 0.32) }]}>{trainerInitials(name)}</Text>
      {unread ? (
        <View
          testID={testID ? `${testID}-dot` : undefined}
          style={[styles.dot, { backgroundColor: colors.deepTurquoise, borderColor: colors.background }]}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  ring: { borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  initials: { fontWeight: typography.fontWeight.semiBold, letterSpacing: 0.5 },
  dot: { position: 'absolute', top: 0, right: 0, width: 10, height: 10, borderRadius: 5, borderWidth: 1.5 },
});
