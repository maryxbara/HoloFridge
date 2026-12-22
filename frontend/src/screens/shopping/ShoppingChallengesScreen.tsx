/**
 * Board S3 (18 Nov 2026): Challenges. A gold streak ring, this week's
 * challenges with their progress and where each goal came from, and the
 * medals earned in past weeks. All from the user's own events; a new user
 * sees the two starter challenges and an honest line instead of a streak.
 */
import React, { useEffect } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { LuxHeader, LuxScreen, useLux } from '@/components/lux/kit';
import { ChallengeRail } from '@/components/shopping/ChallengeRail';
import { useShoppingChallenges } from '@/shopping/useShoppingChallenges';

const GOLD = '#D9C08A';
const RING = 78;

export const ShoppingChallengesScreen: React.FC = () => {
  const { t } = useTranslation();
  const p = useLux();
  const navigation = useNavigation<any>();
  const state = useShoppingChallenges((s) => s.state);
  const status = useShoppingChallenges((s) => s.status);
  const load = useShoppingChallenges((s) => s.load);
  useEffect(() => {
    void load(true);
  }, [load]);

  const r = (RING - 6) / 2;
  const c = 2 * Math.PI * r;
  const streak = state?.streak ?? 0;
  const medals = (['waste', 'spend', 'cook'] as const).map((k) => ({ k, n: state?.earned[k] ?? 0 }));

  return (
    <LuxScreen testID="shopping-challenges" scroll={false}>
      <LuxHeader eyebrow={t('nav.shopping')} title={t('challenges.screen_title')} onBack={() => navigation.goBack()} compact />
      {!state ? (
        status === 'error' ? <Text style={[styles.muted, { color: p.muted, paddingHorizontal: 24 }]}>{t('challenges.load_failed')}</Text> : <ActivityIndicator color={p.muted} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 16, paddingHorizontal: 24, paddingTop: 8, paddingBottom: 120 }}>
          <View style={[styles.streak, { borderColor: p.dark ? 'rgba(217,192,138,0.38)' : 'rgba(46,196,182,0.28)' }]} testID="challenges-streak">
            <LinearGradient colors={p.dark ? ['rgba(217,192,138,0.15)', 'rgba(217,192,138,0.03)'] : ['#FFFFFF', '#F3F9F9']} style={StyleSheet.absoluteFill} />
            <View style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }}>
              <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
                <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={p.dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)'} strokeWidth={3} fill="none" />
                <Circle cx={RING / 2} cy={RING / 2} r={r} stroke={p.dark ? GOLD : '#2EC4B6'} strokeWidth={3} fill="none" strokeLinecap="round" strokeDasharray={`${c * Math.min(1, Math.max(0.02, streak / 8))} ${c}`} transform={`rotate(-90 ${RING / 2} ${RING / 2})`} />
              </Svg>
              <Text style={[styles.ringN, { color: p.ink }]}>{streak}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.h, { color: p.ink }]}>{t('challenges.streak_title')}</Text>
              <Text style={[styles.muted, { color: p.muted }]}>{streak > 0 ? t('challenges.streak_line', { count: streak }) : t('challenges.streak_none')}</Text>
            </View>
          </View>

          <Text style={[styles.eyebrow, { color: p.muted }]}>{t('challenges.this_week').toUpperCase()}</Text>
          <ChallengeRail challenges={state.challenges} />

          <Text style={[styles.eyebrow, { color: p.muted }]}>{t('challenges.earned').toUpperCase()}</Text>
          <View style={styles.medals}>
            {medals.map((m) => (
              <View key={m.k} style={styles.medalCol} testID={`medal-${m.k}`}>
                {m.n > 0 ? (
                  <LinearGradient colors={p.dark ? ['#F3E3BC', '#C9AC6E', '#8E7440'] : ['#E6FAF7', '#A9E9E1', '#4FCBBE']} start={{ x: 0.2, y: 0 }} end={{ x: 0.9, y: 1 }} style={styles.medal}>
                    <Text style={[styles.medalN, !p.dark && { color: '#0B3B37' }]}>{t('challenges.times', { count: m.n })}</Text>
                  </LinearGradient>
                ) : (
                  <View style={[styles.medal, { borderWidth: 1, borderColor: p.cardBorder, backgroundColor: p.card }]}>
                    <Text style={[styles.medalN, { color: p.faint }]}>0</Text>
                  </View>
                )}
                <Text style={[styles.medalL, { color: p.muted }]} numberOfLines={2}>{t(`challenges.medal_${m.k}`)}</Text>
              </View>
            ))}
          </View>
          <Text style={[styles.source, { color: p.faint }]}>{t('challenges.source', { count: state.historyWeeks })}</Text>
        </ScrollView>
      )}
    </LuxScreen>
  );
};

const styles = StyleSheet.create({
  streak: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18, borderRadius: 24, borderWidth: 1, overflow: 'hidden' },
  ringN: { fontSize: 26, fontWeight: '600' },
  h: { fontSize: 16, fontWeight: '600' },
  muted: { fontSize: 12.5, lineHeight: 17, marginTop: 3 },
  eyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600', marginTop: 6 },
  list: { borderRadius: 24, borderWidth: 1, paddingHorizontal: 16 },
  row: { paddingVertical: 14 },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 },
  rowTitle: { fontSize: 15, fontWeight: '600', flex: 1 },
  rowState: { fontSize: 12, fontWeight: '600' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden', marginTop: 10 },
  fill: { height: '100%', borderRadius: 2 },
  medals: { flexDirection: 'row', gap: 16 },
  medalCol: { alignItems: 'center', width: 86, gap: 8 },
  medal: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  medalN: { fontSize: 14, fontWeight: '700', color: '#2A2212' },
  medalL: { fontSize: 11.5, textAlign: 'center' },
  source: { fontSize: 11.5, marginTop: 4 },
});

export default ShoppingChallengesScreen;
