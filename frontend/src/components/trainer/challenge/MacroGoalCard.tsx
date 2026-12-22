import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { LineIcon } from '@/components/lux/LineIcon';
import { Pill, useLux } from '@/components/lux/kit';
import { trainerCardAction, type ThreadMessage } from '@/services/trainerApi';
import { holoAlert } from '@/store/useHoloPromptStore';
import { localDate } from '@/kcal/helpers';
import { parseBody } from '@/components/trainer/thread/trainerThreadFormat';
import { MacroSplitRing } from './MacroSplitRing';

type Goal = { period: 'day' | 'week' | 'month'; kcal: number; protein_g: number; fat_g: number; carbs_g: number };

/**
 * A LEGRAM macro challenge in the trainer chat (20 Nov 2026, Mariia's board 2):
 * gold "Challenge · 7 days" mark, name, the kcal ring split by macros, the three
 * daily grams, a strip of days, and Accept / Not now. Accept makes the numbers
 * the client's nutrition goal for those days (the backend keeps the old goal and
 * gives it back after); Not now changes nothing.
 */
export const MacroGoalCard: React.FC<{ message: ThreadMessage; trainerName: string | null; onDone: () => void }> = ({ message, trainerName, onDone }) => {
  const { t } = useTranslation();
  const p = useLux();
  const navigation = useNavigation<any>();
  const body = parseBody(message) as ReturnType<typeof parseBody> & { goal?: Goal | null };
  const goal = body.goal ?? null;
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(message.clientAction);
  if (!goal) return null;

  const title = body.title?.trim() || t('trainer.challenge.label');
  const days = typeof body.days === 'number' ? body.days : goal.period === 'day' ? 1 : goal.period === 'month' ? 30 : 7;
  const coach = trainerName?.trim() || t('trainer.challenge.yourTrainer');
  const kcal = Math.round(goal.kcal).toLocaleString();

  const act = async (action: 'accepted_goal' | 'dismissed') => {
    setBusy(true);
    const res = await trainerCardAction(message.btMessageId, action, action === 'accepted_goal' ? { day: localDate() } : undefined);
    setBusy(false);
    if (!res.ok) {
      holoAlert(t('trainer.challenge.failed'), res.message);
      return;
    }
    setAnswer(action);
    onDone();
  };

  if (answer === 'accepted_goal') {
    return (
      <View style={styles.doneWrap} testID="macro-goal-accepted">
        <View style={[styles.donePill, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
          <View style={[styles.doneTick, { backgroundColor: p.teal }]}><LineIcon name="check" size={12} color="#FFFFFF" /></View>
          <Text style={[styles.doneText, { color: p.ink }]}>{t('trainer.challenge.accepted', { title })}</Text>
        </View>
        <Text style={[styles.link, { color: p.teal }]} onPress={() => navigation.navigate('KcalDay')} accessibilityRole="link" testID="macro-goal-open">
          {t('trainer.challenge.openGoals')} →
        </Text>
      </View>
    );
  }
  if (answer === 'dismissed') {
    return (
      <View style={[styles.donePill, styles.declined, { backgroundColor: p.card, borderColor: p.cardBorder }]} testID="macro-goal-declined">
        <Text style={[styles.doneText, { color: p.muted }]}>{t('trainer.challenge.declined', { title })}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.card, { borderColor: p.dark ? 'rgba(255,255,255,0.14)' : '#FFFFFF', shadowColor: p.teal }]} testID="macro-goal-card">
      <LinearGradient
        colors={p.dark ? ['rgba(38,44,46,0.92)', 'rgba(14,17,18,0.9)', 'rgba(46,196,182,0.16)'] : ['rgba(255,255,255,0.95)', 'rgba(255,255,255,0.65)', 'rgba(166,245,232,0.45)']}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.head}>
        <LinearGradient colors={['#F3DE8A', '#C9A945']} style={styles.badge}>
          <Text style={styles.badgeText}>{t(`trainer.challenge.badge_${goal.period}`)}</Text>
        </LinearGradient>
        <Text style={[styles.from, { color: p.muted }]} numberOfLines={1}>{t('trainer.challenge.from', { name: coach })}</Text>
      </View>
      <Text style={[styles.title, { color: p.ink }]}>{title}</Text>
      <View style={styles.row}>
        <MacroSplitRing size={104} protein={goal.protein_g} fat={goal.fat_g} carbs={goal.carbs_g} value={kcal} caption={t('trainer.challenge.kcalADay')} testID="macro-goal-ring" />
        <View style={styles.tiles}>
          {([['protein_g', p.teal, 'protein'], ['fat_g', p.goldSoft, 'fat'], ['carbs_g', p.muted, 'carbs']] as const).map(([k, color, label]) => (
            <View key={k} style={[styles.tile, { backgroundColor: p.dark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.78)' }]}>
              <Text style={[styles.tileValue, { color: p.ink }]}>{Math.round(goal[k])}</Text>
              <Text style={[styles.tileLabel, { color }]} numberOfLines={1} adjustsFontSizeToFit>{t(`trainer.challenge.${label}`)}</Text>
            </View>
          ))}
        </View>
      </View>
      {days > 1 ? (
        <View style={styles.dayStrip} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: Math.min(days, 7) }, (_, i) => (
            <View key={i} style={[styles.dayBar, { backgroundColor: p.dark ? 'rgba(255,255,255,0.1)' : 'rgba(16,40,38,0.08)' }]} />
          ))}
        </View>
      ) : null}
      <Text style={[styles.copy, { color: p.soft }]}>{t('trainer.challenge.body', { kcal, name: coach })}</Text>
      <View style={styles.actions}>
        <Pill label={t('trainer.challenge.accept')} onPress={() => act('accepted_goal')} disabled={busy} style={styles.accept} testID="macro-goal-accept" />
        <Pill label={t('trainer.challenge.notNow')} kind="ghost" onPress={() => act('dismissed')} disabled={busy} testID="macro-goal-not-now" />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { overflow: 'hidden', borderRadius: 28, borderWidth: 1, padding: 18, gap: 14, marginVertical: 6, shadowOpacity: 0.28, shadowRadius: 30, shadowOffset: { width: 0, height: 18 }, elevation: 6 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  badge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  badgeText: { color: '#1A1503', fontSize: 11, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase' },
  from: { flexShrink: 1, fontSize: 12 },
  title: { fontSize: 28, lineHeight: 30, fontWeight: '600', letterSpacing: -0.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  tiles: { flex: 1, flexDirection: 'row', gap: 6 },
  tile: { flex: 1, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 4, alignItems: 'center' },
  tileValue: { fontSize: 17, fontWeight: '700' },
  tileLabel: { fontSize: 11, marginTop: 2 },
  dayStrip: { flexDirection: 'row', gap: 6 },
  dayBar: { flex: 1, height: 6, borderRadius: 6 },
  copy: { fontSize: 13, lineHeight: 19 },
  actions: { flexDirection: 'row', gap: 10 },
  accept: { flex: 1 },
  doneWrap: { alignItems: 'center', gap: 8, marginVertical: 8 },
  donePill: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 999, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 10, alignSelf: 'center' },
  declined: { marginVertical: 8 },
  doneTick: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontSize: 14 },
  link: { fontSize: 14, fontWeight: '600' },
});
