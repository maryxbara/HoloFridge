/**
 * An exercise in motion, the way Legram Coach shows it (17 Nov 2026): the
 * start and the end of the movement from the Legram library, cross-fading
 * slowly. Under Reduce Motion, or when `still`, it rests on the start frame.
 * An exercise without photos shows nothing (`hasExerciseMedia`).
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { EXERCISE_MEDIA } from '@/trainings/exerciseMedia';

// 3 Dec 2026: the Legram library exercises not bundled in the app (108) load their
// start/end photos from legramcoach.com, the same files Legram shows, and stay cached.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const REMOTE: ReadonlySet<string> = new Set(require('@/trainings/exerciseRemote.json') as string[]);
const LEGRAM_LIBRARY = 'https://legramcoach.com/library/exercises';

export function exerciseMedia(ref: string | null | undefined): readonly [ImageSource, ImageSource] | null {
  if (!ref) return null;
  if (EXERCISE_MEDIA[ref]) return EXERCISE_MEDIA[ref];
  if (REMOTE.has(ref)) return [{ uri: `${LEGRAM_LIBRARY}/${ref}/female-start.webp` }, { uri: `${LEGRAM_LIBRARY}/${ref}/female-end.webp` }];
  return null;
}

type ImageSource = number | { uri: string };

export const hasExerciseMedia = (ref: string | null | undefined): boolean => exerciseMedia(ref) != null;

export const ExerciseMotion: React.FC<{ exRef: string; still?: boolean; style?: StyleProp<ViewStyle>; radius?: number; testID?: string }> = ({ exRef, still, style, radius = 20, testID }) => {
  const reduceMotion = useReduceMotion();
  const fade = useRef(new Animated.Value(0)).current;
  const media = exerciseMedia(exRef);
  const moving = !!media && !still && !reduceMotion;

  useEffect(() => {
    fade.setValue(0);
    if (!moving) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(450),
        Animated.timing(fade, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.delay(450),
        Animated.timing(fade, { toValue: 0, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [moving, exRef, fade]);

  if (!media) return null;
  return (
    <View style={[styles.frame, { borderRadius: radius }, style]} testID={testID}>
      {/* expo-image: the Legram photos are WebP, which RN's Image left black on iOS (17 Nov 2026). */}
      <Image source={media[0]} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={0} />
      {moving ? (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]} pointerEvents="none">
          <Image source={media[1]} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={0} />
        </Animated.View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  frame: { overflow: 'hidden', aspectRatio: 960 / 536, backgroundColor: '#3A3A38' },
});
