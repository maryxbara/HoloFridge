/**
 * The Chef's Table chip on Recipes (18 Nov 2026, Mariia: the chip showed the
 * whole library under the card): the twelve dishes themselves, as the same
 * frameless photo cards as the recipe grid — photo, title, time and level.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { useLux } from '@/components/lux/kit';
import { chefPhoto, fetchChefsTable, type ChefCard } from '@/recipes/chefsTable';
import { CHAMPAGNE } from './ChefsTableCard';

export function ChefsDishGrid() {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const navigation = useNavigation<any>();
  const [dishes, setDishes] = useState<ChefCard[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    let live = true;
    void fetchChefsTable(i18n.language).then((r) => {
      if (!live) return;
      if (r.ok) setDishes(r.data.dishes);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [i18n.language]);
  useEffect(() => load(), [load]);

  if (failed) {
    return (
      <Pressable onPress={load} style={styles.state} accessibilityRole="button" testID="chefs-grid-retry">
        <Text style={[styles.meta, { color: p.muted }]}>{t('chefs.load_failed')}</Text>
        <Text style={[styles.title, { color: p.tealSoft }]}>{t('chefs.retry')}</Text>
      </Pressable>
    );
  }
  if (!dishes) return <ActivityIndicator style={styles.state} color={p.muted} />;

  return (
    <View testID="chefs-grid">
      <Text style={[styles.head, { color: p.muted }]}>{t('chefs.the_dishes').toUpperCase()}</Text>
      <View style={styles.grid}>
        {dishes.map((d) => {
          const photo = chefPhoto(d.photo);
          return (
            <Pressable
              key={d.id}
              onPress={() => navigation.navigate('ChefsDish', { id: d.id, card: d })}
              style={styles.cell}
              accessibilityRole="button"
              accessibilityLabel={d.title}
              testID={`chefs-grid-${d.id}`}
            >
              <View style={[styles.photo, { backgroundColor: p.dark ? '#1A1D1C' : '#ECE8DF' }]}>
                {photo ? <Image source={photo} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
                <Text style={styles.num}>{String(d.n).padStart(2, '0')}</Text>
              </View>
              <Text style={[styles.title, { color: p.ink }]} numberOfLines={2}>{d.title}</Text>
              <Text style={[styles.meta, { color: p.muted }]} numberOfLines={1}>
                {t('chefs.minutes', { count: d.minutes.total })} · {t(`chefs.level.${d.level}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { fontSize: 11, letterSpacing: 3, fontWeight: '600', marginTop: 4, marginBottom: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 20 },
  cell: { width: '48%' },
  photo: { aspectRatio: 1.18, borderRadius: 20, overflow: 'hidden' },
  num: { position: 'absolute', left: 12, top: 10, fontSize: 12, fontWeight: '600', letterSpacing: 1.5, color: CHAMPAGNE },
  title: { fontSize: 15, fontWeight: '600', marginTop: 10, letterSpacing: -0.1 },
  meta: { fontSize: 12.5, marginTop: 3 },
  state: { paddingVertical: 32, alignItems: 'center', gap: 6 },
});
