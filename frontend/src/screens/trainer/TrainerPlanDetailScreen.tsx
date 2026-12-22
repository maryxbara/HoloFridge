/**
 * A plan a trainer has offered, before it is anything.
 *
 * The screen's job is to be honest about that. Everything on it is a preview read
 * from `pending_plans.envelope`, and the line under the title says so in as many
 * words. Nothing in Holo changes until Accept is tapped and the server writes it —
 * no meal plan, no shopping items, no training days.
 *
 * Declining is deliberately as easy as accepting, and the reason field is optional
 * and empty. A plan the client does not want is a normal outcome, not a failure to
 * talk them out of.
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { borderRadius } from '@/theme/borderRadius';
import { holoAlert } from '@/store/useHoloPromptStore';
import {
  fetchPendingPlan,
  acceptPlan,
  declinePlan,
  type PendingPlanDetail,
  type PlanItem,
} from '@/services/trainerApi';
import type { RootStackParamList } from '@/navigation/types';
import { exerciseRef, exerciseTitle } from '@/trainings/plans';
import { ExerciseMotion, hasExerciseMedia } from '@/components/trainings/ExerciseMotion';

type DetailRoute = RouteProp<RootStackParamList, 'TrainerPlanDetail'>;

/** "4 × 6 · 72.5 kg · rest 150 s" — only the parts the trainer actually filled in. */
function prescriptionLine(item: PlanItem): string | null {
  const p = item.prescription;
  const parts: string[] = [];
  if (p.sets != null && p.reps != null) parts.push(`${p.sets} × ${p.reps}`);
  else if (p.sets != null) parts.push(`${p.sets} ×`);
  else if (p.reps != null) parts.push(`${p.reps}`);
  if (p.seconds != null) parts.push(`${p.seconds} s`);
  if (p.load_kg != null) parts.push(`${p.load_kg} kg`);
  if (p.tempo) parts.push(p.tempo);
  if (p.rest_sec != null) parts.push(`rest ${p.rest_sec} s`);
  return parts.length ? parts.join(' · ') : null;
}

/** "250 g · 183 kcal" — the trainer's own figures, never recalculated here. */
function nutritionLine(item: PlanItem): string | null {
  const n = item.nutrition;
  const parts: string[] = [];
  if (n.grams != null) parts.push(`${n.grams} g`);
  if (n.kcal != null) parts.push(`${n.kcal} kcal`);
  return parts.length ? parts.join(' · ') : null;
}

export const TrainerPlanDetailScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
  const route = useRoute<DetailRoute>();
  const { planId } = route.params;

  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';

  const [plan, setPlan] = useState<PendingPlanDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [deciding, setDeciding] = useState<'accept' | 'decline' | null>(null);
  const [showDeclineReason, setShowDeclineReason] = useState(false);
  const [reason, setReason] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const detail = await fetchPendingPlan(planId);
      if (!alive) return;
      setPlan(detail);
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [planId]);

  const trainer = plan?.trainerName?.trim() || t('trainer.plan.yourTrainer');

  /** Both decisions end the same way: leave, because the offer is gone. */
  const decide = useCallback(
    async (kind: 'accept' | 'decline') => {
      if (deciding) return;
      setDeciding(kind);
      const outcome =
        kind === 'accept'
          ? await acceptPlan(planId)
          : await declinePlan(planId, reason.trim() || null);
      setDeciding(null);

      if (outcome.ok) {
        holoAlert(
          kind === 'accept' ? t('trainer.plan.accepted') : t('trainer.plan.declined'),
        );
        navigation.goBack();
        return;
      }

      // The one failure worth its own words: somebody already decided this, so
      // the screen is stale rather than broken.
      holoAlert(
        outcome.code === 'conflict'
          ? t('trainer.plan.alreadyDecided')
          : t('trainer.plan.decideFailed'),
      );
      if (outcome.code === 'conflict') navigation.goBack();
    },
    [deciding, navigation, planId, reason, t],
  );

  const renderItem = (item: PlanItem) => {
    const detail = item.kind === 'exercise' ? prescriptionLine(item) : nutritionLine(item);
    return (
      <View key={item.id} style={styles.item}>
        {item.kind === 'exercise' && hasExerciseMedia(item.ref ?? exerciseRef(item.title)) ? (
          // 3 Dec 2026 (Mariia): Legram exercises with their photos, start to end, like in Legram.
          <ExerciseMotion exRef={(item.ref ?? exerciseRef(item.title))!} still radius={12} style={styles.itemPhoto} testID={`plan-item-photo-${item.id}`} />
        ) : (
          <View style={[styles.itemPhoto, styles.itemGlyph, { backgroundColor: colors.scheme === 'light' ? 'rgba(50, 192, 181, 0.10)' : 'rgba(50, 192, 181, 0.14)' }]}>
            <Ionicons name={item.kind === 'exercise' ? 'barbell-outline' : 'nutrition-outline'} size={18} color={colors.deepTurquoise} />
          </View>
        )}
        <View style={styles.itemBody}>
          <Text style={[styles.itemTitle, { color: colors.text }]}>{item.kind === 'exercise' ? exerciseTitle(item.title, i18n.language, item.ref) : item.title}</Text>
          {detail && (
            <Text style={[styles.itemDetail, { color: colors.textSecondary }]}>{detail}</Text>
          )}
        </View>
      </View>
    );
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
          >
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </TouchableOpacity>
          <FitText style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
            {t('trainer.plan.header')}
          </FitText>
        </View>

        {loading ? (
          <View style={styles.centre}>
            <ActivityIndicator color={colors.deepTurquoise} />
          </View>
        ) : !plan ? (
          <View style={styles.centre}>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {t('trainer.plan.gone')}
            </Text>
            <Text style={[styles.emptyBody, { color: colors.textSecondary }]}>
              {t('trainer.plan.goneBody')}
            </Text>
          </View>
        ) : (
          <>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.content}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <Card style={styles.card} padding={spacing.lg}>
                <Text style={[styles.from, { color: colors.deepTurquoise }]}>
                  {t('trainer.plan.from', { trainer })}
                </Text>
                <Text style={[styles.title, { color: colors.text }]}>{plan.title}</Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]}>
                  {plan.planType === 'training'
                    ? t('trainer.plan.metaTraining', {
                        days: plan.includes.days,
                        exercises: plan.includes.exercises ?? 0,
                      })
                    : t('trainer.plan.metaMeal', {
                        days: plan.includes.days,
                        meals: plan.includes.meals ?? 0,
                      })}
                  {plan.version > 1 ? ` · ${t('trainer.plan.version', { version: plan.version })}` : ''}
                </Text>
              </Card>

              {/* The promise, in the exact words the task fixed. */}
              <View
                style={[
                  styles.notice,
                  {
                    backgroundColor: isLight ? 'rgba(50, 192, 181, 0.10)' : 'rgba(50, 192, 181, 0.14)',
                    borderColor: isLight ? 'rgba(50, 192, 181, 0.28)' : 'rgba(50, 192, 181, 0.32)',
                  },
                ]}
              >
                <Ionicons name="lock-closed-outline" size={16} color={colors.deepTurquoise} />
                <Text style={[styles.noticeText, { color: colors.text }]}>
                  {t('trainer.plan.nothingAdded')}
                </Text>
              </View>

              {plan.targets && (
                <Card style={styles.card} padding={spacing.lg}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    {t('trainer.plan.targets')}
                  </Text>
                  <Text style={[styles.targets, { color: colors.textSecondary }]}>
                    {t('trainer.plan.targetsLine', {
                      kcal: plan.targets.kcal,
                      protein: plan.targets.protein,
                      fat: plan.targets.fat,
                      carbs: plan.targets.carbs,
                    })}
                  </Text>
                </Card>
              )}

              <Card style={styles.card} padding={spacing.lg}>
                <Text style={[styles.sectionTitle, { color: colors.text }]}>
                  {plan.planType === 'training'
                    ? t('trainer.plan.trainingDays')
                    : t('trainer.plan.mealDays')}
                </Text>
                {plan.days.map((day, index) => (
                  <View
                    key={day.id}
                    style={[
                      styles.day,
                      index > 0 && {
                        borderTopWidth: 1,
                        borderTopColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
                      },
                    ]}
                  >
                    <Text style={[styles.dayTitle, { color: colors.text }]}>
                      {day.title || t('trainer.plan.dayNumber', { number: index + 1 })}
                    </Text>
                    {day.items.length === 0 ? (
                      <Text style={[styles.itemDetail, { color: colors.textSecondary }]}>
                        {t('trainer.plan.restDay')}
                      </Text>
                    ) : (
                      day.items.map(renderItem)
                    )}
                  </View>
                ))}
              </Card>

              {showDeclineReason && (
                <Card style={styles.card} padding={spacing.lg}>
                  <Text style={[styles.sectionTitle, { color: colors.text }]}>
                    {t('trainer.plan.reasonTitle')}
                  </Text>
                  <Text style={[styles.reasonHint, { color: colors.textSecondary }]}>
                    {t('trainer.plan.reasonOptional')}
                  </Text>
                  <TextInput
                    value={reason}
                    onChangeText={setReason}
                    multiline
                    maxLength={500}
                    placeholder={t('trainer.plan.reasonPlaceholder')}
                    placeholderTextColor={colors.textSecondary}
                    style={[
                      styles.reasonInput,
                      {
                        color: colors.text,
                        backgroundColor: isLight ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.06)',
                        borderColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.10)',
                      },
                    ]}
                  />
                </Card>
              )}
            </ScrollView>

            <View style={styles.actions}>
              <Button
                title={t('trainer.plan.accept')}
                onPress={() => decide('accept')}
                variant="primary"
                size="large"
                loading={deciding === 'accept'}
                disabled={deciding !== null}
              />
              <Button
                title={
                  showDeclineReason ? t('trainer.plan.declineConfirm') : t('trainer.plan.decline')
                }
                onPress={() =>
                  showDeclineReason ? decide('decline') : setShowDeclineReason(true)
                }
                variant="ghost"
                size="medium"
                loading={deciding === 'decline'}
                disabled={deciding !== null}
              />
            </View>
          </>
        )}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  headerTitle: {
    flex: 1,
    fontSize: typography.fontSize.h2,
    fontWeight: typography.fontWeight.bold,
  },
  centre: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing['2xl'],
    gap: spacing.sm,
  },
  emptyTitle: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.semiBold,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: typography.fontSize.body,
    lineHeight: typography.lineHeight.body,
    textAlign: 'center',
  },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  card: { marginBottom: 0 },
  from: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.semiBold,
    marginBottom: spacing.xs,
  },
  title: {
    fontSize: typography.fontSize.h3,
    fontWeight: typography.fontWeight.semiBold,
    lineHeight: typography.lineHeight.h3,
  },
  meta: {
    fontSize: typography.fontSize.caption,
    lineHeight: typography.lineHeight.caption,
    marginTop: spacing.xs,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
  },
  noticeText: {
    flex: 1,
    fontSize: typography.fontSize.caption,
    lineHeight: typography.lineHeight.caption,
    fontWeight: typography.fontWeight.medium,
  },
  sectionTitle: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.semiBold,
    marginBottom: spacing.sm,
  },
  targets: {
    fontSize: typography.fontSize.body,
    lineHeight: typography.lineHeight.body,
  },
  day: {
    paddingTop: spacing.md,
    marginTop: spacing.xs,
  },
  dayTitle: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.semiBold,
    marginBottom: spacing.sm,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.sm,
  },
  itemPhoto: { width: 76, height: 43, borderRadius: 12 },
  itemGlyph: { alignItems: 'center', justifyContent: 'center' },
  itemBody: { flex: 1 },
  itemTitle: {
    fontSize: typography.fontSize.body,
    lineHeight: typography.lineHeight.body,
  },
  itemDetail: {
    fontSize: typography.fontSize.caption,
    lineHeight: typography.lineHeight.caption,
  },
  reasonHint: {
    fontSize: typography.fontSize.caption,
    lineHeight: typography.lineHeight.caption,
    marginBottom: spacing.sm,
  },
  reasonInput: {
    minHeight: 88,
    borderWidth: 1,
    borderRadius: borderRadius.medium,
    padding: spacing.md,
    fontSize: typography.fontSize.body,
    textAlignVertical: 'top',
  },
  actions: {
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.base,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
});
