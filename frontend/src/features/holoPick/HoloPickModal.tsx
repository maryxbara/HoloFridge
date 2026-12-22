/**
 * Holo picks the winner — the mini-moment overlay.
 *
 * A playful, restrained beat that runs entirely on-device:
 *   ask ("Want my help?") → picking (Holo tumbles a cube across the candidate
 *   thumbnails) → reveal (confetti + "This recipe won") → accept / reject.
 *
 * Reuses the app's Holo hologram, glassmorphism, brand turquoise/ivory palette
 * and the same restrained confetti style as the award celebrations. No AI, no
 * network — the winner is chosen by the local weighted-random helper.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { spacing } from '@/theme';
import { getGlassmorphicCardStyle, getEnhancedShadow } from '@/utils/glassmorphism';
import { getHoloChefImage, getHoloChefContentPosition } from '@/utils/holoChefImages';
import { getCoverThumbnailImageUrl } from '@/services/api';
import {
  initFlow,
  declineFlow,
  beginPick,
  resolvePick,
  acceptFlow,
  rejectFlow,
  getRevealInfo,
  type HoloPickFlowState,
  type WeightsById,
} from './flow';
import type { HoloPickWeightInput } from './weightedPick';
import { recipeTitle } from '@/utils/recipeTitle';

const CONFETTI_COUNT = 16;
/** Sparse brand palette — turquoise/ivory only, nothing rainbow. */
const CONFETTI_COLORS = ['#32C0B5', '#A6F5E8', '#FFFDF8', '#7FE3D6'];

const FIRST_PICK_MS = 2200;
const REPICK_MS = 1200;
const QUIET_CLOSE_MS = 1500;

const THUMB_SIZE = 62;
const WINNER_IMAGE_SIZE = 132;
const THUMB_GAP = 14;
const THUMB_STRIDE = THUMB_SIZE + THUMB_GAP;

export interface HoloPickCandidateView {
  entryId: string;
  recipeId: string;
  title: string;
  imageUrl?: string;
  isFamily?: boolean;
  memberName?: string | null;
  weight: HoloPickWeightInput;
}

interface HoloPickModalProps {
  visible: boolean;
  candidates: HoloPickCandidateView[];
  onAccept: (entryId: string) => void;
  onClose: () => void;
}

// ─── Restrained confetti (same style as the award celebrations) ───────────────
const ConfettiParticle: React.FC<{ index: number }> = ({ index }) => {
  const translateY = useRef(new Animated.Value(-30)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const rotate = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const { width, height } = Dimensions.get('window');
    const startX = (Math.random() - 0.5) * width * 0.8;
    const endX = startX + (Math.random() - 0.5) * 90;
    translateX.setValue(startX);

    const delay = index * 30 + Math.random() * 200;
    const duration = 1300 + Math.random() * 500;

    Animated.parallel([
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 180,
          delay,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: duration - 500,
          delay: 320,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(translateY, {
        toValue: height * 0.5,
        duration,
        delay,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(translateX, {
        toValue: endX,
        duration,
        delay,
        useNativeDriver: true,
      }),
      Animated.timing(rotate, {
        toValue: Math.random() * 2 - 1,
        duration,
        delay,
        useNativeDriver: true,
      }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const size = 4 + Math.random() * 5;
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        width: size,
        height: size * (Math.random() > 0.5 ? 1 : 2.2),
        borderRadius: 2,
        backgroundColor: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
        opacity,
        transform: [
          { translateX },
          { translateY },
          {
            rotate: rotate.interpolate({
              inputRange: [-1, 1],
              outputRange: ['-200deg', '200deg'],
            }),
          },
        ],
      }}
    />
  );
};

export const HoloPickModal: React.FC<HoloPickModalProps> = ({
  visible,
  candidates,
  onAccept,
  onClose,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  const [flow, setFlow] = useState<HoloPickFlowState>(() =>
    initFlow(candidates.map((c) => c.entryId)),
  );
  const [quietClose, setQuietClose] = useState(false);

  const firstPickDone = useRef(false);

  // Stable lookups keyed by entryId.
  const byId = useMemo(() => {
    const map = new Map<string, HoloPickCandidateView>();
    for (const c of candidates) map.set(c.entryId, c);
    return map;
  }, [candidates]);

  const weightsById: WeightsById = useMemo(() => {
    const map: WeightsById = {};
    for (const c of candidates) map[c.entryId] = c.weight;
    return map;
  }, [candidates]);

  const orderedIds = useMemo(() => candidates.map((c) => c.entryId), [candidates]);

  // Appear animations (ask + reveal).
  const cardScale = useRef(new Animated.Value(0.8)).current;
  const cardOpacity = useRef(new Animated.Value(0)).current;
  // Picking-scene animations.
  const spot = useRef(new Animated.Value(0)).current; // floating candidate index
  const cubeSpin = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReduceMotion();
  const cubeLoopRef = useRef<Animated.CompositeAnimation | null>(null);

  const animateCardIn = useCallback(() => {
    cardScale.setValue(0.8);
    cardOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(cardScale, {
        toValue: 1,
        friction: 6,
        tension: 60,
        useNativeDriver: true,
      }),
      Animated.timing(cardOpacity, {
        toValue: 1,
        duration: 260,
        useNativeDriver: true,
      }),
    ]).start();
  }, [cardScale, cardOpacity]);

  // Reset the whole flow whenever the modal (re)opens.
  useEffect(() => {
    if (!visible) return;
    firstPickDone.current = false;
    setQuietClose(false);
    setFlow(initFlow(candidates.map((c) => c.entryId)));
    animateCardIn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Re-run the appear beat when we land on the ask or reveal card.
  useEffect(() => {
    if (flow.phase === 'ask' || flow.phase === 'reveal') animateCardIn();
  }, [flow.phase, animateCardIn]);

  // Cube tumble runs for the whole picking phase; under Reduce Motion the cube rests.
  useEffect(() => {
    if (flow.phase !== 'picking' || reduceMotion) {
      cubeLoopRef.current?.stop();
      return;
    }
    cubeSpin.setValue(0);
    cubeLoopRef.current = Animated.loop(
      Animated.timing(cubeSpin, {
        toValue: 1,
        duration: 620,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    );
    cubeLoopRef.current.start();
    return () => cubeLoopRef.current?.stop();
  }, [flow.phase, cubeSpin, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) cubeSpin.setValue(0);
  }, [reduceMotion, cubeSpin]);

  // Picking phase: run the tumble across the thumbnails, land on the winner.
  useEffect(() => {
    if (flow.phase !== 'picking') return;
    const resolved = resolvePick(flow, weightsById, Math.random);
    const durationMs = firstPickDone.current ? REPICK_MS : FIRST_PICK_MS;
    firstPickDone.current = true;

    const remaining = flow.remaining;
    const winnerIdx = Math.max(
      0,
      orderedIds.indexOf(resolved.winnerId ?? remaining[0]),
    );

    // Build a decelerating hop sequence that cycles through the *remaining*
    // candidates and finally lands on the winner's row position.
    const remainingIdxs = remaining
      .map((id) => orderedIds.indexOf(id))
      .filter((i) => i >= 0);
    const steps: Animated.CompositeAnimation[] = [];
    if (remainingIdxs.length > 1) {
      let acc = 0;
      let cursor = 0;
      while (acc < durationMs - 280) {
        cursor = (cursor + 1) % remainingIdxs.length;
        const frac = acc / durationMs;
        const stepDur = 55 + frac * 165;
        steps.push(
          Animated.timing(spot, {
            toValue: remainingIdxs[cursor],
            duration: stepDur,
            useNativeDriver: true,
          }),
        );
        acc += stepDur;
      }
    }
    steps.push(
      Animated.timing(spot, {
        toValue: winnerIdx,
        duration: 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    );

    const seq = Animated.sequence(steps);
    seq.start(({ finished }) => {
      if (finished) setFlow(resolved);
    });
    return () => seq.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.phase]);

  // Closed phase → route to accept / decline / quiet close.
  useEffect(() => {
    if (flow.phase !== 'closed') return;
    if (flow.accepted && flow.winnerId) {
      onAccept(flow.winnerId);
      onClose();
      return;
    }
    if (flow.declined) {
      onClose();
      return;
    }
    // Rejected the last candidate → quiet Holo line, then close.
    setQuietClose(true);
    const timer = setTimeout(onClose, QUIET_CLOSE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.phase]);

  const glassStyle = getGlassmorphicCardStyle(isLight);
  const shadowStyle = getEnhancedShadow();

  // Turquoise frame + soft zero-offset glow (the "just-added" recipe), used on
  // the winner card — same recipe on both platforms.
  const highlightStyle = {
    borderWidth: 1.5,
    borderColor: colors.deepTurquoise,
    shadowColor: colors.glowTurquoise ?? colors.deepTurquoise,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 18,
  };

  /**
   * Glass card surface. iOS keeps the real BlurView; Android renders a solid
   * tinted card (expo-blur is unreliable there and left the flow showing only
   * floating text/buttons), so every step appears inside a proper card with the
   * same layout as iOS.
   */
  const GlassCard: React.FC<{
    intensity: number;
    highlight?: boolean;
    children: React.ReactNode;
  }> = ({ intensity, highlight, children }) => {
    if (Platform.OS === 'ios') {
      return (
        <BlurView
          intensity={intensity}
          tint={isLight ? 'light' : 'dark'}
          style={[styles.card, glassStyle, shadowStyle, highlight && highlightStyle]}
        >
          {children}
        </BlurView>
      );
    }
    return (
      <View
        style={[
          styles.card,
          glassStyle,
          shadowStyle,
          {
            backgroundColor: isLight
              ? 'rgba(255, 253, 248, 0.98)'
              : 'rgba(24, 24, 24, 0.98)',
            borderWidth: highlight ? 1.5 : 1,
            borderColor: highlight
              ? colors.deepTurquoise
              : isLight
                ? 'rgba(50, 192, 181, 0.18)'
                : 'rgba(255, 255, 255, 0.12)',
            elevation: 12,
          },
        ]}
      >
        {children}
      </View>
    );
  };

  const winner = flow.winnerId ? byId.get(flow.winnerId) : undefined;
  const reveal = getRevealInfo(
    flow.winnerId,
    candidates.map((c) => ({
      id: c.entryId,
      title: c.title,
      isFamily: c.isFamily,
      memberName: c.memberName,
    })),
  );

  const renderThumb = (c: HoloPickCandidateView, dim: boolean) =>
    c.imageUrl ? (
      <Image
        source={{ uri: getCoverThumbnailImageUrl(c.imageUrl, THUMB_SIZE) }}
        style={[styles.thumbImage, dim && styles.thumbDim]}
        contentFit="cover"
        cachePolicy="memory-disk"
        recyclingKey={`${c.recipeId}-${c.imageUrl}`}
      />
    ) : (
      <Image
        source={getHoloChefImage(c.recipeId)}
        style={[styles.thumbImage, dim && styles.thumbDim]}
        contentFit="cover"
        contentPosition={getHoloChefContentPosition(c.recipeId, 1)}
        cachePolicy="memory-disk"
        recyclingKey={c.recipeId}
      />
    );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        {/* Confetti only on the reveal beat. */}
        {flow.phase === 'reveal' && (
          <View style={styles.confettiLayer} pointerEvents="none">
            {Array.from({ length: CONFETTI_COUNT }).map((_, i) => (
              <ConfettiParticle key={i} index={i} />
            ))}
          </View>
        )}

        {/* ── ASK ─────────────────────────────────────────────── */}
        {flow.phase === 'ask' && (
          <Animated.View
            style={[
              styles.cardWrap,
              { opacity: cardOpacity, transform: [{ scale: cardScale }] },
            ]}
          >
            <GlassCard intensity={isLight ? 85 : 60}>
              <HoloHologram size={92} intensity={1} interactive={false} animationState="talking" imageSource={require('@/assets/holo/holo_chef.png')} />
              <Text style={[styles.askTitle, { color: colors.text }]}>
                {t('holoPick.ask')}
              </Text>
              <Text style={[styles.askSubtitle, { color: colors.textSecondary }]}>
                {t('holoPick.askSubtitle')}
              </Text>
              <View style={styles.buttonRow}>
                <Pressable
                  onPress={() => setFlow((s) => declineFlow(s))}
                  style={[styles.secondaryButton, { borderColor: colors.cardBorder }]}
                >
                  <FitText
                    style={[styles.secondaryButtonText, { color: colors.textSecondary }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {t('holoPick.no')}
                  </FitText>
                </Pressable>
                <Pressable
                  onPress={() => setFlow((s) => beginPick(s))}
                  style={styles.primaryButton}
                >
                  <LinearGradient
                    colors={[colors.deepTurquoise, colors.mintTeal]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.primaryButtonInner}
                  >
                    <FitText
                      style={styles.primaryButtonText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {t('holoPick.yes')}
                    </FitText>
                  </LinearGradient>
                </Pressable>
              </View>
            </GlassCard>
          </Animated.View>
        )}

        {/* ── PICKING ─────────────────────────────────────────── */}
        {flow.phase === 'picking' && (
          <View style={styles.cardWrap}>
            <GlassCard intensity={isLight ? 85 : 60}>
              <HoloHologram size={78} intensity={1} interactive={false} animationState="thinking" imageSource={require('@/assets/holo/holo_chef.png')} />
              <Text style={[styles.pickingTitle, { color: colors.text }]}>
                {t('holoPick.picking')}
              </Text>

              <View style={styles.thumbRow}>
                {/* Tumbling cube that hops between the thumbnails. */}
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.spotlight,
                    {
                      borderColor: colors.deepTurquoise,
                      transform: [{ translateX: Animated.multiply(spot, THUMB_STRIDE) }],
                    },
                  ]}
                >
                  <Animated.View
                    style={[
                      styles.cube,
                      {
                        transform: [
                          {
                            rotate: cubeSpin.interpolate({
                              inputRange: [0, 1],
                              outputRange: ['0deg', '360deg'],
                            }),
                          },
                        ],
                      },
                    ]}
                  >
                    <LinearGradient
                      colors={[colors.glowTurquoise, colors.deepTurquoise]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.cubeInner}
                    >
                      <Ionicons name="sparkles" size={14} color="#FFFDF8" />
                    </LinearGradient>
                  </Animated.View>
                </Animated.View>

                {candidates.map((c) => {
                  const excluded = flow.excluded.includes(c.entryId);
                  return (
                    <View key={c.entryId} style={styles.thumbSlot}>
                      {renderThumb(c, excluded)}
                    </View>
                  );
                })}
              </View>
            </GlassCard>
          </View>
        )}

        {/* ── REVEAL ──────────────────────────────────────────── */}
        {flow.phase === 'reveal' && winner && (
          <Animated.View
            style={[
              styles.cardWrap,
              { opacity: cardOpacity, transform: [{ scale: cardScale }] },
            ]}
          >
            <GlassCard intensity={isLight ? 90 : 65} highlight>
              <View style={styles.crownBadge}>
                <Ionicons name="sparkles" size={13} color="#FFFDF8" />
                <Text style={styles.crownBadgeText}>{t('holoPick.winnerTitle')}</Text>
              </View>

              <View style={[styles.winnerImageWrap, { borderColor: colors.deepTurquoise }]}>
                {winner.imageUrl ? (
                  <Image
                    source={{ uri: getCoverThumbnailImageUrl(winner.imageUrl, WINNER_IMAGE_SIZE) }}
                    style={[styles.winnerImage, { width: WINNER_IMAGE_SIZE, height: WINNER_IMAGE_SIZE }]}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    recyclingKey={`${winner.recipeId}-${winner.imageUrl}`}
                  />
                ) : (
                  <Image
                    source={getHoloChefImage(winner.recipeId)}
                    style={[styles.winnerImage, { width: WINNER_IMAGE_SIZE, height: WINNER_IMAGE_SIZE }]}
                    contentFit="cover"
                    contentPosition={getHoloChefContentPosition(winner.recipeId, 1)}
                    cachePolicy="memory-disk"
                    recyclingKey={winner.recipeId}
                  />
                )}
              </View>

              <FitText style={[styles.winnerTitle, { color: colors.text }]} numberOfLines={2}>
                {recipeTitle(winner.title)}
              </FitText>

              {/* Family plan: whose recipe won (only when attribution exists). */}
              {reveal?.memberName ? (
                <Text style={[styles.memberLine, { color: colors.deepTurquoise }]}>
                  {t('holoPick.memberWins', { name: reveal.memberName })}
                </Text>
              ) : flow.autoWin ? (
                <Text style={[styles.memberLine, { color: colors.textTertiary }]}>
                  {t('holoPick.lastOneStanding')}
                </Text>
              ) : null}

              <View style={styles.buttonRow}>
                <Pressable
                  onPress={() =>
                    setFlow((s) => {
                      const next = rejectFlow(s);
                      // Reject shouldn't replay the guessing animation — jump
                      // straight to the next winner's reveal (or the quiet close
                      // when nothing remains).
                      return next.phase === 'picking'
                        ? resolvePick(next, weightsById, Math.random)
                        : next;
                    })
                  }
                  style={[styles.secondaryButton, { borderColor: colors.cardBorder }]}
                >
                  <FitText
                    style={[styles.secondaryButtonText, { color: colors.critical }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {t('holoPick.reject')}
                  </FitText>
                </Pressable>
                <Pressable
                  onPress={() => setFlow((s) => acceptFlow(s))}
                  style={styles.primaryButton}
                >
                  <LinearGradient
                    colors={[colors.deepTurquoise, colors.mintTeal]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.primaryButtonInner}
                  >
                    <FitText
                      style={styles.primaryButtonText}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {t('holoPick.accept')}
                    </FitText>
                  </LinearGradient>
                </Pressable>
              </View>
            </GlassCard>
          </Animated.View>
        )}

        {/* ── QUIET CLOSE (all rejected) ──────────────────────── */}
        {quietClose && (
          <View style={styles.quietWrap} pointerEvents="none">
            <HoloHologram size={70} intensity={1} interactive={false} animationState="idle" imageSource={require('@/assets/holo/holo_chef.png')} />
            <Text style={styles.quietText}>{t('holoPick.allRejected')}</Text>
          </View>
        )}
      </View>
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
  confettiLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    overflow: 'hidden',
  },
  cardWrap: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    borderRadius: 28,
  },
  askTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.2,
    marginTop: spacing.lg,
    textAlign: 'center',
  },
  askSubtitle: {
    fontSize: 14,
    fontWeight: '500',
    marginTop: 6,
    textAlign: 'center',
  },
  pickingTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.3,
    marginTop: spacing.lg,
    marginBottom: spacing.lg,
    textAlign: 'center',
  },
  thumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: THUMB_GAP,
    marginTop: spacing.sm,
  },
  thumbSlot: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
  },
  thumbImage: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: 16,
  },
  thumbDim: {
    opacity: 0.28,
  },
  thumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  spotlight: {
    position: 'absolute',
    left: 0,
    top: -6,
    width: THUMB_SIZE,
    height: THUMB_SIZE + 12,
    borderRadius: 20,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'flex-start',
    zIndex: 2,
  },
  cube: {
    marginTop: -14,
  },
  cubeInner: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crownBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#32C0B5',
    paddingHorizontal: spacing.base,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: spacing.base,
  },
  crownBadgeText: {
    color: '#FFFDF8',
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  winnerImageWrap: {
    width: WINNER_IMAGE_SIZE,
    height: WINNER_IMAGE_SIZE,
    borderRadius: 24,
    borderWidth: 2.5,
    overflow: 'hidden',
    marginBottom: spacing.base,
  },
  winnerImage: {
    width: '100%',
    height: '100%',
  },
  winnerTitle: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: 0.1,
    textAlign: 'center',
  },
  memberLine: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 6,
    textAlign: 'center',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
    width: '100%',
  },
  secondaryButton: {
    flex: 1,
    height: 48,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  primaryButton: {
    flex: 1,
    height: 48,
    borderRadius: 16,
    overflow: 'hidden',
  },
  primaryButtonInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    color: '#FFFDF8',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  quietWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietText: {
    color: '#FFFDF8',
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginTop: spacing.lg,
    textAlign: 'center',
  },
});
