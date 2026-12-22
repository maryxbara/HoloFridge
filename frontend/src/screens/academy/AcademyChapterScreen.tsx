/**
 * The chapter (screen B of the Pearl path, 16 Nov, Mariia), opened from the
 * unit title on the path: the unit as an Inter title, today's lesson as one
 * large photo with "Start lesson", every day of the unit in a quiet list, and
 * the sealed gift at the bottom.
 */

import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useTheme } from '@/hooks/useTheme';
import { useStreakStore } from '@/streak/useStreakStore';
import { PATH } from '@/academy/path';
import { nodeStatuses } from '@/academy/pathView';
import { pathWindow, totalXp, unitProgress, type PathSlot } from '@/academy/pathWindow';
import { dayCover } from '@/academy/dayCovers';
import { baseXp } from '@/academy/pathView';
import { openNode } from '@/academy/navigate';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { DAYS, GiftIcon, Glow, LUX, usePathLux, Pill, RoundButton, useGiftMark, useGold, useTitleFont } from '@/components/academy/PathParts';
import { nodeLabel } from './AcademyPathScreen';

const HERO = 300;

export const AcademyChapterScreen: React.FC = () => {
  usePathLux();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const titleFont = useTitleFont();
  const gold = useGold();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const state = useAcademyStore((s) => s.state);
  const pending = useAcademyStore((s) => s.pending);
  const autoDone = useAcademyStore((s) => s.autoDone);
  const streak = useStreakStore((s) => s.count);
  const gift = useGiftMark();

  const view = useMemo(() => {
    if (!state) return null;
    const completions = [...state.completions, ...pending];
    const win = pathWindow(state.today, completions);
    const status = nodeStatuses(state.today, completions);
    const unit = PATH.units.find((u) => u.id === route.params?.unitId) ?? win.unit?.unit ?? PATH.units[0];
    const slots: PathSlot[] = unit.nodes.map((node) => ({ node, status: status.get(node.id)! }));
    return { win, unit: unitProgress(unit, status), slots, xp: totalXp(completions) };
  }, [state, pending, route.params?.unitId]);

  const day = Math.min(DAYS, Math.max(1, state?.today.current_day ?? 1));
  const focus = view?.win.focus ?? null;
  const hero = focus && !view?.win.finished ? focus : null;
  const current = hero?.status === 'current' ? hero.node : null;
  // "Tomorrow" goes on the day that opens next; later ones say their day.
  const nextDay = (state?.today.unlocked_day ?? 0) + 1;

  const stateText = (slot: PathSlot): { text: string; color: string } => {
    if (slot.status === 'done') return { text: t(autoDone.includes(slot.node.id) ? 'academy.path.already_done' : 'academy.chapter.done'), color: colors.deepTurquoise };
    if (slot.status === 'current') return { text: t('academy.path.today'), color: colors.text };
    if (slot.status === 'open') return { text: t('academy.chapter.open'), color: LUX.soft };
    if (slot.node.day === nextDay) return { text: t('academy.path.tomorrow'), color: LUX.muted };
    return { text: t('academy.chapter.day', { day: slot.node.day }), color: LUX.muted };
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <Glow size={420} left={-160} top={60} opacity={0.08} />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.top}>
          <RoundButton icon="chevron-back" onPress={() => navigation.goBack()} label={t('academy.chapter.back')} testID="academy-chapter-back" />
          <View style={styles.pills}>
            {streak > 0 ? (
              <View style={[styles.pill, { borderColor: LUX.hairline }]} accessible accessibilityLabel={t('academy.path.in_a_row', { count: streak })}>
                <Ionicons name="water-outline" size={12} color={colors.deepTurquoise} />
                <Text style={[styles.pillText, { color: LUX.soft }]}>{t('academy.path.rhythm', { count: streak })}</Text>
              </View>
            ) : null}
            <View style={[styles.pill, { borderColor: LUX.hairline }]} testID="academy-chapter-xp">
              <Text style={[styles.pillText, { color: LUX.soft }]}>{t('academy.chapter.xp', { xp: view?.xp ?? 0 })}</Text>
            </View>
          </View>
        </View>

        {view ? (
          <ScrollView contentContainerStyle={[styles.content, gift.shown && styles.contentWithGift]} showsVerticalScrollIndicator={false} testID="academy-chapter">
            <Text style={[styles.eyebrow, { color: LUX.muted, letterSpacing: 3 }]}>{t('academy.chapter.eyebrow', { n: view.unit.n, day }).toUpperCase()}</Text>
            <Text style={[styles.title, { color: colors.text, ...titleFont }]} accessibilityRole="header">
              {t(view.unit.unit.titleKey)}
            </Text>

            {hero ? (
              <View style={[styles.hero, { borderColor: LUX.tealLine, backgroundColor: LUX.card }]} testID="academy-chapter-hero">
                {dayCover(hero.node.id) ? <Image source={dayCover(hero.node.id)!} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
                <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                  <Defs>
                    <LinearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0.35" stopColor={colors.background} stopOpacity={0} />
                      <Stop offset="1" stopColor={colors.background} stopOpacity={0.92} />
                    </LinearGradient>
                  </Defs>
                  <Rect width="100%" height="100%" fill="url(#shade)" />
                </Svg>
                <View style={styles.heroText}>
                  <Text style={[styles.eyebrow, { color: LUX.mint }]}>
                    {(current
                      ? t('academy.chapter.today_eyebrow', { min: hero.node.minutes, xp: baseXp(hero.node) })
                      : t('academy.chapter.tomorrow_eyebrow', { min: hero.node.minutes })
                    ).toUpperCase()}
                  </Text>
                  <Text style={[styles.heroTitle, { color: colors.text }]}>{t(hero.node.titleKey)}</Text>
                  {current ? (
                    <View style={styles.heroCta}>
                      <Pill title={t('academy.chapter.start')} onPress={() => openNode(navigation, current, 'current')} height={46} testID="academy-chapter-start" />
                      <Text style={[styles.withHolo, { color: LUX.soft }]}>{t('academy.chapter.with_holo')}</Text>
                    </View>
                  ) : (
                    <Text style={[styles.withHolo, styles.heroCta, { color: LUX.soft }]}>{t('academy.path.opens_tomorrow')}</Text>
                  )}
                </View>
              </View>
            ) : null}

            <Text style={[styles.eyebrow, styles.listHead, { color: LUX.muted, letterSpacing: 3 }]}>{t('academy.chapter.this_unit').toUpperCase()}</Text>
            {view.slots.map((slot, i) => {
              const s = stateText(slot);
              const locked = slot.status === 'locked';
              const cover = dayCover(slot.node.id);
              return (
                <Pressable
                  key={slot.node.id}
                  onPress={() => openNode(navigation, slot.node, slot.status)}
                  disabled={locked}
                  style={[styles.row, locked && styles.rowLocked]}
                  accessibilityRole="button"
                  accessibilityLabel={nodeLabel(t, slot, autoDone.includes(slot.node.id))}
                  accessibilityState={{ disabled: locked, selected: slot.status === 'current' }}
                  testID={`academy-chapter-node-${slot.node.id}`}
                >
                  <Text numberOfLines={1} style={[styles.num, { ...titleFont, color: slot.status === 'done' ? colors.deepTurquoise : slot.status === 'current' ? colors.text : LUX.muted }]}>{String(i + 1).padStart(2, '0')}</Text>
                  {cover ? <Image source={cover} style={styles.thumb} contentFit="cover" accessibilityIgnoresInvertColors /> : <View style={[styles.thumb, { backgroundColor: LUX.tealDeep }]} />}
                  <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={2}>
                    {t(slot.node.titleKey)}
                  </Text>
                  <Text style={[styles.rowState, { color: s.color }]}>{s.text}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </SafeAreaView>

      {gift.shown ? (
        <Pressable
          onPress={gift.open ?? undefined}
          disabled={!gift.open}
          style={[styles.gift, { borderColor: gold.edge, backgroundColor: gold.fill }]}
          accessibilityRole="button"
          accessibilityLabel={`${gift.eyebrow}. ${gift.title}`}
          testID="academy-chapter-gift"
        >
          <View style={[styles.giftIcon, { borderColor: gold.edge }]}>
            <GiftIcon size={16} />
          </View>
          <View style={styles.giftText}>
            <Text style={[styles.giftTitle, { color: colors.text }]} numberOfLines={1}>
              {gift.title}
            </Text>
            {gift.kind === 'sealed' ? (
              <Text style={[styles.giftSub, { color: gold.text }]}>{t('academy.chapter.days_left', { count: gift.daysLeft })}</Text>
            ) : gift.open ? (
              <Text style={[styles.giftSub, { color: gold.text }]}>{gift.short}</Text>
            ) : null}
          </View>
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 6 },
  pills: { flexDirection: 'row', gap: 8 },
  pill: { height: 32, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: LUX.hairline, flexDirection: 'row', alignItems: 'center', gap: 6 },
  pillText: { fontSize: 13 },
  content: { paddingHorizontal: 24, paddingTop: 20, paddingBottom: 40 },
  contentWithGift: { paddingBottom: 120 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 2 },
  title: { fontSize: 38, lineHeight: 40, marginTop: 6 },
  hero: { height: HERO, marginTop: 22, marginHorizontal: -8, borderRadius: 28, overflow: 'hidden', borderWidth: 1, borderColor: LUX.tealLine, backgroundColor: LUX.card },
  heroText: { position: 'absolute', left: 20, right: 20, bottom: 20 },
  heroTitle: { fontSize: 24, fontWeight: '700', marginTop: 4 },
  heroCta: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14 },
  withHolo: { fontSize: 13 },
  listHead: { marginTop: 22, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 5, minHeight: 54 },
  rowLocked: { opacity: 0.55 },
  num: { fontSize: 20, width: 34, letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  thumb: { width: 44, height: 44, borderRadius: 12, overflow: 'hidden' },
  rowTitle: { flex: 1, fontSize: 15, fontWeight: '500' },
  rowState: { fontSize: 12 },
  gift: { position: 'absolute', left: 16, right: 16, bottom: 22, minHeight: 64, borderRadius: 20, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12 },
  giftIcon: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  giftText: { flex: 1 },
  giftTitle: { fontSize: 14, fontWeight: '600' },
  giftSub: { fontSize: 12, marginTop: 2 },
});
