/**
 * The Chef's Table collection (17 Nov 2026, mockup H): a full-bleed photo,
 * "The Chef's Table.", the line on how each plate is built, then the twelve
 * dishes with photo, time, level and parts. Open to every plan; a dish opens
 * fully on Premium.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { chefPhoto, fetchChefsTable, type ChefCard } from '@/recipes/chefsTable';
import { CHAMPAGNE, PremiumTag } from '@/components/recipes/ChefsTableCard';

const BG = '#0B0C0C';
const MUTED = '#8E8B83';
const SOFT = '#C9C6BD';

export function GlassRound({ icon, onPress, label, testID }: { icon: keyof typeof Ionicons.glyphMap; onPress: () => void; label: string; testID?: string }) {
  return (
    <Pressable onPress={onPress} style={styles.round} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} testID={testID}>
      <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
      <Ionicons name={icon} size={18} color="#F4F2EC" />
    </Pressable>
  );
}

export const ChefsTableScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<{ title: string; line: string; dishes: ChefCard[] } | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    let live = true;
    void fetchChefsTable(i18n.language).then((r) => {
      if (!live) return;
      if (r.ok) setData(r.data);
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [i18n.language]);
  useEffect(() => load(), [load]);

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false} testID="chefs-table">
        <View style={styles.hero}>
          <Image source={chefPhoto('beef-bordelaise')} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
          <LinearGradient colors={['rgba(11,12,12,0.35)', 'rgba(11,12,12,0)', 'rgba(11,12,12,0.2)', BG]} locations={[0, 0.25, 0.55, 1]} style={StyleSheet.absoluteFill} />
        </View>
        <View style={styles.heroText}>
          <Text style={styles.eyebrow}>{t('chefs.collection_eyebrow', { count: data?.dishes.length ?? 12 }).toUpperCase()}</Text>
          <Text style={styles.title} accessibilityRole="header">
            {data?.title ?? t('chefs.collection_title')}
          </Text>
          <Text style={styles.line}>{data?.line ?? t('chefs.collection_line')}</Text>
        </View>
        <Text style={[styles.head]}>{t('chefs.the_dishes').toUpperCase()}</Text>
        {data ? (
          data.dishes.map((d) => (
            <Pressable
              key={d.id}
              onPress={() => navigation.navigate('ChefsDish', { id: d.id, card: d })}
              style={styles.row}
              accessibilityRole="button"
              accessibilityLabel={`${d.title}, ${t('chefs.meta', { time: t('chefs.minutes', { count: d.minutes.total }), level: t(`chefs.level.${d.level}`), count: d.parts })}`}
              testID={`chefs-dish-${d.id}`}
            >
              <Text style={styles.num}>{String(d.n).padStart(2, '0')}</Text>
              {chefPhoto(d.photo) ? <Image source={chefPhoto(d.photo)!} style={styles.thumb} contentFit="cover" accessibilityIgnoresInvertColors /> : <View style={styles.thumb} />}
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>{d.title}</Text>
                <Text style={styles.rowMeta}>{t('chefs.meta', { time: t('chefs.minutes', { count: d.minutes.total }), level: t(`chefs.level.${d.level}`), count: d.parts })}</Text>
              </View>
            </Pressable>
          ))
        ) : failed ? (
          <Pressable onPress={load} style={styles.retry} accessibilityRole="button" testID="chefs-table-retry">
            <Text style={styles.rowMeta}>{t('chefs.load_failed')}</Text>
            <Text style={[styles.rowTitle, { color: '#32C0B5' }]}>{t('chefs.retry')}</Text>
          </Pressable>
        ) : (
          <ActivityIndicator style={styles.retry} color={MUTED} />
        )}
      </ScrollView>
      <View style={[styles.top, { top: insets.top + 6 }]}>
        <GlassRound icon="chevron-back" onPress={() => navigation.goBack()} label={t('common.back')} testID="chefs-table-back" />
        <PremiumTag />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG },
  hero: { height: 400 },
  heroText: { marginTop: -110, paddingHorizontal: 24 },
  eyebrow: { fontSize: 11, letterSpacing: 3, fontWeight: '600', color: CHAMPAGNE },
  title: { fontSize: 32, fontWeight: '600', letterSpacing: -0.5, color: '#F4F2EC', marginTop: 6 },
  line: { fontSize: 14, lineHeight: 20, color: SOFT, marginTop: 6 },
  head: { fontSize: 11, letterSpacing: 3, fontWeight: '600', color: MUTED, marginTop: 30, marginBottom: 4, paddingHorizontal: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8, paddingHorizontal: 24 },
  num: { fontSize: 13, color: '#5E5C56', width: 22 },
  thumb: { width: 64, height: 64, borderRadius: 16, overflow: 'hidden', backgroundColor: '#121616' },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 15, fontWeight: '600', color: '#F4F2EC' },
  rowMeta: { fontSize: 12, color: MUTED, marginTop: 3 },
  retry: { marginTop: 24, alignItems: 'center', gap: 6 },
  top: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#262828', backgroundColor: 'rgba(11,12,12,0.45)', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
