/**
 * Holo's jar (mockup `docs/mockups/holo-jar.png`): a glass jar with a lid,
 * Holo inside, filled with turquoise up to `fill` (0–1).
 */

import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius } from '@/theme';

const HOLO = require('@/assets/holo/holo.png');

export const JAR_WIDTH = 150;
const JAR_HEIGHT = 230;
const LID_HEIGHT = 22;

export const JarVisual: React.FC<{ fill: number; testID?: string }> = ({ fill, testID = 'jar-visual' }) => {
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const share = Math.max(0, Math.min(1, Number.isFinite(fill) ? fill : 0));
  const glass = light ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.18)';
  return (
    <View style={styles.wrap} testID={testID}>
      <View style={[styles.lid, { backgroundColor: light ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.12)', borderColor: glass }]} />
      <View style={[styles.body, { borderColor: glass, backgroundColor: light ? 'rgba(255, 255, 255, 0.5)' : 'rgba(255, 255, 255, 0.04)' }]}>
        <View style={[styles.fill, { height: `${Math.round(share * 100)}%` }]} testID={`${testID}-fill`}>
          <LinearGradient colors={['rgba(50, 192, 181, 0.55)', colors.deepTurquoise]} style={StyleSheet.absoluteFill} />
        </View>
        <View style={[styles.shine, { backgroundColor: light ? 'rgba(255, 255, 255, 0.7)' : 'rgba(255, 255, 255, 0.14)' }]} />
        <Image source={HOLO} style={styles.holo} resizeMode="contain" accessibilityIgnoresInvertColors />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { width: JAR_WIDTH, height: JAR_HEIGHT, alignItems: 'center' },
  lid: { width: JAR_WIDTH * 0.5, height: LID_HEIGHT, borderRadius: borderRadius.small, borderWidth: 1, marginBottom: -LID_HEIGHT / 2, zIndex: 1 },
  body: { flex: 1, alignSelf: 'stretch', borderRadius: borderRadius.extraLarge, borderWidth: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' },
  fill: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  shine: { position: 'absolute', left: 16, top: 26, width: 8, height: '38%', borderRadius: borderRadius.round },
  holo: { width: 84, height: 68, marginBottom: 14 },
});
