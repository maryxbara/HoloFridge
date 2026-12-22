/**
 * The quiet pills above the composer ("Make it vegetarian", "Use the lemons
 * too"). Chat v2 shows the newest answer's quick actions here, once, instead of
 * a chip row under every bubble.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { borderRadius, spacing } from '@/theme';
import { useChatV2Palette } from './AnswerPrimitives';

export interface FollowUpChip {
  id: string;
  label: string;
}

interface Props {
  chips: FollowUpChip[];
  onPress: (chip: FollowUpChip) => void;
  testID?: string;
}

export const FollowUpChips: React.FC<Props> = ({ chips, onPress, testID = 'follow-up-chips' }) => {
  const p = useChatV2Palette();
  if (chips.length === 0) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled" testID={testID}>
      {chips.map((chip) => (
        <TouchableOpacity
          key={chip.id}
          onPress={() => onPress(chip)}
          activeOpacity={0.75}
          accessibilityRole="button"
          style={[styles.chip, { backgroundColor: p.rowSurfaceStrong }]}
          testID={`${testID}-${chip.id}`}
        >
          <Text style={[styles.chipText, { color: p.text }]} numberOfLines={1}>
            {chip.label}
          </Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  row: { gap: spacing.sm, paddingVertical: spacing.sm },
  chip: { paddingHorizontal: spacing.base, paddingVertical: spacing.sm + 2, borderRadius: borderRadius.round },
  chipText: { fontSize: 14, fontWeight: '500' },
});
