/**
 * ScreenBackground Component
 * Shared gradient + glow backdrop for premium glassmorphic feel
 */

import React from 'react';
import { View, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, RadialGradient, Stop, Circle, Rect } from 'react-native-svg';
import { useTheme } from '@/hooks/useTheme';

/*
 * 25 Nov 2026 (Mariia: "snow in the background in all the app"): the winter
 * mood's quiet snow lives here, behind every screen that uses this backdrop.
 * Loaded defensively so a test without native storage still renders.
 */
/* eslint-disable @typescript-eslint/no-var-requires */
let useWinterSnow: () => boolean = () => false;
let Snow: React.ComponentType | null = null;
try {
  const winter = require('@/season/winter');
  useWinterSnow = () => winter.useWinterOn().snow;
  Snow = require('@/components/season/SnowLayer').SnowLayer;
} catch {
  // No winter in this environment.
}
/* eslint-enable @typescript-eslint/no-var-requires */

type ScreenBackgroundVariant = 'default' | 'hero';

interface ScreenBackgroundProps {
  children: React.ReactNode;
  variant?: ScreenBackgroundVariant;
}

export const ScreenBackground: React.FC<ScreenBackgroundProps> = React.memo(({ children, variant = 'default' }) => {
  const theme = useTheme();
  const isLight = theme.colors.scheme === 'light';
  const snow = useWinterSnow();

  const gradientColors: [string, string, string] = isLight ? ['#F8FBFC', '#F0F5F7', '#ECF2F4'] : ['#0C0F0F', '#0A0B0B', '#0B0E0D']; // 19 Nov (Mariia, design J3 · Halo): near-black graphite

  return (
    <View style={styles.container}>
      <LinearGradient colors={gradientColors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />

      {isLight ? (
        // Light (18 Nov 2026, Mariia: "make it lux premium"; 19 Nov: "a bit colder"): cool porcelain, one soft
        // turquoise light from the top right and a whisper of mint low left.
        // No solid discs: the old 320 pt blobs read as shapes, not light.
        <>
          <Svg pointerEvents="none" width={640} height={640} style={styles.radialLightTop} testID="screen-glow">
            <Defs>
              <RadialGradient id="holoGlowLight" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#7FDCCF" stopOpacity={variant === 'hero' ? 0.32 : 0.24} />
                <Stop offset="0.7" stopColor="#7FDCCF" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={320} cy={320} r={320} fill="url(#holoGlowLight)" />
          </Svg>
          <Svg pointerEvents="none" width={560} height={560} style={styles.radialLightBottom}>
            <Defs>
              <RadialGradient id="holoGlowLightLow" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#CFE7E3" stopOpacity={0.35} />
                <Stop offset="0.7" stopColor="#CFE7E3" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={280} cy={280} r={280} fill="url(#holoGlowLightLow)" />
          </Svg>
        </>
      ) : (
        // 19 Nov (Mariia chose J3 · Halo on the design canvas): graphite, Holo's
        // light top right, one quiet teal pool mid-left, a soft vignette.
        <>
          <Svg pointerEvents="none" width={560} height={560} style={styles.haloTop} testID="screen-glow">
            <Defs>
              <RadialGradient id="holoHaloTop" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#7EDCCF" stopOpacity={variant === 'hero' ? 0.3 : 0.26} />
                <Stop offset="0.7" stopColor="#7EDCCF" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={280} cy={280} r={280} fill="url(#holoHaloTop)" />
          </Svg>
          <Svg pointerEvents="none" width={640} height={640} style={styles.haloMid}>
            <Defs>
              <RadialGradient id="holoHaloMid" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor="#2EC4B6" stopOpacity={0.12} />
                <Stop offset="0.7" stopColor="#2EC4B6" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={320} cy={320} r={320} fill="url(#holoHaloMid)" />
          </Svg>
          <Svg pointerEvents="none" width="100%" height="100%" style={StyleSheet.absoluteFill}>
            <Defs>
              <RadialGradient id="holoVignette" cx="50%" cy="50%" rx="65%" ry="50%">
                <Stop offset="0.55" stopColor="#000000" stopOpacity={0} />
                <Stop offset="1" stopColor="#000000" stopOpacity={0.55} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#holoVignette)" />
          </Svg>
        </>
      )}

      {snow && Snow ? <Snow /> : null}
      {children}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
  },
  glow: {
    position: 'absolute',
    width: 320,
    height: 320,
    borderRadius: 160,
    opacity: 0.55,
  },
  glowTop: {
    top: -40,
    right: -80,
  },
  glowBottom: {
    bottom: -120,
    left: -60,
  },
  glowHero: {
    width: 420,
    height: 420,
    borderRadius: 210,
    top: -80,
    right: -120,
  },
  radial: { position: 'absolute', left: -200, top: -180 },
  haloTop: { position: 'absolute', right: -230, top: -210 },
  haloMid: { position: 'absolute', left: -320, top: 170 },
  radialLightTop: { position: 'absolute', right: -260, top: -260 },
  radialLightBottom: { position: 'absolute', left: -280, bottom: -280 },
  glowLight: {
    backgroundColor: 'rgba(166, 245, 232, 0.55)',
  },
  glowLightSoft: {
    backgroundColor: 'rgba(126, 183, 191, 0.35)',
  },
  glowDark: {
    backgroundColor: 'rgba(255, 215, 0, 0.15)', // Luxury gold glow
  },
  glowDarkSoft: {
    backgroundColor: 'rgba(50, 192, 181, 0.12)', // Subtle turquoise accent
  },
});
