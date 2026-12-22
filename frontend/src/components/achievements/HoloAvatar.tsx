/**
 * Holo in a circle with the level ring (references `docs/mockups/profile/`
 * and `docs/mockups/files/ach-*`): the Profile level card, the achievements
 * header, the level-up card and the rank sheet all draw the same avatar. The
 * ring shows the way through the current level; turquoise is allowed on rings,
 * copper and gold belong to the two top ranks. With a `rank`, the disc shows
 * Holo as he is at that rank (12 Oct renders in `achievements/rankArt.ts`);
 * without one, the plain Holo.
 */

import React from 'react';
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, textStyles } from '@/theme';
import { RANK_HOLO } from '@/achievements/rankArt';
import type { RankKey } from '@/achievements/catalog';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const HOLO = require('@/assets/holo/holo.png');

export interface HoloAvatarProps {
  size: number;
  /** 0–1 share of the ring; omit for a full ring. */
  progress?: number;
  ringColor?: string;
  /** Text in the small pill over the bottom edge ("LV 5", "LEVEL 6"). */
  pill?: string;
  /** Greyed, for the "next rank" side of the comparison. */
  dim?: boolean;
  /** Soft glow behind the ring (level-up card, rank sheet). */
  glow?: boolean;
  /** Holo at this rank in the disc; omitted → the plain Holo. */
  rank?: RankKey;
  /** The user's own photo, filling the disc in place of Holo (Profile level card, 9 Oct). */
  imageUri?: string | null;
  /** The photo failed to load; the host usually clears `imageUri` so Holo shows. */
  onImageError?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const STROKE = 3;

export const HoloAvatar: React.FC<HoloAvatarProps> = ({ size, progress, ringColor, pill, dim = false, glow = false, rank, imageUri, onImageError, style, testID }) => {
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const ring = ringColor ?? colors.deepTurquoise;
  const share = progress === undefined ? 1 : Math.max(0, Math.min(1, progress));
  const r = (size - STROKE) / 2;
  const c = 2 * Math.PI * r;
  const inner = size - STROKE * 2 - 6;
  const disc = dim ? (light ? 'rgba(0, 0, 0, 0.06)' : 'rgba(255, 255, 255, 0.08)') : light ? 'rgba(50, 192, 181, 0.14)' : 'rgba(50, 192, 181, 0.2)';
  return (
    <View style={[{ width: size, height: size + (pill ? 10 : 0) }, style]} testID={testID}>
      <View style={[styles.frame, { width: size, height: size }, glow && !dim ? { shadowColor: ring, shadowOpacity: 0.55, shadowRadius: size * 0.22, shadowOffset: { width: 0, height: 0 } } : null]}>
        <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={dim ? colors.divider : light ? 'rgba(50, 192, 181, 0.2)' : 'rgba(255, 255, 255, 0.1)'} strokeWidth={STROKE} fill="none" />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={dim ? colors.textTertiary : ring}
            strokeWidth={STROKE}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={c * (1 - share)}
            rotation={-90}
            origin={`${size / 2}, ${size / 2}`}
          />
        </Svg>
        <View style={[styles.disc, { width: inner, height: inner, backgroundColor: disc }]}>
          {imageUri ? (
            <Image source={{ uri: imageUri }} style={[{ width: inner, height: inner }, dim ? styles.dimImage : null]} resizeMode="cover" onError={onImageError} testID={testID ? `${testID}-photo` : undefined} />
          ) : rank ? (
            // The rank renders are full-length portraits, so they stand taller in the disc than the plain Holo.
            <Image source={RANK_HOLO[rank]} style={[{ width: inner * 0.8, height: inner * 0.84 }, dim ? styles.dimImage : null]} resizeMode="contain" testID={testID ? `${testID}-rank-${rank}` : undefined} />
          ) : (
            <Image source={HOLO} style={[{ width: inner * 0.62, height: inner * 0.62 }, dim ? styles.dimImage : null]} resizeMode="contain" />
          )}
        </View>
      </View>
      {pill ? (
        <View style={[styles.pill, { backgroundColor: colors.surface, borderColor: ring }]} testID={testID ? `${testID}-pill` : undefined}>
          <Text style={[styles.pillText, { color: ring }]}>{pill}</Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: { alignItems: 'center', justifyContent: 'center' },
  disc: { borderRadius: borderRadius.round, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  dimImage: { opacity: 0.55 },
  pill: { position: 'absolute', bottom: 0, alignSelf: 'center', paddingHorizontal: 10, paddingVertical: 3, borderRadius: borderRadius.round, borderWidth: 1 },
  pillText: { ...textStyles.micro, fontWeight: '700', letterSpacing: 1 },
});
