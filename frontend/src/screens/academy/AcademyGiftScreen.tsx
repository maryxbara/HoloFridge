/**
 * Chef's gift (screen 15, spec 11). After day 21 a Free or Standard user opens
 * the whole of Premium for 7 days, once (16 Nov, Mariia: the Premium week, in
 * place of one feature). Each AI feature still asks for AI consent when it is
 * used. Premium sees the Game-mode line instead, and a claimed gift shows until
 * when it is open. A single-feature gift claimed before the Premium week keeps
 * its own line.
 */

import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { Ionicons } from '@expo/vector-icons';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { PREMIUM_WEEK } from '@/features/subscription/plans';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { skillsEarned } from '@/academy/skills';
import { holoOutfitForDay } from '@/academy/outfit';
import { useAnnounce } from '@/academy/useAnnounce';
import type { AcademyGiftFeature } from '@/academy/types';
import { AMBER_BORDER } from '@/components/academy/lesson/LessonParts';


const FEATURE_COPY: Record<AcademyGiftFeature, string> = {
  'recipes.ai_generate_from_products': 'chef',
  'mealplan.personal_request': 'plan',
  'scan.barcode': 'scan',
  'chat.premium_holo': 'chat',
};

/** What the Premium week opens, shown as included (not a choice). */
/** Barcode scan left the list on 14 Dec 2026: it is free on every plan now. */
const WEEK_INCLUDES = ['chef', 'plan', 'chat'] as const;

export const AcademyGiftScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  // The plan the user holds: during their own Premium week the app runs on Premium, but the gift is still theirs.
  const ownPlanId = useSubscriptionStore((s) => s.ownPlanId ?? s.planId);
  const state = useAcademyStore((s) => s.state);
  const completions = useMemo(() => state?.completions ?? [], [state]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useAnnounce(error ? t('academy.gift.error') : null);

  const stats = useMemo(
    () => [
      { id: 'skills', value: skillsEarned(completions), label: t('academy.gift.stat_skills') },
      { id: 'dishes', value: completions.filter((c) => c.kind === 'cook').length, label: t('academy.gift.stat_dishes') },
      { id: 'rescued', value: completions.reduce((s, c) => s + (c.rescued_count ?? 0), 0), label: t('academy.gift.stat_rescued') },
    ],
    [completions, t],
  );

  const name = (f: string) => t(`academy.gift.feature.${FEATURE_COPY[f as keyof typeof FEATURE_COPY] ?? 'chef'}`);
  const gift = state?.gift ?? null;
  const until = gift ? new Date(gift.expires_at).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long' }) : '';

  const claim = async () => {
    if (busy) return;
    setBusy(true);
    setError(false);
    const res = await useAcademyStore.getState().claimGift(PREMIUM_WEEK);
    setBusy(false);
    if (res.ok) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      return;
    }
    if (res.code === 'AI_CONSENT_REQUIRED') {
      navigation.navigate('AIConsent', { then: 'back' });
      return;
    }
    if (res.code === 'GIFT_ALREADY_CLAIMED' || res.code === 'ALREADY_PREMIUM') {
      void useAcademyStore.getState().refresh();
      return;
    }
    setError(true);
  };

  const premium = ownPlanId === 'premium';
  const choosing = !premium && !gift;
  const week = gift?.feature_key === PREMIUM_WEEK;

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.hero}>
            <View style={[styles.disc, { borderColor: AMBER_BORDER }]}>
              <Image source={holoOutfitForDay(21)} style={styles.chef} contentFit="contain" accessibilityIgnoresInvertColors />
            </View>
            <View style={styles.heroText}>
              <Text style={[styles.eyebrow, { color: colors.warning }]}>{t('academy.gift.eyebrow').toUpperCase()}</Text>
              <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header" testID="academy-gift-title">
                {premium ? t('academy.gift.premium') : t('academy.gift.title')}
              </Text>
            </View>
          </View>

          <View style={styles.stats}>
            {stats.map((s) => (
              <View
                key={s.id}
                style={[styles.stat, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                accessible
                accessibilityLabel={t('academy.done.a11y_stat', { label: s.label, value: String(s.value) })}
                testID={`academy-gift-${s.id}`}
              >
                <Text style={[styles.statValue, { color: colors.text }]}>{s.value}</Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{s.label}</Text>
              </View>
            ))}
          </View>

          {choosing ? (
            <>
              <Text style={[styles.choose, { color: colors.text }]}>{t('academy.gift.week_choose')}</Text>
              <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('academy.gift.week_sub')}</Text>
              <View style={styles.rows} testID="academy-gift-week">
                {WEEK_INCLUDES.map((key) => (
                  <View
                    key={key}
                    style={[styles.row, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                    accessible
                    accessibilityLabel={`${t(`academy.gift.feature.${key}`)}, ${t(`academy.gift.feature.${key}_body`)}`}
                    testID={`academy-gift-${key}`}
                  >
                    <View style={styles.rowText}>
                      <Text style={[styles.rowTitle, { color: colors.text }]}>{t(`academy.gift.feature.${key}`)}</Text>
                      <Text style={[styles.rowBody, { color: colors.textSecondary }]}>{t(`academy.gift.feature.${key}_body`)}</Text>
                    </View>
                    <Ionicons name="checkmark-circle" size={22} color={colors.deepTurquoise} />
                  </View>
                ))}
              </View>
            </>
          ) : gift ? (
            <Text style={[styles.sub, styles.claimed, { color: colors.textSecondary }]} testID="academy-gift-claimed">
              {!gift.active ? t('academy.gift.ended') : week ? t('academy.gift.week_until', { date: until }) : t('academy.gift.open_until', { feature: name(gift.feature_key), date: until })}
            </Text>
          ) : null}

          {error ? (
            <Text style={[styles.sub, { color: colors.textSecondary }]} accessibilityRole="alert" testID="academy-gift-error">
              {t('academy.gift.error')}
            </Text>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          {choosing ? (
            <Button title={t('academy.gift.week_cta')} onPress={claim} loading={busy} disabled={busy} />
          ) : (
            <Button title={t('academy.lesson.continue')} onPress={() => navigation.goBack()} />
          )}
          {premium ? null : <Text style={[styles.always, { color: colors.textSecondary }]}>{t('academy.gift.always')}</Text>}
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const DISC = 96;

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.xl, paddingBottom: spacing.lg },
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  disc: { width: DISC, height: DISC, borderRadius: DISC / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  chef: { width: DISC * 0.8, height: DISC * 0.8 },
  heroText: { flex: 1 },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  title: { ...textStyles.h1, marginTop: spacing.xs },
  stats: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl },
  stat: { flex: 1, borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base },
  statValue: { ...textStyles.h2 },
  statLabel: { ...textStyles.caption, marginTop: 2 },
  choose: { ...textStyles.h3, marginTop: spacing.xl },
  sub: { ...textStyles.body, marginTop: spacing.xs },
  claimed: { marginTop: spacing.xl },
  rows: { gap: spacing.sm, marginTop: spacing.base },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base },
  rowText: { flex: 1 },
  rowTitle: { ...textStyles.bodyLarge, fontWeight: '600' },
  rowBody: { ...textStyles.caption, marginTop: 2 },
  footer: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.base, paddingTop: spacing.sm },
  always: { ...textStyles.body, textAlign: 'center', marginTop: spacing.base },
});
