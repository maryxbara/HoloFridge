/**
 * One Holo collection (24 Nov 2026, Mariia): a light lux hero with the cover,
 * "Holo's pick", the title and one line, then 12 recipes in a two-column grid.
 * 26 Nov 2026 (Mariia: "cards have lux cover, but inside it's different"): the hero
 * is now the same lux cover photo as the collection card, full width, with the
 * text over a soft fade; the first recipe photo is only the fallback.
 * Each recipe opens on its page. Same look as the winter table.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
// 3 Dec 2026: expo-image — disk-cached and decoded off the main thread (Android scroll).
import { Image } from 'expo-image';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { EmptyState, RoundButton, useInsets, useLux } from '@/components/lux/kit';
import { collectionCoverUrl, fetchCollection, type CollectionRecipe } from '@/recipes/collections';
import { appLanguage } from '@/i18n/appLanguage';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { recipeTitle } from '@/utils/recipeTitle';
import { useRecipeNameTranslation } from '@/hooks/useRecipeNameTranslation';
import { RecipePhoto } from '@/components/recipes/RecipePhoto';
import type { RootStackParamList } from '@/navigation/types';

export default function RecipeCollectionScreen() {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const insets = useInsets();
  const navigation = useNavigation<any>();
  const { params } = useRoute<RouteProp<RootStackParamList, 'RecipeCollection'>>();
  const key = params.collection;
  const [rows, setRows] = useState<CollectionRecipe[] | null>(null);

  useEffect(() => {
    let alive = true;
    fetchCollection(key, appLanguage(i18n.language))
      .then((r) => alive && setRows(r))
      .catch(() => alive && setRows([]));
    return () => {
      alive = false;
    };
  }, [key, i18n.language]);

  const ids = useMemo(() => (rows ?? []).map((r) => r.id), [rows]);
  const titles = useMemo(() => new Map((rows ?? []).map((r) => [r.id, r.title] as [string, string])), [rows]);
  const { getTranslatedRecipeName } = useRecipeNameTranslation(ids, titles);
  const fallback = rows?.[0]?.image_url ?? null;
  const [coverFailed, setCoverFailed] = useState(false);
  const own = collectionCoverUrl(key);
  const cover = !coverFailed && own ? own : fallback;

  return (
    <View style={{ flex: 1 }} testID={`collection-${key}`}>
      <ScreenBackground>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 120 + insets.bottom }} showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <RoundButton icon="back" label={t('common.back')} onPress={() => navigation.goBack()} testID="collection-back" />
          </View>

          <View style={[styles.hero, { borderColor: p.dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.06)', backgroundColor: p.dark ? '#151918' : '#EFECE5' }]} testID="collection-hero">
            {cover ? (
              <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={150} onError={() => setCoverFailed(true)} accessibilityIgnoresInvertColors />
            ) : null}
            <LinearGradient colors={['rgba(8,10,10,0)', 'rgba(8,10,10,0.38)', 'rgba(8,10,10,0.9)']} locations={[0.28, 0.52, 1]} style={StyleSheet.absoluteFill} />
            <View style={styles.heroText}>
              <Text style={[styles.eyebrow, { color: '#9FEBE2' }]}>{t('collections.eyebrow').toUpperCase()}</Text>
              <Text style={[styles.title, { color: '#FFFFFF' }]}>{t(`collections.${key}.title`)}</Text>
              <Text style={[styles.line, { color: 'rgba(255,255,255,0.86)' }]}>{t(`collections.${key}.line`)}</Text>
              {key === 'kids' ? <Text style={[styles.note, { color: 'rgba(255,255,255,0.78)' }]}>{t('collections.kids.note')}</Text> : null}
              {rows?.length ? <Text style={[styles.count, { color: '#9FEBE2' }]}>{t('collections.count', { count: rows.length })}</Text> : null}
            </View>
          </View>

          {rows === null ? (
            <ActivityIndicator color={p.teal} style={{ marginTop: 40 }} />
          ) : rows.length === 0 ? (
            <EmptyState icon="gift" title={t('collections.empty')} testID="collection-empty" />
          ) : (
            <View style={styles.grid}>
              {rows.map((r) => (
                <Pressable
                  key={r.id}
                  style={styles.cell}
                  onPress={() => navigation.navigate('RecipeDetail', { recipeId: r.id, source: `collection:${key}` })}
                  accessibilityRole="button"
                  testID={`collection-${key}-${r.id}`}
                >
                  <RecipePhoto id={r.id} url={r.image_url} style={[styles.img, { backgroundColor: p.dark ? '#151918' : '#EFECE5' }]} />
                  <Text style={[styles.name, { color: p.ink }]} numberOfLines={2}>
                    {getTranslatedRecipeName(r.id, recipeTitle(r.title))}
                  </Text>
                  <Text style={[styles.meta, { color: p.muted }]} numberOfLines={1}>
                    {[r.minutes ? t('itemV2.minutes', { count: r.minutes }) : null, r.kcal ? `${r.kcal} ${t('collections.kcal')}` : null].filter(Boolean).join(' · ')}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </ScrollView>
      </ScreenBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 12 },
  hero: { marginHorizontal: 16, borderRadius: 28, borderWidth: 1, overflow: 'hidden', height: 360, justifyContent: 'flex-end' },
  heroText: { padding: 22 },
  eyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '600', letterSpacing: -0.5, marginTop: 8 },
  line: { fontSize: 14, lineHeight: 19, marginTop: 6 },
  count: { fontSize: 13, fontWeight: '600', marginTop: 14 },
  note: { fontSize: 12.5, lineHeight: 17, marginTop: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, marginTop: 20, gap: 12 },
  cell: { width: '47.5%' },
  img: { width: '100%', aspectRatio: 1.32, borderRadius: 20 },
  name: { fontSize: 15, fontWeight: '500', marginTop: 10 },
  meta: { fontSize: 12, marginTop: 3 },
});
