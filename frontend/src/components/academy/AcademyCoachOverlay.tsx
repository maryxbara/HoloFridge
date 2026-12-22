/**
 * Holo on the real screen (Academy 1.3, board T2–T3). While a guide runs and
 * its page is open, the screen dims, the target (a tour anchor) gets a
 * turquoise ring with a soft glow, and Holo's glass card says the step. The
 * dim lets every touch through, so the user taps the real button; only the
 * card takes touches. Each step is read from the fridge, the shopping list or
 * a written rescue record, then a toast names what was done and the dots
 * advance. The goal reached, the node completes and the Done screen opens.
 *
 * Mounted once next to the tour overlay; it renders nothing without a guide,
 * on another page, or while the app tour shows a step.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Svg, { Circle, Defs, Mask, RadialGradient, Rect, Stop } from 'react-native-svg';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { navigationRef } from '@/navigation/navigationRef';
import { measureAnchor, subscribeAnchors } from '@/features/tour/anchorRegistry';
import { useTourStore } from '@/features/tour/useTourStore';
import type { TourTargetRect } from '@/features/tour/types';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { onRescueRecorded } from '@/rescue/outcomes';
import { briefXp, GUIDES, guideProgress, newest } from '@/academy/guide';
import { nodeById } from '@/academy/path';
import { useAcademyGuide, type GuideFinish, type GuideNode } from '@/academy/useAcademyGuide';
import { holoOutfitForDay } from '@/academy/outfit';
import { useAnnounce } from '@/academy/useAnnounce';
import { TURQUOISE_BORDER, TURQUOISE_TINT } from './lesson/LessonParts';

/** The quick-actions backdrop's dim. */
const DIM = 'rgba(0, 0, 0, 0.55)';
const RING_GAP = 8;
const FEATHER = 28;
const TRACK_MS = 400;
const TOAST_MS = 4000;
const MISSING_MS = 1500;
const KEPT_OUTCOMES = new Set(['rescued_cooked', 'rescued_frozen', 'used']);

function currentRoute(): string | null {
  return navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name ?? null : null;
}

/** Feeds the guide from the real stores while it runs. */
function useGuideData(): void {
  const active = useAcademyGuide((s) => s.active);
  const task = active?.task ?? null;

  useEffect(() => {
    if (task === 'fill') {
      return useInventoryStore.subscribe((s, prev) => {
        if (s.items === prev.items) return;
        const items = s.items ?? [];
        const a = useAcademyGuide.getState().active;
        if (!a) return;
        const name = newest(new Set(a.seen), items);
        useAcademyGuide.getState().step(guideProgress('fill', { products: items.length, listItems: 0, rescued: 0 }), items.map((i) => i.id), name);
      });
    }
    if (task === 'list') {
      return useShoppingListStore.subscribe((s, prev) => {
        if (s.lists === prev.lists) return;
        const items = (s.lists ?? []).flatMap((l) => l.items ?? []);
        const a = useAcademyGuide.getState().active;
        if (!a) return;
        const name = newest(new Set(a.seen), items);
        useAcademyGuide.getState().step(guideProgress('list', { products: 0, listItems: items.length, rescued: 0 }), items.map((i) => i.id), name);
      });
    }
    if (task === 'rescue') {
      return onRescueRecorded((row) => {
        if (KEPT_OUTCOMES.has(row.outcome)) useAcademyGuide.getState().rescue(row.item_name_snapshot);
      });
    }
    return undefined;
  }, [task]);
}

function openDone(node: GuideNode, r: GuideFinish | null): void {
  if (!r || r.status === 'refused' || !navigationRef.isReady()) return;
  const pathNode = nodeById(node.id);
  const params =
    r.status === 'done'
      ? { nodeId: node.id, xp: r.result.xp, offline: false, rescued: r.result.rescued_count, newCards: r.result.new_cards ?? [], then: 'path' as const }
      : { nodeId: node.id, xp: pathNode ? briefXp(pathNode).min : 0, offline: true, then: 'path' as const };
  navigationRef.navigate('AcademyDone', params);
}

/** The goal reached: complete the node and open Done; a refusal keeps the guide. */
function useGuideFinish(): void {
  const done = useAcademyGuide((s) => s.active?.done ?? 0);
  const active = useAcademyGuide((s) => s.active);
  const total = active ? GUIDES[active.task].total : 0;
  useEffect(() => {
    if (!active || done < total) return;
    const node = active.node;
    void useAcademyGuide.getState().finish().then((r) => openDone(node, r));
    // Only the step count decides; the rest is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, total]);
}

/** True once the target has stayed unmounted for a moment (an empty rescue page has no card to ring). */
function useTargetMissing(shown: boolean, rect: TourTargetRect | null): boolean {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!shown || rect) {
      setMissing(false);
      return;
    }
    const id = setTimeout(() => setMissing(true), MISSING_MS);
    return () => clearTimeout(id);
  }, [shown, rect]);
  return missing;
}

function useRouteName(): string | null {
  const [route, setRoute] = useState<string | null>(currentRoute);
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let poll: ReturnType<typeof setInterval> | null = null;
    const attach = () => {
      unsubscribe = navigationRef.addListener('state', () => setRoute(currentRoute()));
      setRoute(currentRoute());
    };
    if (navigationRef.isReady()) attach();
    else
      poll = setInterval(() => {
        if (!navigationRef.isReady()) return;
        if (poll) clearInterval(poll);
        poll = null;
        attach();
      }, 400);
    return () => {
      unsubscribe?.();
      if (poll) clearInterval(poll);
    };
  }, []);
  return route;
}

/** The target's window rect, followed while it is shown; null when it is not mounted. */
function useTargetRect(anchor: string | null): TourTargetRect | null {
  const [rect, setRect] = useState<TourTargetRect | null>(null);
  useEffect(() => {
    if (!anchor) {
      setRect(null);
      return;
    }
    let live = true;
    const measure = () =>
      void measureAnchor(anchor).then((r) => {
        if (!live) return;
        setRect((prev) => (r && prev && Math.abs(prev.x - r.x) < 1 && Math.abs(prev.y - r.y) < 1 && Math.abs(prev.width - r.width) < 1 && Math.abs(prev.height - r.height) < 1 ? prev : r));
      });
    measure();
    const unsub = subscribeAnchors(measure);
    const id = setInterval(measure, TRACK_MS);
    return () => {
      live = false;
      unsub();
      clearInterval(id);
    };
  }, [anchor]);
  return rect;
}

export const AcademyCoachOverlay: React.FC = () => {
  useGuideData();
  useGuideFinish();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const reduceMotion = useReduceMotion();

  const active = useAcademyGuide((s) => s.active);
  const tourStep = useTourStore((s) => s.active);
  const route = useRouteName();
  const spec = active ? GUIDES[active.task] : null;
  const onPage = Boolean(spec && route && spec.routes.includes(route));
  // A tap on the card puts it away on this page; it comes back on the next visit.
  const [hiddenOn, setHiddenOn] = useState<string | null>(null);
  useEffect(() => {
    if (hiddenOn && route !== hiddenOn) setHiddenOn(null);
  }, [route, hiddenOn]);
  const shown = onPage && !tourStep;
  const rect = useTargetRect(shown && spec ? spec.anchor : null);
  // Only a rescue page can have nothing left to act on; Fill and List always show their +.
  const missing = useTargetMissing(shown && active?.task === 'rescue', rect);
  const checkedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!missing || !active || !route) return;
    const visit = `${active.node.id}|${route}`;
    if (checkedFor.current === visit) return;
    checkedFor.current = visit;
    const node = active.node;
    void useAcademyGuide.getState().check().then((r) => openDone(node, r));
  }, [missing, active, route]);
  useEffect(() => {
    if (!onPage) checkedFor.current = null;
  }, [onPage]);

  // The overlay's own window origin cancels Android's status-bar offset, as the tour does.
  const rootRef = useRef<View>(null);
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const measureRoot = useCallback(() => {
    rootRef.current?.measureInWindow((x, y) => {
      if (Number.isFinite(x) && Number.isFinite(y)) setOrigin((p) => (Math.abs(p.x - x) < 0.5 && Math.abs(p.y - y) < 0.5 ? p : { x, y }));
    });
  }, []);

  const [toast, setToast] = useState<{ name: string; n: number } | null>(null);
  const toastSource = active?.toast ?? null;
  useEffect(() => {
    if (!toastSource) return;
    setToast(toastSource);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    const id = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(id);
  }, [toastSource]);
  useEffect(() => {
    if (!active) setToast(null);
  }, [active]);

  const total = spec?.total ?? 0;
  const done = active?.done ?? 0;
  const task = active?.task ?? 'fill';
  const left = Math.max(0, total - done);
  const first = done === 0;
  const instruction = active ? (first ? t(`academy.guide.${task}.first`) : t(`academy.guide.${task}.more`, { count: left })) : '';
  const hint = active ? t(first ? `academy.guide.${task}.first_hint` : `academy.guide.${task}.more_hint`) : '';
  const toastText = toast ? t(`academy.guide.${task}.added`, { name: toast.name, n: toast.n, total }) : null;
  useAnnounce(shown && done < total ? instruction : null);
  useAnnounce(shown ? toastText : null);

  if (!active || !shown || done >= total || missing || hiddenOn === route) {
    return toast && shown && toastText ? (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <GuideToast text={toastText} sub={t(`academy.guide.${task}.added_sub`)} top={insets.top + screen.height * 0.3} reduceMotion={reduceMotion} />
      </View>
    ) : null;
  }

  const target = rect ? { x: rect.x - origin.x, y: rect.y - origin.y, width: rect.width, height: rect.height } : null;
  const round = target ? target.width / Math.max(1, target.height) < 1.4 && target.height / Math.max(1, target.width) < 1.4 : false;
  const cx = target ? target.x + target.width / 2 : 0;
  const cy = target ? target.y + target.height / 2 : 0;
  const r = target ? Math.max(target.width, target.height) / 2 + RING_GAP : 0;
  const low = target ? cy > screen.height / 2 : true;

  const cardWidth = Math.min(screen.width - spacing.base * 2, 440);
  const cardLeft = (screen.width - cardWidth) / 2;
  const tapLabelGap = spacing.lg + spacing.md;
  const cardBottom = target && low ? screen.height - (cy - r) + tapLabelGap : insets.bottom + spacing.base;

  const card = (
    <View style={styles.cardInner}>
      <View style={styles.cardTop}>
        <Image source={holoOutfitForDay(active?.node.day ?? 1)} style={styles.holo} contentFit="contain" accessibilityIgnoresInvertColors />
        <View style={styles.cardText}>
          <Text style={[styles.step, { color: colors.deepTurquoise }]}>{t('academy.cook.step', { n: done + 1, total })}</Text>
          <Text style={[styles.instruction, { color: colors.text }]} testID="academy-coach-instruction">
            {instruction}
          </Text>
        </View>
      </View>
      <Text style={[styles.hint, { color: colors.textSecondary }]}>{hint}</Text>
      <View style={styles.cardFoot}>
        <View style={styles.dots} accessible={false}>
          {Array.from({ length: total }, (_, i) => (
            <View key={i} style={[styles.dot, { backgroundColor: i <= done ? colors.deepTurquoise : colors.divider }]} testID={i <= done ? 'academy-coach-dot-on' : 'academy-coach-dot'} />
          ))}
        </View>
        <TouchableOpacity onPress={() => useAcademyGuide.getState().skip()} accessibilityRole="button" hitSlop={8} testID="academy-coach-skip">
          <Text style={[styles.skip, { color: colors.textTertiary }]}>{t('academy.guide.skip')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View ref={rootRef} onLayout={measureRoot} pointerEvents="box-none" style={StyleSheet.absoluteFill} testID="academy-coach">
      <Animated.View pointerEvents="none" style={StyleSheet.absoluteFill} entering={reduceMotion ? undefined : FadeIn.duration(220)}>
        <Svg width={screen.width} height={screen.height}>
          <Defs>
            <RadialGradient id="feather" cx={cx} cy={cy} r={r + FEATHER} gradientUnits="userSpaceOnUse">
              <Stop offset={String(r / (r + FEATHER))} stopColor="black" stopOpacity={1} />
              <Stop offset="1" stopColor="black" stopOpacity={0} />
            </RadialGradient>
            <Mask id="hole">
              <Rect x={0} y={0} width={screen.width} height={screen.height} fill="white" />
              {target && round ? <Circle cx={cx} cy={cy} r={r + FEATHER} fill="url(#feather)" /> : null}
              {target && !round ? (
                <Rect x={target.x - RING_GAP / 2} y={target.y - RING_GAP / 2} width={target.width + RING_GAP} height={target.height + RING_GAP} rx={borderRadius.large} fill="black" />
              ) : null}
            </Mask>
          </Defs>
          <Rect x={0} y={0} width={screen.width} height={screen.height} fill={DIM} mask="url(#hole)" />
        </Svg>
      </Animated.View>

      {target ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="academy-coach-spotlight">
          <View
            style={[
              round
                ? { position: 'absolute', left: cx - r - RING_GAP, top: cy - r - RING_GAP, width: (r + RING_GAP) * 2, height: (r + RING_GAP) * 2, borderRadius: r + RING_GAP }
                : { position: 'absolute', left: target.x - RING_GAP, top: target.y - RING_GAP, width: target.width + RING_GAP * 2, height: target.height + RING_GAP * 2, borderRadius: borderRadius.large + RING_GAP / 2 },
              { backgroundColor: TURQUOISE_TINT },
            ]}
          />
          <View
            style={[
              styles.ring,
              round
                ? { left: cx - r, top: cy - r, width: r * 2, height: r * 2, borderRadius: r }
                : { left: target.x - RING_GAP / 2, top: target.y - RING_GAP / 2, width: target.width + RING_GAP, height: target.height + RING_GAP, borderRadius: borderRadius.large },
              { borderColor: colors.deepTurquoise, shadowColor: colors.glowTurquoise },
            ]}
          />
          <Text
            style={[
              styles.tapHere,
              { color: colors.deepTurquoise, width: 160, left: Math.min(Math.max(cx - 80, spacing.base), screen.width - 160 - spacing.base) },
              low ? { top: cy - r - spacing.lg - spacing.xs } : { top: cy + r + spacing.sm },
            ]}
          >
            {t('academy.guide.tap_here').toUpperCase()}
          </Text>
        </View>
      ) : null}

      {toast && toastText ? <GuideToast text={toastText} sub={t(`academy.guide.${task}.added_sub`)} top={insets.top + screen.height * 0.3} reduceMotion={reduceMotion} /> : null}

      <Animated.View
        key={done}
        entering={reduceMotion ? undefined : FadeInDown.duration(260)}
        style={[styles.card, { left: cardLeft, width: cardWidth, bottom: cardBottom, borderColor: TURQUOISE_BORDER, backgroundColor: Platform.OS === 'ios' ? 'transparent' : colors.surface }]}
        accessibilityLiveRegion="polite"
        testID="academy-coach-card"
      >
        <Pressable onPress={() => setHiddenOn(route)} accessibilityRole="button" accessibilityLabel={instruction} testID="academy-coach-hide">
          {Platform.OS === 'ios' ? (
            <BlurView intensity={isLight ? 85 : 60} tint={isLight ? 'extraLight' : 'dark'}>
              {card}
            </BlurView>
          ) : (
            card
          )}
        </Pressable>
      </Animated.View>
    </View>
  );
};

const GuideToast: React.FC<{ text: string; sub: string; top: number; reduceMotion: boolean }> = ({ text, sub, top, reduceMotion }) => {
  const { colors } = useTheme();
  return (
    <Animated.View
      pointerEvents="none"
      entering={reduceMotion ? undefined : FadeInDown.duration(240)}
      exiting={reduceMotion ? undefined : FadeOut.duration(200)}
      style={[styles.toast, { top, backgroundColor: colors.surface, borderColor: TURQUOISE_BORDER, shadowColor: colors.glowTurquoise }]}
      accessibilityLiveRegion="polite"
      testID="academy-coach-toast"
    >
      <View style={[styles.check, { backgroundColor: colors.deepTurquoise }]}>
        <Ionicons name="checkmark" size={20} color={colors.luxuryBlack} />
      </View>
      <View style={styles.cardText}>
        <Text style={[styles.toastTitle, { color: colors.text }]} numberOfLines={2} testID="academy-coach-toast-text">
          {text}
        </Text>
        <Text style={[styles.toastSub, { color: colors.textSecondary }]}>{sub}</Text>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  ring: { position: 'absolute', borderWidth: 2, shadowOpacity: 0.8, shadowRadius: 16, shadowOffset: { width: 0, height: 0 } },
  tapHere: { position: 'absolute', ...textStyles.micro, fontWeight: '700', letterSpacing: 2, textAlign: 'center' },
  card: { position: 'absolute', borderRadius: borderRadius.large, borderWidth: 1, overflow: 'hidden' },
  cardInner: { padding: spacing.base },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  holo: { width: 52, height: 52 },
  cardText: { flex: 1 },
  step: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  instruction: { ...textStyles.h3, fontWeight: '700', marginTop: 2 },
  hint: { ...textStyles.body, marginTop: spacing.md },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md },
  dots: { flexDirection: 'row', gap: spacing.xs },
  dot: { width: 28, height: 4, borderRadius: 2 },
  skip: { ...textStyles.caption },
  toast: {
    position: 'absolute',
    left: layout.screenPadding,
    right: layout.screenPadding,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.large,
    padding: spacing.base,
    shadowOpacity: 0.4,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
  },
  check: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  toastTitle: { ...textStyles.bodyLarge, fontWeight: '700' },
  toastSub: { ...textStyles.caption, marginTop: 2 },
});
