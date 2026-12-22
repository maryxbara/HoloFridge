/**
 * Advent with Holo (25 Nov 2026, Mariia): 24 doors in four columns — done in
 * turquoise, today's in velvet green with a gold edge, future ones locked until
 * their own day. The chosen door sits on top with Holo in his scarf (26 Nov, design B): its title, one task and the story below.
 * and one task; doing the task marks the door and opens the right place in the app.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useTheme } from '@/hooks/useTheme';
import { isDarkColor } from '@/season/winter';
import { ADVENT_DOORS, adventPhotoUrl, adventYear, doneThisYear, openUpTo, opensIn, todaysDoor, useAdventStore, type AdventTarget } from '@/season/advent';
import { useWinterOn } from '@/season/winter';

const GOLD = '#D9C08A';
const COLS = 6;
const GAP = 8;
const HOLO_WINTER: number = require('@/assets/holo/holo_winter.png');
const TEAL = '#2EC4B6';

/** Four Advent candles, one per week; the lit ones breathe (2 Dec 2026, Mariia: "amazing atmosphere"). */
const Candles: React.FC<{ lit: number; light: boolean }> = ({ lit, light }) => {
  const breath = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(breath, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [breath]);
  return (
    <View style={styles.candles} testID="advent-candles">
      {[1, 2, 3, 4].map((w) => (
        <View key={w} style={styles.candle}>
          {w <= lit ? (
            <Animated.View style={[styles.flame, { opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }), transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.08] }) }] }]} />
          ) : <View style={styles.flameOff} />}
          <View style={[styles.wax, w > lit && { opacity: light ? 0.35 : 0.28, height: 18 }]} />
        </View>
      ))}
    </View>
  );
};

export const AdventScreen: React.FC<{ now?: Date }> = ({ now }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  // 27 Nov 2026 (Mariia): in the light theme the doors were white on white. Same doors, light-theme colours.
  const light = !isDarkColor(String(colors.background));
  const winter = useWinterOn(now);
  const store = useAdventStore();
  const done = doneThisYear(store, now);
  const started = store.startedAt ?? (now ?? new Date()).getTime();
  const up = openUpTo(now, started);
  const [picked, setPicked] = useState<number>(() => todaysDoor(done, now, started));
  const [locked, setLocked] = useState<number | null>(null);
  // Which door photos exist (Flow photos arrive a few at a time): a missing one just leaves the velvet.
  const [photo, setPhoto] = useState<Record<number, boolean>>({});
  /** The ritual guide (2 Dec 2026): three steps with Holo before the door's place in the app opens. */
  const [guide, setGuide] = useState(false);
  const [ticked, setTicked] = useState<number[]>([]);
  const seen = (day: number, ok: boolean) => setPhoto((m) => (m[day] === ok ? m : { ...m, [day]: ok }));
  // 6 doors per row that always fill the width (26 Nov 2026: '15.2%' + gaps wrapped to 5 and left a hole on the right).
  const [gridW, setGridW] = useState(0);
  const doorW = gridW > 0 ? Math.floor((gridW - GAP * (COLS - 1)) / COLS) : undefined;
  const door = ADVENT_DOORS.find((d) => d.day === picked) ?? null;
  // The preview calendar starts the first time the Advent is opened on this device.
  useEffect(() => {
    if (!store.startedAt) store.start((now ?? new Date()).getTime());
  }, [store, now]);
  const count = done.length;

  const open = (target: AdventTarget) => {
    if (!door) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    store.markDone(door.day, adventYear(now));
    if ('tab' in target) navigation.popTo('Main', { screen: target.tab, params: target.params });
    else navigation.navigate(target.screen, target.params);
  };

  // 14 Dec 2026 (Mariia: "sometimes from advent opening black screen"): the guide sheet closed
  // and the screen under it was popped in the same moment; iOS left the next page black. The
  // door's place opens only once the sheet is gone (onDismiss, or a timer where it never fires).
  const pending = useRef<AdventTarget | null>(null);
  const goPending = () => {
    const target = pending.current;
    pending.current = null;
    if (target) open(target);
  };
  const leaveGuideTo = (target: AdventTarget) => {
    pending.current = target;
    setGuide(false);
    setTimeout(goPending, Platform.OS === 'ios' ? 700 : 280);
  };

  const sub = useMemo(
    () => (count >= 24 ? t('advent.sub_all') : t('advent.sub', { count, total: 24 })),
    [count, t],
  );

  const pct = Math.min(1, count / 24);

  return (
    <ScreenBackground>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 40, paddingHorizontal: 18 }} showsVerticalScrollIndicator={false} testID="advent-screen">
        <Pressable onPress={() => navigation.goBack()} style={[styles.back, { borderColor: colors.cardBorder }]} accessibilityRole="button" accessibilityLabel={t('common.back')} testID="advent-back">
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </Pressable>
        {/* 26 Nov 2026 (Mariia, design B): the day's door on top with Holo in his scarf, the calendar below. */}
        <Text style={styles.eyebrow}>{t('advent.row_eyebrow', { count, total: 24 }).toUpperCase()}</Text>
        <Text style={[styles.title, { color: colors.text }]}>{t('advent.title')}</Text>
        <Candles lit={Math.min(4, Math.max(1, Math.ceil(Math.max(up, 1) / 6)))} light={light} />

        <View style={styles.card} testID="advent-task">
          <LinearGradient colors={['#16231F', '#0E1312']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          {/* The day's photo behind the card (candles, the gift jar…), veiled so the words stay calm. */}
          {door && photo[door.day] !== false && adventPhotoUrl(door.day) ? (
            <Image source={{ uri: adventPhotoUrl(door.day)! }} style={StyleSheet.absoluteFill} contentFit="cover" transition={400} cachePolicy="memory-disk" onLoad={() => seen(door.day, true)} onError={() => seen(door.day, false)} accessibilityIgnoresInvertColors />
          ) : null}
          {door && photo[door.day] ? (
            <LinearGradient colors={['rgba(9,14,13,0.92)', 'rgba(9,14,13,0.55)', 'rgba(9,14,13,0.15)']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
          ) : null}
          <LinearGradient colors={['rgba(46,196,182,0)', 'rgba(46,196,182,0.20)']} start={{ x: 0.3, y: 0.2 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Image source={HOLO_WINTER} style={styles.holo} contentFit="contain" accessibilityIgnoresInvertColors />
          <View style={styles.cardBody}>
            {door ? (
              <>
                <Text style={styles.cardK}>{t('advent.task_eyebrow', { day: door.day }).toUpperCase()}</Text>
                <Text style={styles.cardT} numberOfLines={3}>{t(`advent.door_${door.day}_title`)}</Text>
                <Text style={styles.cardS} numberOfLines={4}>{t(`advent.door_${door.day}_task`)}</Text>
                <Pressable onPress={() => { setTicked([]); setGuide(true); }} style={styles.cta} accessibilityRole="button" testID="advent-open">
                  <Text style={styles.ctaText} numberOfLines={1}>{done.includes(door.day) ? t('advent.again') : t('advent.guide_begin')}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Ionicons name="lock-closed-outline" size={16} color={GOLD} />
                <Text style={[styles.cardT, { marginTop: 10 }]}>{t('advent.closed')}</Text>
              </>
            )}
          </View>
        </View>
        {door ? (
          <Text style={[styles.story, { color: colors.textSecondary }]} testID="advent-story">{t(`advent.door_${door.day}_story`)}</Text>
        ) : null}

        {locked ? (
          <View style={[styles.lock, { borderColor: colors.cardBorder }]} testID="advent-locked">
            <Ionicons name="lock-closed-outline" size={14} color={GOLD} />
            <Text style={[styles.lockT, { color: colors.textSecondary }]}>{t('advent.locked', { count: opensIn(locked, now, started) })}</Text>
          </View>
        ) : null}

        <View style={styles.progRow}>
          <Text style={[styles.progL, { color: colors.textSecondary }]}>{t('advent.doors').toUpperCase()}</Text>
          <Text style={styles.progR} testID="advent-progress">{sub}</Text>
        </View>
        <View style={[styles.bar, light && { backgroundColor: 'rgba(14,40,38,0.08)' }]}>
          <LinearGradient colors={[TEAL, GOLD]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.barFill, { width: `${Math.max(pct * 100, pct > 0 ? 4 : 0)}%` }]} />
        </View>

        <View style={styles.grid} onLayout={(e) => setGridW(e.nativeEvent.layout.width)}>
          {ADVENT_DOORS.map((d) => {
            const isDone = done.includes(d.day);
            const isOpen = d.day <= up;
            const isPicked = d.day === picked;
            return (
              <Pressable
                key={d.day}
                onPress={() => {
                  if (!isOpen) {
                    setLocked(d.day);
                    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
                    return;
                  }
                  setLocked(null);
                  setPicked(d.day);
                }}
                style={[
                  styles.door,
                  light && styles.doorLight,
                  doorW ? { width: doorW } : null,
                  isDone && { backgroundColor: light ? 'rgba(46,196,182,0.12)' : 'rgba(46,196,182,0.08)', borderColor: 'rgba(46,196,182,0.36)' },
                  isOpen && !isDone && { borderColor: light ? 'rgba(176,140,72,0.55)' : 'rgba(217,192,138,0.35)' },
                  isPicked && styles.doorPicked,
                ]}
                accessibilityRole="button"
                accessibilityState={{ disabled: !isOpen, selected: isPicked }}
                accessibilityHint={!isOpen ? t('advent.locked', { count: opensIn(d.day, now, started) }) : undefined}
                accessibilityLabel={t('advent.door_a11y', { day: d.day })}
                testID={`advent-door-${d.day}`}
              >
                {/* An opened door keeps its little photo, like a page from the season. */}
                {isOpen && photo[d.day] !== false && adventPhotoUrl(d.day) ? (
                  <Image source={{ uri: adventPhotoUrl(d.day)! }} style={[StyleSheet.absoluteFill, { opacity: isDone || isPicked ? 0.9 : 0.55 }]} contentFit="cover" cachePolicy="memory-disk" transition={300} onLoad={() => seen(d.day, true)} onError={() => seen(d.day, false)} accessibilityIgnoresInvertColors />
                ) : null}
                {isOpen && photo[d.day] ? <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)']} style={StyleSheet.absoluteFill} /> : null}
                {isPicked ? <LinearGradient colors={['rgba(217,192,138,0.24)', 'rgba(217,192,138,0.04)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
                {isDone ? (
                  // A wax seal for a door done (instead of a tick).
                  <LinearGradient colors={['#EBD39C', '#A37B3A']} start={{ x: 0.2, y: 0.1 }} end={{ x: 0.9, y: 0.9 }} style={styles.seal}>
                    <Ionicons name="checkmark" size={9} color="#3A2A10" />
                  </LinearGradient>
                ) : isPicked ? (
                  <Text style={[styles.mark, { color: GOLD, fontSize: 11 }]}>✦</Text>
                ) : null}
                <Text style={[styles.doorN, isOpen && photo[d.day] ? { color: '#F6F1E4', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 } : null, !(isOpen && photo[d.day]) && { color: light ? (isPicked ? '#9A7A3A' : isDone ? '#14897F' : isOpen ? colors.text : 'rgba(30,44,42,0.34)') : isPicked ? '#F3E7C8' : isDone ? '#5ED6CB' : isOpen ? colors.text : 'rgba(237,234,227,0.3)' }]}>{d.day}</Text>
              </Pressable>
            );
          })}
        </View>

        {count >= 24 ? (
          <View style={[styles.badge, { borderColor: 'rgba(217,192,138,0.5)' }]} testID="advent-badge">
            <Ionicons name="ribbon-outline" size={18} color={GOLD} />
            <Text style={[styles.badgeT, { color: colors.text }]}>{t('advent.badge')}</Text>
          </View>
        ) : null}
      </ScrollView>
      {door ? (
        <Modal visible={guide} transparent animationType="slide" onRequestClose={() => setGuide(false)} onDismiss={goPending}>
          <Pressable style={styles.gBackdrop} onPress={() => setGuide(false)} accessibilityRole="button" accessibilityLabel={t('common.close')} />
          <View style={[styles.gSheet, { paddingBottom: insets.bottom + 18 }]} testID="advent-guide">
            <View style={styles.gGrab} />
            {photo[door.day] && adventPhotoUrl(door.day) ? (
              <View style={styles.gPhoto}>
                <Image source={{ uri: adventPhotoUrl(door.day)! }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" accessibilityIgnoresInvertColors />
                <LinearGradient colors={['rgba(14,19,18,0)', '#0E1312']} start={{ x: 0.5, y: 0.35 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
              </View>
            ) : null}
            <Text style={styles.cardK}>{t('advent.guide_eyebrow').toUpperCase()} · {t('advent.task_eyebrow', { day: door.day }).toUpperCase()}</Text>
            <Text style={[styles.cardT, { fontSize: 24, lineHeight: 29 }]}>{t(`advent.door_${door.day}_title`)}</Text>
            <View style={{ marginTop: 10 }}>
              {[1, 2, 3].map((n) => {
                const on = ticked.includes(n);
                return (
                  <Pressable
                    key={n}
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                      setTicked((v) => (v.includes(n) ? v.filter((x) => x !== n) : [...v, n]));
                    }}
                    style={styles.gStep}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    testID={`advent-guide-step-${n}`}
                  >
                    <View style={[styles.gCheck, on && styles.gCheckOn]}>{on ? <Ionicons name="checkmark" size={13} color="#08100F" /> : <Text style={styles.gNum}>{n}</Text>}</View>
                    <Text style={[styles.gText, on && { color: 'rgba(237,234,227,0.5)' }]}>{t(`advent.door_${door.day}_s${n}`)}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.gHolo}>
              <Image source={HOLO_WINTER} style={{ width: 38, height: 46 }} contentFit="contain" accessibilityIgnoresInvertColors />
              <Text style={styles.gHoloT}>{t(`advent.door_${door.day}_task`)}</Text>
            </View>
            <Pressable
              onPress={() => leaveGuideTo(door.target)}
              style={[styles.cta, { alignSelf: 'stretch', marginTop: 16 }, ticked.length < 3 && { opacity: 0.92 }]}
              accessibilityRole="button"
              testID="advent-guide-go"
            >
              <Text style={styles.ctaText} numberOfLines={1}>{t(`advent.door_${door.day}_cta`)}</Text>
            </Pressable>
          </View>
        </Modal>
      ) : null}
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  back: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  eyebrow: { fontSize: 11, letterSpacing: 3, fontWeight: '600', color: GOLD, marginLeft: 4 },
  title: { fontSize: 30, fontWeight: '600', letterSpacing: -0.6, marginTop: 6, marginLeft: 4 },
  card: { marginTop: 18, minHeight: 232, borderRadius: 26, borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)', overflow: 'hidden' },
  holo: { position: 'absolute', right: 2, bottom: -8, width: 150, height: 176 },
  cardBody: { padding: 20, paddingRight: 150 },
  cardK: { fontSize: 11, letterSpacing: 2.6, fontWeight: '600', color: GOLD },
  cardT: { fontSize: 21, fontWeight: '600', color: '#F3F1EA', marginTop: 10, lineHeight: 26 },
  cardS: { fontSize: 13, color: 'rgba(237,234,227,0.62)', marginTop: 6, lineHeight: 18 },
  cta: { alignSelf: 'flex-start', marginTop: 16, height: 44, paddingHorizontal: 20, borderRadius: 16, backgroundColor: TEAL, alignItems: 'center', justifyContent: 'center', shadowColor: TEAL, shadowOpacity: 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 0 } },
  ctaText: { fontSize: 15, fontWeight: '600', color: '#08100F' },
  story: { fontSize: 14, lineHeight: 21, marginTop: 14, marginHorizontal: 4 },
  lock: { marginTop: 14, borderRadius: 16, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  lockT: { fontSize: 13, flex: 1 },
  progRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginHorizontal: 4 },
  progL: { fontSize: 11, letterSpacing: 2.6, fontWeight: '600' },
  progR: { fontSize: 13, color: GOLD, flexShrink: 1, marginLeft: 12, textAlign: 'right' },
  bar: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.07)', marginTop: 10, marginHorizontal: 4, overflow: 'hidden' },
  barFill: { height: 3, borderRadius: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, marginTop: 16 },
  door: { width: '14.5%', aspectRatio: 0.86, borderRadius: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)', backgroundColor: 'rgba(255,255,255,0.03)', justifyContent: 'flex-end', paddingLeft: 9, paddingBottom: 7, overflow: 'hidden' },
  doorLight: { backgroundColor: 'rgba(255,255,255,0.78)', borderColor: 'rgba(14,40,38,0.10)', shadowColor: '#0E2826', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  doorPicked: { borderColor: GOLD, shadowColor: GOLD, shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } },
  mark: { position: 'absolute', top: 6, right: 7 },
  gBackdrop: { flex: 1, backgroundColor: 'rgba(3,6,5,0.6)' },
  gSheet: { backgroundColor: '#0E1312', borderTopLeftRadius: 30, borderTopRightRadius: 30, borderTopWidth: 1, borderColor: 'rgba(217,192,138,0.22)', paddingHorizontal: 22, paddingTop: 10, overflow: 'hidden' },
  gGrab: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', marginBottom: 14 },
  gPhoto: { height: 170, marginHorizontal: -22, marginTop: -24, marginBottom: 14 },
  gStep: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.09)' },
  gCheck: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(217,192,138,0.6)', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  gCheckOn: { backgroundColor: TEAL, borderColor: TEAL },
  gNum: { fontSize: 11, fontWeight: '600', color: GOLD },
  gText: { flex: 1, fontSize: 15, lineHeight: 21, color: '#F3F1EA' },
  gHolo: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, padding: 12, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  gHoloT: { flex: 1, fontSize: 13, lineHeight: 18, color: 'rgba(237,234,227,0.72)' },
  seal: { position: 'absolute', top: 6, right: 6, width: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 3, shadowOffset: { width: 0, height: 1 } },
  candles: { flexDirection: 'row', alignItems: 'flex-end', gap: 14, marginTop: 14, marginLeft: 6, height: 44 },
  candle: { alignItems: 'center', width: 12 },
  flame: { width: 9, height: 13, borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 5, borderBottomRightRadius: 5, backgroundColor: '#F6D58A', marginBottom: 2, shadowColor: '#F2C46B', shadowOpacity: 0.9, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  flameOff: { width: 1.5, height: 6, backgroundColor: 'rgba(120,110,90,0.6)', marginBottom: 2 },
  wax: { width: 10, height: 26, borderRadius: 3, backgroundColor: '#EFE3C4' },
  doorN: { fontSize: 17, fontWeight: '600' },
  badge: { marginTop: 18, borderRadius: 18, borderWidth: 1, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  badgeT: { fontSize: 14, fontWeight: '600', flex: 1 },
});

export default AdventScreen;
