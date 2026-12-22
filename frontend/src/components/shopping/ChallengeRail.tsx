/**
 * Challenges as collection cards (18 Nov 2026, Mariia: "more lux, more fun,
 * cards like the Recipes page"). One tall card per challenge in a horizontal
 * rail: Holo's art for the topic, days left in the week, the goal as a big
 * title, a ring with the count inside, where the goal came from, and a state
 * chip — On track, Done (gold) or Over the line. Numbers come only from the
 * user's own events (shopping/challenges.ts).
 */
import React from 'react';
import { Dimensions, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import type { Challenge } from '@/shopping/challenges';
import { useChallengeText } from './ChallengeCard';
import { useTheme } from '@/hooks/useTheme';

const GOLD = '#D9C08A';
const TEAL = '#3CCFC0';
const RED = '#E8766E';
const ART: Record<string, any> = {
  waste: require('@/assets/holo/holo_topic_fridge.png'),
  starter_waste: require('@/assets/holo/holo_topic_fridge.png'),
  spend: require('@/assets/holo/holo_topic_budget.png'),
  cook: require('@/assets/holo/holo_chef.png'),
  starter_cook: require('@/assets/holo/holo_chef.png'),
};

const W = Math.min(300, Math.round(Dimensions.get('window').width * 0.74));
const RING = 92;

/** Days left in the Monday–Sunday week, today included. */
export function daysLeft(now: Date = new Date()): number {
  return 7 - ((now.getDay() + 6) % 7);
}

export const ChallengeRail: React.FC<{ challenges: readonly Challenge[]; testID?: string }> = ({ challenges, testID = 'challenge-rail' }) => {
  const { t } = useTranslation();
  const text = useChallengeText();
  const left = daysLeft();
  // 20 Nov (Mariia): light follows holofridge.com / legramcoach.com — white glass, turquoise, no gold.
  const light = useTheme().colors.scheme === 'light';
  const ink = light ? '#141615' : '#F4F2EC';
  const soft = light ? 'rgba(20,22,21,0.58)' : 'rgba(244,242,236,0.62)';
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={W + 12} decelerationRate="fast" style={styles.scroller} contentContainerStyle={styles.row} testID={testID}>
      {challenges.map((ch) => {
        const state = ch.done ? 'done' : ch.failed ? 'over' : 'on_track';
        const accent = state === 'done' ? (light ? '#1F9E93' : GOLD) : state === 'over' ? RED : light ? '#1FA89B' : TEAL;
        const r = (RING - 4) / 2;
        const c = 2 * Math.PI * r;
        const isCount = ch.key === 'cook' || ch.key === 'starter_cook';
        return (
          <View key={ch.key} style={[styles.card, { borderColor: light ? (state === 'done' ? 'rgba(46,196,182,0.55)' : 'rgba(46,196,182,0.22)') : state === 'done' ? 'rgba(217,192,138,0.6)' : 'rgba(217,192,138,0.28)' }]} testID={`${testID}-${ch.key}`}>
            <LinearGradient colors={light ? ['#FFFFFF', '#F6FBFB', '#EEF7F7'] : ['#2A2418', '#16130E', '#0E0D0B']} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
            <Image source={ART[ch.key]} style={styles.art} resizeMode="contain" accessibilityIgnoresInvertColors />
            <View style={{ minHeight: W * 0.32 - 8 }}>
            <Text style={[styles.eyebrow, light && { color: '#1F9E93' }]} numberOfLines={2}>
              {t('challenges.rail.eyebrow', { count: left }).toUpperCase()}
            </Text>
            <Text style={[styles.title, { color: ink }]} numberOfLines={3}>
              {text.title(ch)}
            </Text>
            </View>
            <View style={styles.bottom}>
              <View style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }}>
                <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
                  <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={light ? 'rgba(20,22,21,0.07)' : 'rgba(255,255,255,0.08)'} strokeWidth={4} fill="none" />
                  <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={accent} strokeWidth={4} fill="none" strokeLinecap="round" strokeDasharray={`${c * Math.max(0.02, ch.progress)} ${c}`} transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
                </Svg>
                <Text style={[styles.ringN, { color: ink }]} numberOfLines={1} adjustsFontSizeToFit>
                  {isCount ? `${ch.current}/${ch.target}` : String(ch.current)}
                </Text>
                <Text style={[styles.ringL, light && { color: 'rgba(20,22,21,0.5)' }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                  {isCount ? t('challenges.rail.cooked') : ch.key === 'spend' ? t('challenges.rail.spent') : t('challenges.rail.thrown')}
                </Text>
              </View>
              <View style={{ flex: 1, marginLeft: 14 }}>
                <View style={[styles.chip, { borderColor: accent }]}>
                  <Text style={[styles.chipText, { color: accent }]} numberOfLines={1}>
                    {t(`challenges.rail.${state}`)}
                  </Text>
                </View>
                <Text style={[styles.basis, { color: soft }]} numberOfLines={3}>
                  {text.basis(ch)}
                </Text>
              </View>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroller: { marginHorizontal: -24 },
  row: { paddingHorizontal: 24, gap: 12 },
  card: { width: W, borderRadius: 28, borderWidth: 1, overflow: 'hidden', padding: 22 },
  // 18 Nov 2026: Holo sits small in the top corner, clear of the text.
  art: { position: 'absolute', top: 14, right: 12, width: W * 0.32, height: W * 0.32 },
  eyebrow: { color: GOLD, fontSize: 10.5, fontWeight: '600', letterSpacing: 2, maxWidth: W * 0.56, lineHeight: 15 },
  title: { color: '#F4F2EC', fontSize: 22, fontWeight: '600', letterSpacing: -0.5, lineHeight: 27, marginTop: 8, maxWidth: W * 0.6 },
  bottom: { flexDirection: 'row', alignItems: 'center', marginTop: 22 },
  ringN: { color: '#F4F2EC', fontSize: 22, fontWeight: '600', maxWidth: RING - 18 },
  ringL: { color: 'rgba(244,242,236,0.55)', fontSize: 8.5, letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 1, maxWidth: RING - 22, textAlign: 'center' },
  chip: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { fontSize: 11, fontWeight: '600', letterSpacing: 1.2, textTransform: 'uppercase' },
  basis: { color: 'rgba(244,242,236,0.62)', fontSize: 12.5, lineHeight: 17, marginTop: 8 },
});
