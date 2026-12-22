/**
 * Holo Christmas on Recipes (17 Nov 2026): in November a quiet gold card with
 * the countdown to 1 December (days · hours · minutes) and how many recipes
 * wait; from 1 December to 6 January it opens the collection. Off the rest of
 * the year.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { christmasPhase, countChristmasRecipes, type ChristmasPhase } from '@/recipes/christmas';

const GOLD = '#D9C08A';
const ART = require('@/assets/holo/holo_winter.png');

export function ChristmasCard({ now }: { now?: Date }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const [phase, setPhase] = useState<ChristmasPhase>(() => christmasPhase(now));
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (now) return;
    const id = setInterval(() => setPhase(christmasPhase()), 30_000);
    return () => clearInterval(id);
  }, [now]);
  useEffect(() => {
    let alive = true;
    countChristmasRecipes()
      .then((n) => alive && setCount(n))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (phase.kind === 'off') return null;
  const open = phase.kind === 'open';
  const units = phase.kind === 'soon' ? [
    { n: phase.days, l: t('christmas.days', { count: phase.days }) },
    { n: phase.hours, l: t('christmas.hours', { count: phase.hours }) },
    { n: phase.minutes, l: t('christmas.minutes', { count: phase.minutes }) },
  ] : [];

  return (
    <Pressable
      onPress={open ? () => navigation.navigate('ChristmasRecipes') : undefined}
      disabled={!open}
      style={styles.card}
      accessibilityRole={open ? 'button' : 'text'}
      accessibilityLabel={open ? t('christmas.open_a11y') : t('christmas.soon_a11y', { count: phase.kind === 'soon' ? phase.days : 0 })}
      testID="christmas-card"
    >
      <LinearGradient colors={['#1A1610', '#0F0E0B']} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(217,192,138,0.18)', 'rgba(217,192,138,0)']} start={{ x: 1, y: 0 }} end={{ x: 0.3, y: 0.8 }} style={StyleSheet.absoluteFill} />
      <Image source={ART} style={styles.art} contentFit="contain" accessibilityIgnoresInvertColors />
      <View style={styles.body}>
        <Text style={styles.eyebrow}>{t('christmas.eyebrow').toUpperCase()}</Text>
        <Text style={styles.title}>{t('christmas.title')}</Text>
        <Text style={styles.sub}>{count != null && count > 0 ? t('christmas.recipes', { count }) : t('christmas.sub')}</Text>
        {open ? (
          <View style={styles.cta} testID="christmas-open">
            <Text style={styles.ctaText}>{t('christmas.open')}</Text>
          </View>
        ) : (
          <View style={styles.counter} testID="christmas-counter">
            {units.map((u, i) => (
              <View key={i} style={styles.unit}>
                <Text style={styles.unitN}>{String(u.n).padStart(2, '0')}</Text>
                <Text style={styles.unitL}>{u.l}</Text>
              </View>
            ))}
          </View>
        )}
        {!open ? <Text style={styles.opens}>{t('christmas.opens')}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 18, borderRadius: 28, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(217,192,138,0.38)', minHeight: 196 },
  art: { position: 'absolute', right: -4, bottom: -4, width: 128, height: 150, opacity: 0.95 },
  body: { padding: 20, paddingRight: 116 },
  eyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600', color: GOLD },
  title: { fontSize: 24, fontWeight: '600', color: '#F4F2EC', marginTop: 8, letterSpacing: -0.3 },
  sub: { fontSize: 13, color: '#C9C6BD', marginTop: 4 },
  counter: { flexDirection: 'row', gap: 6, marginTop: 16 },
  unit: { minWidth: 50, paddingVertical: 7, paddingHorizontal: 6, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(217,192,138,0.35)', backgroundColor: 'rgba(217,192,138,0.08)', alignItems: 'center' },
  unitN: { fontSize: 20, fontWeight: '600', color: '#EBD9B0', fontVariant: ['tabular-nums'] },
  unitL: { fontSize: 10, color: '#C9C6BD', marginTop: 2 },
  opens: { fontSize: 12, color: '#8E8B83', marginTop: 10 },
  cta: { alignSelf: 'flex-start', marginTop: 16, height: 40, paddingHorizontal: 18, borderRadius: 999, backgroundColor: GOLD, justifyContent: 'center' },
  ctaText: { fontSize: 14, fontWeight: '600', color: '#1A1610' },
});
