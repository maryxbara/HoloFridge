/**
 * Academy v2 widget cards (board 4, screens 15–18), shown in Preview v2.
 * Home v3 replaced the Certificate and Rank cards on Home with one Academy
 * card (components/academy/AcademyHomeCard); the Legram card stays Home's
 * Coach block while coach_space is off.
 * - Certificate: the unit's progress, then "Only the exam is left.", then the
 *   wall until the next unit starts.
 * - Rank: the active free action streak, the Academy XP total, existing rank
 *   names and thresholds.
 * - Legram: the newest trainer message in one line; opens the trainer thread.
 */

import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { BudgetRing } from '@/components/shopping/BudgetRing';
import { TURQUOISE_BORDER } from '@/components/academy/lesson/LessonParts';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { borderRadius, spacing, textStyles } from '@/theme';
import { intlLocale } from '@/i18n/intlLocale';
import { useAuthStore } from '@/store/useAuthStore';
import { fetchTrainerThread } from '@/services/trainerApi';
import { useAcademyV2 } from '@/academy/v2';
import { poseArt } from '@/academy/poses';
import { certLevelKey } from '@/academy/exam';
import { isFeatureEnabled } from '@/services/featureFlags';
import { trainerWidget, type CertificateWidget, type RankWidget, type TrainerWidget } from '@/academy/homeWidgets';
import { TrainerAvatar } from '@/components/trainer/TrainerAvatar';
import { lineStyles } from './lineCardStyles';

/** The thread is asked at most this often while Home is focused. */
const REFRESH_MS = 60 * 1000;

const BADGE = 56;
const GO = 44;

export function CertificateWidgetCard({ w, onPress }: { w: CertificateWidget; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const subject = t(`academy.subject.${w.exam.subject}`);
  const earned = w.kind === 'earned';
  const eyebrow = earned ? t('academy.wall.eyebrow') : t('academy.widget.cert.eyebrow', { subject }).toUpperCase();
  const title =
    w.kind === 'progress'
      ? t('academy.exam.progress', { n: w.done, total: w.total, subject })
      : w.kind === 'exam'
        ? t('academy.widget.cert.exam_left')
        : t('academy.widget.cert.wall', { n: w.count, total: w.total });
  const sub =
    w.kind === 'exam'
      ? t('academy.widget.cert.exam_rule', { count: w.exam.questions, pass: w.exam.pass })
      : w.kind === 'earned'
        ? t('academy.widget.cert.earned', { title: t(`academy.cert.title.${w.exam.subject}_${w.exam.level}`, { defaultValue: `${subject}. ${t(certLevelKey(w.exam.level))}` }) })
        : null;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={[eyebrow, title, sub].filter(Boolean).join(', ')} testID={`home-academy-cert-${w.kind}`} style={styles.wrap}>
      <Card padding={spacing.base} style={earned ? null : { borderWidth: 1, borderColor: TURQUOISE_BORDER }}>
        <View style={styles.row}>
          {w.kind === 'progress' ? (
            <BudgetRing share={w.total ? w.done / w.total : 0} label={String(w.done)} size={BADGE} strokeWidth={5} />
          ) : (
            <View style={[styles.badge, { borderColor: earned ? TURQUOISE_BORDER : colors.cardBorder }]}>
              <Ionicons name={earned ? 'checkmark' : 'star-outline'} size={18} color={earned ? colors.deepTurquoise : colors.textSecondary} />
            </View>
          )}
          <View style={styles.body}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{eyebrow}</Text>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
              {title}
            </Text>
            {sub ? <Text style={[styles.sub, { color: colors.textSecondary }]}>{sub}</Text> : null}
          </View>
          <View style={[styles.go, { backgroundColor: earned ? colors.surface : colors.deepTurquoise }]}>
            <Ionicons name="arrow-forward" size={18} color={earned ? colors.text : colors.luxuryBlack} />
          </View>
        </View>
      </Card>
    </TouchableOpacity>
  );
}

export function RankWidgetCard({ w, onPress }: { w: RankWidget; onPress: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const num = new Intl.NumberFormat(intlLocale(i18n.language));
  const rank = t(`achievementsV2.ranks.${w.rankKey}.name`);
  const toNext = w.next ? t('academy.widget.rank.to_next', { n: num.format(w.next.xp), rank: t(`achievementsV2.ranks.${w.next.key}.name`) }) : null;
  const xp = t('academy.widget.rank.xp', { n: num.format(w.xp) });
  const days = w.streak === null ? null : t('academy.widget.rank.days', { count: w.streak });
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={[days ? `${w.streak} ${days}` : null, t('academy.widget.rank.eyebrow'), rank, toNext, xp].filter(Boolean).join(', ')}
      testID="home-academy-rank"
      style={styles.wrap}
    >
      <Card padding={spacing.base}>
        <View style={styles.row}>
          {days ? (
            <View style={[styles.badge, { borderColor: TURQUOISE_BORDER }]} testID="home-academy-rank-streak">
              <Text style={[styles.days, { color: colors.text }]}>{w.streak}</Text>
              <Text style={[styles.daysLabel, { color: colors.deepTurquoise }]}>{days.toUpperCase()}</Text>
            </View>
          ) : null}
          <View style={styles.body}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.widget.rank.eyebrow').toUpperCase()}</Text>
            <Text style={[styles.title, { color: colors.text }]}>{rank}</Text>
            {toNext ? <Text style={[styles.sub, { color: colors.textSecondary }]}>{toNext}</Text> : null}
          </View>
          <View style={[styles.pill, { borderColor: colors.cardBorder }]}>
            <Text style={[styles.pillText, { color: colors.textSecondary }]}>{xp}</Text>
          </View>
        </View>
      </Card>
    </TouchableOpacity>
  );
}

/**
 * Coach Line (coach_line): the Academy card's layout and height. Avatar ring
 * with an unread dot, "YOUR TRAINER", the name, the last line, "Open".
 */
function TrainerLineCard({ w, onOpen }: { w: TrainerWidget; onOpen: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const name = w.name ?? t('academy.widget.trainer.name_fallback');
  const eyebrow = t('home.coach.eyebrow');
  const line = w.line || t('home.coach.empty');
  const unread = w.unread > 0 ? t('academy.widget.trainer.new', { count: w.unread }) : null;
  return (
    <View style={styles.wrap} testID="home-academy-trainer">
      <Card padding={spacing.base}>
        <TouchableOpacity onPress={onOpen} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={[eyebrow, name, unread, line].filter(Boolean).join(', ')} testID="home-academy-trainer-card">
          <View style={styles.row}>
            <TrainerAvatar name={w.name} size={BADGE} unread={w.unread > 0} testID="home-coach-avatar" />
            <View style={lineStyles.body}>
              <Text style={[lineStyles.eyebrow, { color: colors.textSecondary }]} numberOfLines={1}>
                {eyebrow.toUpperCase()}
              </Text>
              <Text style={[lineStyles.title, { color: colors.text }]} numberOfLines={1}>
                {name}
              </Text>
              <Text style={[lineStyles.meta, { color: colors.textSecondary }]} numberOfLines={1} ellipsizeMode="tail" testID={w.line ? 'home-academy-trainer-line' : 'home-academy-trainer-empty'}>
                {line}
              </Text>
            </View>
            <TouchableOpacity onPress={onOpen} activeOpacity={0.85} style={[styles.open, { borderColor: colors.cardBorder }]} accessibilityRole="button" testID="home-academy-trainer-open">
              <Text style={[styles.openText, { color: colors.text }]} numberOfLines={1}>
                {t('home.academy.cta.open')}
              </Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Card>
    </View>
  );
}

export function TrainerWidgetCard({ w, onOpen }: { w: TrainerWidget; onOpen: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const name = w.name ?? t('academy.widget.trainer.name_fallback');
  if (isFeatureEnabled('coach_line')) return <TrainerLineCard w={w} onOpen={onOpen} />;
  return (
    <View style={styles.wrap} testID="home-academy-trainer">
      <Card padding={spacing.base}>
        <TouchableOpacity onPress={onOpen} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={[t('academy.widget.trainer.eyebrow'), name, w.line].filter(Boolean).join(', ')} testID="home-academy-trainer-card">
          <View style={styles.row}>
            <Image source={poseArt('legram', 'happy')} style={styles.legram} contentFit="contain" accessible={false} accessibilityIgnoresInvertColors />
            <View style={styles.body}>
              <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.widget.trainer.eyebrow').toUpperCase()}</Text>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                {name}
              </Text>
            </View>
            {w.unread > 0 ? (
              <View style={[styles.pill, { borderColor: colors.cardBorder }]}>
                <Text style={[styles.pillText, { color: colors.textSecondary }]}>{t('academy.widget.trainer.new', { count: w.unread })}</Text>
              </View>
            ) : null}
            <TouchableOpacity onPress={onOpen} activeOpacity={0.85} style={[styles.open, { borderColor: colors.cardBorder }]} accessibilityRole="button" testID="home-academy-trainer-open">
              <Text style={[styles.openText, { color: colors.text }]} numberOfLines={1}>
                {t('home.academy.cta.open')}
              </Text>
            </TouchableOpacity>
          </View>
          <View style={[styles.quote, { borderLeftColor: colors.cardBorder }]}>
            <Text style={[styles.quoteText, { color: colors.textSecondary }]} numberOfLines={1} ellipsizeMode="tail" testID={w.line ? 'home-academy-trainer-line' : 'home-academy-trainer-empty'}>
              {w.line || t('home.coach.empty')}
            </Text>
          </View>
        </TouchableOpacity>
      </Card>
    </View>
  );
}

/**
 * Home's Coach block without coach_space: the Legram card of a connected
 * trainer, as before Home v3 (only with academy_v2 on). Null without a link.
 */
export function useTrainerWidget(): TrainerWidget | null {
  const v2 = useAcademyV2();
  const focused = useSafeIsFocused();
  const signedIn = useAuthStore((s) => Boolean(s.session));
  const off = isFeatureEnabled('coach_space');
  const [trainer, setTrainer] = useState<TrainerWidget | null>(null);
  const askedAt = useRef(0);

  useEffect(() => {
    if (off || !v2 || !focused || !signedIn || Date.now() - askedAt.current < REFRESH_MS) return;
    askedAt.current = Date.now();
    let live = true;
    let settled = false;
    void fetchTrainerThread()
      .then((thread) => {
        if (live) setTrainer(trainerWidget(thread));
      })
      .catch(() => undefined)
      .finally(() => {
        settled = true;
      });
    return () => {
      live = false;
      // Left before it answered: ask again on the next focus.
      if (!settled) askedAt.current = 0;
    };
  }, [off, v2, focused, signedIn]);

  return !off && v2 ? trainer : null;
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.base },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  body: { flex: 1 },
  badge: { width: BADGE, height: BADGE, borderRadius: borderRadius.medium, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  title: { ...textStyles.cardTitle, marginTop: spacing.xs },
  sub: { ...textStyles.caption, marginTop: 2 },
  go: { width: GO, height: GO, borderRadius: GO / 2, alignItems: 'center', justifyContent: 'center' },
  days: { ...textStyles.cardTitle, fontWeight: '700' },
  daysLabel: { ...textStyles.micro, fontWeight: '600', letterSpacing: 1 },
  pill: { borderWidth: 1, borderRadius: borderRadius.round, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  pillText: { ...textStyles.caption, fontWeight: '600' },
  legram: { width: BADGE, height: BADGE },
  // The latest trainer message as a quote: a thin rule on the left, no box.
  quote: { borderLeftWidth: 2, paddingLeft: spacing.sm, marginTop: spacing.md },
  quoteText: { ...textStyles.body },
  // Same compact pill as the Academy card's button, secondary (outline).
  open: { height: 34, borderRadius: 17, paddingHorizontal: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  openText: { ...textStyles.action },
});
