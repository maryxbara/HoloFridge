/**
 * All collections (24 Nov 2026, Mariia: "COLLECTIONS ›" next to the title opens
 * every collection on one page). Winter table and Chef's Table lead, then every
 * in-season Holo collection as tall photo tiles in two columns. Each cover is
 * unique — no collection reuses a photo another tile already shows.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Dimensions, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { RoundButton, useInsets, useLux } from '@/components/lux/kit';
import { GoldTree, VELVET, VelvetBackdrop } from '@/components/recipes/FestiveWinter';
import { christmasPhase } from '@/recipes/christmas';
import { CHEF_PHOTOS } from '@/recipes/chefsTable';
import { COLLECTIONS, collectionCoverUrl, fetchCollection, inSeason, type CollectionKey } from '@/recipes/collections';
import { appLanguage } from '@/i18n/appLanguage';
import { fetchFastHealthy, roundedCount } from '@/recipes/fastHealthy';
import { CollectionCover, pickCovers } from '@/components/recipes/CollectionCover';

const ART = require('@/assets/holo/holo_winter.png');
const GAP = 12;
const TILE_W = Math.floor((Dimensions.get('window').width - 32 - GAP) / 2);
const TILE_H = Math.round(TILE_W * 1.3);

export default function AllCollectionsScreen() {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const insets = useInsets();
  const navigation = useNavigation<any>();
  const [covers, setCovers] = useState<Partial<Record<CollectionKey, { uris: string[]; count: number }>> | null>(null);
  // 22 Dec 2026 (Mariia): Fast healthy food sits right after the Christmas table.
  const [fast, setFast] = useState<{ uris: string[]; count: number } | null>(null);
  useEffect(() => {
    let alive = true;
    fetchFastHealthy()
      .then((rows) => alive && rows.length > 0 && setFast({ count: rows.length, uris: rows.slice(0, 8).map((r) => r.image_url).filter(Boolean) as string[] }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const xmasOn = useMemo(() => christmasPhase().kind !== 'off', []);
  const fc = VELVET;
  const teal = p.dark ? p.tealSoft : '#1F9E93';

  useEffect(() => {
    let alive = true;
    Promise.all(
      COLLECTIONS.filter((k) => inSeason(k)).map((k) =>
        fetchCollection(k, appLanguage(i18n.language))
          .then((rows) => [k, rows] as const)
          .catch(() => [k, []] as const),
      ),
    ).then((all) => {
      if (!alive) return;
      const next = pickCovers(all);
      setCovers(next);
    });
    return () => {
      alive = false;
    };
  }, [i18n.language]);

  const keys = COLLECTIONS.filter((k) => covers?.[k]);

  return (
    <View style={{ flex: 1 }} testID="all-collections">
      <ScreenBackground>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 120 + insets.bottom }} showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <RoundButton icon="back" label={t('common.back')} onPress={() => navigation.goBack()} testID="all-collections-back" />
          </View>
          <Text style={[styles.eyebrow, { color: teal }]}>{t('collections.eyebrow').toUpperCase()}</Text>
          <Text style={[styles.h1, { color: p.ink }]}>{t('collections.all_title')}</Text>
          <Text style={[styles.sub, { color: p.muted }]}>{t('collections.all_line')}</Text>

          <View style={styles.grid}>
            {xmasOn ? (
              <Pressable
                style={[styles.tile, { borderColor: fc.border }]}
                onPress={() => navigation.navigate('ChristmasRecipes')}
                accessibilityRole="button"
                accessibilityLabel={t('christmas.title')}
                testID="all-collections-christmas"
              >
                <VelvetBackdrop height={TILE_H} />
                <GoldTree size={TILE_W * 0.48} style={{ left: TILE_W * 0.06, top: TILE_H * 0.4 }} />
                <Image source={ART} style={styles.art} contentFit="contain" />
                <View style={styles.textTop}>
                  <Text style={[styles.tEyebrow, { color: fc.accent }]} numberOfLines={1}>{t('christmas.eyebrow').toUpperCase()}</Text>
                  <Text style={[styles.tTitle, { color: fc.ink }]} numberOfLines={2}>{t('christmas.title')}</Text>
                </View>
              </Pressable>
            ) : null}

            {fast ? (
              <Pressable
                style={styles.tile}
                onPress={() => navigation.navigate('FastHealthy')}
                accessibilityRole="button"
                accessibilityLabel={t('collections.fast.title')}
                testID="all-collections-fast"
              >
                <CollectionCover own={collectionCoverUrl('fast')} candidates={fast.uris} seed="fast" />
                <LinearGradient colors={['rgba(11,12,12,0)', 'rgba(11,12,12,0.9)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} />
                <View style={styles.textBottom}>
                  <Text style={styles.tTitleLight} numberOfLines={2}>{t('collections.fast.title')}</Text>
                  <Text style={styles.tCount} numberOfLines={1}>{t('fast.count', { count: roundedCount(fast.count) })}</Text>
                </View>
              </Pressable>
            ) : null}

            <Pressable
              style={styles.tile}
              onPress={() => navigation.navigate('ChefsTable')}
              accessibilityRole="button"
              accessibilityLabel={t('chefs.title')}
              testID="all-collections-chef"
            >
              <Image source={CHEF_PHOTOS['duck-cherry']} style={StyleSheet.absoluteFill} contentFit="cover" />
              <LinearGradient colors={['rgba(11,12,12,0)', 'rgba(11,12,12,0.9)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} />
              <View style={styles.textBottom}>
                <Text style={[styles.tEyebrow, styles.photoEyebrow]} numberOfLines={1}>{t('chefs.title').toUpperCase()}</Text>
                <Text style={styles.tTitleLight} numberOfLines={2}>{t('chefs.card_title')}</Text>
              </View>
            </Pressable>

            {keys.map((k) => (
              <Pressable
                key={k}
                style={styles.tile}
                onPress={() => navigation.navigate('RecipeCollection', { collection: k })}
                accessibilityRole="button"
                accessibilityLabel={`${t(`collections.${k}.title`)}. ${t(`collections.${k}.line`)}`}
                testID={`all-collections-${k}`}
              >
                <CollectionCover own={collectionCoverUrl(k)} candidates={covers![k]!.uris} seed={k} />
                <LinearGradient colors={['rgba(11,12,12,0)', 'rgba(11,12,12,0.9)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} />
                <View style={styles.textBottom}>
                  <Text style={styles.tTitleLight} numberOfLines={2}>{t(`collections.${k}.title`)}</Text>
                  <Text style={styles.tCount} numberOfLines={1}>{t('collections.count', { count: covers![k]!.count })}</Text>
                </View>
              </Pressable>
            ))}
          </View>
          {covers === null ? <ActivityIndicator color={p.teal} style={{ marginTop: 24 }} /> : null}
        </ScrollView>
      </ScreenBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 14 },
  eyebrow: { marginHorizontal: 20, fontSize: 11, letterSpacing: 2.5, fontWeight: '600' },
  h1: { marginHorizontal: 20, fontSize: 30, fontWeight: '600', letterSpacing: -0.6, marginTop: 6 },
  sub: { marginHorizontal: 20, fontSize: 14, lineHeight: 19, marginTop: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, marginTop: 22, gap: GAP },
  tile: {
    width: TILE_W,
    height: TILE_H,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: '#121616',
  },
  art: { position: 'absolute', right: -6, bottom: 0, width: TILE_W * 0.78, height: TILE_H * 0.55 },
  textTop: { position: 'absolute', left: 14, right: 14, top: 16 },
  textBottom: { position: 'absolute', left: 14, right: 14, bottom: 16 },
  tEyebrow: { fontSize: 9.5, letterSpacing: 2.2, fontWeight: '600' },
  photoEyebrow: { color: '#7FE3D8' },
  tTitle: { fontSize: 18, fontWeight: '600', letterSpacing: -0.3, marginTop: 6, lineHeight: 22 },
  tTitleLight: { fontSize: 17, fontWeight: '600', letterSpacing: -0.3, color: '#F4F2EC', lineHeight: 21 },
  tCount: { fontSize: 12, color: '#C9C6BD', marginTop: 4 },
});
