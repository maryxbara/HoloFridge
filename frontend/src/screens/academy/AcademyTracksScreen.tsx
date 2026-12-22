/**
 * V3 track picker, "Keep cooking." (V3_SPEC.md, after day 21): five tracks,
 * each with its teacher, the level it is on, the lessons done of the track's
 * total and its four levels, all from the server. A track opens its current
 * level's map.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { isAcademyTester } from '@/academy/gate';
import { localDate } from '@/academy/lesson';
import { LEGRAM_AVATAR, poseArt } from '@/academy/poses';
import { fetchTracks } from '@/academy/v3/api';
import { isFeatureEnabled } from '@/services/featureFlags';
import type { V3TrackSummary, V3Tracks } from '@/academy/v3/types';

type Route = RouteProp<RootStackParamList, 'AcademyTracks'>;

export function V3Back({ testID }: { testID: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  return (
    <TouchableOpacity
      onPress={() => navigation.goBack()}
      style={[styles.back, { borderColor: colors.cardBorder, backgroundColor: colors.card }]}
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      testID={testID}
    >
      <Ionicons name="chevron-back" size={20} color={colors.textSecondary} />
    </TouchableOpacity>
  );
}

export function V3LoadFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.failed} testID="academy-v3-load-failed">
      <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('academy.v3.load_failed')}</Text>
      <Button title={t('academy.v3.retry')} variant="ghost" onPress={onRetry} style={[styles.outline, { borderColor: colors.cardBorder }]} textStyle={{ color: colors.text }} />
    </View>
  );
}

/** `clasped`: Legram in the waiting pose, as beside a lesson line. */
export function TeacherDisc({ teacher, size = 48, clasped = false }: { teacher: 'holo' | 'legram'; size?: number; clasped?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
      <Image source={clasped && teacher === 'legram' ? LEGRAM_AVATAR : poseArt(teacher, 'happy')} style={{ width: size * 0.8, height: size * 0.8 }} contentFit="contain" accessible={false} accessibilityIgnoresInvertColors testID={`academy-v3-teacher-${teacher}`} />
    </View>
  );
}

export function ProgressBar({ done, total, testID }: { done: number; total: number; testID?: string }) {
  const { colors } = useTheme();
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 1000) / 10) : 0;
  return (
    <View style={[styles.bar, { backgroundColor: colors.divider }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: done }} testID={testID}>
      <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: colors.deepTurquoise }]} />
    </View>
  );
}

/** `onLevel`: Academy testers only, an open level's chip opens that level. */
function TrackCard({ track, onPress, onLevel }: { track: V3TrackSummary; onPress: () => void; onLevel?: (level: V3TrackSummary['levels'][number]['name']) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const current = track.levels.find((l) => l.level === track.level)!;
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
      accessibilityRole="button"
      accessibilityLabel={[track.name, t('academy.v3.tracks.level', { n: track.level, name: t(`academy.v3.level.${current.name}`) }), t('academy.v3.tracks.progress', { done: track.done, total: track.total })].join(', ')}
      testID={`academy-v3-track-${track.track}`}
    >
      <View style={styles.cardTop}>
        <TeacherDisc teacher={track.teacher} clasped />
        <View style={styles.cardText}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{track.name}</Text>
          <Text style={[styles.cardSub, { color: colors.textSecondary }]}>{t('academy.v3.tracks.level', { n: track.level, name: t(`academy.v3.level.${current.name}`) })}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
      </View>
      <ProgressBar done={track.done} total={track.total} />
      <View style={styles.cardFoot}>
        <View style={styles.levels}>
          {track.levels.map((l) => {
            const testID = `academy-v3-track-${track.track}-${l.name}-${l.certificate ? 'certified' : l.open ? 'open' : 'locked'}`;
            const chip = (
              <>
                <Ionicons name={l.certificate ? 'star' : l.open ? 'ellipse-outline' : 'lock-closed-outline'} size={12} color={l.certificate || l.open ? colors.deepTurquoise : colors.textTertiary} />
                <Text style={[styles.levelText, { color: l.open ? colors.textSecondary : colors.textTertiary }]}>{t(`academy.v3.level.${l.name}`)}</Text>
              </>
            );
            return onLevel && l.open ? (
              <TouchableOpacity key={l.name} style={styles.levelChip} onPress={() => onLevel(l.name)} accessibilityRole="button" accessibilityLabel={t(`academy.v3.level.${l.name}`)} testID={testID}>
                {chip}
              </TouchableOpacity>
            ) : (
              <View key={l.name} style={styles.levelChip} testID={testID}>
                {chip}
              </View>
            );
          })}
        </View>
        <Text style={[styles.count, { color: colors.textTertiary }]}>{t('academy.v3.tracks.progress', { done: track.done, total: track.total })}</Text>
      </View>
    </TouchableOpacity>
  );
}

export const AcademyTracksScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const preview = useRoute<Route>().params?.preview ?? false;
  const tester = isAcademyTester();
  const [data, setData] = useState<V3Tracks | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    let live = true;
    void fetchTracks(localDate(), i18n.language || 'en')
      .then((r) => {
        if (!live) return;
        if (r.ok) setData(r.data);
        else setFailed(true);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [i18n.language]);
  useEffect(() => load(), [load]);

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.scroll} testID="academy-v3-tracks">
          <View style={styles.top}>
            <V3Back testID="academy-v3-tracks-back" />
          </View>
          <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.v3.tracks.eyebrow')}</Text>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {t('academy.v3.tracks.title')}
          </Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('academy.v3.tracks.sub')}</Text>
          {preview ? <Text style={[styles.note, { color: colors.textTertiary }]}>{t('academy.v3.preview_note')}</Text> : null}
          {data ? (
            <View style={styles.list}>
              {data.tracks.map((track) => (
                <TrackCard
                  key={track.track}
                  track={track}
                  onPress={() => navigation.navigate('AcademyLevel', { track: track.track, level: track.levels.find((l) => l.level === track.level)!.name, preview })}
                  onLevel={tester ? (level) => navigation.navigate('AcademyLevel', { track: track.track, level, preview }) : undefined}
                />
              ))}
              {isFeatureEnabled('academy_articles_v1') && !preview ? (
                <TouchableOpacity
                  style={[styles.knowledge, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                  onPress={() => navigation.navigate('AcademyKnowledge')}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('academy.knowledge.eyebrow')}. ${t('academy.knowledge.title')}`}
                  testID="academy-v3-knowledge"
                >
                  <View style={[styles.disc, { width: 44, height: 44, borderRadius: 22, borderColor: colors.cardBorder, backgroundColor: colors.background }]}>
                    <Ionicons name="book-outline" size={20} color={colors.deepTurquoise} />
                  </View>
                  <View style={styles.knowledgeText}>
                    <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.knowledge.eyebrow')}</Text>
                    <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>
                      {t('academy.knowledge.title')}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
                </TouchableOpacity>
              ) : null}
            </View>
          ) : failed ? (
            <V3LoadFailed onRetry={load} />
          ) : (
            <ActivityIndicator style={styles.loading} color={colors.textSecondary} />
          )}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.md, paddingBottom: spacing.xl },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.lg },
  back: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  title: { ...textStyles.h1, marginTop: spacing.xs },
  sub: { ...textStyles.body, marginTop: spacing.xs },
  note: { ...textStyles.caption, marginTop: spacing.sm },
  list: { gap: spacing.md, marginTop: spacing.lg },
  loading: { marginTop: spacing.xl },
  failed: { gap: spacing.md, marginTop: spacing.xl, alignItems: 'stretch' },
  outline: { borderWidth: 1 },
  card: { borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.base, gap: spacing.md },
  knowledge: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.base },
  knowledgeText: { flex: 1 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cardText: { flex: 1 },
  cardTitle: { ...textStyles.bodyLarge, fontWeight: '700' },
  cardSub: { ...textStyles.caption, marginTop: 2 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  levels: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, flexShrink: 1 },
  levelChip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  levelText: { ...textStyles.micro },
  count: { ...textStyles.micro },
  disc: { borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  bar: { height: 4, borderRadius: borderRadius.round, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: borderRadius.round },
});
