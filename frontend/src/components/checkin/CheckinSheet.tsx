/**
 * "How did tonight go?" (Phase 3): three answers, then Holo's one-line reply.
 * Opened from the 19:30 notification and from the header Holo's sheet in the
 * evening; mounted once at the app root and driven by `useCheckinStore`.
 * The answer is the only thing it writes, and only on a tap.
 *
 * Tonight's dish (14 Dec 2026): when "Cook this" on Cook now picked a recipe
 * for this evening, "Cooked at home" is followed by "Did you make it?". Yes
 * opens the recipe's "I cooked this" with the fridge deduction ready; the
 * fridge changes there, on the user's confirm, never here.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useCheckinStore } from '@/checkin/useCheckinStore';
import { CHECKIN_OUTCOMES, replyFor, type CheckinOutcome } from '@/checkin/checkin';
import { translateProductName } from '@/utils/productNameTranslation';
import { intlLocale } from '@/i18n/intlLocale';
import { navigate } from '@/navigation/navigationRef';
import { plannedFor, usePlannedDish } from '@/recipes/plannedDish';
import { trackFeature } from '@/services/insightEventTracker';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const ICONS: Record<CheckinOutcome, IconName> = {
  cooked: 'restaurant-outline',
  ate_out: 'storefront-outline',
  skipped: 'moon-outline',
};

export const CheckinSheet: React.FC<{ testID?: string }> = ({ testID = 'checkin-sheet' }) => {
  const { t, i18n } = useTranslation();
  const colors = useTheme().colors;
  const day = useCheckinStore((s) => s.sheetDay);
  const rows = useCheckinStore((s) => s.rows);
  const load = useCheckinStore((s) => s.load);
  const record = useCheckinStore((s) => s.record);
  const closeSheet = useCheckinStore((s) => s.closeSheet);
  const userId = useAuthStore((s) => s.user?.id);
  const items = useInventoryStore((s) => s.items);
  const [saving, setSaving] = useState(false);
  const planned = usePlannedDish((s) => plannedFor(s.dish, day ?? ''));
  // Asked once per evening: the question stays only until it is answered.
  const [dishAnswered, setDishAnswered] = useState(false);
  useEffect(() => setDishAnswered(false), [day]);

  useEffect(() => {
    if (day && userId) void load(userId);
  }, [day, userId, load]);

  const answer = day ? rows.find((r) => r.day === day)?.outcome ?? null : null;

  const reply = useMemo(() => {
    if (!day || !answer) return null;
    const locale = intlLocale(i18n.language);
    const r = replyFor({
      outcome: answer,
      day,
      rows,
      items: items ?? [],
      productName: translateProductName,
      weekday: (date) => date.toLocaleDateString(locale, { weekday: 'long' }),
    });
    return t(r.key, r.params);
  }, [day, answer, rows, items, i18n.language, t]);

  if (!day || !userId) return null;

  const choose = async (outcome: CheckinOutcome) => {
    if (saving) return;
    setSaving(true);
    try {
      await record(userId, day, outcome);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={closeSheet}>
      <View style={styles.backdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={closeSheet} accessibilityLabel={t('common.close')} />
        <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]} testID={testID}>
          <View style={[styles.handle, { backgroundColor: colors.textTertiary }]} />
          <View style={styles.header}>
            <View style={styles.avatar}>
              <HoloHologram size={44} intensity={0.6} interactive={false} animationState="idle" />
            </View>
            <View style={styles.headerText}>
              <Text style={[styles.title, { color: colors.text }]}>{t('checkin.title')}</Text>
            </View>
          </View>

          <View style={styles.list}>
            {answer === 'cooked' && planned && !dishAnswered ? (
              <View testID={`${testID}-dish`}>
                <Text style={[styles.reply, styles.dishQuestion, { color: colors.text }]}>{t('checkin.dish.question', { title: planned.title })}</Text>
                <TouchableOpacity
                  onPress={() => {
                    setDishAnswered(true);
                    trackFeature('checkin_dish', 'yes');
                    closeSheet();
                    navigate('RecipeDetail', { recipeId: planned.recipeId, openCooked: true });
                  }}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  style={[styles.row, { backgroundColor: colors.card, borderColor: 'rgba(50, 192, 181, 0.55)' }]}
                  testID={`${testID}-dish-yes`}
                >
                  <View style={[styles.icon, { backgroundColor: colors.background }]}>
                    <Ionicons name="checkmark" size={20} color={colors.deepTurquoise} />
                  </View>
                  <Text style={[styles.body, { color: colors.text }]}>{t('checkin.dish.yes')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setDishAnswered(true);
                    trackFeature('checkin_dish', 'no');
                    usePlannedDish.getState().clear(planned.recipeId);
                  }}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  style={[styles.row, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                  testID={`${testID}-dish-no`}
                >
                  <View style={[styles.icon, { backgroundColor: colors.background }]}>
                    <Ionicons name="restaurant-outline" size={20} color={colors.deepTurquoise} />
                  </View>
                  <Text style={[styles.body, { color: colors.text }]}>{t('checkin.dish.other')}</Text>
                </TouchableOpacity>
              </View>
            ) : reply ? (
              <Text style={[styles.reply, { color: colors.text }]} testID={`${testID}-reply`}>
                {reply}
              </Text>
            ) : (
              CHECKIN_OUTCOMES.map((outcome) => (
                <TouchableOpacity
                  key={outcome}
                  onPress={() => void choose(outcome)}
                  disabled={saving}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={t(`checkin.outcome.${outcome}`)}
                  style={[styles.row, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                  testID={`${testID}-${outcome}`}
                >
                  <View style={[styles.icon, { backgroundColor: colors.background }]}>
                    <Ionicons name={ICONS[outcome]} size={20} color={colors.deepTurquoise} />
                  </View>
                  <Text style={[styles.body, { color: colors.text }]}>{t(`checkin.outcome.${outcome}`)}</Text>
                </TouchableOpacity>
              ))
            )}
          </View>

          <TouchableOpacity onPress={closeSheet} style={styles.later} accessibilityRole="button" testID={`${testID}-close`}>
            <Text style={[styles.laterText, { color: colors.textSecondary }]}>{t(reply ? 'common.close' : 'guide.later')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  sheet: {
    borderTopLeftRadius: borderRadius.large,
    borderTopRightRadius: borderRadius.large,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing['2xl'],
    maxHeight: '80%',
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: borderRadius.round, opacity: 0.4, marginBottom: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  headerText: { flex: 1 },
  title: { ...textStyles.h3, fontWeight: '600' },
  list: { marginTop: spacing.base, paddingBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.large, borderWidth: StyleSheet.hairlineWidth, padding: spacing.base, marginBottom: spacing.md },
  icon: { width: 44, height: 44, borderRadius: borderRadius.medium, alignItems: 'center', justifyContent: 'center', marginRight: spacing.md },
  body: { ...textStyles.body, flex: 1 },
  reply: { ...textStyles.body, textAlign: 'center', paddingVertical: spacing.xl },
  dishQuestion: { paddingTop: spacing.sm, paddingBottom: spacing.base },
  later: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.base, marginTop: spacing.xs },
  laterText: { ...textStyles.action },
});
