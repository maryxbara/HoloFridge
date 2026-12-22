/**
 * Today with Holo on Home (Home v3, handoff/home-v3): "N of 3" in a chip in the
 * title row and the three rituals as photo cards, each a bundled photo with
 * its tag (FRIDGE / RESCUE / EVENING), its name and its state. A done card
 * shows the turquoise tick and keeps opening; the evening card waits until its
 * time, and Rescue has nothing to open when nothing ends soon. An optional
 * footer sits under a divider. No XP. The cross by the count hides the card
 * until the app is opened again.
 */

import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming, type SharedValue } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { FitText } from '@/components/ui/FitText';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { WidgetFrame } from '@/widgets/WidgetFrame';
import { BASE_RECIPE_PHOTOS } from '@/widgets/baseRecipePhotos';
import { parts } from '@/components/coach/CoachParts';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import type { Rituals } from '@/rituals/rituals';
import type { RitualKey } from '@/rituals/celebrate';

/** Bundled photos the app already ships: a fridge shelf, a dinner bowl, a plate. */
const PHOTOS: Record<'look' | 'rescue' | 'checkin', ImageSourcePropType> = {
  look: require('@/assets/academy/tasks/spot_fridge_fifo.jpg'),
  rescue: BASE_RECIPE_PHOTOS.dinner,
  checkin: require('@/assets/academy/tasks/cover_balanced_plate.jpg'),
};

export interface RitualsCardProps {
  rituals: Rituals;
  onLook: () => void;
  onRescue: () => void;
  onCheckin: () => void;
  /** Hides the card until the app is opened again. */
  onHide?: () => void;
  /** Shown under a divider. */
  footer?: React.ReactNode;
  /** A ritual that just turned done: its circle pops and five mint dots drift up (0.8 s). A new `id` plays it again. */
  celebrate?: { key: RitualKey; id: number } | null;
  testID?: string;
}

const CIRCLE = 24;
const PHOTO = 72;
const POP_MS = 350;
const DOTS_MS = 800;
const DOT_X = [-15, -8, 0, 8, 15];

const Dot: React.FC<{ x: number; index: number; run: SharedValue<number>; color: string }> = ({ x, index, run, color }) => {
  const style = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(1, (run.value - index * 0.06) / 0.76));
    return { opacity: p <= 0 ? 0 : p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75, transform: [{ translateX: x * (1 + p * 0.3) }, { translateY: -p * 22 }] };
  });
  return <Animated.View pointerEvents="none" style={[styles.dot, { backgroundColor: color }, style]} />;
};

/** The done circle; `play` changes → one pop with rising dots. Reduce motion shows the end state, the plain circle. */
const DoneCircle: React.FC<{ play: number | null; style: StyleProp<ViewStyle>; dotColor: string; children: React.ReactNode; testID?: string }> = ({ play, style, dotColor, children, testID }) => {
  const reduce = useReduceMotion();
  const scale = useSharedValue(1);
  const run = useSharedValue(0);
  useEffect(() => {
    if (play === null || reduce) return;
    scale.value = withSequence(withTiming(1.12, { duration: POP_MS * 0.45, easing: Easing.out(Easing.quad) }), withTiming(1, { duration: POP_MS * 0.55, easing: Easing.inOut(Easing.quad) }));
    run.value = 0;
    run.value = withDelay(60, withTiming(1, { duration: DOTS_MS - 60, easing: Easing.out(Easing.quad) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[style, pop]} testID={testID}>
      {children}
      {play !== null && !reduce ? DOT_X.map((x, i) => <Dot key={x} x={x} index={i} run={run} color={dotColor} />) : null}
    </Animated.View>
  );
};

interface TileModel {
  key: 'look' | 'rescue' | 'checkin';
  tag: string;
  label: string;
  done: boolean;
  /** "Done", "Nothing to rescue", "At 19:30"; null shows "Open ›". */
  state: string | null;
  /** The evening card before its time. */
  later: boolean;
  onPress: (() => void) | null;
}

export const RitualsCard: React.FC<RitualsCardProps> = ({ rituals, onLook, onRescue, onCheckin, onHide, footer, celebrate = null, testID = 'home-rituals' }) => {
  const { t } = useTranslation();
  const colors = useTheme().colors;
  const isLight = colors.scheme === 'light';
  const done = t('home.rituals.done');
  const later = !rituals.checkin && !!rituals.checkinAt;
  const tiles: TileModel[] = [
    {
      key: 'look',
      tag: t('home.rituals.tile.look'),
      label: t('home.rituals.look'),
      done: rituals.look,
      state: rituals.look ? done : null,
      later: false,
      onPress: onLook,
    },
    {
      key: 'rescue',
      tag: t('home.rituals.tile.rescue'),
      label: t('home.rituals.rescue'),
      done: rituals.rescue !== null,
      state: rituals.rescue === 'rescued' ? done : rituals.rescue === 'nothing' ? t('home.rituals.nothing_to_rescue') : null,
      later: false,
      onPress: rituals.rescue === 'nothing' ? null : onRescue,
    },
    {
      key: 'checkin',
      tag: t('home.rituals.tile.checkin'),
      label: t('home.rituals.checkin'),
      done: rituals.checkin,
      state: rituals.checkin ? done : later ? t('home.rituals.at', { time: rituals.checkinAt }) : null,
      later,
      onPress: later ? null : onCheckin,
    },
  ];
  const count = (
    <View style={styles.headerRight}>
      <View style={[parts.pill, { borderColor: colors.cardBorder }]}>
        <FitText style={[parts.pillText, { color: colors.deepTurquoise }]} numberOfLines={1} testID={`${testID}-count`}>
          {t('pw.rituals.count', { done: rituals.done })}
        </FitText>
      </View>
      {onHide ? (
        <TouchableOpacity onPress={onHide} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('home.rituals.hide')} style={styles.hide} testID={`${testID}-hide`}>
          <Ionicons name="close" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
  const tileColors = { backgroundColor: isLight ? 'rgba(0, 0, 0, 0.03)' : 'rgba(255, 255, 255, 0.04)', borderColor: colors.cardBorder };
  const doneColors = { backgroundColor: `${colors.deepTurquoise}1A`, borderColor: `${colors.deepTurquoise}99` };

  return (
    <WidgetFrame title={t('home.rituals.title')} size="large" status="data" headerRight={count} testID={testID}>
        <View style={styles.tiles}>
          {tiles.map((tile) => {
            const content = (
              <>
                <View style={styles.photoWrap}>
                  <Image source={PHOTOS[tile.key]} style={styles.photo} contentFit="cover" accessible={false} accessibilityIgnoresInvertColors />
                  <View style={[styles.tag, { backgroundColor: colors.card }]}>
                    <Text style={[styles.tagText, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                      {tile.tag.toUpperCase()}
                    </Text>
                  </View>
                  {tile.done ? (
                    <DoneCircle
                      play={celebrate?.key === tile.key ? celebrate.id : null}
                      style={[styles.circle, { backgroundColor: colors.deepTurquoise, borderColor: colors.deepTurquoise }]}
                      dotColor={colors.glowTurquoise}
                      testID={`${testID}-${tile.key}-check`}
                    >
                      <Ionicons name="checkmark" size={14} color={colors.luxuryBlack} />
                    </DoneCircle>
                  ) : tile.later ? (
                    <View style={[styles.circle, styles.dashed, { borderColor: colors.textTertiary, backgroundColor: colors.card }]} testID={`${testID}-${tile.key}-later`}>
                      <Ionicons name="time-outline" size={14} color={colors.text} />
                    </View>
                  ) : null}
                </View>
                <View style={styles.tileBody}>
                  <Text style={[styles.label, { color: colors.text }]} numberOfLines={3}>
                    {tile.label}
                  </Text>
                  {tile.state ? (
                    <FitText style={[styles.state, { color: tile.done ? colors.deepTurquoise : colors.textTertiary }]} numberOfLines={2}>
                      {tile.state}
                    </FitText>
                  ) : (
                    <View style={styles.open}>
                      <FitText style={[styles.openText, { color: colors.textSecondary }]} numberOfLines={1}>
                        {t('home.rituals.tile.open')}
                      </FitText>
                      <Ionicons name="chevron-forward" size={12} color={colors.textSecondary} />
                    </View>
                  )}
                </View>
              </>
            );
            const label = [tile.tag, tile.label, tile.state].filter(Boolean).join(', ');
            const style = [styles.tile, tile.done ? doneColors : tileColors];
            return tile.onPress ? (
              <TouchableOpacity key={tile.key} onPress={tile.onPress} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={label} style={style} testID={`${testID}-${tile.key}`}>
                {content}
              </TouchableOpacity>
            ) : (
              <View key={tile.key} accessible accessibilityLabel={label} style={style} testID={`${testID}-${tile.key}`}>
                {content}
              </View>
            );
          })}
        </View>
        {footer ? (
          <>
            <View style={[styles.divider, { backgroundColor: colors.divider }]} />
            {footer}
          </>
        ) : null}
    </WidgetFrame>
  );
};

const styles = StyleSheet.create({
  headerRight: { flexDirection: 'row', alignItems: 'center', flexShrink: 0, marginLeft: spacing.sm },
  hide: { marginLeft: spacing.sm },
  tiles: { flexDirection: 'row', columnGap: spacing.sm },
  tile: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: borderRadius.medium, overflow: 'hidden' },
  photoWrap: { height: PHOTO },
  photo: StyleSheet.absoluteFill,
  tag: { position: 'absolute', top: spacing.xs, left: spacing.xs, borderRadius: borderRadius.round, paddingHorizontal: spacing.xs + 2, paddingVertical: 1, maxWidth: '76%' },
  tagText: { ...textStyles.micro, fontWeight: '600', letterSpacing: 0.4 },
  circle: { position: 'absolute', top: spacing.xs, right: spacing.xs, width: CIRCLE, height: CIRCLE, borderRadius: borderRadius.round, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dashed: { borderStyle: 'dashed' },
  dot: { position: 'absolute', top: -2, left: CIRCLE / 2 - 2.5, width: 5, height: 5, borderRadius: borderRadius.round },
  tileBody: { padding: spacing.sm },
  label: { ...textStyles.caption, fontWeight: '700' },
  state: { ...textStyles.micro, marginTop: spacing.xs },
  open: { flexDirection: 'row', alignItems: 'center', columnGap: 2, marginTop: spacing.xs },
  openText: { ...textStyles.micro },
  divider: { height: StyleSheet.hairlineWidth, marginTop: spacing.md, marginBottom: spacing.sm },
});
