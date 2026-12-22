/**
 * Board S1 (18 Nov 2026): one gold challenge card on the Shopping list, with
 * Holo holding his bag, a thin progress line and where the goal came from; and
 * under it one tip from the user's own fridge, with its source. Taps open the
 * Challenges page (S3). Nothing shows until the history has loaded.
 */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLux } from '@/components/lux/kit';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { useAnalyticsFormat } from '@/analytics/useAnalyticsFormat';
import { useShoppingChallenges } from '@/shopping/useShoppingChallenges';
import type { Challenge } from '@/shopping/challenges';

const GOLD = '#D9C08A';
const HOLO = require('@/assets/holo/holo_shopping.png');

/** The one to show: the first still running, else the first. */
export const featured = (list: readonly Challenge[]): Challenge | null => list.find((c) => !c.done && !c.failed) ?? list[0] ?? null;

export function useChallengeText() {
  const { t } = useTranslation();
  const fmt = useAnalyticsFormat();
  const title = (c: Challenge) =>
    c.key === 'spend'
      ? t('challenges.spend_title', { amount: fmt.money(c.target) })
      : c.key === 'waste'
        ? t('challenges.waste_title', { count: c.target })
        : c.key === 'cook' || c.key === 'starter_cook'
          ? t('challenges.cook_title', { count: c.target })
          : t('challenges.starter_waste_title');
  const progress = (c: Challenge) =>
    // A missed goal shows its count in red rather than a verdict mid-week (18 Nov 2026).
    c.done
      ? t('challenges.done')
      : c.key === 'spend'
          ? t('challenges.progress_spend', { current: fmt.money(c.current), target: fmt.money(c.target) })
          : c.key === 'cook' || c.key === 'starter_cook'
            ? t('challenges.progress_cook', { current: c.current, target: c.target })
            : t('challenges.progress_waste', { count: c.current });
  const basis = (c: Challenge) =>
    !c.basis
      ? t('challenges.basis_starter')
      : c.key === 'spend'
        ? t('challenges.basis_spend', { count: c.basis.weeks, amount: fmt.money(c.basis.average) })
        : t(c.key === 'waste' ? 'challenges.basis_waste' : 'challenges.basis_cook', { count: c.basis.weeks, avg: Math.round(c.basis.average * 10) / 10 });
  return { title, progress, basis };
}

export const ChallengeCard: React.FC<{ testID?: string }> = ({ testID = 'shopping-challenge' }) => {
  const { t } = useTranslation();
  const p = useLux();
  const navigation = useNavigation<any>();
  const fmt = useAnalyticsFormat();
  const state = useShoppingChallenges((s) => s.state);
  const load = useShoppingChallenges((s) => s.load);
  const text = useChallengeText();
  useEffect(() => {
    void load();
  }, [load]);

  const c = state ? featured(state.challenges) : null;
  if (!state || !c) return null;
  const open = () => navigation.navigate('ShoppingChallenges');

  return (
    <View style={styles.wrap} testID={testID}>
      <Pressable onPress={open} style={[styles.card, { borderColor: p.dark ? 'rgba(217,192,138,0.38)' : 'rgba(46,196,182,0.30)' }]} accessibilityRole="button" accessibilityLabel={`${t('challenges.eyebrow')}. ${text.title(c)}. ${text.progress(c)}`} testID={`${testID}-card`}>
        {/* 24 Nov 2026 (Mariia): light is white glass with turquoise, like the winter collection; gold stays for dark. */}
        <LinearGradient colors={p.dark ? ['rgba(217,192,138,0.16)', 'rgba(217,192,138,0.03)'] : ['#FFFFFF', '#EEF7F7']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        {p.dark ? null : <LinearGradient colors={['rgba(46,196,182,0.16)', 'rgba(46,196,182,0)']} start={{ x: 1, y: 0 }} end={{ x: 0.2, y: 0.8 }} style={StyleSheet.absoluteFill} />}
        <Image source={HOLO} style={styles.holo} contentFit="contain" accessibilityIgnoresInvertColors />
        <Text style={[styles.eyebrow, { color: p.dark ? GOLD : '#1F9E93' }]}>{t('challenges.eyebrow').toUpperCase()}</Text>
        <Text style={[styles.title, { color: p.ink }]} numberOfLines={2}>{text.title(c)}</Text>
        <Text style={[styles.basis, { color: p.muted }]} numberOfLines={2}>{text.basis(c)}</Text>
        <View style={styles.progressRow}>
          <View style={[styles.track, { backgroundColor: p.dark ? 'rgba(255,255,255,0.08)' : 'rgba(46,196,182,0.14)' }]}>
            <View style={[styles.fill, { width: `${Math.round(c.progress * 100)}%`, backgroundColor: c.failed ? p.danger : p.dark ? GOLD : '#2EC4B6' }]} />
          </View>
          <Text style={[styles.progress, { color: c.failed ? p.danger : p.dark ? GOLD : '#1F9E93' }]} numberOfLines={1}>{text.progress(c)}</Text>
        </View>
      </Pressable>
      {state.tip ? (
        <View style={[styles.tip, { backgroundColor: p.card, borderColor: p.cardBorder }]} testID={`${testID}-tip`}>
          <View style={[styles.tipIcon, { backgroundColor: p.dark ? '#16302D' : '#E3F2EF' }]}>
            {/* 18 Nov 2026: the product itself, not a generic leaf (one emoji per product named). */}
            {state.tip.product.split(/\s*(?:,|&| and )\s*/).filter(Boolean).slice(0, 2).map((name) => (
              <HoloEmoji key={name} name={name} size={state.tip!.product.includes(',') ? 18 : 24} />
            ))}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.tipTitle, { color: p.ink }]} numberOfLines={1}>{t('challenges.tip_waste', { product: fmt.name(state.tip.product) })}</Text>
            <Text style={[styles.tipSource, { color: p.muted }]} numberOfLines={1}>{t('challenges.tip_waste_source', { count: state.tip.count, days: state.tip.days })}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 10, marginBottom: 14 },
  card: { borderRadius: 24, borderWidth: 1, padding: 18, paddingRight: 118, overflow: 'hidden', minHeight: 150 },
  holo: { position: 'absolute', right: -6, bottom: -8, width: 120, height: 140 },
  eyebrow: { fontSize: 10.5, letterSpacing: 2.4, fontWeight: '600' },
  title: { fontSize: 18, fontWeight: '600', letterSpacing: -0.2, marginTop: 8 },
  basis: { fontSize: 12.5, marginTop: 4, lineHeight: 17 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  track: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2 },
  progress: { fontSize: 12, fontWeight: '600', maxWidth: 130 },
  tip: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 20, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 14 },
  tipIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  tipTitle: { fontSize: 14, fontWeight: '600' },
  tipSource: { fontSize: 12, marginTop: 2 },
});
