/**
 * StarRating — accessible 1-5 star selector used by the feedback prompt and
 * the monthly UX questionnaire.
 */

import React, { useCallback } from 'react';
import { View, Pressable, StyleSheet, Platform, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

export interface StarRatingProps {
  value: number;
  onChange: (value: number) => void;
  /** Star glyph size in dp. */
  size?: number;
  /** Fill color for selected stars. */
  color?: string;
  /** Outline color for unselected stars. */
  emptyColor?: string;
  style?: ViewStyle;
}

const STARS = [1, 2, 3, 4, 5];

export const StarRating: React.FC<StarRatingProps> = ({
  value,
  onChange,
  size = 40,
  color = '#FFC53D',
  emptyColor = 'rgba(150,150,150,0.35)',
  style,
}) => {
  const handlePress = useCallback(
    (rating: number) => {
      if (Platform.OS !== 'web') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
      onChange(rating);
    },
    [onChange],
  );

  return (
    <View style={[styles.row, style]} accessibilityRole="adjustable">
      {STARS.map((star) => {
        const filled = star <= value;
        return (
          <Pressable
            key={star}
            onPress={() => handlePress(star)}
            hitSlop={6}
            style={styles.starButton}
            accessibilityRole="button"
            accessibilityLabel={`${star} ${star === 1 ? 'star' : 'stars'}`}
          >
            <Ionicons
              name={filled ? 'star' : 'star-outline'}
              size={size}
              color={filled ? color : emptyColor}
            />
          </Pressable>
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  starButton: {
    padding: 3,
  },
});

export default StarRating;
