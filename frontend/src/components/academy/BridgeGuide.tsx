/**
 * The teacher on the page a lesson bridge opened: a glass hint with Holo (or
 * Legram) and the lesson's action line, and on the add, scan, list and sort
 * pages the control marked (BRIDGE_ANCHOR, a TourAnchor): Holo's turquoise
 * dot beside it, or Legram's soft glow on it, no gestures. A tap closes the hint.
 * Once the action happens (an item added to the fridge or the shopping list)
 * it reads "Done. Back to the lesson." and a tap goes back. Going back to the
 * lesson closes it too. No sound, no confetti; nothing leaves the device.
 *
 * Mount once near the app root. `modal` mounts a second one inside a native
 * Modal (the expiring list), which draws above the root.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { spacing, textStyles } from '@/theme';
import { navigationRef, popTo } from '@/navigation/navigationRef';
import { measureAnchor, subscribeAnchors } from '@/features/tour/anchorRegistry';
import type { TourTargetRect } from '@/features/tour/types';
import { useJustAddedStore } from '@/store/useJustAddedStore';
import { countOpenShoppingItems, useShoppingListStore } from '@/store/useShoppingListStore';
import { LEGRAM_AVATAR, poseArt } from '@/academy/poses';
import { BRIDGE_ACTION, BRIDGE_ANCHOR, BRIDGE_SCREENS, RECIPE_SCREENS, VIEW_MS, useBridgeGuide } from '@/academy/v3/bridge';

const LESSON = 'AcademyV3Lesson';
const IVORY = '#FFFDF8';
const DOT = 10;
/** Legram's glow sits this far around the control. */
const RING = 4;
/** The control moves with scrolling and the keyboard: measure it again this often. */
const REMEASURE_MS = 500;

const currentRoute = (): string | null => (navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name ?? null : null);

export function BridgeGuide({ modal = false }: { modal?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const guide = useBridgeGuide((s) => s.guide);
  const [route, setRoute] = useState<string | null>(currentRoute);
  const [rect, setRect] = useState<TourTargetRect | null>(null);
  const reached = useRef(false);
  const opacity = useRef(new Animated.Value(0)).current;

  // Subscribed before the navigator is ready too: the root mounts first.
  useEffect(() => navigationRef.addListener('state', () => setRoute(currentRoute())), []);
  useEffect(() => setRoute(currentRoute()), [guide]);

  useEffect(() => {
    reached.current = false;
  }, [guide?.route, guide?.lessonId]);

  const onTarget = Boolean(guide && route && BRIDGE_SCREENS[guide.route].includes(route));
  if (onTarget) reached.current = true;

  // Back on the lesson before the action: the hint has done its job.
  useEffect(() => {
    if (!modal && guide && !guide.done && route === (guide.back?.screen ?? LESSON) && reached.current) useBridgeGuide.getState().clear();
  }, [modal, guide, route]);

  // The action: an item added to the fridge (any way: by hand, scan, receipt) or to the shopping list.
  useEffect(() => {
    if (modal || !guide || guide.done) return;
    const kind = BRIDGE_ACTION[guide.route];
    if (kind === 'inventory') {
      const from = useJustAddedStore.getState().confirmation?.revision ?? 0;
      return useJustAddedStore.subscribe((s) => {
        if ((s.confirmation?.revision ?? 0) > from) useBridgeGuide.getState().markDone();
      });
    }
    if (kind === 'shopping') {
      const from = countOpenShoppingItems(useShoppingListStore.getState().lists);
      return useShoppingListStore.subscribe((s) => {
        if (countOpenShoppingItems(s.lists) > from) useBridgeGuide.getState().markDone();
      });
    }
    return undefined;
  }, [modal, guide]);

  // A recipe opened from the page, or a look-only page kept open a moment: the action is done.
  useEffect(() => {
    if (modal || !guide || guide.done) return;
    const kind = BRIDGE_ACTION[guide.route];
    if (kind === 'recipe' && route && RECIPE_SCREENS.includes(route)) {
      useBridgeGuide.getState().markDone();
      return;
    }
    if (kind === 'view' && onTarget) {
      const timer = setTimeout(() => useBridgeGuide.getState().markDone(), VIEW_MS);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [modal, guide, route, onTarget]);

  const sortHint = guide?.route === 'home.inventory.sortExpiry';
  const showHint = Boolean(guide && !guide.done && onTarget && (modal ? sortHint : !sortHint));
  const showDone = Boolean(!modal && guide?.done);
  const visible = showHint || showDone;
  const anchor = showHint && guide && route ? BRIDGE_ANCHOR[guide.route]?.[route] ?? null : null;

  useEffect(() => {
    if (!anchor) {
      setRect(null);
      return;
    }
    let live = true;
    const same = (a: TourTargetRect | null, b: TourTargetRect | null) => a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);
    const measure = () => void measureAnchor(anchor).then((r) => live && setRect((prev) => (same(prev, r) ? prev : r)));
    measure();
    const timer = setInterval(measure, REMEASURE_MS);
    const off = subscribeAnchors(measure);
    return () => {
      live = false;
      clearInterval(timer);
      off();
    };
  }, [anchor]);

  useEffect(() => {
    if (!visible) {
      opacity.setValue(0);
      return;
    }
    Animated.timing(opacity, { toValue: 1, duration: 220, easing: Easing.out(Easing.ease), useNativeDriver: true }).start();
  }, [visible, showDone, opacity]);

  if (!guide || !visible) return null;

  const legram = guide.who === 'legram';
  const onScreen = rect && rect.width > 0 && rect.y + rect.height > 0 && rect.y < height;
  // The card sits away from the control: at the top, or at the bottom when the control is up high.
  const cardAtBottom = Boolean(onScreen && rect.y + rect.height / 2 < height / 2);
  const dotAbove = onScreen ? rect.y - DOT - spacing.xs > insets.top : false;

  const onPress = () => {
    // Before the action the hint stays: tapping it must never leave the user without a way back.
    if (!guide.done) return;
    // A Knowledge card (25 Nov 2026): back to the same card, not to a track lesson.
    if (guide.back) {
      const back = guide.back;
      useBridgeGuide.getState().clear();
      const root = navigationRef.isReady() && typeof navigationRef.getRootState === 'function' ? navigationRef.getRootState() : null;
      const there = !root || (root.routes ?? []).some((r: { name: string }) => r.name === back.screen);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (there) popTo(back.screen as any, back.params as any);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      else (navigationRef as any).navigate(back.screen, back.params);
      return;
    }
    const resume = useBridgeGuide.getState().backToLesson();
    if (!resume || currentRoute() === LESSON) return;
    // 24 Nov 2026: popTo a lesson that is no longer in the stack REPLACES the tabs, leaving nothing to go back to
    // ("GO_BACK was not handled"). Pop back to it when it is there; otherwise push it above the current page.
    const root = navigationRef.isReady() && typeof navigationRef.getRootState === 'function' ? navigationRef.getRootState() : null;
    const inStack = !root || (root.routes ?? []).some((r: { name: string }) => r.name === LESSON);
    if (inStack) popTo(LESSON, resume);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    else (navigationRef as any).navigate(LESSON, resume);
  };
  const line = showDone ? t('academy.v3.bridge.guide_done') : guide.action;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} testID={modal ? 'bridge-guide-modal' : 'bridge-guide'}>
      {onScreen && showHint && legram ? (
        <View
          pointerEvents="none"
          testID="bridge-guide-glow"
          style={[
            styles.ring,
            {
              left: rect.x - RING,
              top: rect.y - RING,
              width: rect.width + RING * 2,
              height: rect.height + RING * 2,
              borderColor: colors.deepTurquoise,
              shadowColor: colors.deepTurquoise,
            },
          ]}
        />
      ) : null}
      {onScreen && showHint && !legram ? (
        <View
          pointerEvents="none"
          testID="bridge-guide-pointer"
          style={[
            styles.dot,
            {
              left: rect.x + rect.width / 2 - DOT / 2,
              top: dotAbove ? rect.y - DOT - spacing.xs : rect.y + rect.height + spacing.xs,
              backgroundColor: colors.deepTurquoise,
              shadowColor: colors.deepTurquoise,
            },
          ]}
        />
      ) : null}
      <Animated.View
        pointerEvents="box-none"
        style={[styles.wrap, cardAtBottom ? { bottom: insets.bottom + spacing.lg } : { top: insets.top + spacing.md }, { opacity }]}
      >
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={line} testID={showDone ? 'bridge-guide-done' : 'bridge-guide-hint'} style={[styles.card, { borderColor: colors.cardBorder }]}>
          {Platform.OS === 'ios' ? <BlurView intensity={60} tint="systemChromeMaterialDark" style={StyleSheet.absoluteFill} /> : null}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'ios' ? 'rgba(26,30,36,0.6)' : 'rgba(28,32,38,0.96)' }]} />
          <Image source={legram ? LEGRAM_AVATAR : poseArt('holo', 'happy')} style={styles.avatar} contentFit="contain" accessible={false} testID={legram ? 'bridge-guide-legram' : 'bridge-guide-holo'} />
          <Text style={[styles.line, { color: IVORY }]} numberOfLines={3}>
            {line}
          </Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing.md, right: spacing.md, zIndex: 9997, alignItems: 'center' },
  card: { width: '100%', maxWidth: 460, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: 22, borderWidth: 1, overflow: 'hidden' },
  avatar: { width: 40, height: 40 },
  line: { ...textStyles.body, flex: 1 },
  ring: { position: 'absolute', borderRadius: 16, borderWidth: 1.5, zIndex: 9998, shadowOpacity: 0.7, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } },
  dot: { position: 'absolute', width: DOT, height: DOT, borderRadius: DOT / 2, zIndex: 9998, shadowOpacity: 0.6, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
});
