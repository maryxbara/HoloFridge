import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Switch, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { SettingsPageHeader } from '@/components/profile/SettingsSheet';
import { Button } from '@/components/ui/Button';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { holoAlert, holoPrompt } from '@/store/useHoloPromptStore';
import {
  fetchLinkInfo,
  unlinkTrainer,
  updateTrainerScopes,
  type LinkInfo,
  type TrainerScope,
} from '@/services/trainerApi';

type ShareRow = {
  key: string;
  labelKey: string;
  bodyKey: string;
  scopes: TrainerScope[];
};

const SHARE_ROWS: ShareRow[] = [
  { key: 'meals', labelKey: 'trainer.sharing.meals', bodyKey: 'trainer.sharing.mealsBody', scopes: ['nutrition.daily_summary'] },
  { key: 'mealPlan', labelKey: 'trainer.sharing.mealPlan', bodyKey: 'trainer.sharing.mealPlanBody', scopes: ['meal_plan.read'] },
  { key: 'feedback', labelKey: 'trainer.sharing.feedback', bodyKey: 'trainer.sharing.feedbackBody', scopes: ['feedback.read'] },
];

/**
 * Coach space: shown while the server lists it as grantable (coach_space on),
 * off until the client turns it on. Also shown whenever it is on, so it can be
 * turned off with coach_space off; the server lets a held grant be kept or dropped.
 */
const WEIGHT_ROW: ShareRow = { key: 'coach_weight', labelKey: 'coach.sharing.weight', bodyKey: 'coach.sharing.weight_body', scopes: ['weight.daily'] };
/** Coach space: the sets logged for the trainer's plan (training.sets), same rules as weight. */
const SETS_ROW: ShareRow = { key: 'coach_sets', labelKey: 'coach.sharing.sets', bodyKey: 'coach.sharing.sets_body', scopes: ['training.sets'] };
const CHECKIN_ROW: ShareRow = { key: 'coach_checkin', labelKey: 'coach.sharing.checkin', bodyKey: 'coach.sharing.checkin_body', scopes: ['checkin.weekly'] };

/** Offer scopes stay on from connect; this screen only edits what the trainer may read. */
const OFFER_SCOPES: TrainerScope[] = [
  'training_plan.write',
  'meal_plan.write',
  'recipe.write',
  'shopping_list.write',
];

export const TrainerSharingScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deleteMessages, setDeleteMessages] = useState(false);

  const linked = info?.link ?? null;
  const name = linked?.trainerName?.trim() || t('trainer.plan.yourTrainer');
  const granted = useMemo(() => new Set(linked?.scopesGranted ?? []), [linked?.scopesGranted]);

  const load = useCallback(async () => {
    setLoading(true);
    const next = await fetchLinkInfo();
    setInfo(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleShare = async (row: ShareRow, on: boolean) => {
    if (!linked) return;
    const nextSet = new Set(granted);
    for (const s of row.scopes) {
      if (on) nextSet.add(s);
      else nextSet.delete(s);
    }
  for (const s of OFFER_SCOPES) nextSet.add(s);
    setBusy(true);
    const res = await updateTrainerScopes([...nextSet]);
    setBusy(false);
    if (!res.ok) {
      holoAlert(res.message ?? t('trainer.unlink.failed'));
      return;
    }
    await load();
  };

  const handleUnlink = async () => {
    const ok = await holoPrompt.confirm({
      title: t('trainer.unlink.title', { name }),
      message: t('trainer.unlink.body', { name }),
      confirmText: t('trainer.unlink.confirm'),
      cancelText: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    const res = await unlinkTrainer(deleteMessages);
    setBusy(false);
    if (!res.ok) {
      holoAlert(res.message ?? t('trainer.unlink.failed'));
      return;
    }
    holoAlert(t('trainer.unlink.done'));
    navigation.navigate('TrainerThread' as never);
    load();
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        <SettingsPageHeader
          eyebrow={t('trainer.sharing.kicker', { name })}
          title={t('trainer.sharing.title', { name })}
          onBack={() => navigation.goBack()}
          backLabel={t('common.back')}
          testID="trainer-sharing"
        />
        {loading ? (
          <View style={styles.centre}>
            <ActivityIndicator color={colors.deepTurquoise} />
          </View>
        ) : !linked ? (
          <View style={styles.centre}>
            <Text style={{ color: colors.textSecondary }}>{t('trainer.thread.empty')}</Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('trainer.sharing.subtitle', { name })}</Text>
            <Text style={[styles.note, { color: colors.text }]}>{t('trainer.sharing.offersLine')}</Text>
            <Text style={[styles.note, { color: colors.textSecondary }]}>{t('trainer.sharing.addedLine', { name })}</Text>

            {[
              ...SHARE_ROWS,
              ...(info?.grantable?.includes('weight.daily') || granted.has('weight.daily') ? [WEIGHT_ROW] : []),
              ...(info?.grantable?.includes('training.sets') || granted.has('training.sets') ? [SETS_ROW] : []),
              ...(info?.grantable?.includes('checkin.weekly') || granted.has('checkin.weekly') ? [CHECKIN_ROW] : []),
            ].map((row) => {
              const on = row.scopes.every((s) => granted.has(s));
              return (
                <View
                  key={row.key}
                  style={[
                    styles.row,
                    {
                      backgroundColor: isLight ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.06)',
                      borderColor: isLight ? 'rgba(50,192,181,0.2)' : 'rgba(255,255,255,0.1)',
                    },
                  ]}
                >
                  <View style={styles.rowText}>
                    <Text style={[styles.rowTitle, { color: colors.text }]}>{t(row.labelKey)}</Text>
                    <Text style={[styles.rowBody, { color: colors.textSecondary }]}>{t(row.bodyKey)}</Text>
                  </View>
                  <Switch
                    value={on}
                    disabled={busy}
                    onValueChange={(v) => toggleShare(row, v)}
                    trackColor={{ false: colors.cardBorder, true: colors.deepTurquoise }}
                    thumbColor={isLight ? '#f4f3f4' : '#666'}
                    accessibilityLabel={t(row.labelKey)}
                  />
                </View>
              );
            })}

            <View style={styles.tagNote}>
              <Ionicons name="information-circle-outline" size={18} color={colors.deepTurquoise} />
              <Text style={{ color: colors.textSecondary, flex: 1 }}>{t('trainer.sharing.sharedTagNote')}</Text>
            </View>

            <View style={[styles.unlinkExtra, { borderColor: colors.cardBorder }]}>
              <View style={styles.unlinkRow}>
                <Text style={{ color: colors.text, flex: 1 }}>{t('trainer.unlink.deleteMessages')}</Text>
                <Switch
                  value={deleteMessages}
                  onValueChange={setDeleteMessages}
                  trackColor={{ false: colors.cardBorder, true: colors.deepTurquoise }}
                  thumbColor={isLight ? '#f4f3f4' : '#666'}
                  accessibilityLabel={t('trainer.unlink.deleteMessages')}
                />
              </View>
              <Text style={{ color: colors.textSecondary, fontSize: typography.fontSize.caption }}>
                {t('trainer.unlink.deleteMessagesHint')}
              </Text>
            </View>

            <Text style={[styles.hint, { color: colors.textTertiary }]}>{t('trainer.sharing.unlinkHint')}</Text>
            <Button
              title={t('trainer.sharing.unlink')}
              onPress={handleUnlink}
              variant="ghost"
              size="medium"
              loading={busy}
              disabled={busy}
            />
          </ScrollView>
        )}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  content: { padding: spacing.base, gap: spacing.md, paddingBottom: spacing.xl },
  sub: { fontSize: typography.fontSize.body, lineHeight: typography.lineHeight.body },
  note: { fontSize: typography.fontSize.caption, lineHeight: typography.lineHeight.caption },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.base,
    borderRadius: 12,
    borderWidth: 1,
  },
  rowText: { flex: 1, gap: 4 },
  rowTitle: { fontSize: typography.fontSize.body, fontWeight: typography.fontWeight.semiBold },
  rowBody: { fontSize: typography.fontSize.caption, lineHeight: typography.lineHeight.caption },
  tagNote: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', marginTop: spacing.sm },
  hint: { fontSize: typography.fontSize.caption, textAlign: 'center', marginTop: spacing.lg },
  unlinkExtra: {
    gap: spacing.sm,
    marginTop: spacing.lg,
    padding: spacing.base,
    borderRadius: 12,
    borderWidth: 1,
  },
  unlinkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
