/**
 * The soft turquoise disc Holo sits on throughout chat v2: 32 pt beside an
 * answer, 44 pt on a topic card, 64 pt on a topic's opening card, 140 pt in the
 * hero. A still picture by default; the hero passes `animated` for the
 * hologram so Holo can think while an answer is on its way.
 */
import React from 'react';
import { Image, Platform, StyleSheet, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { chatV2Palette } from './palette';

const DEFAULT_HOLO = require('@/assets/holo/holo.png');

interface Props {
  size: number;
  /** A topic's Holo (chef, shopping); the default Holo without it. */
  imageSource?: ImageSourcePropType;
  animated?: boolean;
  animationState?: 'idle' | 'talking' | 'listening' | 'thinking';
  /** The outer glow (hero and opening card); off beside answers. */
  glow?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** How much of the disc Holo fills (default 0.64). */
  fill?: number;
}

export const HoloDisc: React.FC<Props> = ({ size, imageSource, animated = false, animationState = 'idle', glow = false, style, testID, fill = 0.64 }) => {
  const { colors } = useTheme();
  const p = chatV2Palette(colors);
  const picture = imageSource ?? DEFAULT_HOLO;
  // holo.png is landscape with wide margins; without the extra width it draws a
  // quarter smaller than the topic pictures.
  const pictureSize = Math.round(size * fill);
  const pictureWidth = imageSource ? pictureSize : Math.round(pictureSize * 1.25);

  return (
    <View
      testID={testID}
      style={[
        styles.disc,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: p.disc },
        glow && Platform.OS === 'ios' && { shadowColor: p.primary, shadowOpacity: 0.45, shadowRadius: size / 4, shadowOffset: { width: 0, height: 0 } },
        style,
      ]}
    >
      {animated ? (
        <HoloHologram size={Math.round(size * 0.86)} intensity={1} interactive={false} animationState={animationState} imageSource={imageSource} showRing={false} />
      ) : (
        <Image source={picture} style={{ width: pictureWidth, height: pictureSize }} resizeMode="contain" testID={testID ? `${testID}-img` : undefined} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  disc: { alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
});
