/**
 * Christmas with Holo on Home (25 Nov 2026, the "Velvet" mockup Mariia chose):
 * deep velvet green, a real lux tree with warm lights and red gifts (9 Dec),
 * Holo in his scarf, and a pill counting the days to Christmas, then to New
 * Year. Opens the Christmas collection. Shown 1 December – 14 January while
 * the winter mood is on.
 */

import { HOME_GAP } from '@/theme/spacing';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { winterCountdown } from '@/season/winter';
import { adventSeason, doneThisYear, todaysDoor, useAdventStore } from '@/season/advent';

const ART = require('@/assets/holo/holo_winter.png');
const TREE = require('@/assets/holo/xmas_tree_gifts.png');
const TREE_RATIO = 640 / 1014;

/** The real lux tree with red gifts (Flow, 9 Dec 2026), transparent PNG 640x1014. */
export function GoldTree({ height = 150 }: { width?: number; height?: number }) {
  return <Image source={TREE} style={{ width: Math.round(height * TREE_RATIO), height }} contentFit="contain" accessibilityIgnoresInvertColors />;
}

/**
 * 15 Dec 2026 (Mariia, calmer Home): with `advent`, today's Advent door is one slim line inside
 * this card instead of its own card. It sits on the left, clear of the tree and of Holo; the
 * countdown moves under the title.
 */
export function WinterHomeCard({ now, advent = false }: { now?: Date; advent?: boolean }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const cd = useMemo(() => winterCountdown(now), [now]);
  const pill =
    cd.kind === 'christmas'
      ? t('winter.to_christmas', { count: cd.days })
      : cd.kind === 'christmas_today'
        ? t('winter.christmas_today')
        : cd.kind === 'new_year'
          ? t('winter.to_new_year', { count: cd.days })
          : cd.kind === 'new_year_today'
            ? t('winter.new_year_today')
            : t('winter.pill_winter');
  const store = useAdventStore();
  const showAdvent = advent && adventSeason(now);
  const done = showAdvent ? doneThisYear(store, now) : [];
  const day = showAdvent ? todaysDoor(done, now) : null;
  const doorLine = !showAdvent ? null : !day ? t('advent.closed') : done.includes(day) ? t('advent.row_done') : t(`advent.door_${day}_title`);
  return (
    <Pressable
      onPress={() => navigation.navigate('ChristmasRecipes')}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
      accessibilityRole="button"
      accessibilityLabel={`${t('christmas.title')}. ${pill}`}
      testID="winter-home-card"
    >
      <LinearGradient colors={['#2C5F4A', '#1F4A3A', '#173A2D']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(255,236,190,0.14)', 'rgba(255,236,190,0)']} start={{ x: 0.3, y: 0.6 }} end={{ x: 0.9, y: 0 }} style={StyleSheet.absoluteFill} />
      <View style={[styles.tree, showAdvent && styles.treeBeside]} pointerEvents="none">
        <GoldTree height={showAdvent ? 140 : 150} />
      </View>
      <Image source={ART} style={styles.art} contentFit="contain" accessibilityIgnoresInvertColors />
      <Text style={styles.eyebrow}>{t('christmas.eyebrow').toUpperCase()}</Text>
      <Text style={styles.title}>{t('christmas.title')}</Text>
      {showAdvent ? (
        <>
          <Text style={styles.count} testID="winter-home-pill">
            {pill}
          </Text>
          <Pressable
            onPress={() => navigation.navigate('Advent')}
            style={({ pressed }) => [styles.advent, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityLabel={`${t('advent.title')}. ${doorLine}`}
            hitSlop={6}
            testID="advent-row"
          >
            <View style={styles.door}>
              {day ? <Text style={styles.doorT}>{day}</Text> : <Ionicons name="lock-closed" size={12} color="#F7F1E3" />}
            </View>
            <Text style={styles.adventText} numberOfLines={2}>
              {doorLine}
            </Text>
            <Ionicons name="chevron-forward" size={14} color="#E3CB92" />
          </Pressable>
        </>
      ) : (
        <View style={styles.pill} testID="winter-home-pill">
          <Text style={styles.pillText}>{pill}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { height: 190, borderRadius: 26, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(217,192,138,0.45)', marginBottom: HOME_GAP },
  tree: { position: 'absolute', left: '45%', bottom: 2 },
  art: { position: 'absolute', right: -6, bottom: -6, width: 124, height: 140 },
  eyebrow: { position: 'absolute', left: 18, top: 16, fontSize: 10, letterSpacing: 2.8, fontWeight: '600', color: '#E3CB92' },
  title: { position: 'absolute', left: 18, top: 34, fontSize: 22, fontWeight: '700', color: '#F7F1E3', letterSpacing: -0.3 },
  pill: { position: 'absolute', left: 18, bottom: 16, paddingHorizontal: 12, height: 32, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: 'rgba(217,192,138,0.45)', backgroundColor: 'rgba(10,30,22,0.45)' },
  pillText: { fontSize: 12, fontWeight: '600', color: '#F7F1E3' },
  // With Advent inside: the tree steps right, and the door line ends before it (never over the tree or Holo).
  treeBeside: { left: '54%' },
  count: { position: 'absolute', left: 18, top: 64, fontSize: 12.5, color: 'rgba(247,241,227,0.72)' },
  advent: {
    position: 'absolute',
    left: 14,
    bottom: 14,
    maxWidth: '50%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingLeft: 8,
    paddingRight: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(217,192,138,0.45)',
    backgroundColor: 'rgba(10,30,22,0.55)',
  },
  door: { width: 28, height: 28, borderRadius: 9, borderWidth: 1, borderColor: '#D9C08A', backgroundColor: '#1F4A3A', alignItems: 'center', justifyContent: 'center' },
  doorT: { color: '#F7F1E3', fontWeight: '700', fontSize: 13 },
  adventText: { flexShrink: 1, color: '#F7F1E3', fontSize: 12.5, lineHeight: 16, fontWeight: '600' },
});
