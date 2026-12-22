/**
 * Three of three (reference `docs/mockups/holo-reactions.png`, moment 3): once
 * a day the page dims, Holo rises in the middle with a mint halo and one line
 * from the day. No button; a tap anywhere closes it. Reduce motion shows the
 * end state.
 */

import React, { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { HoloAvatar } from '@/components/achievements/HoloAvatar';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { spacing, textStyles } from '@/theme';
import { translateProductName } from '@/utils/productNameTranslation';
import type { RankKey } from '@/achievements/catalog';
import type { GlowLine } from '@/rituals/celebrate';

export interface HoloGlowOverlayProps {
  visible: boolean;
  rank: RankKey;
  line: GlowLine;
  onClose: () => void;
}

const AVATAR = 168;
const HALO = 320;
const RINGS = [{ r: 104, o: 0.32 }, { r: 128, o: 0.2 }, { r: 154, o: 0.1 }];
const RISE_MS = 700;

export const HoloGlowOverlay: React.FC<HoloGlowOverlayProps> = ({ visible, rank, line, onClose }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const light = colors.scheme === 'light';
  const reduce = useReduceMotion();
  const rise = useSharedValue(reduce ? 1 : 0);
  const words = useSharedValue(reduce ? 1 : 0);

  useEffect(() => {
    if (!visible) return;
    if (reduce) {
      rise.value = 1;
      words.value = 1;
      return;
    }
    rise.value = 0;
    words.value = 0;
    rise.value = withTiming(1, { duration: RISE_MS, easing: Easing.out(Easing.cubic) });
    words.value = withDelay(300, withTiming(1, { duration: RISE_MS - 300, easing: Easing.out(Easing.quad) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduce]);

  const holoStyle = useAnimatedStyle(() => ({ opacity: rise.value, transform: [{ translateY: (1 - rise.value) * 24 }] }));
  const haloStyle = useAnimatedStyle(() => ({ opacity: rise.value, transform: [{ scale: 0.92 + rise.value * 0.08 }] }));
  const wordsStyle = useAnimatedStyle(() => ({ opacity: words.value }));

  if (!visible) return null;
  const item = line.params?.item;
  const text = t(line.key, item ? { item: translateProductName(item) } : undefined);
  const eyebrow = t('home.rituals.glow.eyebrow');
  const title = t('home.rituals.glow.title');

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={`${eyebrow}. ${title} ${text}`}
        style={[styles.backdrop, { backgroundColor: light ? 'rgba(245, 247, 250, 0.92)' : 'rgba(10, 10, 10, 0.88)' }]}
        testID="holo-glow"
      >
        <View style={styles.stage}>
          <Animated.View style={[StyleSheet.absoluteFill, haloStyle]} pointerEvents="none">
            <Svg width={HALO} height={HALO}>
              {RINGS.map(({ r, o }) => (
                <Circle key={r} cx={HALO / 2} cy={HALO / 2} r={r} stroke={colors.glowTurquoise} strokeOpacity={o} strokeWidth={1} fill="none" />
              ))}
            </Svg>
          </Animated.View>
          <Animated.View style={holoStyle}>
            <HoloAvatar size={AVATAR} ringColor={colors.glowTurquoise} rank={rank} glow testID="holo-glow-avatar" />
          </Animated.View>
        </View>
        <Animated.View style={[styles.words, wordsStyle]}>
          <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{eyebrow}</Text>
          <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
          <Text style={[styles.line, { color: colors.textSecondary }]} testID="holo-glow-line">
            {text}
          </Text>
        </Animated.View>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  stage: { width: HALO, height: HALO, alignItems: 'center', justifyContent: 'center' },
  words: { alignItems: 'center' },
  eyebrow: { ...textStyles.micro, fontWeight: '700', letterSpacing: 3, textTransform: 'uppercase', marginTop: spacing.md },
  title: { ...textStyles.h1, fontWeight: '700', textAlign: 'center', marginTop: spacing.xs },
  line: { ...textStyles.body, textAlign: 'center', marginTop: spacing.sm },
});
