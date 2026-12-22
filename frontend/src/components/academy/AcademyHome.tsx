/**
 * The Academy side of the glass switch (16 Nov, Mariia, mockups E and F):
 * "Keep learning.", a line on the 21 days running alongside (or, after them,
 * the gold row to the Holo Chef diploma), the track in progress as a large
 * photo card, the four others in a quiet list, and the next lesson in the
 * glass bar at the bottom. Tracks and progress come from the server (V3).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient as Fade } from 'expo-linear-gradient';
import { useTheme } from '@/hooks/useTheme';
import { localDate } from '@/academy/lesson';
import { SECTION_COVERS } from '@/academy/articles/covers';
import { isFeatureEnabled } from '@/services/featureFlags';
import { fetchLevel, fetchTracks } from '@/academy/v3/api';
import { v3CoverUrl } from '@/academy/v3/media';
import type { V3LessonRow, V3TrackId, V3TrackSummary, V3Tracks } from '@/academy/v3/types';
import { LUX, Pill, useGold, useTitleFont } from './PathParts';
import { KnowledgeCourses } from './KnowledgeCourses';

export const TRACK_COVER: Record<V3TrackId, ImageSourcePropType> = {
  fridge: require('@/assets/academy/tracks/fridge.webp'),
  kitchen: require('@/assets/academy/tracks/kitchen.webp'),
  nutrition: require('@/assets/academy/tracks/nutrition.webp'),
  shopping: require('@/assets/academy/tracks/shopping.webp'),
  sport: require('@/assets/academy/tracks/sport.webp'),
};

/** The track the user is on: the one with the most lessons done, else the first. */
export function mainTrack(tracks: V3TrackSummary[]): V3TrackSummary | null {
  if (!tracks.length) return null;
  return tracks.reduce((best, t) => (t.done > best.done ? t : best), tracks[0]);
}

const levelOf = (track: V3TrackSummary) => track.levels.find((l) => l.level === track.level) ?? track.levels[0];

export function AcademyHome({ finished, day, doneToday }: { finished: boolean; day: number; doneToday: boolean }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const gold = useGold();
  const titleFont = useTitleFont();
  const navigation = useNavigation<any>();
  const [data, setData] = useState<V3Tracks | null>(null);
  const [failed, setFailed] = useState(false);
  const [next, setNext] = useState<V3LessonRow | null>(null);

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

  const main = useMemo(() => (data ? mainTrack(data.tracks) : null), [data]);
  const others = useMemo(() => (data && main ? data.tracks.filter((x) => x.track !== main.track) : []), [data, main]);

  // The next lesson of the main track, for the bar.
  useEffect(() => {
    if (!main) return;
    let live = true;
    void fetchLevel(main.track, levelOf(main).name, localDate(), i18n.language || 'en')
      .then((r) => {
        if (!live || !r.ok) return;
        const open = r.data.units.flatMap((u) => u.lessons).find((l) => l.state === 'open') ?? null;
        setNext(open);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [main, i18n.language]);

  const openTrack = (track: V3TrackSummary) =>
    navigation.navigate('AcademyLevel', {
      track: track.track,
      level: levelOf(track).name,
    });
  const nextCover = next ? v3CoverUrl(next.cover) : null;

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={[styles.content, next && styles.contentWithBar]} showsVerticalScrollIndicator={false} testID="academy-home">
        <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{(finished ? t('academy.home.eyebrow_after') : t('academy.home.eyebrow')).toUpperCase()}</Text>
        <Text style={[styles.title, { color: colors.text }, titleFont]} accessibilityRole="header">
          {t('academy.home.title')}
        </Text>
        <Text style={[styles.sub, { color: LUX.muted }]}>{t('academy.home.sub')}</Text>

        {finished ? (
          <Pressable
            onPress={() => navigation.navigate('AcademyWall')}
            style={[styles.diploma, { borderColor: gold.edge, backgroundColor: gold.fill }]}
            accessibilityRole="button"
            accessibilityLabel={`${t('academy.home.complete')} ${t('academy.home.diploma')}`}
            testID="academy-home-diploma"
          >
            <View style={[styles.diplomaIcon, { borderColor: gold.edge }]}>
              <Ionicons name="ribbon-outline" size={15} color={gold.icon} />
            </View>
            <View style={styles.flex}>
              <Text style={[styles.diplomaTitle, { color: colors.text }]}>{t('academy.home.complete')}</Text>
              <Text style={[styles.diplomaSub, { color: gold.text }]}>{t('academy.home.diploma')}</Text>
            </View>
          </Pressable>
        ) : (
          <View style={styles.alongside} testID="academy-home-alongside">
            <View
              style={[
                styles.dot,
                {
                  backgroundColor: colors.deepTurquoise,
                  shadowColor: colors.deepTurquoise,
                },
              ]}
            />
            <Text style={[styles.alongsideText, { color: LUX.soft }]}>{doneToday ? t('academy.home.alongside_done') : t('academy.home.alongside', { day })}</Text>
          </View>
        )}

        {main ? (
          <>
            <Pressable
              onPress={() => openTrack(main)}
              style={styles.card}
              accessibilityRole="button"
              accessibilityLabel={`${main.name}, ${t('academy.home.card_eyebrow', { n: main.level, level: t(`academy.v3.level.${levelOf(main).name}`), done: levelOf(main).done, total: levelOf(main).total })}`}
              testID={`academy-home-main-${main.track}`}
            >
              <Image source={TRACK_COVER[main.track]} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
              <Fade colors={['rgba(11,12,12,0)', 'rgba(11,12,12,0.55)', 'rgba(11,12,12,0.94)']} locations={[0.25, 0.6, 1]} style={StyleSheet.absoluteFill} />
              <View style={styles.cardText}>
                <Text style={[styles.eyebrow, { color: LUX.mint }]}>
                  {t('academy.home.card_eyebrow', {
                    n: main.level,
                    level: t(`academy.v3.level.${levelOf(main).name}`),
                    done: levelOf(main).done,
                    total: levelOf(main).total,
                  }).toUpperCase()}
                </Text>
                {/* Always white: the title sits on the dark scrim in both themes. */}
                <Text style={[styles.cardTitle, { color: '#FFFFFF' }]}>{main.name}</Text>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.trackFill,
                      {
                        backgroundColor: colors.deepTurquoise,
                        width: `${levelOf(main).total ? Math.max(2, Math.round((levelOf(main).done / levelOf(main).total) * 100)) : 0}%`,
                      },
                    ]}
                  />
                </View>
              </View>
            </Pressable>
            <Text style={[styles.eyebrow, styles.moreHead, { color: LUX.muted }]}>{t('academy.home.more').toUpperCase()}</Text>
            {others.map((track) => (
              <Pressable key={track.track} onPress={() => openTrack(track)} style={styles.row} accessibilityRole="button" accessibilityLabel={track.name} testID={`academy-home-track-${track.track}`}>
                <Image source={TRACK_COVER[track.track]} style={styles.thumb} contentFit="cover" accessibilityIgnoresInvertColors />
                <View style={styles.flex}>
                  <Text style={[styles.rowTitle, { color: colors.text }]}>{track.name}</Text>
                  <Text style={[styles.rowSub, { color: LUX.muted }]}>
                    {t('academy.home.track_sub', {
                      levels: track.levels.length,
                      total: track.total,
                    })}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#5E5C56" />
              </Pressable>
            ))}
            {isFeatureEnabled('academy_articles_v1') ? (
              <>
                <KnowledgeCourses />
              </>
            ) : null}
          </>
        ) : failed ? (
          <Pressable onPress={load} style={styles.retry} accessibilityRole="button" testID="academy-home-retry">
            <Text style={[styles.rowSub, { color: LUX.soft }]}>{t('academy.v3.load_failed')}</Text>
            <Text style={[styles.rowTitle, { color: colors.deepTurquoise }]}>{t('academy.v3.retry')}</Text>
          </Pressable>
        ) : (
          <ActivityIndicator style={styles.loading} color={LUX.muted} />
        )}
      </ScrollView>

      {next && main ? (
        <View style={[styles.bar, { backgroundColor: LUX.bar, borderColor: LUX.tealLine }]} testID="academy-home-next">
          {nextCover ? (
            <Image source={{ uri: nextCover }} style={styles.barImg} contentFit="cover" accessibilityIgnoresInvertColors />
          ) : (
            <Image source={TRACK_COVER[main.track]} style={styles.barImg} contentFit="cover" accessibilityIgnoresInvertColors />
          )}
          <View style={styles.barText}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]} numberOfLines={1}>
              {t('academy.home.next_eyebrow', {
                track: main.name,
                n: next.n,
              }).toUpperCase()}
            </Text>
            <Text style={[styles.barTitle, { color: colors.text }]} numberOfLines={2}>
              {next.title}
            </Text>
          </View>
          <Pill title={t('academy.home.continue')} onPress={() => navigation.navigate('AcademyV3Lesson', { lessonId: next.id })} testID="academy-home-continue" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 40 },
  contentWithBar: { paddingBottom: 130 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 2 },
  title: { fontSize: 30, letterSpacing: -0.4, marginTop: 4 },
  sub: { fontSize: 13, marginTop: 2 },
  alongside: {
    marginTop: 20,
    height: 44,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.03)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    shadowOpacity: 0.8,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
  },
  alongsideText: { fontSize: 13, flex: 1 },
  diploma: {
    marginTop: 18,
    height: 52,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
  },
  diplomaIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  diplomaTitle: { fontSize: 14, fontWeight: '600' },
  diplomaSub: { fontSize: 12 },
  card: {
    marginTop: 16,
    height: 196,
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: LUX.tealLine,
    backgroundColor: LUX.card,
  },
  cardText: { position: 'absolute', left: 18, right: 18, bottom: 16 },
  cardTitle: { fontSize: 22, fontWeight: '700', marginTop: 3 },
  track: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.12)',
    marginTop: 12,
    overflow: 'hidden',
  },
  trackFill: { height: 3, borderRadius: 2 },
  moreHead: {
    letterSpacing: 3,
    marginTop: 20,
    marginBottom: 6,
    marginHorizontal: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  thumb: { width: 44, height: 44, borderRadius: 12, overflow: 'hidden' },
  rowTitle: { fontSize: 15, fontWeight: '500' },
  rowSub: { fontSize: 12, marginTop: 1 },
  retry: { marginTop: 24, gap: 6, alignItems: 'center' },
  loading: { marginTop: 32 },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    marginHorizontal: 16,
    bottom: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: LUX.tealLine,
    backgroundColor: LUX.bar,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 20 },
  },
  barImg: { width: 56, height: 56, borderRadius: 14, overflow: 'hidden' },
  barText: { flex: 1, minWidth: 0 },
  barTitle: { fontSize: 15, lineHeight: 19, fontWeight: '600', marginTop: 2 },
});
