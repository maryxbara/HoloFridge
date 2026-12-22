/**
 * What a recipe shows while its real photo is missing (25 Nov 2026, Mariia:
 * recipes never use Holo art — only real generated photos). A calm ivory
 * surface with a fine dish mark, so the gap reads as "photo coming", not as a
 * mascot standing in for food.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColorScheme } from 'react-native';

export function NoPhoto({ style, size = 28 }: { style?: StyleProp<ViewStyle>; size?: number }) {
  const isDark = useColorScheme() === 'dark';
  return (
    <View style={[StyleSheet.absoluteFill, styles.box, { backgroundColor: isDark ? '#1C2224' : '#F4F1EA' }, style]}>
      <Ionicons name="restaurant-outline" size={size} color={isDark ? 'rgba(127,216,214,0.45)' : 'rgba(20,110,110,0.35)'} />
    </View>
  );
}

const styles = StyleSheet.create({ box: { alignItems: 'center', justifyContent: 'center' } });
