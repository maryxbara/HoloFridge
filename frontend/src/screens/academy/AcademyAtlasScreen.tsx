/**
 * Product Atlas (screen 03, spec 9.5): "38 of 240 learned.", the bar,
 * category chips and a 3-column grid. Learned cards open the product card;
 * locked ones are soft grey circles with "?" and open nothing.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { useLanguageStore } from '@/store/useLanguageStore';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { fetchAtlas, type AtlasChip, type AtlasEntry } from '@/academy/api';
import { atlasOrder, chipsFor } from '@/academy/atlasView';
import { ProductDisc, TURQUOISE_TINT } from '@/components/academy/lesson/LessonParts';

export const AcademyAtlasScreen: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const lang = useLanguageStore((s) => s.language) || 'en';
  const [data, setData] = useState<{ total: number; learned: number; products: AtlasEntry[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [chip, setChip] = useState<AtlasChip | 'all'>('all');

  const load = useCallback(async () => {
    setFailed(false);
    const res = await fetchAtlas(lang);
    if (res.ok) setData(res.data);
    else setFailed(true);
  }, [lang]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const chips = useMemo(() => (data ? chipsFor(data.products) : []), [data]);
  const items = useMemo(() => (data ? atlasOrder(data.products, chip) : []), [data, chip]);

  const header = (
    <View>
      <View style={styles.head}>
        <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('academy.card.back')} style={[styles.round, { borderColor: colors.cardBorder }]} testID="academy-atlas-back">
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
      </View>
      <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.atlas.eyebrow')}</Text>
      {data ? (
        <>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
            {t('academy.atlas.title', { n: data.learned, total: data.total })}
          </Text>
          <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('academy.atlas.sub')}</Text>
          <View style={[styles.bar, { backgroundColor: colors.divider }]} accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: data.total, now: data.learned }}>
            <View style={[styles.fill, { width: `${data.total ? Math.round((data.learned / data.total) * 100) : 0}%`, backgroundColor: colors.deepTurquoise }]} />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {(['all', ...chips] as const).map((c) => {
              const on = chip === c;
              return (
                <TouchableOpacity
                  key={c}
                  onPress={() => setChip(c)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[styles.chip, { borderColor: on ? colors.deepTurquoise : colors.cardBorder, backgroundColor: on ? TURQUOISE_TINT : 'transparent' }]}
                  testID={`academy-atlas-chip-${c}`}
                >
                  <Text style={[styles.chipText, { color: on ? colors.deepTurquoise : colors.textSecondary }]}>{t(`academy.atlas.chip.${c}`)}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </>
      ) : null}
    </View>
  );

  if (!data) {
    return (
      <ScreenBackground>
        <SafeAreaView style={[styles.safe, styles.pad]} edges={['top']}>
          {header}
          {failed ? (
            <View style={styles.center}>
              <Text style={[styles.sub, { color: colors.textSecondary }]}>{t('academy.lesson.needs_connection')}</Text>
              <Button title={t('academy.lesson.try_again')} onPress={() => void load()} />
            </View>
          ) : (
            <ActivityIndicator color={colors.deepTurquoise} style={styles.center} />
          )}
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <FlatList
          data={items}
          keyExtractor={(p) => p.product_key}
          numColumns={3}
          ListHeaderComponent={header}
          contentContainerStyle={styles.pad}
          columnWrapperStyle={styles.gridRow}
          initialNumToRender={18}
          renderItem={({ item }) =>
            item.learned ? (
              <TouchableOpacity
                onPress={() => navigation.navigate('AcademyProduct', { productKey: item.product_key })}
                accessibilityRole="button"
                accessibilityLabel={item.name ?? ''}
                style={[styles.cell, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
                testID={`academy-atlas-${item.product_key}`}
              >
                <ProductDisc name={item.name ?? item.product_key} size={56} />
                <Text style={[styles.cellName, { color: colors.text }]} numberOfLines={2}>
                  {item.name}
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={[styles.cell, styles.locked, { borderColor: colors.cardBorder }]} accessible accessibilityLabel={t('academy.atlas.locked')} testID={`academy-atlas-${item.product_key}`}>
                <View style={[styles.lockedDisc, { backgroundColor: colors.card }]} />
                <Text style={[styles.cellName, { color: colors.textTertiary }]}>?</Text>
              </View>
            )
          }
        />
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  pad: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing['3xl'] },
  head: { flexDirection: 'row', paddingTop: spacing.sm, marginBottom: spacing.base },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  title: { ...textStyles.h1, marginTop: spacing.xs },
  sub: { ...textStyles.body, marginTop: spacing.xs, marginBottom: spacing.base },
  bar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  chips: { gap: spacing.sm, paddingVertical: spacing.base },
  chip: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: borderRadius.round, borderWidth: 1 },
  chipText: { ...textStyles.caption, fontWeight: '600' },
  gridRow: { gap: spacing.sm, marginBottom: spacing.sm },
  cell: { flex: 1 / 3, aspectRatio: 1.1, borderRadius: borderRadius.large, borderWidth: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.sm, gap: spacing.xs },
  locked: { opacity: 0.6 },
  lockedDisc: { width: 56, height: 56, borderRadius: 28 },
  cellName: { ...textStyles.caption, fontWeight: '600', textAlign: 'center' },
  center: { marginTop: spacing['3xl'], alignItems: 'center', gap: spacing.base },
});
