/**
 * ExpiryRemovableBadge
 *
 * The single shared expiry badge used on every product preview / "review"
 * screen (manual add review, multi-photo & voice scan results, shopping-list →
 * fridge transfer). It shows the formatted expiry date and an attached, subtle
 * remove "×" on its right edge. Tapping "×" removes the expiry for that one
 * product only (the parent screen decides what "removed" means on save).
 *
 * Keeping this in one place guarantees the look, the hit area, and the
 * non-overlap with the product-remove "×" stay identical across all flows on
 * both iOS and Android. The remove control stops event propagation so it never
 * triggers the row's edit/selection tap.
 */

import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StyleProp,
  ViewStyle,
  GestureResponderEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { textStyles } from '@/theme';

// Shared expiry accent (same red used by every preview badge today).
const EXPIRY_COLOR = '#FF6B6B';

interface ExpiryRemovableBadgeProps {
  /** Formatted date label, e.g. "4 Aug". */
  label: string;
  /** Called when the user taps "×" to remove the expiry for this product. */
  onRemove: () => void;
  /** Localized accessibility label for the remove control. */
  removeAccessibilityLabel: string;
  /**
   * Optional tap handler for the date itself (opens the inline date editor on
   * screens that support it). When omitted, the label is not pressable and taps
   * fall through to the parent row (e.g. scan results toggle selection).
   */
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export const ExpiryRemovableBadge: React.FC<ExpiryRemovableBadgeProps> = ({
  label,
  onRemove,
  removeAccessibilityLabel,
  onPress,
  style,
}) => {
  const handleRemove = (e: GestureResponderEvent) => {
    e.stopPropagation();
    onRemove();
  };

  const handlePress = (e: GestureResponderEvent) => {
    e.stopPropagation();
    onPress?.();
  };

  const main = (
    <>
      <Ionicons name="calendar-outline" size={10} color={EXPIRY_COLOR} />
      <Text style={styles.label}>{label}</Text>
    </>
  );

  return (
    <View style={[styles.badge, style]}>
      {onPress ? (
        <TouchableOpacity
          onPress={handlePress}
          style={styles.main}
          activeOpacity={0.7}
        >
          {main}
        </TouchableOpacity>
      ) : (
        <View style={styles.main}>{main}</View>
      )}
      <TouchableOpacity
        onPress={handleRemove}
        style={styles.removeButton}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        accessibilityRole="button"
        accessibilityLabel={removeAccessibilityLabel}
        activeOpacity={0.7}
      >
        <Ionicons name="close" size={11} color={EXPIRY_COLOR} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 8,
    paddingRight: 4,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
    gap: 2,
  },
  main: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  label: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '500',
    color: EXPIRY_COLOR,
  },
  removeButton: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
