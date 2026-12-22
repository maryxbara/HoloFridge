/**
 * Cuisine Picker Sheet
 *
 * A centered glass card (same surface style as the "Holo choice" pick moment)
 * where Holo asks which cuisines the user is in the mood for. Flow: Holo
 * hologram + short question + a gentle mix of floating cuisine emojis stays up
 * until the user taps to continue -> a multi-select chip picker built from the
 * cuisines that actually exist in the loaded recipe data, most popular first.
 * "Show recipes" applies the local filter; there are no AI or network calls.
 *
 * Holo can also decide for you: the sparkles next to "Show recipes" roll a
 * roulette across the chips and land on a winner, which then becomes selected
 * exactly as if it had been tapped. The user still taps "Show recipes".
 *
 * Emojis use <HoloEmoji> (crisp PNG assets) rather than raw Unicode text so
 * they never fall back to tofu boxes. Each cuisine is mapped to a
 * representative emoji that resolves to a real Holo PNG.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Pressable,
  ScrollView,
  TouchableOpacity,
  Animated,
  Dimensions,
  Easing,
  Platform,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { spacing } from '@/theme';
import { getGlassmorphicCardStyle, getEnhancedShadow } from '@/utils/glassmorphism';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { pickWeightedId } from '@/features/holoPick';
import type { CuisineOption } from '@/utils/cuisineFilter';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

const DEEP_TURQUOISE = '#32C0B5';

const HOLO_CHEF_IMAGE = require('@/assets/holo/holo_chef.png');

/** A curated, non-chaotic mix of cuisine emojis for the intro moment. */
const INTRO_EMOJIS = ['🍕', '🍣', '🌮', '🥐', '🍜', '🍛', '🥘'];

/**
 * Representative emoji per cuisine. Every emoji here resolves to a DISTINCT
 * crisp Holo PNG (see holoEmojiMap) — chosen so no two cuisines share the same
 * icon and none uses a meat glyph. Unknown cuisines fall back to cutlery.
 */
const CUISINE_EMOJI: Record<string, string> = {
  italian: '🍝', asian: '🍱', american: '🍔', mexican: '🌮',
  mediterranean: '🫒', indian: '🍛', thai: '🍜', french: '🥐',
  chinese: '🥡', japanese: '🍣', korean: '🍚', vietnamese: '🍲',
  german: '🥨', british: '🐟', greek: '🥗', spanish: '🥘',
  middle_eastern: '🧆', african: '🍠', caribbean: '🥥',
  latin_american: '🌯', international: '🍽️', ukrainian: '🥟',
  lithuanian: '🥔', turkish: '🥙', moroccan: '🍵', portuguese: '🍮',
  lebanese: '🌿', swedish: '🫐', polish: '🥧', romanian: '🌽',
  ethiopian: '🌶️', georgian: '🧀', peruvian: '🦐',
  // Additional world cuisines that can appear in the data.
  armenian: '🍢', brazilian: '🥭', czech: '🍺', danish: '🍩',
  estonian: '🍞', austrian: '🍰', hungarian: '🫑', russian: '🫖',
  swiss: '🍫', belgian: '🧇', dutch: '🥞', irish: '🥣',
  argentinian: '🍇', argentine: '🍇', filipino: '🍍', indonesian: '🥜',
  malaysian: '🦀', singaporean: '🦞', cuban: '🥪', hawaiian: '🍹',
  scandinavian: '🦪', nordic: '🥛', finnish: '🍄', norwegian: '🦑',
  icelandic: '🧊', cajun: '🫘', creole: '🍅', southern: '🍑',
  eastern_european: '🥬', slovak: '🧅',
};
const DEFAULT_CUISINE_EMOJI = '🍴';

/**
 * Global popularity order used to break ties between cuisines that have the
 * same number of recipes, so the most-loved cuisines surface first.
 */
const POPULARITY_ORDER = [
  'italian', 'mexican', 'chinese', 'japanese', 'indian', 'thai', 'american',
  'french', 'mediterranean', 'greek', 'spanish', 'korean', 'vietnamese',
  'middle_eastern', 'turkish', 'german', 'british', 'international',
];
const popularityRank = (key: string): number => {
  const idx = POPULARITY_ORDER.indexOf(key);
  return idx === -1 ? POPULARITY_ORDER.length : idx;
};

const cuisineEmoji = (key: string): string =>
  CUISINE_EMOJI[key] ?? DEFAULT_CUISINE_EMOJI;

/**
 * Roulette timing, mirroring the plan page's "Holo picks the winner" beat so the
 * two moments feel identical. That one translates a single spotlight across a
 * fixed-stride thumbnail row; cuisine chips are variable-width and wrap across
 * rows, so the highlight hops by index instead.
 */
const ROULETTE_TOTAL_MS = 2200;
const ROULETTE_SETTLE_MS = 280;
const ROULETTE_STEP_BASE_MS = 55;
const ROULETTE_STEP_RAMP_MS = 165;
/** How long the winner stays lit before it settles into a normal selection. */
const ROULETTE_WINNER_HOLD_MS = 700;
/** Half a breath of the sparkle glow — one fade out or back in. */
const SPARKLE_GLOW_MS = 520;

/**
 * Decelerating hop durations for one roulette run. Built up front so the timer
 * chain is finite by construction and can never run away.
 */
function buildHopDurations(): number[] {
  const durations: number[] = [];
  let acc = 0;
  while (acc < ROULETTE_TOTAL_MS - ROULETTE_SETTLE_MS) {
    const step =
      ROULETTE_STEP_BASE_MS + (acc / ROULETTE_TOTAL_MS) * ROULETTE_STEP_RAMP_MS;
    durations.push(step);
    acc += step;
  }
  return durations;
}

interface CuisinePickerSheetProps {
  visible: boolean;
  /** Distinct cuisines derived from the loaded recipe data. */
  availableCuisines: CuisineOption[];
  /** Cuisine keys currently applied (so re-opening keeps the selection). */
  initialSelected: string[];
  /** Called with the chosen cuisine keys when "Show recipes" is tapped. */
  onApply: (keys: string[]) => void;
  onClose: () => void;
}

/** Fallback label ("middle_eastern" -> "Middle Eastern") when no i18n string. */
function humanizeKey(key: string): string {
  return key
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/** A single gently pulsing cuisine emoji used during the intro moment. */
const PulsingEmoji: React.FC<{ emoji: string; index: number; visible: boolean }> = ({
  emoji,
  index,
  visible,
}) => {
  const anim = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReduceMotion();

  // Under Reduce Motion the emoji rests at its first frame.
  useEffect(() => {
    if (!visible || reduceMotion) {
      anim.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {
          toValue: 1,
          duration: 900,
          delay: index * 110,
          useNativeDriver: true,
        }),
        Animated.timing(anim, {
          toValue: 0,
          duration: 900,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [visible, index, reduceMotion]);

  const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1.12] });
  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [4, -5] });
  const opacity = anim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] });

  return (
    <Animated.View style={{ opacity, transform: [{ scale }, { translateY }] }}>
      <HoloEmoji emoji={emoji} size={34} />
    </Animated.View>
  );
};

export const CuisinePickerSheet: React.FC<CuisinePickerSheetProps> = ({
  visible,
  availableCuisines,
  initialSelected,
  onApply,
  onClose,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  // Intro stays up until the user taps; then the picker is revealed. 'choosing'
  // is the Holo roulette, which renders the same picker body so nothing shifts.
  const [phase, setPhase] = useState<'intro' | 'picker' | 'choosing'>('intro');
  const [selected, setSelected] = useState<string[]>(initialSelected);
  /** Cuisine the roulette is currently lighting up. */
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  /** The winner, lit while it is held before settling into a selection. */
  const [winnerKeyHeld, setWinnerKeyHeld] = useState<string | null>(null);
  /** Cuisines in the running, so everything else can recede while Holo decides. */
  const [choosingPool, setChoosingPool] = useState<string[] | null>(null);

  const isChoosing = phase === 'choosing';

  const hopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Selection snapshot restored if the roulette is cancelled mid-run. */
  const prevSelectedRef = useRef<string[]>([]);
  const scrollRef = useRef<ScrollView>(null);
  /**
   * Chip rects within the scroll content, so the winner can be scrolled into
   * view. Keyed by cuisine rather than row index: `options` is re-derived from
   * the loaded recipe data and can reorder, which would leave index-keyed rects
   * pointing at the wrong chip.
   */
  const chipLayouts = useRef(new Map<string, { y: number; height: number }>());
  const viewportHeightRef = useRef(0);
  const scrollOffsetRef = useRef(0);
  const contentHeightRef = useRef(0);

  const clearHopTimer = useCallback(() => {
    if (hopTimerRef.current !== null) {
      clearTimeout(hopTimerRef.current);
      hopTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!visible) {
      clearHopTimer();
      return;
    }
    clearHopTimer();
    setSelected(initialSelected);
    setPhase('intro');
    setHighlightKey(null);
    setWinnerKeyHeld(null);
    setChoosingPool(null);
    chipLayouts.current.clear();
    // The list remounts at the top, but onScroll won't fire to tell us that —
    // a stale offset makes revealWinner think an off-screen winner is in view.
    scrollOffsetRef.current = 0;
    // initialSelected intentionally excluded: only re-run when opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Never leave a pending hop behind on unmount.
  useEffect(() => clearHopTimer, [clearHopTimer]);

  // The sparkles breathe with light for as long as Holo is choosing. 0 is the
  // resting state, so the mark sits full-strength when nothing is happening.
  // Under Reduce Motion they rest at 0 throughout.
  const sparkleGlow = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReduceMotion();
  useEffect(() => {
    if (!isChoosing || reduceMotion) {
      sparkleGlow.setValue(0);
      return;
    }
    const breathe = (toValue: number) =>
      Animated.timing(sparkleGlow, {
        toValue,
        duration: SPARKLE_GLOW_MS,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      });
    const loop = Animated.loop(Animated.sequence([breathe(1), breathe(0)]));
    loop.start();
    return () => loop.stop();
  }, [isChoosing, sparkleGlow, reduceMotion]);

  const glassStyle = getGlassmorphicCardStyle(isLight);
  const shadowStyle = getEnhancedShadow();

  // Turquoise frame + soft zero-offset glow — the same "Holo choice" card look.
  const highlightStyle = {
    borderWidth: 1.5,
    borderColor: colors.deepTurquoise,
    shadowColor: (colors as any).glowTurquoise ?? colors.deepTurquoise,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 18,
  };

  // Most popular first: recipe count desc, then global popularity, then label.
  const options = useMemo(() => {
    const sorted = availableCuisines
      .map((c) => ({
        key: c.key,
        count: c.count,
        label: t(`recipes.filters.cuisineOptions.${c.key}`, humanizeKey(c.key)),
        emoji: cuisineEmoji(c.key),
      }))
      .sort(
        (a, b) =>
          b.count - a.count ||
          popularityRank(a.key) - popularityRank(b.key) ||
          a.label.localeCompare(b.label),
      );

    // Ukrainian always sits directly next to Lithuanian, regardless of the
    // popularity/count sort above (explicit product request).
    const lithuaniaIdx = sorted.findIndex((o) => o.key === 'lithuanian');
    const ukraineIdx = sorted.findIndex((o) => o.key === 'ukrainian');
    if (lithuaniaIdx !== -1 && ukraineIdx !== -1 && ukraineIdx !== lithuaniaIdx + 1) {
      const [ukraine] = sorted.splice(ukraineIdx, 1);
      const insertAfter = sorted.findIndex((o) => o.key === 'lithuanian');
      sorted.splice(insertAfter + 1, 0, ukraine);
    }

    return sorted;
  }, [availableCuisines, t]);

  const toggle = (key: string) => {
    setSelected((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const canApply = selected.length > 0;

  /**
   * Bring the winning chip into view with one smooth scroll. Skipped when it is
   * already fully visible or was never measured, so there is no pointless jump.
   */
  const revealWinner = useCallback((winnerKey: string) => {
    const rect = chipLayouts.current.get(winnerKey);
    const viewport = viewportHeightRef.current;
    if (!rect || viewport <= 0) return;

    const offset = scrollOffsetRef.current;
    const fullyVisible =
      rect.y >= offset && rect.y + rect.height <= offset + viewport;
    if (fullyVisible) return;

    let target = Math.max(0, rect.y - (viewport - rect.height) / 2);
    // Only clamp once the content is known to overflow; clamping against an
    // unmeasured height would pin the target back to the top and cancel the
    // reveal. Overshoot is clamped natively anyway.
    const contentHeight = contentHeightRef.current;
    if (contentHeight > viewport) {
      target = Math.min(target, contentHeight - viewport);
    }
    scrollRef.current?.scrollTo({ y: target, animated: true });
  }, []);

  /**
   * Holo decides. With two or more cuisines already selected it narrows those
   * down ("help me choose between these"); otherwise it weighs every available
   * cuisine, since there is nothing to decide between a single chip. The winner
   * always replaces the selection — it is never added on top.
   */
  const handleHoloChoose = useCallback(() => {
    if (isChoosing) return;

    const pool = selected.length >= 2 ? selected : options.map((o) => o.key);
    if (pool.length === 0) return;

    // Resolved up front so the outcome holds even if the animation is cut short.
    const winnerKey = pickWeightedId(
      pool.map((key) => ({ id: key, weight: {} })),
      Math.random,
    );
    if (!winnerKey) return;

    // Hop in the order the chips are laid out, not the order they were selected.
    const poolKeys = options.map((o) => o.key).filter((key) => pool.includes(key));
    if (poolKeys.length === 0) return;

    prevSelectedRef.current = selected;
    clearHopTimer();
    setChoosingPool(pool);
    setPhase('choosing');

    // Land on the winner, scroll it into view, hold it lit, then let it settle
    // into an ordinary selection.
    const land = () => {
      setHighlightKey(null);
      setWinnerKeyHeld(winnerKey);
      revealWinner(winnerKey);
      hopTimerRef.current = setTimeout(() => {
        hopTimerRef.current = null;
        setWinnerKeyHeld(null);
        setChoosingPool(null);
        setSelected([winnerKey]);
        setPhase('picker');
      }, ROULETTE_WINNER_HOLD_MS);
    };

    if (poolKeys.length < 2) {
      land();
      return;
    }

    const hops = buildHopDurations();
    const runHop = (step: number, cursor: number) => {
      if (step >= hops.length) {
        land();
        return;
      }
      const next = (cursor + 1) % poolKeys.length;
      setHighlightKey(poolKeys[next]);
      hopTimerRef.current = setTimeout(
        () => runHop(step + 1, next),
        hops[step],
      );
    };

    setHighlightKey(poolKeys[0]);
    runHop(0, 0);
  }, [isChoosing, selected, options, clearHopTimer, revealWinner]);

  /** Closing mid-roulette cancels it and leaves the picker as it was. */
  const handleClose = useCallback(() => {
    if (isChoosing) {
      clearHopTimer();
      setHighlightKey(null);
      setWinnerKeyHeld(null);
      setChoosingPool(null);
      setSelected(prevSelectedRef.current);
      setPhase('picker');
    }
    onClose();
  }, [isChoosing, clearHopTimer, onClose]);

  const handleChipLayout = (key: string) => (e: LayoutChangeEvent) => {
    const { y, height } = e.nativeEvent.layout;
    chipLayouts.current.set(key, { y, height });
  };

  const handleScrollLayout = (e: LayoutChangeEvent) => {
    viewportHeightRef.current = e.nativeEvent.layout.height;
  };

  const handleContentSizeChange = (_w: number, h: number) => {
    contentHeightRef.current = h;
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
  };

  const cardBody = (
    <>
      <TouchableOpacity
        style={styles.closeButton}
        onPress={handleClose}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityLabel={t('recipesScreen.cuisines.close', 'Close')}
      >
        <Ionicons name="close" size={22} color={colors.textSecondary} />
      </TouchableOpacity>

      {/* Holo + question */}
      <View style={styles.hologramWrapper}>
        <HoloHologram
          size={100}
          intensity={1}
          animationState="thinking"
          imageSource={HOLO_CHEF_IMAGE}
        />
      </View>
      <Text style={[styles.question, { color: colors.text }]}>
        {isChoosing
          ? t('holoPick.picking')
          : t('recipesScreen.cuisines.question', 'What are you in the mood for?')}
      </Text>

      {phase === 'intro' ? (
        <Pressable style={styles.introTappable} onPress={() => setPhase('picker')}>
          <View style={styles.introEmojiRow}>
            {INTRO_EMOJIS.map((emoji, i) => (
              <PulsingEmoji key={emoji} emoji={emoji} index={i} visible={visible} />
            ))}
          </View>
          <View style={styles.tapHintRow}>
            <Text style={[styles.tapHint, { color: colors.textSecondary }]}>
              {t('recipesScreen.cuisines.tapToStart', 'Tap to choose')}
            </Text>
            <Ionicons name="chevron-down" size={16} color={DEEP_TURQUOISE} />
          </View>
        </Pressable>
      ) : (
        <>
          <ScrollView
            ref={scrollRef}
            style={styles.chipsScroll}
            contentContainerStyle={styles.chipsContent}
            showsVerticalScrollIndicator={false}
            bounces={false}
            onLayout={handleScrollLayout}
            onContentSizeChange={handleContentSizeChange}
            onScroll={handleScroll}
            scrollEventThrottle={16}
          >
            {options.map((opt) => {
              const isActive = selected.includes(opt.key);
              // Roulette states. All three are expressed with colour, glow,
              // opacity and a scale transform only — never geometry, which would
              // reflow the wrapped grid and invalidate the measured chip rects.
              const isScanning = highlightKey === opt.key;
              const isWinner = winnerKeyHeld === opt.key;
              const isOutOfRunning =
                choosingPool !== null && !choosingPool.includes(opt.key);
              // While Holo rolls, candidates drop back to neutral so the moving
              // spotlight is the only lit thing on the card.
              const isFilled = isWinner || (isActive && !isChoosing);
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => toggle(opt.key)}
                  disabled={isChoosing}
                  onLayout={handleChipLayout(opt.key)}
                  activeOpacity={0.85}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: isFilled
                        ? DEEP_TURQUOISE
                        : colors.deepTurquoise + (isScanning ? '1F' : '12'),
                      borderColor:
                        isFilled || isScanning ? colors.deepTurquoise : colors.cardBorder,
                      ...(isFilled || isScanning ? theme.shadows.glowTurquoise : {}),
                    },
                    isScanning && styles.chipScanning,
                    isWinner && styles.chipWinner,
                    isOutOfRunning && styles.chipOutOfRunning,
                  ]}
                >
                  <HoloEmoji emoji={opt.emoji} size={18} />
                  <Text
                    style={[styles.chipText, { color: isFilled ? '#FFFDF8' : colors.text }]}
                    numberOfLines={1}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.footerRow}>
            <TouchableOpacity
              style={[
                styles.showButton,
                styles.showButtonInRow,
                {
                  backgroundColor: canApply ? colors.deepTurquoise : colors.deepTurquoise + '30',
                  ...(canApply ? theme.shadows.glowTurquoise : {}),
                },
              ]}
              onPress={() => canApply && !isChoosing && onApply(selected)}
              disabled={!canApply || isChoosing}
              activeOpacity={0.85}
            >
              <Text style={[styles.showButtonText, { color: canApply ? '#FFFFFF' : colors.textSecondary }]}>
                {t('recipesScreen.cuisines.showRecipes', 'Show recipes')}
              </Text>
            </TouchableOpacity>

            {/* Let Holo pick for it — a bare mark of light that glows while it decides. */}
            <TouchableOpacity
              style={[styles.diceButton, isChoosing && styles.diceButtonBusy]}
              onPress={handleHoloChoose}
              disabled={isChoosing}
              activeOpacity={0.6}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={t('holoPick.entry')}
            >
              <Animated.View
                style={{
                  opacity: sparkleGlow.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 0.45],
                  }),
                  transform: [
                    {
                      scale: sparkleGlow.interpolate({
                        inputRange: [0, 1],
                        outputRange: [1, 1.18],
                      }),
                    },
                  ],
                }}
              >
                <Ionicons
                  name="sparkles"
                  size={22}
                  color={isLight ? colors.deepTurquoise : colors.glowTurquoise}
                />
              </Animated.View>
            </TouchableOpacity>
          </View>
        </>
      )}
    </>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose}>
        {/* Stop propagation so taps inside the card don't dismiss it. */}
        <Pressable style={styles.cardWrap} onPress={() => {}}>
          {Platform.OS === 'ios' ? (
            <BlurView
              intensity={40}
              tint={isLight ? 'light' : 'dark'}
              style={[styles.card, glassStyle, shadowStyle, highlightStyle]}
            >
              {cardBody}
            </BlurView>
          ) : (
            <View
              style={[
                styles.card,
                glassStyle,
                shadowStyle,
                {
                  backgroundColor: isLight
                    ? 'rgba(255, 253, 248, 0.98)'
                    : 'rgba(24, 24, 24, 0.98)',
                  borderWidth: 1.5,
                  borderColor: colors.deepTurquoise,
                  elevation: 12,
                },
              ]}
            >
              {cardBody}
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8, 18, 22, 0.78)',
    paddingHorizontal: spacing.xl,
  },
  cardWrap: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxHeight: SCREEN_HEIGHT * 0.8,
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xl,
    borderRadius: 28,
    overflow: 'hidden',
  },
  closeButton: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
    zIndex: 10,
    padding: spacing.xs / 2,
  },
  hologramWrapper: {
    width: 100,
    height: 100,
    justifyContent: 'center',
    alignItems: 'center',
    // Extra bottom room so the hologram's glow ring never overlaps the question.
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
  question: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 0.3,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  introTappable: {
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    paddingVertical: spacing.xl,
  },
  introEmojiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  tapHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: spacing.xl,
  },
  tapHint: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  footerRow: {
    flexDirection: 'row',
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 7,
  },
  // Box hugs the glyph so it sits close to "Show recipes"; hitSlop on the
  // touchable restores the 44pt tap target the visible box no longer provides.
  diceButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  diceButtonBusy: {
    opacity: 0.9,
  },
  chipsScroll: {
    flexGrow: 0,
    flexShrink: 1,
    alignSelf: 'stretch',
    marginBottom: spacing.lg,
  },
  chipsContent: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    paddingVertical: 4,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 22,
    borderWidth: Platform.OS === 'android' ? 0 : 1,
    gap: 6,
  },
  chipScanning: {
    transform: [{ scale: 1.06 }],
  },
  chipWinner: {
    transform: [{ scale: 1.08 }],
  },
  // Cuisines Holo isn't weighing recede, so the spotlight reads clearly.
  chipOutOfRunning: {
    opacity: 0.3,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  showButton: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 16,
    minHeight: 52,
  },
  showButtonInRow: {
    flex: 1,
  },
  showButtonText: {
    fontWeight: '700',
    fontSize: 16,
    letterSpacing: 0.5,
  },
});

export default CuisinePickerSheet;
