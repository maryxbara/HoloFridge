/**
 * Guided Tour — overlay renderer
 *
 * Mounted once near the app root (see App.tsx), next to the other global
 * overlays. Renders nothing at all while no tour step is active, so it has
 * zero visual or behavioural impact outside the tour.
 *
 * Visual language: reuses the app's existing "just added" glow pattern
 * (1.5px border + soft tinted fill + zero-offset glow shadow — see
 * CategoryItemsScreen / HomeScreen) in the brand turquoise, plus the
 * ProductAddedCard glass-card look for Holo's tooltip.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { spacing } from '@/theme/spacing';
import { navigationRef } from '@/navigation/navigationRef';
import { useAuthStore } from '@/store/useAuthStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { HoloHologram } from '@/components/holo/HoloHologram';
import {
  hasAnchor,
  hasScrollHost,
  measureAnchor,
  scrollAnchorIntoView,
} from './anchorRegistry';
import { ROUTE_TO_PAGE, TOUR_STEPS, TOUR_RELEASE_DATE_ISO } from './steps';
import { TourUpgradeIntro } from './TourUpgradeIntro';
import { useTourStore } from './useTourStore';
import type { TourStep, TourTargetRect } from './types';

const DIM_COLOR = 'rgba(10, 20, 24, 0.42)';
/**
 * Padding around the measured target: just enough for the 1.5px border to sit
 * outside the element without overlapping its content.
 */
const GLOW_PADDING = 3;
const GLOW_RADIUS = 18;
/** How long we retry measuring a missing target before silently skipping. */
const MEASURE_RETRIES = 8;
const MEASURE_RETRY_MS = 250;
/** Two consecutive measurements within this delta = layout has settled. */
const STABLE_TOLERANCE_PX = 2;
const STABLE_CONFIRM_MS = 140;
/** Auto-scroll: attempts + time for the animated scroll to settle. */
const SCROLL_ATTEMPTS = 2;
const SCROLL_SETTLE_MS = 420;
/** While a step is visible, keep the glow pinned to its target. */
const TRACK_INTERVAL_MS = 400;
/** Delay after a page opens before its chapter starts (lets anchors mount). */
const CHAPTER_START_DELAY_MS = 650;
const SKIP_NOTE_DURATION_MS = 4200;
/**
 * On a phone the card spans the screen minus its side margins; on a tablet that
 * would stretch one sentence across the whole width, so it stops here and sits
 * centred instead (the same reading width the upgrade intro uses).
 */
const CARD_MAX_WIDTH = 420;

const stepById = new Map(TOUR_STEPS.map((s) => [s.id, s]));

export const TourOverlay: React.FC = () => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const insets = useSafeAreaInsets();
  // Live window size: iPad multitasking and foldables resize the window while
  // a step is up, and the card's geometry has to follow it.
  const screen = useWindowDimensions();

  const user = useAuthStore((s) => s.user);
  const planId = useSubscriptionStore((s) => s.planId);
  const subscriptionFetched = useSubscriptionStore((s) => s.lastFetchedAt !== null);

  const active = useTourStore((s) => s.active);
  const initialized = useTourStore((s) => s.initialized);
  const skipNoteVisible = useTourStore((s) => s.skipNoteVisible);
  const initForUser = useTourStore((s) => s.initForUser);
  const handlePlanChange = useTourStore((s) => s.handlePlanChange);
  const maybeStartChapter = useTourStore((s) => s.maybeStartChapter);
  const advance = useTourStore((s) => s.advance);
  const skipMissingStep = useTourStore((s) => s.skipMissingStep);
  const skipTour = useTourStore((s) => s.skipTour);
  const endChapter = useTourStore((s) => s.endChapter);
  const hideSkipNote = useTourStore((s) => s.hideSkipNote);

  /**
   * The settled target rect, tagged with the step it was measured for.
   * The tag is essential: right after "Next" the component re-renders (and
   * effects run) while this state still holds the PREVIOUS step's rect.
   * Without the tag, the fade effect fired with that stale rect, marked the
   * new step as already-faded, and the real fade never ran — the overlay
   * froze invisible under the bridge dim ("app stuck" after tapping Next).
   */
  const [measured, setMeasured] = useState<{
    stepId: string;
    rect: TourTargetRect;
  } | null>(null);
  const [cardHeight, setCardHeight] = useState(0);
  /** Plan-upgrade celebration finished (or no celebration needed). */
  const [introDone, setIntroDone] = useState(true);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  /**
   * Window origin of the overlay's own root, measured the same way anchors are
   * (measureInWindow). On Android a translucent status bar / display cutout can
   * offset window coordinates relative to the app's layout space; subtracting
   * the overlay's own origin cancels that offset out so the glow lands exactly
   * on the element — identically to iOS, where this origin is simply {0,0}.
   */
  const rootRef = useRef<View>(null);
  const [rootOffset, setRootOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const measureRoot = useCallback(() => {
    const view = rootRef.current;
    if (!view) return;
    view.measureInWindow((x, y) => {
      if (
        typeof x === 'number' &&
        typeof y === 'number' &&
        !Number.isNaN(x) &&
        !Number.isNaN(y)
      ) {
        setRootOffset((prev) =>
          Math.abs(prev.x - x) <= 0.5 && Math.abs(prev.y - y) <= 0.5
            ? prev
            : { x, y },
        );
      }
    });
  }, []);
  const chapterTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** A step already appeared in this chapter → bridge transitions with dim. */
  const shownInChapter = useRef(false);

  /* ── Per-user initialization ─────────────────────────────────────────────
   * For EXISTING (pre-release) accounts the baseline is computed from the
   * current plan, so we wait until the subscription has been fetched —
   * otherwise an existing premium user could be baselined as free and then
   * wrongly receive an "upgrade" mini-tour when the real plan loads.
   * New accounts start with an empty seen set regardless of plan, so they
   * initialize immediately (no dependency on the subscription fetch). */
  useEffect(() => {
    if (!user?.id) return;
    const createdAtIso = (user as { created_at?: string }).created_at ?? null;
    const createdAt = createdAtIso ? Date.parse(createdAtIso) : NaN;
    const isNewAccount =
      Number.isFinite(createdAt) && createdAt >= Date.parse(TOUR_RELEASE_DATE_ISO);
    if (isNewAccount || subscriptionFetched) {
      void initForUser(user.id, createdAtIso);
    }
  }, [user?.id, subscriptionFetched, initForUser]);

  /* ── Plan-change detection (upgrade → "What's new" mini-tour) ──────────── */
  useEffect(() => {
    if (initialized) handlePlanChange(planId);
  }, [planId, initialized, handlePlanChange]);

  /* ── Route tracking: start/stop chapters as pages open ─────────────────── */
  const onRouteChange = useCallback(() => {
    const routeName = navigationRef.isReady()
      ? navigationRef.getCurrentRoute()?.name
      : undefined;
    if (chapterTimer.current) clearTimeout(chapterTimer.current);

    const pageId = routeName ? ROUTE_TO_PAGE[routeName] : undefined;
    if (!pageId) {
      endChapter();
      return;
    }
    const activeChapter = useTourStore.getState().active;
    if (activeChapter && activeChapter.pageId !== pageId) endChapter();

    chapterTimer.current = setTimeout(() => {
      // Re-check the route: fast navigation may have moved on already.
      const current = navigationRef.isReady()
        ? navigationRef.getCurrentRoute()?.name
        : undefined;
      if (current === routeName) maybeStartChapter(pageId);
    }, CHAPTER_START_DELAY_MS);
  }, [endChapter, maybeStartChapter]);

  useEffect(() => {
    if (!initialized) return;

    let unsubscribe: (() => void) | undefined;
    let readyPoll: ReturnType<typeof setInterval> | null = null;

    const attach = () => {
      unsubscribe = navigationRef.addListener('state', onRouteChange);
      onRouteChange(); // evaluate the page we're already on
    };

    if (navigationRef.isReady()) {
      attach();
    } else {
      readyPoll = setInterval(() => {
        if (navigationRef.isReady()) {
          if (readyPoll) clearInterval(readyPoll);
          readyPoll = null;
          attach();
        }
      }, 400);
    }

    return () => {
      if (unsubscribe) unsubscribe();
      if (readyPoll) clearInterval(readyPoll);
      if (chapterTimer.current) clearTimeout(chapterTimer.current);
    };
  }, [initialized, onRouteChange]);

  /* ── Plan-upgrade celebration & chapter lifecycle ──────────────────────── */
  useEffect(() => {
    if (!active) {
      shownInChapter.current = false;
      return;
    }
    // A chapter that carries the "What's new" intro starts with the full-
    // screen celebration moment (same trigger/persistence as before).
    if (active.showIntro && active.index === 0) setIntroDone(false);
  }, [active]);

  /* ── Measure the current step's target (retry, then skip silently) ─────── */
  const currentStep: TourStep | undefined = active
    ? stepById.get(active.stepIds[active.index])
    : undefined;

  // A rect only counts for the step it was measured for — never a leftover
  // from the previous step (see the `measured` state comment above).
  const rect: TourTargetRect | null =
    measured && currentStep && measured.stepId === currentStep.id
      ? measured.rect
      : null;

  /**
   * The chapter's steps that can actually be shown: the current one plus those
   * whose target is mounted. Steps anchored to absent UI are passed over by the
   * store, so counting them would make the progress jump (…3/7 → 7/7).
   */
  const shownStepIds = active
    ? active.stepIds.filter((id, i) => {
        if (i === active.index) return true;
        const step = stepById.get(id);
        return !!step && hasAnchor(step.targetElementId);
      })
    : [];

  useEffect(() => {
    if (!currentStep) {
      setMeasured(null);
      return;
    }
    let cancelled = false;
    let attempt = 0;
    let scrollsUsed = 0;
    let trackTimer: ReturnType<typeof setInterval> | null = null;
    setMeasured(null);
    setCardHeight(0);
    fadeAnim.setValue(0); // never flash the next step before it is ready

    const wait = (ms: number) =>
      new Promise<void>((r) => {
        setTimeout(r, ms);
      });

    const sameRect = (a: TourTargetRect, b: TourTargetRect) =>
      Math.abs(a.x - b.x) <= STABLE_TOLERANCE_PX &&
      Math.abs(a.y - b.y) <= STABLE_TOLERANCE_PX &&
      Math.abs(a.width - b.width) <= STABLE_TOLERANCE_PX &&
      Math.abs(a.height - b.height) <= STABLE_TOLERANCE_PX;

    /** Fraction of the target inside the vertical safe viewport. */
    const visibleFraction = (r: TourTargetRect) => {
      const window = Dimensions.get('window');
      const top = Math.max(r.y, insets.top);
      const bottom = Math.min(r.y + r.height, window.height - insets.bottom);
      return r.height > 0 ? Math.max(0, bottom - top) / r.height : 0;
    };

    /** Glow and card only appear once the target is settled and visible. */
    const resolveRect = async (): Promise<TourTargetRect | null> => {
      while (!cancelled && attempt < MEASURE_RETRIES) {
        const measured = await measureAnchor(currentStep.targetElementId);
        if (cancelled) return null;

        if (!measured) {
          attempt += 1;
          await wait(MEASURE_RETRY_MS);
          continue;
        }

        // Target exists but is (partly) outside the viewport: scroll it into
        // view FIRST, then re-measure — glow and card appear only after.
        if (
          visibleFraction(measured) < 0.999 &&
          scrollsUsed < SCROLL_ATTEMPTS &&
          hasScrollHost(currentStep.pageId)
        ) {
          scrollsUsed += 1;
          const issued = await scrollAnchorIntoView(
            currentStep.pageId,
            currentStep.targetElementId,
            insets.top + Math.round(Dimensions.get('window').height * 0.22),
          );
          if (cancelled) return null;
          if (issued) {
            await wait(SCROLL_SETTLE_MS);
            continue;
          }
        }

        // Mostly hidden and cannot be scrolled into view → keep retrying
        // (it may still be loading in), then skip silently.
        if (visibleFraction(measured) < 0.55) {
          attempt += 1;
          await wait(MEASURE_RETRY_MS);
          continue;
        }

        // Confirm the layout has settled so the card never anchors to a
        // rect that is still shifting (lists loading, scroll momentum…).
        await wait(STABLE_CONFIRM_MS);
        if (cancelled) return null;
        const confirm = await measureAnchor(currentStep.targetElementId);
        if (cancelled) return null;
        if (confirm && sameRect(measured, confirm)) return confirm;

        attempt += 1;
      }
      return null;
    };

    void (async () => {
      const settled = await resolveRect();
      if (cancelled) return;
      if (!settled) {
        // Target missing (empty state, hidden by plan, unreachable) —
        // skip this step silently and let the tour continue.
        skipMissingStep();
        return;
      }
      setMeasured({ stepId: currentStep.id, rect: settled });

      // Keep the glow pinned: if the user scrolls or layout shifts while the
      // step is up, follow the target instead of floating over old content.
      let last = settled;
      trackTimer = setInterval(() => {
        void measureAnchor(currentStep.targetElementId).then((m) => {
          if (cancelled || !m) return;
          if (!sameRect(m, last)) {
            last = m;
            setMeasured({ stepId: currentStep.id, rect: m });
          }
        });
      }, TRACK_INTERVAL_MS);
    })();

    return () => {
      cancelled = true;
      if (trackTimer) clearInterval(trackTimer);
    };
  }, [currentStep, skipMissingStep, insets.top, insets.bottom, fadeAnim]);

  /* ── Fade the overlay in when a step is ready ──────────────────────────
   * Glow and card appear TOGETHER: the fade starts only once the target rect
   * is settled AND the card height is measured, and runs once per step (rect
   * updates from target tracking don't re-trigger it). */
  const fadedStepId = useRef<string | null>(null);
  useEffect(() => {
    if (!currentStep || !rect || cardHeight === 0) {
      if (!currentStep) fadedStepId.current = null;
      return;
    }
    if (fadedStepId.current === currentStep.id) return;
    fadedStepId.current = currentStep.id;
    shownInChapter.current = true;
    fadeAnim.setValue(0);
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [rect, cardHeight, currentStep, fadeAnim]);

  /* ── Skip-note auto hide ───────────────────────────────────────────────── */
  useEffect(() => {
    if (!skipNoteVisible) return;
    const timer = setTimeout(hideSkipNote, SKIP_NOTE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [skipNoteVisible, hideSkipNote]);

  /* ── Render ────────────────────────────────────────────────────────────── */

  // Side margins on a phone, a centred reading column on a tablet — shared by
  // the step card and the skip note.
  const cardWidth = Math.min(screen.width - spacing.lg * 2, CARD_MAX_WIDTH);
  const cardLeft = Math.max(Math.round((screen.width - cardWidth) / 2), spacing.lg);

  if (skipNoteVisible && !active) {
    return (
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <View
          style={[
            styles.skipNote,
            {
              left: cardLeft,
              width: cardWidth,
              bottom: insets.bottom + 96,
              backgroundColor: isLight
                ? 'rgba(255, 255, 255, 0.94)'
                : 'rgba(30, 30, 30, 0.94)',
              borderColor: isLight
                ? 'rgba(50, 192, 181, 0.25)'
                : 'rgba(255, 255, 255, 0.12)',
            },
          ]}
        >
          <Text style={[styles.skipNoteText, { color: colors.text }]}>
            {t('tour.skipNote')}
          </Text>
        </View>
      </View>
    );
  }

  if (!active || !currentStep) return null;

  // Plan-upgrade celebration: full-screen Holo moment before the first card.
  if (active.showIntro && !introDone) {
    return <TourUpgradeIntro onDone={() => setIntroDone(true)} />;
  }

  // Between steps ("Next" tapped, next target being scrolled/measured):
  // bridge with a steady dim so there is never a dead empty state. Chapter
  // starts (nothing shown yet) stay invisible, exactly as before.
  if (!rect) {
    if (!shownInChapter.current) return null;
    return (
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: DIM_COLOR }]}
      />
    );
  }

  // Translate the window-space measurement into the overlay's own coordinate
  // space (see rootOffset) so the glow lines up on every platform.
  const localX = rect.x - rootOffset.x;
  const localY = rect.y - rootOffset.y;
  // Glow hugs the SPECIFIC measured element, clamped to the screen so the
  // frame always has sane, non-negative geometry.
  const glowLeft = Math.max(localX - GLOW_PADDING, 2);
  const glowTop = Math.max(localY - GLOW_PADDING, 2);
  const glow = {
    x: glowLeft,
    y: glowTop,
    width: Math.max(
      Math.min(rect.width + GLOW_PADDING * 2, screen.width - glowLeft - 2),
      1,
    ),
    height: Math.max(
      Math.min(rect.height + GLOW_PADDING * 2, screen.height - glowTop - 2),
      1,
    ),
  };

  const glowRadius = Math.min(GLOW_RADIUS, glow.width / 2, glow.height / 2);

  // Card sits adjacent to the glow — below when there is room, otherwise
  // above — and is always clamped fully inside the safe area so it can never
  // be cut off, on any screen size.
  const cardMargin = spacing.md;
  const safeTop = insets.top + spacing.sm;
  const safeBottom = screen.height - Math.max(insets.bottom, spacing.sm);
  // The card can never be taller than the safe viewport: past that its own text
  // scrolls, so Skip and Next stay on screen on short screens and at the
  // largest text sizes.
  const maxCardHeight = Math.max(safeBottom - safeTop, 140);
  const estimatedCard = Math.min(cardHeight || 170, maxCardHeight);
  const spaceBelow = safeBottom - (glow.y + glow.height) - cardMargin;
  const spaceAbove = glow.y - safeTop - cardMargin;
  const below = spaceBelow >= estimatedCard || spaceBelow >= spaceAbove;
  const preferredTop = below
    ? glow.y + glow.height + cardMargin
    : glow.y - estimatedCard - cardMargin;
  const cardTop = Math.min(
    Math.max(preferredTop, safeTop),
    Math.max(safeBottom - estimatedCard, safeTop),
  );

  const stepCount = shownStepIds.length;
  const stepPosition = Math.max(shownStepIds.indexOf(currentStep.id) + 1, 1);
  const isLastStep = stepPosition === stepCount;

  const cardInner = (
    <View style={styles.cardContent}>
      {/* Holo hologram — the same asset as the Holo tab icon, with its
          subtle glow, in place of the old "HOLO" text label. */}
      <View style={styles.cardHolo}>
        <HoloHologram
          size={30}
          intensity={0.7}
          interactive={false}
          animationState="idle"
        />
      </View>
      {/* Title and body wrap freely — the card measures its own height, so
          longer locale strings are never truncated or clipped. Once the card
          hits the viewport cap, this block scrolls rather than growing. */}
      <ScrollView style={styles.cardScroll} bounces={false} alwaysBounceVertical={false}>
        <Text style={[styles.cardTitle, { color: colors.text }]} maxFontSizeMultiplier={1.4}>
          {t(currentStep.titleKey)}
        </Text>
        <Text style={[styles.cardText, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.4}>
          {t(currentStep.textKey)}
        </Text>
      </ScrollView>
      <View style={styles.cardFooter}>
        <TouchableOpacity
          onPress={skipTour}
          hitSlop={8}
          activeOpacity={0.7}
          style={styles.skipButton}
        >
          <Text style={[styles.skipLabel, { color: colors.textTertiary }]} maxFontSizeMultiplier={1.4}>
            {t('tour.skip')}
          </Text>
        </TouchableOpacity>
        <View style={styles.footerRight}>
          {stepCount > 1 && (
            <Text
              style={[styles.progress, { color: colors.textTertiary }]}
              maxFontSizeMultiplier={1.4}
            >
              {stepPosition} / {stepCount}
            </Text>
          )}
          <TouchableOpacity
            onPress={advance}
            activeOpacity={0.8}
            style={[styles.nextButton, { backgroundColor: colors.deepTurquoise }]}
          >
            <Text style={styles.nextLabel} maxFontSizeMultiplier={1.4}>
              {isLastStep ? t('tour.done') : t('tour.next')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  return (
    <View
      ref={rootRef}
      onLayout={measureRoot}
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
    >
      {/* Mid-chapter cross-fade: the steady bridge dim fades out exactly as
          the next step's dim+glow+card fade in — no undimmed flash. */}
      {shownInChapter.current && (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: DIM_COLOR,
              opacity: fadeAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [1, 0],
              }),
            },
          ]}
        />
      )}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fadeAnim }]}>
      {/* Even, full-screen dim. It deliberately does NOT cut a hole around the
          target: a cutout can only be rectangular, so every round button ended
          up wearing a hard-edged square of undimmed background. The turquoise
          frame below is the only highlight. */}
      <View style={[styles.dim, StyleSheet.absoluteFill]} />

      {/* Glow frame over the target — tapping it advances (same as Next).
          Border + zero-offset shadow only, NO background fill: the element
          stays visible through it exactly as it is. The radius follows the
          element's own shape — small round buttons get a circle/pill, cards
          keep their rounded corners. */}
      <Pressable
        onPress={advance}
        style={[
          styles.glowFrame,
          {
            top: glow.y,
            left: glow.x,
            width: glow.width,
            height: glow.height,
            borderRadius: glowRadius,
            borderColor: colors.deepTurquoise,
            shadowColor: isLight ? colors.deepTurquoise : colors.glowTurquoise,
          },
        ]}
      />

      {/* Holo's glass tooltip card. */}
      <View
        onLayout={(e) => setCardHeight(e.nativeEvent.layout.height)}
        style={[
          styles.card,
          {
            top: cardTop,
            left: cardLeft,
            width: cardWidth,
            maxHeight: maxCardHeight,
            opacity: cardHeight === 0 ? 0 : 1,
            borderColor: isLight
              ? 'rgba(50, 192, 181, 0.22)'
              : 'rgba(255, 255, 255, 0.12)',
            backgroundColor:
              Platform.OS === 'ios'
                ? 'transparent'
                : isLight
                  ? 'rgba(255, 253, 248, 0.97)'
                  : 'rgba(24, 24, 24, 0.97)',
          },
        ]}
      >
        {Platform.OS === 'ios' ? (
          <BlurView
            intensity={isLight ? 85 : 60}
            tint={isLight ? 'extraLight' : 'dark'}
            style={styles.cardBlur}
          >
            {cardInner}
          </BlurView>
        ) : (
          cardInner
        )}
      </View>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  dim: {
    position: 'absolute',
    backgroundColor: DIM_COLOR,
  },
  glowFrame: {
    position: 'absolute',
    // Just-added glow recipe, minus any fill: thin turquoise border with a
    // soft zero-offset shadow. No elevation — Android elevation shadows
    // require an opaque background and would paint a grey box behind the
    // transparent frame.
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 12,
  },
  card: {
    position: 'absolute',
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: Platform.OS === 'android' ? 8 : 12,
  },
  cardBlur: {
    width: '100%',
    // Part of the chain that lets the card shrink into the height cap above
    // instead of overflowing it: blur → content → the scrolling text block.
    flexShrink: 1,
  },
  cardContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md + 2,
    paddingBottom: spacing.md,
    flexShrink: 1,
  },
  cardScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  cardHolo: {
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
    marginBottom: 4,
  },
  cardText: {
    fontSize: 14,
    lineHeight: 20,
  },
  cardFooter: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  progress: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  skipButton: {
    // Long locale strings shrink/wrap instead of pushing the footer apart.
    flexShrink: 1,
    marginRight: spacing.sm,
  },
  skipLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  nextButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
    borderRadius: 999,
  },
  nextLabel: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  skipNote: {
    position: 'absolute',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 6,
  },
  skipNoteText: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
});
