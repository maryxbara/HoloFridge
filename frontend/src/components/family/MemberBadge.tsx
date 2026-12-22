/**
 * MemberBadge
 * Shows which family member a product / action belongs to.
 * Renders a small circular avatar (photo when available, otherwise the
 * member's initial) with an optional name label next to it.
 */

import React from 'react';
import { View, Text, Image, StyleSheet, StyleProp, ViewStyle, TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';

interface MemberBadgeProps {
  /** Display name of the family member (used for initial + label). */
  name?: string | null;
  /** Avatar image URL, if the member has uploaded a photo. */
  avatarUrl?: string | null;
  /** Diameter of the avatar circle in px. */
  size?: number;
  /** Show the member's name next to the avatar. */
  showName?: boolean;
  /** Optional style for the wrapping row. */
  style?: StyleProp<ViewStyle>;
  /** Optional style overrides for the name label. */
  nameStyle?: StyleProp<TextStyle>;
}

const getInitial = (name?: string | null): string | null => {
  if (!name) return null;
  const trimmed = name.trim();
  if (!trimmed) return null;
  return trimmed.charAt(0).toUpperCase();
};

export const MemberBadge: React.FC<MemberBadgeProps> = ({
  name,
  avatarUrl,
  size = 20,
  showName = false,
  style,
  nameStyle,
}) => {
  const { colors } = useTheme();
  const initial = getInitial(name);
  const radius = size / 2;

  return (
    <View style={[styles.row, style]}>
      <View
        style={[
          styles.avatar,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: colors.deepTurquoise + '22',
            borderColor: colors.deepTurquoise + '55',
          },
        ]}
      >
        {avatarUrl ? (
          <Image
            source={{ uri: avatarUrl }}
            style={{ width: size, height: size, borderRadius: radius }}
          />
        ) : initial ? (
          <Text style={[styles.initial, { fontSize: size * 0.5, color: colors.deepTurquoise }]}>
            {initial}
          </Text>
        ) : (
          <Ionicons name="person" size={size * 0.6} color={colors.deepTurquoise} />
        )}
      </View>
      {showName && !!name && (
        <Text
          style={[styles.name, { color: colors.textSecondary }, nameStyle]}
          numberOfLines={1}
        >
          {name}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
  },
  initial: {
    fontWeight: '700',
  },
  name: {
    marginLeft: 4,
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
});
