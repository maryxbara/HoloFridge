/**
 * Saved (board D5, 17 Nov 2026): "Your recipes · Saved", Favourites and Yours,
 * two photos a row with name and minutes. Favourites are the hearted library
 * recipes (`favoriteRecipeIds`, loaded by id); Yours are the person's own
 * recipes (Premium). A recipe without a photo shows the Holo chef, as
 * everywhere else.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { EmptyState, Eyebrow, Pill, RoundButton, Segmented, useInsets, useLux } from '@/components/lux/kit';
import { useRecipeStore, normalizeRecipe, type Recipe } from '@/store/useRecipeStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { getRecipesByIds } from '@/services/recipeLibraryApi';
import { getHoloChefContentPosition, getHoloChefImage } from '@/utils/holoChefImages';
import { Image as ExpoImage } from 'expo-image';
import { recipeTitle } from '@/utils/recipeTitle';

type Tab = 'favourites' | 'yours';

export default function SavedRecipesScreen() {
  const { t } = useTranslation();
  const p = useLux();
  const insets = useInsets();
  const navigation = useNavigation<any>();
  const favoriteIds = useRecipeStore((s) => s.favoriteRecipeIds);
  const fetchAllFavorites = useRecipeStore((s) => s.fetchAllFavorites);
  const customRecipes = useRecipeStore((s) => s.customRecipes);
  const fetchCustomRecipes = useRecipeStore((s) => s.fetchCustomRecipes);
  // 26 Nov 2026: Yours is open to everyone; import is free, so its recipes are too.
  const [tab, setTab] = useState<Tab>('favourites');
  const [favourites, setFavourites] = useState<Recipe[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      void fetchAllFavorites();
      void fetchCustomRecipes();
    }, [fetchAllFavorites, fetchCustomRecipes]),
  );

  const ids = useMemo(() => [...(favoriteIds ?? new Set<string>())], [favoriteIds]);
  useEffect(() => {
    let alive = true;
    if (!ids.length) {
      setFavourites([]);
      return;
    }
    (async () => {
      try {
        const token = useAuthStore.getState().session?.access_token;
        const lang = useLanguageStore.getState().language;
        const rows = await getRecipesByIds(ids, token, lang);
        if (alive) setFavourites(rows.map((r) => normalizeRecipe(r)));
      } catch {
        if (alive) setFavourites([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, [ids.join(',')]);

  const list = tab === 'favourites' ? favourites ?? [] : customRecipes;
  const open = (r: Recipe) =>
    tab === 'yours' ? navigation.navigate('RecipeDetail', { recipeId: r.id, isCustomRecipe: true, customRecipeData: r }) : navigation.navigate('RecipeDetail', { recipeId: r.id, source: 'saved' });

  return (
    <View style={{ flex: 1 }} testID="saved-recipes">
      <ScreenBackground>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 130 + insets.bottom }} showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <View style={styles.topRow}>
              <RoundButton icon="back" label={t('common.back')} onPress={() => navigation.goBack()} testID="saved-back" />
              <Pill label={t('importRecipe.entry')} icon="globe" small kind="ghost" onPress={() => navigation.navigate('ImportRecipe')} testID="saved-import" />
            </View>
            <View style={{ marginTop: 18, marginLeft: 8 }}>
              <Eyebrow text={t('savedV2.eyebrow')} />
              <Text style={[styles.title, { color: p.ink }]}>{t('savedV2.title')}</Text>
            </View>
          </View>
          <View style={styles.gutter}>
            <Segmented
              items={[
                { key: 'favourites' as Tab, label: `${t('savedV2.favourites')} · ${ids.length}` },
                { key: 'yours' as Tab, label: `${t('savedV2.yours')} · ${customRecipes.length}` },
              ]}
              value={tab}
              onChange={setTab}
              testID="saved-tabs"
            />
          </View>
          {tab === 'favourites' && favourites === null ? <ActivityIndicator color={p.teal} style={{ marginTop: 40 }} /> : null}
          {list.length === 0 && !(tab === 'favourites' && favourites === null) ? (
            <EmptyState icon="heart" title={t(tab === 'favourites' ? 'savedV2.empty_fav' : 'savedV2.empty_yours')} body={t(tab === 'favourites' ? 'savedV2.empty_fav_body' : 'savedV2.empty_yours_body')} testID="saved-empty" />
          ) : (
            <View style={styles.grid}>
              {list.map((r) => {
                const minutes = (r.prep_time ?? 0) + (r.cook_time ?? 0);
                const img = r.image_url ? { uri: r.image_url } : getHoloChefImage(r.id);
                return (
                  <TouchableOpacity key={r.id} style={styles.cell} onPress={() => open(r)} accessibilityRole="button" activeOpacity={0.85} testID={`saved-${r.id}`}>
                    {/* 18 Nov 2026: a fixed frame, so a bundled Holo picture can't grow past the card. */}
                    <View style={[styles.img, { backgroundColor: p.dark ? '#151918' : '#EFECE5' }]}>
                      <ExpoImage source={img} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={r.image_url ? 'center' : (getHoloChefContentPosition(r.id, 1.32) as any)} transition={150} />
                    </View>
                    <Text style={[styles.name, { color: p.ink }]} numberOfLines={2}>
                      {recipeTitle(r.title)}
                    </Text>
                    {minutes > 0 ? <Text style={[styles.meta, { color: p.muted }]}>{t('itemV2.minutes', { count: minutes })}</Text> : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </ScrollView>
      </ScreenBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 18 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 30, fontWeight: '600', letterSpacing: -0.5, marginTop: 6 },
  gutter: { marginHorizontal: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, marginTop: 18, gap: 12 },
  cell: { width: '47.5%' },
  img: { width: '100%', aspectRatio: 1.32, borderRadius: 20, overflow: 'hidden' },
  name: { fontSize: 15, fontWeight: '500', marginTop: 10 },
  meta: { fontSize: 12, marginTop: 3 },
});
