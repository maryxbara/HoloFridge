/**
 * The trainer's orb on a LEGRAM bubble (board-holo-bubbles): initials in a
 * turquoise ring with the LEGRAM glow, the kettlebell mark at the bottom right.
 * Reduce Motion keeps the glow still.
 */

import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { RingGlow } from '@/components/academy/RingGlow';
import { useTheme } from '@/hooks/useTheme';
import { trainerInitials } from '../thread/trainerThreadFormat';

export const LEGRAM_MARK = require('@/assets/trainer/legram-mark.png');

export const TRAINER_ORB_SIZE = 56;

export const TrainerOrb: React.FC<{ name: string | null; reduceMotion: boolean; size?: number; badge?: boolean; testID?: string }> = ({
  name,
  reduceMotion,
  size = TRAINER_ORB_SIZE,
  badge: showBadge = true,
  testID = 'trainer-orb',
}) => {
  const colors = useTheme().colors;
  const badge = Math.round(size * 0.42);
  return (
    <View style={{ width: size, height: size }} testID={testID} pointerEvents="none">
      <RingGlow
        reduceMotion={reduceMotion}
        style={[
          styles.ring,
          { width: size, height: size, borderRadius: size / 2, borderColor: colors.mintTeal, shadowColor: colors.mintTeal },
        ]}
      >
        <Text style={[styles.initials, { color: colors.text, fontSize: Math.round(size * 0.3) }]}>{trainerInitials(name)}</Text>
      </RingGlow>
      {showBadge ? (
      <View
        style={[
          styles.badge,
          { width: badge, height: badge, borderRadius: badge / 2, borderColor: colors.mintTeal },
        ]}
      >
        <Image source={LEGRAM_MARK} style={{ width: badge * 0.78, height: badge * 0.84 }} resizeMode="contain" />
      </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  ring: {
    borderWidth: 2,
    backgroundColor: 'rgba(10, 14, 14, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 14,
    elevation: 10,
  },
  initials: { fontWeight: '700', letterSpacing: 0.5 },
  badge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    borderWidth: 1,
    backgroundColor: 'rgba(14, 18, 18, 0.95)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
