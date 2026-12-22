/**
 * Holo on a mint disc with a thin outer ring and a soft glow — the hero of
 * "Meet Holo", "Your kitchen is ready" and (small) the language screen.
 * Holo himself is the app's hologram (HoloHologram): glow, breathing, float.
 */

import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { ONB_ORB_FILL, ONB_ORB_RING } from './palette';

interface Props {
  /** Disc diameter; the ring sits 14pt outside it. */
  size: number;
  testID?: string;
}

export const HoloOrb: React.FC<Props> = ({ size, testID }) => {
  const ringSize = size + 28;
  // The hologram draws its own glow 25% outside its box; 0.76 keeps that glow
  // inside the disc while the figure fills it like the mockup.
  const holoSize = Math.round(size * 0.76);
  return (
    <View style={[styles.wrap, { width: ringSize, height: ringSize }]} testID={testID}>
      <View
        pointerEvents="none"
        style={[styles.ring, { width: ringSize, height: ringSize, borderRadius: ringSize / 2 }]}
      />
      <View style={[styles.disc, { width: size, height: size, borderRadius: size / 2 }]}>
        <HoloHologram size={holoSize} interactive={false} intensity={0.6} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  ring: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: ONB_ORB_RING,
  },
  disc: {
    backgroundColor: ONB_ORB_FILL,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#5ED9C9',
        shadowOpacity: 0.45,
        shadowRadius: 36,
        shadowOffset: { width: 0, height: 0 },
      },
      web: {
        // @ts-ignore web-only
        boxShadow: '0 0 64px rgba(94, 217, 201, 0.45)',
      },
      default: {},
    }),
  },
});
