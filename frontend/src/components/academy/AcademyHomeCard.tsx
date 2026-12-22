/**
 * Home's one Holo Academy card (Home v3, handoff/home-v3): Holo on the left,
 * an eyebrow, one title line, "streak · rank", one button. It replaced the
 * Certificate, Academy rank and "21 days to cook" cards; the certificate and
 * XP live on the Academy pages.
 * - Days 1–21: "HOLO ACADEMY" (or "DONE TODAY"), "Day N of 21.", "Open".
 * - After day 21: the next open lesson of the V3 track in progress, "Continue"
 *   (or "Start" on a new level).
 * The streak is the header flame's (days the app was opened in a row).
 * Renders nothing unless the server opens the Academy for this account
 * (academy_v1, or a tester id); with the flag off it does not ask the server
 * at all (academy/gate.ts).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Card } from '@/components/ui/Card';
import { TURQUOISE_BORDER } from '@/components/academy/lesson/LessonParts';
import { parts } from '@/components/coach/CoachParts';
import { useTheme } from '@/hooks/useTheme';
import { useSafeIsFocused } from '@/hooks/useSafeIsFocused';
import { spacing, textStyles } from '@/theme';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { academyAllowed } from '@/academy/gate';
import { useAuthStore } from '@/store/useAuthStore';
import { currentCount, dayKey, useStreakStore } from '@/streak/useStreakStore';
import { fetchLevel, fetchTracks } from '@/academy/v3/api';
import { localDate } from '@/academy/lesson';
import { poseArt } from '@/academy/poses';
import { nextLessonCard, pathCard, rankWidget, trackInProgress, type AcademyCard } from '@/academy/homeWidgets';
import { assignedLesson, coachLessonCard, coachLessonOn } from '@/academy/v3/coachLesson';
import { fetchTrainerThread } from '@/services/trainerApi';

/** Access is asked at most this often; the server answer stays until the next sign-in. */
const ACCESS_MS = 30 * 60 * 1000;
let accessAt = 0;
/** The account `accessAt` was asked for. 4 Dec 2026: after switching accounts the new one waited 30 min with no Academy. */
let accessFor: string | null = null;
/** The next lesson is asked at most this often while Home is focused. */
const REFRESH_MS = 60 * 1000;

const HOLO = 56;

export interface AcademyHomeModel {
  /** Null after day 21 until the next lesson has loaded, or when every track is done. */
  card: AcademyCard | null;
  /** The card is the lesson the trainer assigned (coach_lesson). */
  fromCoach?: boolean;
  streak: number | null;
  xp: number;
  day: number;
}

/** What Home's Academy card shows; null while the Academy is not open for this account. */
export function useAcademyHomeCard(): AcademyHomeModel | null {
  const { i18n } = useTranslation();
  const focused = useSafeIsFocused();
  const open = useAcademyStore((s) => s.access?.academy === true);
  const state = useAcademyStore((s) => s.state);
  const pending = useAcademyStore((s) => s.pending);
  // The header flame's count (days the app was opened), so both show one number.
  const lastDay = useStreakStore((s) => s.lastDay);
  const count = useStreakStore((s) => s.count);
  const restWeek = useStreakStore((s) => s.restWeek);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const today = useMemo(() => dayKey(new Date()), [focused, lastDay]);
  const streak = currentCount({ lastDay, count, restWeek }, today);
  const [next, setNext] = useState<AcademyCard | null>(null);
  const askedAt = useRef(0);
  const [coach, setCoach] = useState<AcademyCard | null>(null);
  const coachAt = useRef(0);
  const finished = !!state?.today.finished;

  // Flags still loading at launch read as "off": look again shortly instead of hiding the Academy until the next focus.
  const [recheck, setRecheck] = useState(0);
  // Read each render (Home re-renders on focus); a switched account asks for its own access.
  const userId = useAuthStore.getState().session?.user?.id ?? null;
  useEffect(() => {
    if (!focused) return;
    const store = useAcademyStore.getState();
    if (!academyAllowed()) {
      if (store.access) useAcademyStore.setState({ access: null });
      if (recheck < 3) {
        const id = setTimeout(() => setRecheck((n) => n + 1), 3000);
        return () => clearTimeout(id);
      }
      return;
    }
    if (Date.now() - accessAt > ACCESS_MS || accessFor !== userId || store.owner !== userId || !store.access) {
      accessAt = Date.now();
      accessFor = userId;
      void store.loadAccess().then((ok) => {
        // A failed check is asked again on the next focus, not in 30 minutes.
        if (!ok) accessAt = 0;
        if (useAcademyStore.getState().access?.academy) void useAcademyStore.getState().refresh();
      });
    } else if (store.access?.academy) void store.refresh();
  }, [focused, recheck, userId]);

  useEffect(() => {
    if (!open || !focused || !finished || !academyAllowed() || Date.now() - askedAt.current < REFRESH_MS) return;
    askedAt.current = Date.now();
    let live = true;
    let settled = false;
    const date = localDate();
    void fetchTracks(date, i18n.language)
      .then(async (r) => {
        const pick = r.ok ? trackInProgress(r.data) : null;
        const level = pick ? await fetchLevel(pick.track, pick.level, date, i18n.language) : null;
        if (live) setNext(pick && level?.ok ? nextLessonCard(level.data, pick.started) : null);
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
  }, [open, focused, finished, i18n.language]);

  useEffect(() => {
    if (!open || !focused || !finished || !coachLessonOn() || Date.now() - coachAt.current < REFRESH_MS) return;
    coachAt.current = Date.now();
    let live = true;
    let settled = false;
    void fetchTrainerThread()
      .then(async (thread) => {
        const a = assignedLesson(thread);
        const level = a ? await fetchLevel(a.track, a.level, localDate(), i18n.language) : null;
        if (live) setCoach(a && level?.ok ? coachLessonCard(level.data, a.lessonId) : null);
      })
      .catch(() => undefined)
      .finally(() => {
        settled = true;
      });
    return () => {
      live = false;
      if (!settled) coachAt.current = 0;
    };
  }, [open, focused, finished, i18n.language]);

  if (!open || !state) return null;
  const path = pathCard(state, pending);
  return { card: path ?? coach ?? next, fromCoach: !path && !!coach, streak: streak || null, xp: state.xp, day: state.today.current_day };
}

export function AcademyHomeCardView({ m, onPress }: { m: AcademyHomeModel; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const c = m.card;
  const rest = c?.kind === 'path' && c.doneToday;
  const eyebrow = m.fromCoach ? t('home.academy.from_coach') : rest ? t('home.academy.eyebrow_done') : t('academy.title');
  const title =
    c?.kind === 'path'
      ? t('home.academy.day', { n: c.day, total: c.days })
      : c?.kind === 'lesson'
        ? t('home.academy.lesson', { unit: c.unit, n: c.n, total: c.total })
        : t('academy.gift.title');
  const cta = c?.kind === 'lesson' ? (c.started ? t('home.academy.cta.continue') : t('home.academy.cta.start')) : t('home.academy.cta.open');
  const rank = t(`achievementsV2.ranks.${rankWidget(m.xp, null).rankKey}.name`);
  const days = m.streak ? t('widgets.days', { count: m.streak }) : null;
  const full = [days, rank].join(' · ');
  // "12 days · Rank" on one line; when it would wrap, the rank goes rather than half a word.
  const [dropped, setDropped] = useState<string | null>(null);
  const meta = !days ? rank : dropped === full ? days : full;
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel={[eyebrow, title, meta, cta].join(', ')} testID="home-academy">
      <Card padding={spacing.base} style={{ borderWidth: 1, borderColor: TURQUOISE_BORDER }}>
        <View style={styles.row}>
          <Image source={poseArt('holo', rest ? 'proud' : 'happy', m.day)} style={styles.holo} contentFit="contain" accessible={false} accessibilityIgnoresInvertColors />
          <View style={styles.body}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]} numberOfLines={1}>
              {eyebrow.toUpperCase()}
            </Text>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1} testID="home-academy-title">
              {title}
            </Text>
            <View style={styles.metaRow}>
              {days ? <Ionicons name="flame-outline" size={12} color={colors.textSecondary} /> : null}
              <Text
                style={[styles.meta, { color: colors.textSecondary }]}
                numberOfLines={meta === full ? undefined : 1}
                onTextLayout={meta === full ? (e) => e.nativeEvent.lines.length > 1 && setDropped(full) : undefined}
                testID="home-academy-meta"
              >
                {meta}
              </Text>
            </View>
          </View>
          <View style={[parts.small, styles.cta, rest ? { borderWidth: 1, borderColor: colors.cardBorder } : { backgroundColor: colors.deepTurquoise }]} testID="home-academy-cta">
            <Text style={[parts.smallText, { color: rest ? colors.text : colors.luxuryBlack }]} numberOfLines={1}>
              {cta}
            </Text>
          </View>
        </View>
      </Card>
    </TouchableOpacity>
  );
}

/** Opens the card's lesson, else the path. */
export function openAcademyCard(navigation: { navigate: (route: string, params?: object) => void }, card: AcademyCard | null): void {
  if (card?.kind === 'lesson') navigation.navigate('AcademyV3Lesson', { lessonId: card.lessonId });
  else navigation.navigate('AcademyPath');
}

export const AcademyHomeCard: React.FC = () => {
  const navigation = useNavigation<any>();
  const m = useAcademyHomeCard();
  if (!m) return null;
  return <AcademyHomeCardView m={m} onPress={() => openAcademyCard(navigation, m.card)} />;
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  holo: { width: HOLO, height: HOLO },
  body: { flex: 1, minWidth: 0 },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 1 },
  cta: { height: 34, borderRadius: 17, paddingHorizontal: 14 },
  title: { ...textStyles.cardTitle, marginTop: spacing.xs },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: 2 },
  meta: { ...textStyles.caption, flexShrink: 1 },
});
