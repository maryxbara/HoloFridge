/**
 * The ring (screen C of the Pearl path, 16 Nov, Mariia), opened from "Day x of
 * 21" on the path: the 21 days as marks around Holo (done turquoise, today
 * glowing, day 21 gold: the gift), today's lesson under it, and what comes
 * tomorrow.
 */

import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { useTheme } from '@/hooks/useTheme';
import { useStreakStore } from '@/streak/useStreakStore';
import { pathWindow } from '@/academy/pathWindow';
import { dayCover } from '@/academy/dayCovers';
import { openNode } from '@/academy/navigate';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { HOLO_PROUD } from './AcademyPathScreen';
import { DAYS, GiftIcon, Glow, LUX, usePathLux, Pill, RoundButton, useGiftMark, useGold, useTitleFont } from '@/components/academy/PathParts';

const AREA = 360;
const TICK_W = 8;
const TICK_H = 26;

export const AcademyRingScreen: React.FC = () => {
  usePathLux();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const titleFont = useTitleFont();
  const gold = useGold();
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const state = useAcademyStore((s) => s.state);
  const pending = useAcademyStore((s) => s.pending);
  const streak = useStreakStore((s) => s.count);
  const gift = useGiftMark();

  const win = useMemo(() => (state ? pathWindow(state.today, [...state.completions, ...pending]) : null), [state, pending]);
  const day = Math.min(DAYS, Math.max(1, state?.today.current_day ?? 1));
  const done = Math.min(DAYS, state?.progress.days_completed ?? 0);
  const focus = win && !win.finished ? win.focus : null;
  const current = focus?.status === 'current' ? focus.node : null;
  const after = focus ? win?.next.find((s) => s.node.day > focus.node.day && s.node.kind !== 'test') ?? null : null;

  const r = Math.min(150, (width - 48) / 2 - TICK_H / 2);
  const cx = width / 2;
  const cy = AREA / 2;
  const ticks = Array.from({ length: DAYS }, (_, i) => {
    const deg = (i * 360) / DAYS;
    const a = ((-90 + deg) * Math.PI) / 180;
    const isGift = i === DAYS - 1;
    const isToday = i === done && !isGift;
    return {
      left: cx + r * Math.cos(a) - TICK_W / 2,
      top: cy + r * Math.sin(a) - TICK_H / 2,
      deg,
      color: i < done ? colors.deepTurquoise : isGift ? gold.icon : isToday ? LUX.todayMark : LUX.pearlDim,
      glow: isToday ? colors.deepTurquoise : isGift ? gold.icon : null,
    };
  });
  const summary = t('academy.ring.a11y', { day, done });

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <Glow size={320} left={cx - 160} top={150} opacity={0.14} />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.top}>
          <RoundButton icon="chevron-back" onPress={() => navigation.goBack()} label={t('academy.chapter.back')} testID="academy-ring-back" />
          <Text style={[styles.brand, { color: LUX.label }]}>{t('academy.title').toUpperCase()}</Text>
          <RoundButton icon="ribbon-outline" onPress={() => navigation.navigate('AcademyWall')} label={t('academy.ring.wall')} testID="academy-ring-wall" />
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.ring} accessible accessibilityRole="image" accessibilityLabel={summary} testID="academy-ring">
            {ticks.map((k, i) => (
              <View
                key={i}
                style={[
                  styles.tick,
                  { left: k.left, top: k.top, backgroundColor: k.color, transform: [{ rotate: `${k.deg}deg` }] },
                  k.glow ? { shadowColor: k.glow, shadowOpacity: 0.8, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } } : null,
                ]}
                testID={`academy-ring-tick-${i + 1}`}
              />
            ))}
            <View style={[styles.centre, { left: cx - 90, top: cy - 98 }]}>
              <Image source={HOLO_PROUD} style={styles.holo} contentFit="contain" accessibilityIgnoresInvertColors />
              <Text style={[styles.day, { color: colors.text, ...titleFont }]}>{t('academy.ring.day', { day })}</Text>
              <Text style={[styles.of, { color: LUX.muted }]}>
                {`${t('academy.ring.of')}${streak > 0 ? ` · ${t('academy.path.in_a_row', { count: streak })}` : ''}`}
              </Text>
            </View>
          </View>

          {focus ? (
            <View style={[styles.card, { borderColor: LUX.tealLine, backgroundColor: LUX.card }]} testID="academy-ring-today">
              <View style={styles.cardRow}>
                {dayCover(focus.node.id) ? <Image source={dayCover(focus.node.id)!} style={styles.cardImg} contentFit="cover" accessibilityIgnoresInvertColors /> : <View style={[styles.cardImg, { backgroundColor: LUX.tealDeep }]} />}
                <View style={styles.cardText}>
                  <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>
                    {current ? t('academy.ring.today_eyebrow', { min: focus.node.minutes }).toUpperCase() : t('academy.path.tomorrow').toUpperCase()}
                  </Text>
                  <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>
                    {t(focus.node.titleKey)}
                  </Text>
                  {win?.unit ? <Text style={[styles.cardSub, { color: LUX.muted }]}>{t('academy.ring.unit', { n: win.unit.n, name: t(win.unit.unit.titleKey).replace(/\.$/, '') })}</Text> : null}
                </View>
              </View>
              {current ? (
                <View style={styles.cardCta}>
                  <Pill title={t('academy.chapter.start')} onPress={() => openNode(navigation, current, 'current')} full height={50} testID="academy-ring-start" />
                </View>
              ) : (
                <Text style={[styles.cardSub, styles.cardCta, { color: LUX.soft }]}>{t('academy.path.opens_tomorrow')}</Text>
              )}
            </View>
          ) : null}

          {after && current ? (
            <View style={styles.after} accessible accessibilityLabel={`${t('academy.path.tomorrow')}. ${t(after.node.titleKey)}`} testID="academy-ring-after">
              {dayCover(after.node.id) ? <Image source={dayCover(after.node.id)!} style={styles.afterImg} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
              <View style={styles.cardText}>
                <Text style={[styles.afterEyebrow, { color: LUX.muted }]}>
                  {(after.node.day === day + 1 ? t('academy.path.tomorrow') : t('academy.chapter.day', { day: after.node.day })).toUpperCase()}
                </Text>
                <Text style={[styles.afterTitle, { color: colors.text }]} numberOfLines={1}>
                  {t(after.node.titleKey)}
                </Text>
              </View>
            </View>
          ) : null}

          {gift.shown ? (
            <View style={styles.note} accessible accessibilityLabel={t('academy.ring.gift_note')} testID="academy-ring-gift">
              <GiftIcon size={14} />
              <Text style={[styles.noteText, { color: gold.text }]}>{gift.kind === 'sealed' ? t('academy.ring.gift_note') : gift.title}</Text>
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 6 },
  brand: { fontSize: 11, fontWeight: '600', letterSpacing: 3 },
  content: { paddingBottom: 40 },
  ring: { height: AREA, marginTop: 20 },
  tick: { position: 'absolute', width: TICK_W, height: TICK_H, borderRadius: 4 },
  centre: { position: 'absolute', width: 180, alignItems: 'center' },
  holo: { width: 84, height: 108 },
  day: { fontSize: 40, lineHeight: 44, marginTop: 2 },
  of: { fontSize: 12, letterSpacing: 1, marginTop: 4 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 2 },
  card: { marginHorizontal: 16, marginTop: 20, borderRadius: 24, borderWidth: 1, borderColor: LUX.tealLine, backgroundColor: LUX.card, padding: 14 },
  cardRow: { flexDirection: 'row', gap: 14 },
  cardImg: { width: 84, height: 84, borderRadius: 16, overflow: 'hidden' },
  cardText: { flex: 1, justifyContent: 'center' },
  cardTitle: { fontSize: 18, fontWeight: '600', marginTop: 3 },
  cardSub: { fontSize: 13, marginTop: 2 },
  cardCta: { marginTop: 14 },
  after: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 24, marginTop: 22, opacity: 0.6 },
  afterImg: { width: 40, height: 40, borderRadius: 10, overflow: 'hidden' },
  afterEyebrow: { fontSize: 11, letterSpacing: 2 },
  afterTitle: { fontSize: 14 },
  note: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 30, paddingHorizontal: 24 },
  noteText: { fontSize: 13, flexShrink: 1 },
});
