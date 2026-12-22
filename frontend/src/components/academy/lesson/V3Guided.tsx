/**
 * The guided lesson (handoff/academy-guide): teach cards after the intro, a
 * true or false question as a swipe card, and a match with three groups or
 * fewer as sorting into bins. Glass cards, a soft turquoise glow, 220 ms
 * eases; no confetti. A lesson without a guide never shows these.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Platform, Pressable, StyleSheet, Text, View, type LayoutRectangle } from 'react-native';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import type { Teacher, V3Choice, V3Guide, V3PlayQuestion } from '@/academy/v3/types';
import { v3CoverUrl } from '@/academy/v3/media';
import { LEGRAM_AVATAR, poseArt } from '@/academy/poses';
import { TURQUOISE_BORDER, TURQUOISE_TINT } from './LessonParts';
import type { V3Checked } from './V3Questions';

const IVORY = '#FFFDF8';
const RING_TURQUOISE = '#40E0D0';
/** The teacher at full presence: teach cards and the halfway line. Reactions keep the small one. */
export const TEACHER_AVATAR = 72;
const EASE = { duration: 220, easing: Easing.out(Easing.ease) };
/** How far a card goes before a swipe counts. */
export const SWIPE_AT = 80;

export const swipeChoice = (dx: number): 'true' | 'false' | null => (dx >= SWIPE_AT ? 'true' : dx <= -SWIPE_AT ? 'false' : null);

/** The groups of a match, in first-seen order. */
export const matchBins = (q: Extract<V3PlayQuestion, { type: 'match' }>): string[] => [...new Set(q.right.map((r) => r.text))];
export const sortsIntoBins = (q: V3PlayQuestion): q is Extract<V3PlayQuestion, { type: 'match' }> => q.type === 'match' && matchBins(q).length <= 3;

/** A random line from a list; null for none. */
export const anyLine = (lines: readonly string[], rand: () => number = Math.random): string | null => (lines.length ? lines[Math.floor(rand() * lines.length) % lines.length] : null);

export function GlassCard({ children, lit = false, style }: { children: React.ReactNode; lit?: boolean; style?: object }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.glass, { borderColor: lit ? TURQUOISE_BORDER : colors.cardBorder, shadowColor: colors.deepTurquoise, shadowOpacity: lit ? 0.45 : 0.22 }, style]}>
      <View style={styles.glassClip} pointerEvents="none">
        {Platform.OS === 'ios' ? <BlurView intensity={50} tint="systemChromeMaterialDark" style={StyleSheet.absoluteFill} /> : null}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'ios' ? 'rgba(26,30,36,0.55)' : 'rgba(28,32,38,0.96)' }]} />
      </View>
      {children}
    </View>
  );
}

/** The teacher at 72 pt in a soft turquoise ring, the art uncropped, beside one line. */
export function TeacherLine({ text, who, testID }: { text: string; who: Teacher; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.teacher} testID={testID}>
      <View style={styles.avatar}>
        <View style={styles.ring} pointerEvents="none" />
        <Image source={who === 'legram' ? LEGRAM_AVATAR : poseArt('holo', 'happy')} style={styles.avatarImg} contentFit="contain" accessibilityIgnoresInvertColors testID={`academy-teacher-${who}`} />
      </View>
      <View style={[styles.bubble, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
        <Text style={[styles.bubbleText, { color: colors.textSecondary }]}>{text}</Text>
      </View>
    </View>
  );
}

/** The teach card's picture: its own photo when it has one (served like covers), else the lesson cover. */
export const teachPhotoUri = (photo: string | undefined, cover: string | null): string | null => (photo ? v3CoverUrl(photo) ?? cover : cover);

/**
 * Academy N4 (7 Dec 2026): the photo at the top of a teach card, in a 26 pt
 * rounded frame with a small "Fact" pill. A missing own photo falls back to
 * the cover; a missing cover hides the frame.
 */
export function TeachPhoto({ photo, cover, testID }: { photo?: string; cover: string | null; testID?: string }) {
  const { t } = useTranslation();
  const own = photo ? v3CoverUrl(photo) : null;
  const [ownFailed, setOwnFailed] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  useEffect(() => setOwnFailed(false), [own]);
  const uri = own && !ownFailed ? own : !coverFailed ? cover : null;
  if (!uri) return null;
  return (
    <View style={styles.photo} testID={testID}>
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={220}
        accessible={false}
        accessibilityIgnoresInvertColors
        onError={() => (uri === own ? setOwnFailed(true) : setCoverFailed(true))}
      />
      <View style={styles.photoPill} accessible={false}>
        <Text style={styles.photoPillText}>{t('academy.v3.teach.fact').toUpperCase()}</Text>
      </View>
    </View>
  );
}

/** One card per teach item; a tap goes on, a "reveal" first shows its answer. */
export function TeachCards({ guide, cover = null, onDone, reduceMotion }: { guide: V3Guide; cover?: string | null; onDone: () => void; reduceMotion: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const fade = useRef(new Animated.Value(1)).current;
  const answer = useRef(new Animated.Value(0)).current;
  const card = guide.teach[i];
  const last = i + 1 >= guide.teach.length;

  const tap = () => {
    if (card.kind === 'reveal' && !shown) {
      setShown(true);
      if (reduceMotion) answer.setValue(1);
      else Animated.timing(answer, { toValue: 1, ...EASE, useNativeDriver: true }).start();
      return;
    }
    if (last) return onDone();
    const go = () => {
      setI(i + 1);
      setShown(false);
      answer.setValue(0);
    };
    if (reduceMotion) return go();
    Animated.timing(fade, { toValue: 0, ...EASE, useNativeDriver: true }).start(() => {
      go();
      Animated.timing(fade, { toValue: 1, ...EASE, useNativeDriver: true }).start();
    });
  };

  const hint = card.kind === 'reveal' && !shown ? t('academy.v3.teach.tap_reveal') : t('academy.v3.teach.tap_next');
  const label = card.kind === 'fact' ? card.text : shown ? `${card.q} ${card.a}` : card.q;

  return (
    <View testID="academy-v3-teach">
      <TeacherLine text={guide.intro} who={guide.who} testID="academy-v3-teach-intro" />
      <Animated.View style={[styles.teachWrap, { opacity: fade }]}>
        <Pressable onPress={tap} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} testID={`academy-v3-teach-card-${i}`}>
          <GlassCard lit={shown}>
            <TeachPhoto photo={card.photo} cover={cover} testID={`academy-v3-teach-photo-${i}`} />
            <View style={styles.teachBody}>
              {card.kind === 'fact' ? (
                <Text style={[styles.teachText, { color: IVORY }]}>{card.text}</Text>
              ) : (
                <>
                  <Text style={[styles.teachText, { color: IVORY }]}>{card.q}</Text>
                  {shown ? (
                    <Animated.Text style={[styles.teachAnswer, { color: colors.glowTurquoise, opacity: answer }]} testID="academy-v3-teach-answer">
                      {card.a}
                    </Animated.Text>
                  ) : null}
                </>
              )}
              <Text style={[styles.teachHint, { color: 'rgba(255,253,248,0.55)' }]}>{hint}</Text>
            </View>
          </GlassCard>
        </Pressable>
        {card.source ? (
          <Text style={[styles.source, { color: colors.textTertiary }]} testID="academy-v3-teach-source">
            {t('academy.v3.lesson.source', { title: card.source.title })}
          </Text>
        ) : null}
      </Animated.View>
      <View style={styles.dots} accessible={false}>
        {guide.teach.map((_, n) => (
          <View key={n} style={[styles.dot, { backgroundColor: n === i ? colors.deepTurquoise : colors.cardBorder }]} />
        ))}
      </View>
    </View>
  );
}

/** Right is true, left is false; the screen keeps its two buttons for everyone who does not swipe. */
export function SwipeCard({ q, result, onSwipe }: { q: string; result: V3Checked | null; onSwipe: (c: 'true' | 'false') => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  const locked = useRef(Boolean(result));
  locked.current = Boolean(result);
  const send = useRef(onSwipe);
  send.current = onSwipe;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => !locked.current && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => x.setValue(g.dx),
        onPanResponderRelease: (_, g) => {
          const c = swipeChoice(g.dx);
          Animated.timing(x, { toValue: 0, ...EASE, useNativeDriver: true }).start();
          if (c) send.current(c);
        },
        onPanResponderTerminate: () => Animated.timing(x, { toValue: 0, ...EASE, useNativeDriver: true }).start(),
      }),
    [x],
  );

  const rotate = x.interpolate({ inputRange: [-200, 0, 200], outputRange: ['-6deg', '0deg', '6deg'] });
  const yes = x.interpolate({ inputRange: [0, SWIPE_AT], outputRange: [0.35, 1], extrapolate: 'clamp' });
  const no = x.interpolate({ inputRange: [-SWIPE_AT, 0], outputRange: [1, 0.35], extrapolate: 'clamp' });

  return (
    <View testID="academy-v3-swipe">
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }, { rotate }] }} testID="academy-v3-swipe-card">
        <GlassCard lit={Boolean(result?.correct)}>
          <View style={styles.swipeBody}>
            <Text style={[styles.swipeQ, { color: IVORY }]} accessibilityRole="header" testID="academy-v3-question">
              {q}
            </Text>
            <View style={styles.swipeSides} accessible={false}>
              <Animated.Text style={[styles.swipeSide, { color: IVORY, opacity: no }]}>← {t('academy.v3.q.false')}</Animated.Text>
              <Animated.Text style={[styles.swipeSide, { color: colors.glowTurquoise, opacity: yes }]}>{t('academy.v3.q.true')} →</Animated.Text>
            </View>
          </View>
        </GlassCard>
      </Animated.View>
      {result ? null : <Text style={[styles.hint, { color: colors.textTertiary }]}>{t('academy.v3.q.swipe')}</Text>}
    </View>
  );
}

type Rect = LayoutRectangle;
/** The bin under a point in window coordinates; -1 for none. */
export const binAt = (rects: readonly (Rect | undefined)[], px: number, py: number): number =>
  rects.findIndex((r) => !!r && px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.height);

/** Drag each item into its group, or tap it and then the group. */
export function MatchBins({ q, result, setDraft, onDragging }: { q: Extract<V3PlayQuestion, { type: 'match' }>; result: V3Checked | null; setDraft: (c: V3Choice | null) => void; onDragging?: (on: boolean) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const bins = useMemo(() => matchBins(q), [q]);
  const [placed, setPlaced] = useState<(string | null)[]>(() => q.left.map(() => null));
  const [picked, setPicked] = useState<number | null>(null);
  const [dragFrom, setDragFrom] = useState<string | null>(null);
  const binViews = useRef<(View | null)[]>([]);
  const binRects = useRef<Rect[]>([]);

  useEffect(() => {
    setDraft(placed.every(Boolean) ? placed.map((text) => String(q.right.find((r) => r.text === text)!.id)) : null);
  }, [placed, q, setDraft]);

  const measure = () =>
    binViews.current.forEach((v, n) => v?.measureInWindow((x, y, width, height) => (binRects.current[n] = { x, y, width, height })));
  const put = (i: number, bin: string) => {
    setPlaced((p) => p.map((v, n) => (n === i ? bin : v)));
    setPicked(null);
  };
  const drop = (i: number, px: number, py: number) => {
    const n = binAt(binRects.current, px, py);
    if (n >= 0) put(i, bins[n]);
  };

  const answers = Array.isArray(result?.answer) ? result!.answer : null;
  const rowRight = (i: number) => (answers ? placed[i] === answers[i] : Boolean(result?.correct));

  const chip = (i: number) => (
    <BinChip
      key={q.left[i]}
      label={q.left[i]}
      picked={picked === i}
      state={result ? (rowRight(i) ? 'right' : 'wrong') : 'idle'}
      fix={result && !rowRight(i) && answers ? answers[i] : null}
      locked={Boolean(result)}
      bins={bins}
      onStart={() => {
        measure();
        setDragFrom(placed[i] ?? '');
        onDragging?.(true);
      }}
      onEnd={(px, py, moved) => {
        setDragFrom(null);
        onDragging?.(false);
        if (moved) drop(i, px, py);
        else setPicked(picked === i ? null : i);
      }}
      onBin={(n) => put(i, bins[n])}
      testID={`academy-v3-bin-item-${i}`}
    />
  );

  const loose = q.left.map((_, i) => i).filter((i) => placed[i] === null);
  return (
    <View style={styles.bins} testID="academy-v3-bins">
      {loose.length ? <View style={[styles.tray, dragFrom === '' && styles.lifted]}>{loose.map(chip)}</View> : null}
      {result ? null : <Text style={[styles.hint, { color: colors.textTertiary }]}>{t('academy.v3.q.bins')}</Text>}
      {bins.map((bin, n) => (
        <Pressable
          key={bin}
          ref={(v) => {
            binViews.current[n] = v as unknown as View | null;
          }}
          onLayout={measure}
          onPress={() => picked !== null && put(picked, bin)}
          disabled={Boolean(result) || picked === null}
          accessibilityRole="button"
          accessibilityLabel={bin}
          style={[styles.binWrap, dragFrom === bin && styles.lifted]}
          testID={`academy-v3-bin-${n}`}
        >
          <View style={[styles.bin, { borderColor: picked !== null ? TURQUOISE_BORDER : colors.cardBorder, backgroundColor: picked !== null ? TURQUOISE_TINT : colors.card }]}>
            <Text style={[styles.binTitle, { color: colors.textSecondary }]}>{bin}</Text>
            <View style={styles.binItems}>{q.left.map((_, i) => i).filter((i) => placed[i] === bin).map(chip)}</View>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

function BinChip({ label, picked, state, fix, locked, bins, onStart, onEnd, onBin, testID }: {
  label: string;
  picked: boolean;
  state: 'idle' | 'right' | 'wrong';
  fix: string | null;
  locked: boolean;
  bins: string[];
  onStart: () => void;
  onEnd: (px: number, py: number, moved: boolean) => void;
  onBin: (n: number) => void;
  testID: string;
}) {
  const { colors } = useTheme();
  const xy = useRef(new Animated.ValueXY()).current;
  const cb = useRef({ onStart, onEnd, locked });
  cb.current = { onStart, onEnd, locked };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !cb.current.locked,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => cb.current.onStart(),
        onPanResponderMove: (_, g) => xy.setValue({ x: g.dx, y: g.dy }),
        onPanResponderRelease: (_, g) => {
          xy.setValue({ x: 0, y: 0 });
          cb.current.onEnd(g.moveX, g.moveY, Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6);
        },
        onPanResponderTerminate: () => {
          xy.setValue({ x: 0, y: 0 });
          cb.current.onEnd(0, 0, false);
        },
      }),
    [xy],
  );

  const lit = picked || state === 'right';
  return (
    <Animated.View
      {...pan.panHandlers}
      style={[styles.chip, { transform: xy.getTranslateTransform(), backgroundColor: lit ? TURQUOISE_TINT : colors.card, borderColor: picked ? colors.text : lit ? TURQUOISE_BORDER : colors.cardBorder, opacity: state === 'wrong' ? 0.7 : 1 }]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={fix ? `${label}, ${fix}` : label}
      accessibilityState={{ selected: picked, disabled: locked }}
      accessibilityActions={locked ? [] : bins.map((b, n) => ({ name: `bin${n}`, label: b }))}
      onAccessibilityAction={(e) => onBin(Number(e.nativeEvent.actionName.slice(3)))}
      testID={testID}
    >
      <Text style={[styles.chipText, { color: lit ? colors.deepTurquoise : colors.text }]}>{label}</Text>
      {fix ? <Text style={[styles.chipFix, { color: colors.deepTurquoise }]}>→ {fix}</Text> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  teacher: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: TEACHER_AVATAR, height: TEACHER_AVATAR, alignItems: 'center', justifyContent: 'center' },
  ring: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: TEACHER_AVATAR,
    height: TEACHER_AVATAR,
    borderRadius: TEACHER_AVATAR / 2,
    borderWidth: 1,
    borderColor: 'rgba(64,224,208,0.35)',
    backgroundColor: 'rgba(64,224,208,0.06)',
    shadowColor: RING_TURQUOISE,
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  avatarImg: { width: TEACHER_AVATAR, height: TEACHER_AVATAR },
  bubble: { flexShrink: 1, borderWidth: 1, borderRadius: borderRadius.medium, paddingHorizontal: spacing.base, paddingVertical: spacing.md },
  bubbleText: { ...textStyles.body },
  glass: { borderRadius: 22, borderWidth: 1, shadowRadius: 18, shadowOffset: { width: 0, height: 0 } },
  glassClip: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 22, overflow: 'hidden' },
  teachWrap: { marginTop: spacing.lg },
  teachBody: { padding: spacing.lg, minHeight: 180, justifyContent: 'center', gap: spacing.md },
  photo: { margin: spacing.sm, marginBottom: 0, aspectRatio: 16 / 10, borderRadius: 26, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.04)' },
  photoPill: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(11,12,12,0.55)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(63,201,186,0.6)',
  },
  photoPillText: { color: '#F4F2EC', fontSize: 10, fontWeight: '600', letterSpacing: 2 },
  teachText: { ...textStyles.h2, fontWeight: '600' },
  teachAnswer: { ...textStyles.h2, fontWeight: '700' },
  teachHint: { ...textStyles.caption, marginTop: spacing.sm },
  source: { ...textStyles.caption, marginTop: spacing.sm, marginHorizontal: spacing.xs },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.lg },
  dot: { width: 6, height: 6, borderRadius: 3 },
  swipeBody: { padding: spacing.lg, minHeight: 200, justifyContent: 'space-between', gap: spacing.lg },
  swipeQ: { ...textStyles.h2, fontWeight: '700' },
  swipeSides: { flexDirection: 'row', justifyContent: 'space-between' },
  swipeSide: { ...textStyles.body, fontWeight: '600' },
  hint: { ...textStyles.caption, textAlign: 'center', marginTop: spacing.md },
  bins: { gap: spacing.md, marginTop: spacing.md },
  tray: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  lifted: { zIndex: 2 },
  binWrap: {},
  bin: { borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.md, minHeight: 84, gap: spacing.sm },
  binTitle: { ...textStyles.caption, fontWeight: '700', letterSpacing: 1 },
  binItems: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { borderWidth: 1, borderRadius: borderRadius.medium, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, minHeight: 44, justifyContent: 'center' },
  chipText: { ...textStyles.body, fontWeight: '600' },
  chipFix: { ...textStyles.caption },
});
