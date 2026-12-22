/**
 * Academy path (screen 01), the Pearl path of mockup A (16 Nov, Mariia):
 * "Day x of 21" over 21 marks (opens the ring, screen C); then, scrolling, each
 * unit as a quiet title (opens its chapter, screen B) and its days as pearls on
 * one thin line: done turquoise, today a photo ring with Holo, the rest
 * fading, the Day 21 gift in gold at the end. It opens on today; today's
 * lesson stays in a glass bar at the bottom.
 */

import { SnowLayer } from '@/components/season/SnowLayer';
import { useWinterOn } from '@/season/winter';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useTheme } from '@/hooks/useTheme';
import { useStreakStore } from '@/streak/useStreakStore';
import type { AcademyPathNode } from '@/academy/content/schema';
import { PATH } from '@/academy/path';
import { nodeStatuses } from '@/academy/pathView';
import { pathWindow, unitProgress, type PathSlot } from '@/academy/pathWindow';
import { dayCover } from '@/academy/dayCovers';
import { openNode } from '@/academy/navigate';
import { trackOpened } from '@/academy/analytics';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { isAcademyTester } from '@/academy/gate';
import { useAcademyV2 } from '@/academy/v2';
import { AcademySwitch, DAYS, GiftIcon, Glow, LUX, usePathLux, Pill, RoundButton, useGiftMark, useGold, useTitleFont, type AcademyTab } from '@/components/academy/PathParts';
import { AcademyHome } from '@/components/academy/AcademyHome';
import { LineIcon, type LineIconName } from '@/components/lux/LineIcon';

const HOLO = require('@/assets/holo/holo.png');
/** Holo beside today's ring, as in the mockup: hands on hips. */
export const HOLO_PROUD = require('@/assets/holo/poses/holo_proud.png');

/** Mockup A's lane positions, 390 wide; they scale to the screen, sizes stay. */
const W = 390;
// Wider zigzag so each day's name has room on its open side (25 Nov 2026).
const LANES = [140, 262, 124, 250, 150, 272];
const RING_X = 144;
const RING = 104;
// 25 Nov 2026 (Mariia): bigger day icons with more air between them.
const STEP = 112;
const RING_STEP = 132;
const UNIT_H = 104;
const BAR_SPACE = 118;
const HOLO_W = 84;
const HOLO_H = 112;

export function kindKey(node: Pick<AcademyPathNode, 'kind'>): 'lesson' | 'cook' | 'video' | 'test' {
  return node.kind === 'cook' || node.kind === 'video' || node.kind === 'test' ? node.kind : 'lesson';
}

/** "LESSON · 2 MIN", the bar's eyebrow. */
export function lessonEyebrow(t: TFunction, node: AcademyPathNode): string {
  return t('academy.path.bar_eyebrow', {
    kind: t(`academy.path.bar_kind.${kindKey(node)}`),
    min: node.minutes,
  }).toUpperCase();
}

export function nodeLabel(t: TFunction, slot: PathSlot, already: boolean): string {
  const { node, status } = slot;
  const kind = t(`academy.kind.${kindKey(node)}`);
  return t('academy.path.a11y_node', {
    day: node.day,
    kind,
    title: t(node.titleKey),
    status: t(`academy.status.${already ? 'already' : status}`),
  });
}

type Look = 'done' | 'focus' | 'open' | 'dim';
type Placed = { slot: PathSlot; x: number; y: number; look: Look };
type UnitBlock = {
  key: string;
  y: number;
  n: number;
  unitId: string;
  subtitleKey: string;
  done: number;
  total: number;
};

/** Where everything sits on the line, in px from the top of the scroll. */
function layout(all: PathSlot[], focusId: string | null) {
  const units: UnitBlock[] = [];
  const nodes: Placed[] = [];
  const edges: { a: Placed; b: Placed }[] = [];
  const status = new Map(all.map((s) => [s.node.id, s.status]));
  let y = 8;
  let i = 0;
  let afterFocus = false;
  for (const unit of PATH.units) {
    const p = unitProgress(unit, status);
    units.push({
      key: unit.id,
      y,
      n: p.n,
      unitId: unit.id,
      subtitleKey: unit.subtitleKey,
      done: p.done,
      total: p.total,
    });
    y += UNIT_H;
    let last: Placed | null = null;
    for (const node of unit.nodes) {
      const slot = all.find((s) => s.node.id === node.id)!;
      const focus = node.id === focusId;
      const look: Look = focus ? 'focus' : slot.status === 'done' ? 'done' : afterFocus || slot.status !== 'locked' ? 'open' : 'dim';
      if (afterFocus) afterFocus = false;
      if (focus) afterFocus = true;
      const step = !last ? 34 : focus || last.look === 'focus' ? RING_STEP : STEP;
      y += step;
      const placed: Placed = {
        slot,
        x: focus ? RING_X : LANES[i % LANES.length],
        y,
        look,
      };
      if (last) edges.push({ a: last, b: placed });
      nodes.push(placed);
      last = placed;
      i++;
    }
    y += last?.look === 'focus' ? 110 : 40;
  }
  return { units, nodes, edges, end: y };
}

/** "Day x of 21" over a slim bar of 21 marks: done turquoise, today light, the rest dark. Opens the ring. */
function DayBar({ day, done, onPress }: { day: number; done: number; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const label = t('academy.path.gift.day', { day });
  return (
    <Pressable onPress={onPress} style={styles.dayBar} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={t('academy.path.open_ring')} testID="academy-path-day">
      <Text style={[styles.dayText, { color: LUX.label }]}>{label.toUpperCase()}</Text>
      <View style={styles.marks}>
        {Array.from({ length: DAYS }, (_, i) => (
          <View
            key={i}
            style={[
              styles.mark,
              {
                backgroundColor: i < done ? colors.deepTurquoise : i === done ? colors.glowTurquoise : LUX.pearlDim,
              },
            ]}
          />
        ))}
      </View>
    </Pressable>
  );
}

/**
 * 24 Nov 2026 (Mariia approved the redesign, "card not too big"): a compact
 * progress card — ring with today's day, the week and its chapter, the streak,
 * and three week bars ending in the gift. Opens the ring like the old day bar.
 */
function ProgressCard({ day, done, streak, onPress }: { day: number; done: number; streak: number; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const week = Math.min(3, Math.ceil(day / 7));
  const R = 22;
  const C = 2 * Math.PI * R;
  return (
    <Pressable
      onPress={onPress}
      style={[styles.progressCard, { backgroundColor: LUX.card, borderColor: LUX.tealLine }]}
      accessibilityRole="button"
      accessibilityLabel={t('academy.path.gift.day', { day })}
      accessibilityHint={t('academy.path.open_ring')}
      testID="academy-path-day"
    >
      <View style={styles.progressTop}>
        <View style={styles.ringBox}>
          <Svg width={52} height={52}>
            <Circle cx={26} cy={26} r={R} stroke={LUX.pearlDim} strokeWidth={5} fill="none" />
            <Circle cx={26} cy={26} r={R} stroke={colors.deepTurquoise} strokeWidth={5} fill="none" strokeLinecap="round" strokeDasharray={`${(C * Math.max(done, 0.4)) / DAYS} ${C}`} transform="rotate(-90 26 26)" />
          </Svg>
          <View style={styles.ringLabel} pointerEvents="none">
            <Text style={[styles.ringDay, { color: colors.text }]}>{day}</Text>
          </View>
        </View>
        <View style={styles.flex}>
          <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]} numberOfLines={1}>
            {t('academy.path.week_eyebrow', { n: week, name: t(`academy.unit.${week}_short`) }).toUpperCase()}
          </Text>
          <Text style={[styles.progressTitle, { color: colors.text }]} numberOfLines={1}>
            {t('academy.path.gift.day', { day })}
          </Text>
          {streak > 0 ? <Text style={[styles.progressSub, { color: LUX.muted }]}>{t('academy.path.in_a_row', { count: streak })}</Text> : null}
        </View>
      </View>
      <View style={styles.weeks}>
        {[0, 1, 2].map((w) => {
          const fill = Math.max(0, Math.min(7, done - w * 7)) / 7;
          return (
            <View key={w} style={[styles.weekBar, { backgroundColor: LUX.pearlDim }]}>
              <View style={{ width: `${fill * 100}%`, height: '100%', backgroundColor: colors.deepTurquoise, borderRadius: 2 }} />
            </View>
          );
        })}
        <Ionicons name="gift-outline" size={14} color={LUX.muted} />
      </View>
    </Pressable>
  );
}

/** Academy N6 (7 Dec 2026): the clean line icon of a day without a photo. */
const KIND_LINE: Record<string, LineIconName> = {
  lesson: 'list',
  practice: 'list',
  basket: 'basket',
  cook: 'pan',
  video: 'play',
  test: 'star',
};

export const AcademyPathScreen: React.FC = () => {
  const pathLux = usePathLux();
  const winterSnow = useWinterOn().snow;
  const isLightPath = pathLux.card === '#FFFFFF';
  const { t } = useTranslation();
  const { colors } = useTheme();
  const gold = useGold();
  const titleFont = useTitleFont();
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const state = useAcademyStore((s) => s.state);
  const tester = useMemo(() => isAcademyTester(), []);
  const pending = useAcademyStore((s) => s.pending);
  const autoDone = useAcademyStore((s) => s.autoDone);
  const streak = useStreakStore((s) => s.count);
  const v2 = useAcademyV2();
  const gift = useGiftMark();
  const scroll = useRef<ScrollView>(null);
  const placedOnce = useRef(false);
  const [viewH, setViewH] = useState(0);

  useFocusEffect(
    useCallback(() => {
      trackOpened();
      void useAcademyStore.getState().refresh();
    }, []),
  );

  const view = useMemo(() => {
    if (!state) return null;
    const completions = [...state.completions, ...pending];
    const win = pathWindow(state.today, completions);
    const status = nodeStatuses(state.today, completions);
    const all = win.all.map((s) => ({ ...s, status: status.get(s.node.id)! }));
    return {
      win,
      ...layout(all, win.finished ? null : (win.focus?.node.id ?? null)),
    };
  }, [state, pending]);

  const day = Math.min(DAYS, Math.max(1, state?.today.current_day ?? 1));
  const daysDone = Math.min(DAYS, state?.progress.days_completed ?? 0);
  const win = view?.win ?? null;
  const focus = win && !win.finished ? win.focus : null;
  const current = focus && focus.status === 'current' ? focus.node : null;
  // The glass switch (mockups D, E, F): Challenge and Academy during the 21 days, then the Academy alone.
  const [tab, setTab] = useState<AcademyTab>('challenge');
  const finishedAll = win?.finished === true || state?.today.finished === true;
  const academyOnly = v2 && finishedAll;
  const showSwitch = v2 && !finishedAll && state !== null;
  const onAcademy = academyOnly || (showSwitch && tab === 'academy');
  const showBar = focus !== null;
  const sx = width / W;
  const px = (x: number) => x * sx;

  const giftY = view ? view.end + 24 : 0;
  const contentH = view ? giftY + 70 : 0;

  // Opens on today: its unit's title in view when it fits, else today a little above the middle.
  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    if (h !== viewH) setViewH(h);
    if (placedOnce.current || !view) return;
    placedOnce.current = true;
    const at = view.nodes.find((n) => n.look === 'focus') ?? view.nodes[view.nodes.length - 1];
    if (!at) return;
    const unit = [...view.units].reverse().find((u) => u.y <= at.y);
    const visible = h - BAR_SPACE;
    const y = unit && at.y + RING - unit.y < visible ? unit.y : at.y - visible * 0.4;
    scroll.current?.scrollTo({ y: Math.max(0, y), animated: false });
  };

  const curve = (a: Placed, b: Placed) => {
    const x1 = px(a.x);
    const x2 = px(b.x);
    const dy = b.y - a.y;
    return `M${x1} ${a.y} C ${x1} ${a.y + dy * 0.55}, ${x2} ${b.y - dy * 0.55}, ${x2} ${b.y}`;
  };

  const pearl = ({ slot, x, y, look }: Placed, index: number, list: Placed[]) => {
    // A bonus node on the same day (the half-way video) shows its name only, not "Day 11" twice.
    const sameDay = index > 0 && list[index - 1].slot.node.day === slot.node.day;
    const already = autoDone.includes(slot.node.id);
    if (look === 'focus') {
      const cover = dayCover(slot.node.id);
      return (
        <React.Fragment key={slot.node.id}>
          <Pressable
            onPress={() => openNode(navigation, slot.node, slot.status)}
            disabled={slot.status === 'locked'}
            style={[
              styles.abs,
              styles.ring,
              {
                left: px(x) - RING / 2,
                top: y - RING / 2,
                borderColor: colors.deepTurquoise,
                shadowColor: colors.deepTurquoise,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={nodeLabel(t, slot, already)}
            accessibilityState={{
              disabled: slot.status === 'locked',
              selected: slot.status === 'current',
            }}
            testID={`academy-node-${slot.node.id}`}
          >
            {/* Academy N6: today's ring glows softly around its photo. */}
            <View pointerEvents="none" style={[styles.todayGlow, { borderColor: colors.glowTurquoise, shadowColor: colors.glowTurquoise }]} />
            {cover ? (
              <Image source={cover} style={styles.ringImg} contentFit="cover" accessibilityIgnoresInvertColors />
            ) : (
              <View style={[styles.ringImg, { backgroundColor: LUX.tealDeep, alignItems: 'center', justifyContent: 'center' }]}>
                <LineIcon name={KIND_LINE[slot.node.kind] ?? 'star'} size={30} color={colors.deepTurquoise} strokeWidth={1.4} />
              </View>
            )}
          </Pressable>
          <View style={[styles.abs, styles.todayText, { left: px(204), top: y - 40 }]} pointerEvents="none">
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{(slot.status === 'current' ? t('academy.path.today') : t('academy.path.tomorrow')).toUpperCase()}</Text>
            <Text style={[styles.todayTitle, { color: colors.text }]} numberOfLines={2}>
              {t(slot.node.titleKey)}
            </Text>
          </View>
          <Image
            source={HOLO_PROUD}
            style={[
              styles.abs,
              {
                left: px(356) - HOLO_W,
                top: y + 8,
                width: HOLO_W,
                height: HOLO_H,
              },
            ]}
            contentFit="contain"
            accessibilityIgnoresInvertColors
            testID="academy-path-holo-figure"
          />
        </React.Fragment>
      );
    }
    const test = slot.node.kind === 'test' && slot.status !== 'done';
    const pearlCover = dayCover(slot.node.id);
    // 24 Nov 2026 redesign: every day shows its icon and name; no empty pearls.
    const size = look === 'done' ? 56 : look === 'open' ? 58 : 54;
    const locked = slot.status === 'locked';
    const tone =
      look === 'done'
        ? { backgroundColor: LUX.pearlFill, borderColor: colors.deepTurquoise, borderWidth: 2.5 }
        : look === 'open'
          ? { backgroundColor: LUX.pearlFill, borderColor: colors.deepTurquoise }
          : { backgroundColor: LUX.pearlFill, borderColor: LUX.pearlEdge };
    const halo = look === 'done' ? size + 12 : size;
    const onRight = px(x) < width * 0.5;
    const labelW = 172;
    return (
      <React.Fragment key={slot.node.id}>
        <Pressable
          onPress={() => openNode(navigation, slot.node, slot.status)}
          disabled={slot.status === 'locked'}
          hitSlop={4}
          style={[styles.abs, { left: px(x) - halo / 2, top: y - halo / 2, width: halo, height: halo }, look === 'done' && styles.halo]}
          accessibilityRole="button"
          accessibilityLabel={nodeLabel(t, slot, already)}
          accessibilityState={{ disabled: slot.status === 'locked', selected: false }}
          testID={`academy-node-${slot.node.id}`}
        >
          <View style={[styles.pearl, tone, { width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }, test && styles.dashed]}>
            {/* 26 Nov 2026 (Mariia): every day shows its photo. Academy N6 (7 Dec): done days keep the photo clear in a turquoise ring; a locked day rests under a quiet veil with a line lock; a day without a photo shows its line icon. */}
            {pearlCover ? (
              <Image source={pearlCover} style={[StyleSheet.absoluteFill, { opacity: locked ? 0.4 : look === 'dim' ? 0.55 : 1 }]} contentFit="cover" accessibilityIgnoresInvertColors />
            ) : null}
            {locked && pearlCover ? (
              <View style={[StyleSheet.absoluteFill, styles.veil]}>
                <LineIcon name="lock" size={18} color="#F4F2EC" strokeWidth={1.5} />
              </View>
            ) : pearlCover ? null : (
              <LineIcon name={locked ? 'lock' : KIND_LINE[slot.node.kind] ?? 'star'} size={22} color={look === 'dim' ? LUX.muted : colors.deepTurquoise} strokeWidth={1.5} />
            )}
          </View>
          {look === 'done' ? (
            <View style={[styles.doneBadge, { backgroundColor: colors.deepTurquoise }]} pointerEvents="none" testID={`academy-node-done-${slot.node.id}`}>
              <LineIcon name="check" size={11} color={LUX.onTeal} strokeWidth={2.2} />
            </View>
          ) : null}
        </Pressable>
        <View
          pointerEvents="none"
          style={[styles.abs, { top: y - (sameDay ? 11 : 21), width: labelW }, onRight ? { left: px(x) + halo / 2 + 14 } : { left: px(x) - halo / 2 - 14 - labelW, alignItems: 'flex-end' }]}
        >
          {!sameDay && (
            <Text style={[styles.nodeDay, { color: look === 'dim' ? LUX.muted : colors.text }]} numberOfLines={1}>
              {t('academy.chapter.day', { day: slot.node.day })}
            </Text>
          )}
          <Text style={[styles.nodeTitle, { color: LUX.muted, textAlign: onRight ? 'left' : 'right' }]} numberOfLines={1}>
            {t(slot.node.titleKey)}
          </Text>
        </View>
      </React.Fragment>
    );
  };

  const lastNode = view?.nodes[view.nodes.length - 1];
  const giftEnd = () => {
    const label = gift.shown ? gift.short : t('academy.path.gift.end');
    return (
      <>
        <Pressable
          onPress={gift.shown && gift.open ? gift.open : undefined}
          disabled={!(gift.shown && gift.open)}
          style={[
            styles.abs,
            styles.giftBox,
            { left: px(304) - 20, top: giftY - 20 },
            gift.shown ? { borderColor: gold.edge, backgroundColor: gold.fill } : { borderColor: LUX.pearlEdge, backgroundColor: LUX.pearlFill },
          ]}
          accessibilityRole="button"
          accessibilityLabel={gift.shown ? `${gift.eyebrow}. ${gift.title}` : label}
          testID={gift.shown ? 'academy-path-gift' : 'academy-path-end'}
        >
          {gift.shown ? <GiftIcon /> : <Ionicons name="ribbon-outline" size={18} color={colors.textSecondary} />}
        </Pressable>
        <Text
          style={[
            styles.abs,
            styles.giftLabel,
            {
              right: width - px(368),
              top: giftY + 26,
              color: gift.shown ? gold.text : LUX.muted,
            },
          ]}
          numberOfLines={1}
        >
          {label.toUpperCase()}
        </Text>
      </>
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <Glow size={520} left={-140} top={160} />
      {/* 25 Nov 2026: the winter mood's quiet snow behind the path. */}
      {winterSnow ? <SnowLayer /> : null}
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.top}>
          <RoundButton icon="chevron-back" onPress={() => navigation.goBack()} label={t('common.back')} testID="academy-path-back" />
          {academyOnly ? (
            <Text style={[styles.dayText, { color: LUX.label }]} accessibilityRole="header" testID="academy-path-brand">
              {t('academy.title').toUpperCase()}
            </Text>
          ) : showSwitch ? (
            <AcademySwitch value={tab} onChange={setTab} />
          ) : (
            <DayBar day={day} done={daysDone} onPress={() => navigation.navigate('AcademyRing')} />
          )}
          <RoundButton
            onPress={() => navigation.navigate('AcademySkills')}
            label={t('academy.skills.open_skills')}
            testID="academy-path-holo"
            style={{ borderColor: LUX.tealEdge, backgroundColor: LUX.tealDeep }}
          >
            <Image source={HOLO} style={styles.avatarImg} contentFit="contain" accessibilityIgnoresInvertColors />
          </RoundButton>
        </View>

        {showSwitch && !onAcademy ? (
          <View style={styles.dayRow}>
            <ProgressCard day={day} done={daysDone} streak={streak} onPress={() => navigation.navigate('AcademyRing')} />
          </View>
        ) : null}

        {onAcademy ? (
          <AcademyHome finished={academyOnly} day={day} doneToday={state?.today.done_today === true} />
        ) : (
          <ScrollView
            ref={scroll}
            style={styles.flex}
            onLayout={onLayout}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: showBar ? BAR_SPACE : 32 }}
            testID="academy-path"
          >
            {view ? (
              <View style={{ height: contentH }}>
                <Svg width={width} height={contentH} style={StyleSheet.absoluteFill} pointerEvents="none">
                  {view.edges.map(({ a, b }) => (
                    <Path
                      key={`${a.slot.node.id}-${b.slot.node.id}`}
                      d={curve(a, b)}
                      fill="none"
                      stroke={b.look === 'done' || b.look === 'focus' ? colors.deepTurquoise : colors.text}
                      strokeOpacity={b.look === 'done' || b.look === 'focus' ? 0.9 : 0.22}
                      strokeWidth={b.look === 'done' || b.look === 'focus' ? 2.5 : 1.6}
                      strokeDasharray={b.look === 'done' || b.look === 'focus' ? undefined : '2 7'}
                      strokeLinecap="round"
                    />
                  ))}
                  {lastNode ? (
                    <Path
                      d={curve(lastNode, {
                        ...lastNode,
                        x: 304,
                        y: giftY,
                        look: 'dim',
                      })}
                      fill="none"
                      stroke={gold.icon}
                      strokeOpacity={0.35}
                      strokeWidth={1.2}
                    />
                  ) : null}
                </Svg>
                {view.units.map((u) => {
                  const eyebrow = t('academy.path.unit_eyebrow', {
                    n: u.n,
                    name: t(`academy.unit.${u.n}_short`),
                  });
                  const sub = `${t('academy.path.unit_done', { n: u.done, total: u.total })}${streak > 0 && win?.unit?.unit.id === u.unitId ? ` · ${t('academy.path.in_a_row', { count: streak })}` : ''} ›`;
                  return (
                    <Pressable
                      key={u.key}
                      onPress={() =>
                        navigation.navigate('AcademyChapter', {
                          unitId: u.unitId,
                        })
                      }
                      style={[styles.abs, styles.unit, { top: u.y }]}
                      accessibilityRole="button"
                      accessibilityLabel={`${eyebrow}. ${t(u.subtitleKey)} ${sub}`}
                      accessibilityHint={t('academy.path.open_chapter')}
                      testID={`academy-unit-${u.unitId}`}
                    >
                      {/* 4 Dec 2026 (Mariia, Android, Ukrainian): a long chapter title wrapped to two lines and ran under
                          the first day. The block keeps its UNIT_H: one line each, the title shrinks to fit. */}
                      <Text style={[styles.eyebrow, styles.unitEyebrow, { color: colors.deepTurquoise }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{eyebrow}</Text>
                      <Text style={[styles.unitTitle, { color: colors.text }, titleFont]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.2}>{t(u.subtitleKey)}</Text>
                      <Text style={[styles.unitSub, { color: LUX.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{sub}</Text>
                    </Pressable>
                  );
                })}
                {view.nodes.map(pearl)}
                {giftEnd()}
              </View>
            ) : null}
          </ScrollView>
        )}
      </SafeAreaView>

      {focus && !onAcademy ? (
        <View
          style={[styles.bar, { borderColor: LUX.tealLine, backgroundColor: LUX.bar, shadowOpacity: isLightPath ? 0.12 : 0.5 }]}
          accessible={!current}
          accessibilityLabel={current ? undefined : `${t('academy.path.opens_tomorrow')} ${t(focus.node.titleKey)}`}
          testID={current ? 'academy-current-card' : 'academy-path-tomorrow'}
        >
          {dayCover(focus.node.id) ? (
            <Image source={dayCover(focus.node.id)!} style={styles.barImg} contentFit="cover" accessibilityIgnoresInvertColors />
          ) : (
            <View style={[styles.barImg, { backgroundColor: LUX.tealDeep }]} />
          )}
          <View style={styles.barText}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]} numberOfLines={1}>
              {current ? lessonEyebrow(t, focus.node) : t('academy.path.tomorrow').toUpperCase()}
            </Text>
            <Text style={[styles.barTitle, { color: colors.text }]} numberOfLines={1}>
              {t(focus.node.titleKey)}
            </Text>
          </View>
          {current ? (
            <Pill title={t('academy.path.start')} onPress={() => openNode(navigation, current, 'current')} testID="academy-path-start" />
          ) : tester && state?.today.done_today ? (
            <RoundButton icon="play-skip-forward-outline" onPress={() => void useAcademyStore.getState().testerNextDay()} label={t('academy.tester.next_day')} testID="academy-tester-next-day" />
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1 },
  flex: { flex: 1 },
  abs: { position: 'absolute' },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 4,
  },
  avatarImg: { width: 34, height: 34 },
  dayBar: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  dayText: { fontSize: 11, fontWeight: '600', letterSpacing: 3 },
  dayRow: { alignItems: 'center', marginTop: 8, paddingHorizontal: 16 },
  marks: { flexDirection: 'row', gap: 3 },
  mark: { width: 6, height: 3, borderRadius: 2 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 2 },
  unit: { left: 24, right: 24, paddingTop: 20 },
  unitEyebrow: { letterSpacing: 3 },
  unitTitle: { fontSize: 30, letterSpacing: -0.4, marginTop: 4 },
  unitSub: { fontSize: 13, marginTop: 2 },
  halo: {
    borderRadius: 999,
    backgroundColor: 'rgba(50,192,181,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pearl: { borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  veil: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(8,10,10,0.45)' },
  doneBadge: { position: 'absolute', right: 4, bottom: 4, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#0B0C0C' },
  todayGlow: {
    position: 'absolute',
    top: -7,
    left: -7,
    right: -7,
    bottom: -7,
    borderRadius: 999,
    borderWidth: 1,
    opacity: 0.55,
    shadowOpacity: 0.9,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  nodeDay: { fontSize: 15.5, fontWeight: '600' },
  nodeTitle: { fontSize: 13.5, marginTop: 2 },
  progressCard: { width: '100%', borderWidth: 1, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 12 },
  progressTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  ringBox: { width: 52, height: 52 },
  ringLabel: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  ringDay: { fontSize: 18, fontWeight: '700' },
  progressTitle: { fontSize: 16, fontWeight: '600', marginTop: 3 },
  progressSub: { fontSize: 12, marginTop: 2 },
  weeks: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  weekBar: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  dashed: { borderStyle: 'dashed' },
  ring: {
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    borderWidth: 2,
    padding: 5,
    shadowOpacity: 0.35,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 0 },
  },
  ringImg: { flex: 1, borderRadius: 999, overflow: 'hidden' },
  todayText: { width: 150 },
  todayTitle: { fontSize: 15, fontWeight: '600', lineHeight: 20, marginTop: 2 },
  giftBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  giftLabel: {
    fontSize: 11,
    letterSpacing: 1,
    textAlign: 'right',
    maxWidth: 200,
  },
  bar: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: LUX.tealLine,
    backgroundColor: LUX.bar,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 20 },
  },
  barImg: { width: 56, height: 56, borderRadius: 14, overflow: 'hidden' },
  barText: { flex: 1, minWidth: 0 },
  barTitle: { fontSize: 16, fontWeight: '600', marginTop: 2 },
});
