/**
 * Pins over the captured photo (S16, Part C4 — reference `photo-meal-camera.jpg`):
 * a turquoise dot and "name · ~grams" per recognised item, placed from
 * `placePins` (bbox when the analysis has one, otherwise spread along the
 * plate frame). Plus the four frame corners and the "Looking closely…"
 * progress card. No live detection; the items are the analysis result.
 */

import React, { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { borderRadius, spacing, textStyles } from '@/theme';
import { placePins } from '@/kcal/journal';
import { FitText } from '@/components/ui/FitText';

export interface PhotoPinsProps {
  photoUri: string;
  items: readonly { idx: number; name: string; grams: number }[] | null;
  /** 'looking' while the server works, 'found' once items arrived. */
  phase: 'looking' | 'found';
  testID?: string;
}

export const PhotoPins: React.FC<PhotoPinsProps> = ({ photoUri, items, phase, testID = 'photo-pins' }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const progress = useRef(new Animated.Value(0.15)).current;
  const reduceMotion = useReduceMotion();

  useEffect(() => {
    if (phase === 'found') {
      Animated.timing(progress, { toValue: 1, duration: 300, useNativeDriver: false }).start();
      return;
    }
    // Under Reduce Motion the bar rests at its first frame while Holo looks.
    if (reduceMotion) {
      progress.setValue(0.15);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, { toValue: 0.7, duration: 1400, useNativeDriver: false }),
        Animated.timing(progress, { toValue: 0.3, duration: 1400, useNativeDriver: false }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, progress, reduceMotion]);

  const pins = items ? placePins(items) : [];
  const width = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  return (
    <View style={styles.fill} testID={testID}>
      <Image source={{ uri: photoUri }} style={styles.fill} resizeMode="cover" accessibilityIgnoresInvertColors />
      <View style={styles.frame} pointerEvents="none">
        <View style={[styles.corner, styles.cornerTL, { borderColor: colors.deepTurquoise }]} />
        <View style={[styles.corner, styles.cornerTR, { borderColor: colors.deepTurquoise }]} />
        <View style={[styles.corner, styles.cornerBL, { borderColor: colors.deepTurquoise }]} />
        <View style={[styles.corner, styles.cornerBR, { borderColor: colors.deepTurquoise }]} />
      </View>
      {pins.map((p) => {
        const item = items!.find((i) => i.idx === p.idx)!;
        return (
          <View key={p.idx} style={[styles.pin, { left: `${Math.round(p.x * 100)}%`, top: `${Math.round(p.y * 100)}%` }]} pointerEvents="none" testID={`${testID}-pin-${p.idx}`}>
            <View style={[styles.pinDot, { backgroundColor: colors.deepTurquoise }]} />
            <View style={styles.pinLabel}>
              <Text style={styles.pinText} numberOfLines={1}>
                {item.name} <Text style={{ color: colors.deepTurquoise }}>{t('photo.pin_grams', { count: Math.round(item.grams) })}</Text>
              </Text>
            </View>
          </View>
        );
      })}
      <View style={styles.progressCard}>
        <Text style={styles.progressTitle}>{phase === 'found' ? t('photo.found_title') : t('photo.looking')}</Text>
        <FitText style={styles.progressSub} numberOfLines={1}>
          {items ? t('photo.found_items', { count: items.length }) : t('photo.keep_in_frame')}
        </FitText>
        <View style={styles.progressTrack}>
          <Animated.View style={[styles.progressFill, { width, backgroundColor: colors.deepTurquoise }]} />
        </View>
      </View>
    </View>
  );
};

const CORNER = 28;

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  frame: { ...StyleSheet.absoluteFill, margin: spacing['2xl'] },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderWidth: 2 },
  cornerTL: { top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: borderRadius.small },
  cornerTR: { top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: borderRadius.small },
  cornerBL: { bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: borderRadius.small },
  cornerBR: { bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: borderRadius.small },
  pin: { position: 'absolute', flexDirection: 'row', alignItems: 'center', marginLeft: -8, marginTop: -8 },
  pinDot: { width: 16, height: 16, borderRadius: borderRadius.round, borderWidth: 2, borderColor: 'rgba(255,255,255,0.9)' },
  pinLabel: { marginLeft: spacing.xs, backgroundColor: 'rgba(0, 0, 0, 0.6)', borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, maxWidth: 180 },
  pinText: { ...textStyles.caption, color: '#FFFFFF', fontWeight: '600' },
  progressCard: { position: 'absolute', left: spacing.base, right: spacing.base, bottom: spacing.base, backgroundColor: 'rgba(0, 0, 0, 0.6)', borderRadius: borderRadius.large, padding: spacing.base },
  progressTitle: { ...textStyles.body, color: '#FFFFFF', fontWeight: '700' },
  progressSub: { ...textStyles.caption, color: 'rgba(255,255,255,0.75)', marginTop: 2 },
  progressTrack: { height: 4, borderRadius: borderRadius.round, backgroundColor: 'rgba(255,255,255,0.2)', marginTop: spacing.md, overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: borderRadius.round },
});
