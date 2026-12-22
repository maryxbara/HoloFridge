/**
 * A badge medal (reference `docs/mockups/profile/profile-tabs-01-progress.jpg`,
 * the four circles under ACHIEVEMENTS): the rim says the rarity — turquoise
 * for common, amber-gold for rare, silver for secret, icy blue for the season.
 * Locked medals have a dashed grey rim; a secret badge not yet earned shows
 * only a question mark.
 */

import React from 'react';
import { StyleSheet, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';

export interface BadgeMedalProps {
  size: number;
  icon: string;
  rim: string;
  earned: boolean;
  hidden?: boolean;
  /** Caption under the medal; omitted when not given. */
  label?: string;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A lighter and a deeper tone of the rim, for the metal ring's sheen. */
function shade(hex: string, amt: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v + (amt > 0 ? (255 - v) * amt : v * amt))));
  return `#${[c(n >> 16), c((n >> 8) & 255), c(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

// Awards in metal (17 Nov 2026, Mariia: "even more lux"): an earned medal is a
// polished ring in its rarity's metal around a deep enamel disc with a soft
// glow; a locked one is a quiet pearl coin, no dashed outline.
export const BadgeMedal: React.FC<BadgeMedalProps> = ({ size, icon, rim, earned, hidden = false, label, onPress, style, testID }) => {
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const iconSize = Math.round(size * 0.34);
  const ring = Math.max(3, Math.round(size * 0.07));
  const inner = size - ring * 2;
  const iconColor = earned ? shade(rim, light ? -0.1 : 0.25) : colors.textTertiary;
  const medal = earned ? (
    <View style={[styles.glow, { width: size, height: size, borderRadius: size / 2, shadowColor: rim, shadowOpacity: light ? 0.35 : 0.55 }]}>
      <LinearGradient colors={[shade(rim, 0.55), rim, shade(rim, -0.35), shade(rim, 0.3)]} locations={[0, 0.35, 0.7, 1]} start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }} style={[styles.center, { width: size, height: size, borderRadius: size / 2 }]}>
        <LinearGradient
          colors={light ? ['#FFFFFF', '#F1EEE7'] : ['#1C2120', '#0B0D0D']}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={[styles.center, { width: inner, height: inner, borderRadius: inner / 2 }]}
        >
          <View style={[StyleSheet.absoluteFill, { borderRadius: inner / 2, borderWidth: 1, borderColor: light ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.08)', margin: 3 }]} />
          {hidden ? <Ionicons name="help-outline" size={iconSize} color={colors.textTertiary} /> : <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={iconSize} color={iconColor} />}
          <LinearGradient colors={['rgba(255,255,255,0.18)', 'rgba(255,255,255,0)']} style={[styles.sheen, { width: inner * 0.8, height: inner * 0.42, borderRadius: inner }]} pointerEvents="none" />
        </LinearGradient>
      </LinearGradient>
    </View>
  ) : (
    <View style={[styles.center, { width: size, height: size, borderRadius: size / 2, borderWidth: 1, borderColor: light ? '#E2DED5' : '#262A29', backgroundColor: light ? '#F6F3ED' : 'rgba(255,255,255,0.025)' }]}>
      {hidden ? <Ionicons name="help-outline" size={iconSize} color={colors.textTertiary} /> : <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={iconSize} color={light ? '#C9C5BB' : '#4A4F4D'} />}
    </View>
  );
  const body = (
    <View style={[styles.wrap, onPress ? null : style]} testID={onPress ? undefined : testID}>
      {medal}
      {label ? (
        <FitText style={[styles.label, { color: earned ? colors.textSecondary : colors.textTertiary }]} numberOfLines={2}>
          {label}
        </FitText>
      ) : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={label} style={style} testID={testID}>
      {body}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  glow: { shadowRadius: 14, shadowOffset: { width: 0, height: 4 } },
  sheen: { position: 'absolute', top: 2 },
  label: { ...textStyles.caption, fontSize: 12, lineHeight: 16, textAlign: 'center', marginTop: spacing.sm },
});
