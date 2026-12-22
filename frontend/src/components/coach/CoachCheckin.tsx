/**
 * The weekly check-in inside Coach (mockup Holo · Check-in): energy, sleep and
 * stress from 1 to 5 and a few words, in about ten seconds. It goes to the
 * trainer only — the same three questions as their client page — and only
 * while the client shares check-ins (Trainer → Sharing). Once sent this week
 * it folds into a quiet line until next Monday.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { CoachAction, CoachCard, parts } from '@/components/coach/CoachParts';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { coachKey, postCoachCheckin } from '@/coach/api';

const SENT_KEY = 'coach.checkin.sentWeek';
type Field = 'energy' | 'sleep' | 'stress';
const FIELDS: Field[] = ['energy', 'sleep', 'stress'];

export function CoachCheckin({ weekStart, coach, preview = false }: { weekStart: string; coach: string; preview?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [sentWeek, setSentWeek] = useState<string | null | undefined>(undefined);
  const [v, setV] = useState<Record<Field, number | null>>({ energy: null, sleep: null, stress: null });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(SENT_KEY).then((x) => { if (live) setSentWeek(x); }).catch(() => live && setSentWeek(null));
    return () => { live = false; };
  }, []);

  if (sentWeek === undefined) return null;
  if (sentWeek === weekStart) {
    return (
      <CoachCard testID="coach-checkin-sent">
        <Text style={[parts.sub, { color: colors.textSecondary }]}>{t('coach.checkin.sent', { name: coach })}</Text>
      </CoachCard>
    );
  }

  const ready = FIELDS.some((f) => v[f] !== null) || note.trim().length > 0;
  const send = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const r = preview ? { ok: true as const } : await postCoachCheckin({ week_start: weekStart, ...v, note: note.trim() || null }, coachKey());
      if (r.ok) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        await AsyncStorage.setItem(SENT_KEY, weekStart).catch(() => undefined);
        setSentWeek(weekStart);
      } else {
        setNotice(t(r.code === 'NOT_SHARED' ? 'coach.checkin.not_shared' : 'coach.notice.failed'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <CoachCard testID="coach-checkin">
      <View style={[styles.tag, { backgroundColor: 'rgba(201,169,69,0.9)' }]}>
        <Text style={styles.tagText}>{t('coach.checkin.tag')}</Text>
      </View>
      <Text style={[styles.title, { color: colors.text }]}>{t('coach.checkin.title')}</Text>
      {FIELDS.map((f) => (
        <View key={f} style={styles.block}>
          <Text style={[styles.label, { color: colors.text }]}>{t(`coach.checkin.${f}`)}</Text>
          <View style={styles.scale} accessibilityRole="radiogroup" accessibilityLabel={t(`coach.checkin.${f}`)}>
            {[1, 2, 3, 4, 5].map((n) => {
              const on = v[f] === n;
              return (
                <TouchableOpacity
                  key={n}
                  onPress={() => { void Haptics.selectionAsync().catch(() => undefined); setV((x) => ({ ...x, [f]: on ? null : n })); }}
                  style={[styles.dot, on ? { backgroundColor: colors.deepTurquoise, borderColor: colors.deepTurquoise } : { borderColor: colors.cardBorder }]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={String(n)}
                  testID={`coach-checkin-${f}-${n}`}
                >
                  <Text style={[styles.dotText, { color: on ? '#FFFFFF' : colors.textSecondary }]}>{n}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ))}
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder={t('coach.checkin.note')}
        placeholderTextColor={colors.textTertiary}
        multiline
        maxLength={500}
        style={[styles.note, { color: colors.text, borderColor: colors.cardBorder }]}
        testID="coach-checkin-note"
      />
      <View style={parts.buttons}>
        <CoachAction label={t('coach.checkin.send', { name: coach })} onPress={() => void send()} disabled={busy || !ready} testID="coach-checkin-send" />
      </View>
      {notice ? <Text style={[parts.sub, { color: colors.textSecondary }]}>{notice}</Text> : null}
      <Text style={[styles.privacy, { color: colors.textTertiary }]}>{t('coach.checkin.privacy')}</Text>
    </CoachCard>
  );
}

const styles = StyleSheet.create({
  tag: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: spacing.sm, paddingVertical: 4, marginBottom: spacing.sm },
  tagText: { ...textStyles.caption, fontWeight: '700', color: '#1A1503' },
  title: { ...textStyles.h3, fontWeight: '600', marginBottom: spacing.base },
  block: { marginBottom: spacing.base },
  label: { ...textStyles.body, fontWeight: '600', marginBottom: spacing.xs },
  scale: { flexDirection: 'row', gap: spacing.xs },
  dot: { flex: 1, height: 44, borderRadius: borderRadius.medium, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  dotText: { ...textStyles.body, fontWeight: '600' },
  note: { ...textStyles.body, minHeight: 64, borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.base, marginBottom: spacing.base, textAlignVertical: 'top' },
  privacy: { ...textStyles.caption, textAlign: 'center', marginTop: spacing.sm },
});
