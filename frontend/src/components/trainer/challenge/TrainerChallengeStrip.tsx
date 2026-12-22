import React, { useCallback, useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { LuxCard, useLux } from '@/components/lux/kit';
import { LineIcon } from '@/components/lux/LineIcon';
import { fetchTrainerChallenge, type TrainerChallenge } from '@/services/trainerApi';
import { topicHoloImage } from '@/holo/topics';
import { intlLocale } from '@/i18n/intlLocale';

const HOLO = topicHoloImage('dieting');

/**
 * The open LEGRAM challenge under the kcal ring on Today (20 Nov 2026,
 * Mariia's board 3): name, "from Coach · day 3 of 7", gold Challenge mark,
 * the day dots (✓ on target, • today), the streak, one honest line on today's
 * protein, and what the trainer can see. Shows nothing when there is no
 * challenge. `refreshKey` changes when the day's meals change.
 */
export const TrainerChallengeStrip: React.FC<{ today: string; refreshKey?: unknown }> = ({ today, refreshKey }) => {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const [c, setC] = useState<TrainerChallenge | null>(null);

  const load = useCallback(async () => {
    try {
      setC(await fetchTrainerChallenge(today));
    } catch {
      // A failed read keeps what is on screen; the strip is not worth an error.
    }
  }, [today]);
  useEffect(() => { load(); }, [load, refreshKey]);

  if (!c) return null;
  const coach = c.trainerName?.trim() || t('trainer.challenge.yourTrainer');
  const gap = Math.max(0, c.goal.protein_g - c.today.protein_g);
  const weekday = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(intlLocale(i18n.language), { weekday: 'narrow', timeZone: 'UTC' });
  const from = Math.max(0, Math.min(c.calendar.length - 7, c.day - 4));
  const shown = c.calendar.slice(from, from + 7);

  return (
    <View style={styles.wrap} testID="trainer-challenge">
      <LuxCard style={styles.strip}>
        <View style={styles.head}>
          <View style={styles.headText}>
            <Text style={[styles.title, { color: p.ink }]} numberOfLines={1}>{c.title}</Text>
            <Text style={[styles.sub, { color: p.muted }]} numberOfLines={1}>{t('trainer.challenge.dayOf', { name: coach, day: c.day, days: c.days })}</Text>
          </View>
          <LinearGradient colors={['#F3DE8A', '#C9A945']} style={styles.badge}>
            <Text style={styles.badgeText}>{t('trainer.challenge.label')}</Text>
          </LinearGradient>
        </View>
        <View style={styles.days}>
          {shown.map((d) => {
            const done = d.status === 'done';
            const isToday = d.status === 'today';
            // 18 Dec 2026: a past day off target reads as missed, so the week shows progress.
            const missed = d.status === 'missed';
            return (
              <View key={d.date} style={styles.dayCol}>
                <View
                  style={[
                    styles.dot,
                    done ? { backgroundColor: p.teal } : isToday ? { borderWidth: 2, borderColor: p.teal, backgroundColor: p.card } : missed ? { borderWidth: 1, borderColor: p.dark ? 'rgba(255,255,255,0.22)' : 'rgba(16,40,38,0.22)', backgroundColor: 'transparent' } : { backgroundColor: p.dark ? 'rgba(255,255,255,0.06)' : 'rgba(16,40,38,0.05)' },
                  ]}
                  testID={`trainer-challenge-day-${d.status}`}
                >
                  {done ? <LineIcon name="check" size={13} color={p.dark ? '#062523' : '#FFFFFF'} /> : isToday ? <View style={[styles.todayDot, { backgroundColor: p.teal }]} /> : missed ? <View style={[styles.missedDash, { backgroundColor: p.muted }]} /> : null}
                </View>
                <Text style={[styles.dayLabel, { color: p.muted }]}>{weekday(d.date)}</Text>
              </View>
            );
          })}
        </View>
        {c.streak > 0 ? (
          <View style={[styles.streak, { borderColor: p.cardBorder }]}>
            <LineIcon name="flame" size={14} color={p.goldSoft} />
            <Text style={[styles.streakText, { color: p.goldSoft }]}>{t('trainer.challenge.streak', { n: c.streak })}</Text>
          </View>
        ) : null}
      </LuxCard>

      <LuxCard style={styles.cheer}>
        <Image source={HOLO} style={styles.holo} resizeMode="contain" accessibilityIgnoresInvertColors />
        <Text style={[styles.cheerText, { color: p.ink }]}>
          {c.daysOnTarget > 0 ? `${t('trainer.challenge.onTarget', { n: c.daysOnTarget, days: c.days })} ` : ''}
          {gap > 0 ? t('trainer.challenge.proteinLeft', { gap }) : t('trainer.challenge.proteinDone')}
        </Text>
      </LuxCard>

      <View style={styles.privacy}>
        <LineIcon name="lock" size={14} color={p.muted} />
        <Text style={[styles.privacyText, { color: p.muted }]}>{t('trainer.challenge.shared', { name: coach })}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 12, marginTop: 14 },
  strip: { padding: 14, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  headText: { flex: 1 },
  title: { fontSize: 15, fontWeight: '700' },
  sub: { fontSize: 12, marginTop: 2 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  badgeText: { color: '#1A1503', fontSize: 11, fontWeight: '700', letterSpacing: 0.9, textTransform: 'uppercase' },
  days: { flexDirection: 'row', gap: 6 },
  dayCol: { flex: 1, alignItems: 'center', gap: 5 },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  todayDot: { width: 6, height: 6, borderRadius: 3 },
  missedDash: { width: 8, height: 1.5, borderRadius: 1, opacity: 0.8 },
  dayLabel: { fontSize: 11 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  streakText: { fontSize: 12, fontWeight: '600' },
  cheer: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  holo: { width: 52, height: 52 },
  cheerText: { flex: 1, fontSize: 14, lineHeight: 20 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  privacyText: { flex: 1, fontSize: 12 },
});
