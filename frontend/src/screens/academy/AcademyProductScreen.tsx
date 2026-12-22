/**
 * Product card (screen 04, spec 9.5): hero disc, "CARD Nº 7 · FRUIT", the
 * name, an "at home" pill (amber when it ends within 3 days), ripeness for
 * products with ripeness content, "Store it" from FSIS FoodKeeper and the
 * per-100 g row from USDA FoodData Central, each with its source. A section
 * without data is not shown. "Cook with it now" appears when it is at home and
 * opens a cook mission with it (Recipes filtered by it when no recipe matches).
 * "Holo's finds" lists the active holo_tips that name this product.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { useLanguageStore } from '@/store/useLanguageStore';
import { stemCanonicalKey, useInventoryStore } from '@/store/useInventoryStore';
import { useHoloFindData } from '@/find/useHoloFind';
import { tipText } from '@/find/find';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { daysLeft } from '@/rescue/mission';
import { fetchProduct, postMatch, type ProductCard } from '@/academy/api';
import { windowText } from '@/academy/atlasView';
import { ENDS_SOON_DAYS, inStock } from '@/academy/missions';
import ripeness from '@/academy/content/ripeness.json';
import { AMBER_BORDER, AMBER_TINT, ProductDisc, TURQUOISE_BORDER, TURQUOISE_TINT, useOptionalText } from '@/components/academy/lesson/LessonParts';

type Route = RouteProp<RootStackParamList, 'AcademyProduct'>;
type Ripeness = { product_key: string; sourceKey: string; stages: { id: string; titleKey: string; hintKey: string }[] };

const NUTRIENTS = ['kcal', 'fat', 'carbs', 'fibre', 'protein'] as const;

export const AcademyProductScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { params } = useRoute<Route>();
  const optional = useOptionalText();
  const lang = useLanguageStore((s) => s.language) || 'en';
  const items = useInventoryStore((s) => s.items);
  const [card, setCard] = useState<ProductCard | null>(null);
  const [failed, setFailed] = useState(false);
  const [home, setHome] = useState<{ count: number; days: number | null; names: string[] } | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    const res = await fetchProduct(params.productKey, lang);
    if (res.ok) setCard(res.data);
    else setFailed(true);
  }, [params.productKey, lang]);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const stock = inStock(items).slice(0, 40);
    if (!stock.length) return setHome(null);
    let live = true;
    void postMatch(stock.map((i) => i.name)).then((res) => {
      if (!live || !res.ok) return;
      const mine = stock.filter((_, j) => res.data.keys[j] === params.productKey);
      const ends = mine.map((i) => daysLeft(i.expiration_date)).filter((d): d is number => d !== null);
      setHome(mine.length ? { count: mine.length, days: ends.length ? Math.min(...ends) : null, names: mine.map((i) => i.name) } : null);
    });
    return () => {
      live = false;
    };
  }, [items, params.productKey]);

  const { tips } = useHoloFindData(true);
  const finds = useMemo(() => {
    const key = stemCanonicalKey(params.productKey);
    return (tips ?? []).filter((tip) => tip.productKeys.some((k) => stemCanonicalKey(k) === key));
  }, [tips, params.productKey]);

  const ripe = useMemo(() => (ripeness as Ripeness[]).find((r) => r.product_key === params.productKey) ?? null, [params.productKey]);
  const fmt = useMemo(() => new Intl.NumberFormat(i18n.language === 'ua' ? 'uk' : i18n.language, { maximumFractionDigits: 1 }), [i18n.language]);

  const back = (
    <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('academy.card.back')} style={[styles.round, { borderColor: colors.cardBorder }]} testID="academy-product-back">
      <Ionicons name="chevron-back" size={22} color={colors.text} />
    </TouchableOpacity>
  );

  if (!card) {
    return (
      <ScreenBackground>
        <SafeAreaView style={[styles.safe, styles.pad]} edges={['top']}>
          <View style={styles.top}>{back}</View>
          {failed ? (
            <View style={styles.center}>
              <Text style={[styles.body, { color: colors.textSecondary }]}>{t('academy.lesson.needs_connection')}</Text>
              <Button title={t('academy.lesson.try_again')} onPress={() => void load()} />
            </View>
          ) : (
            <ActivityIndicator color={colors.deepTurquoise} style={styles.center} />
          )}
        </SafeAreaView>
      </ScreenBackground>
    );
  }

  const soon = home?.days !== null && home?.days !== undefined && home.days <= ENDS_SOON_DAYS;
  const homeText = home
    ? [
        t('academy.atlas.home_count', { count: home.count }),
        soon ? (home.days! <= 0 ? t('academy.cook.ends_today') : home.days === 1 ? t('academy.cook.ends_tomorrow') : t('academy.cook.ends_in', { n: home.days!, count: home.days! })) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;

  const s = card.storage;
  const storeLines = s
    ? [
        s.place ? t(`academy.card.place_${s.place}`) : null,
        s.fridge ? t('academy.card.window_fridge', { window: windowText(t, s.fridge) }) : null,
        s.pantry ? t('academy.card.window_pantry', { window: windowText(t, s.pantry) }) : null,
        s.freezer ? t('academy.card.window_freezer', { window: windowText(t, s.freezer) }) : null,
        optional(s.note_key),
      ].filter((x): x is string => Boolean(x))
    : [];
  const per = card.per_100g;
  const values = per ? NUTRIENTS.filter((n) => per[n] !== null) : [];

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <ScrollView contentContainerStyle={styles.pad}>
          <View style={styles.top}>
            {back}
            <View style={[styles.pill, { backgroundColor: TURQUOISE_TINT }]}>
              <Ionicons name="star-outline" size={14} color={colors.deepTurquoise} />
              <Text style={[styles.pillText, { color: colors.deepTurquoise }]}>{t('academy.atlas.learned')}</Text>
            </View>
          </View>

          <View style={styles.hero}>
            <ProductDisc name={card.name} size={104} />
            <View style={styles.heroText}>
              <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.atlas.card', { n: String(card.number).padStart(2, '0'), category: t(`academy.atlas.cat.${card.chip}`) })}</Text>
              <Text style={[styles.name, { color: colors.text }]} accessibilityRole="header">
                {card.name}
              </Text>
              {homeText ? (
                <View style={[styles.pill, styles.homePill, { backgroundColor: soon ? AMBER_TINT : colors.card, borderColor: soon ? AMBER_BORDER : colors.cardBorder }]} testID="academy-product-home">
                  <Ionicons name="leaf-outline" size={13} color={soon ? colors.warning : colors.textSecondary} />
                  <Text style={[styles.pillText, { color: soon ? colors.warning : colors.textSecondary }]}>{homeText}</Text>
                </View>
              ) : null}
            </View>
          </View>

          {ripe ? (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-product-ripeness">
              <Text style={[styles.label, { color: colors.textTertiary }]}>{t('academy.card.ripeness')}</Text>
              <View style={styles.stages}>
                {ripe.stages.map((st) => (
                  <View key={st.id} style={styles.stage} accessible accessibilityLabel={`${t(st.titleKey)}, ${t(st.hintKey)}`}>
                    <Text style={[styles.stageTitle, { color: colors.text }]}>{t(st.titleKey)}</Text>
                    <Text style={[styles.stageHint, { color: colors.textSecondary }]}>{t(st.hintKey)}</Text>
                  </View>
                ))}
              </View>
              <Text style={[styles.source, { color: colors.textTertiary }]}>{t(ripe.sourceKey)}</Text>
            </View>
          ) : null}

          {storeLines.length ? (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-product-store">
              <Text style={[styles.label, { color: colors.textTertiary }]}>{t('academy.card.store')}</Text>
              <Text style={[styles.body, { color: colors.text }]}>{storeLines.join(' ')}</Text>
              <Text style={[styles.source, { color: colors.textTertiary }]}>{t('academy.source.fsis')}</Text>
            </View>
          ) : null}

          {per && values.length ? (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-product-per100">
              <View style={styles.perTop}>
                <Text style={[styles.label, { color: colors.textTertiary }]}>{t('academy.card.per_100g')}</Text>
                <Text style={[styles.source, styles.perSource, { color: colors.textTertiary }]}>{t('academy.card.fdc')}</Text>
              </View>
              <View style={styles.values}>
                {values.map((n) => {
                  const v = n === 'kcal' ? t('academy.compare.kcal_value', { value: fmt.format(Math.round(per[n]!)) }) : t('academy.compare.grams', { value: fmt.format(per[n]!) });
                  return (
                    <View key={n} style={styles.value} accessible accessibilityLabel={`${t(`academy.card.n_${n}`)}, ${v}`}>
                      <Text style={[styles.valueNum, { color: colors.text }]}>{v}</Text>
                      <Text style={[styles.valueLabel, { color: colors.textSecondary }]}>{t(`academy.card.n_${n}`)}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : null}

          {finds.length ? (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-product-finds">
              <Text style={[styles.label, { color: colors.textTertiary }]}>{t('academy.card.finds')}</Text>
              {finds.map((tip) => (
                <Text key={tip.id} style={[styles.body, { color: colors.text }]}>
                  {tipText(tip, lang)}
                </Text>
              ))}
            </View>
          ) : null}
        </ScrollView>
        {home ? (
          <View style={styles.footer}>
            <Button title={t('academy.card.cook_now')} onPress={() => navigation.navigate('AcademyCook', { productKey: params.productKey, productNames: home.names.slice(0, 1) })} />
          </View>
        ) : null}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  pad: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.xl },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: spacing.sm, marginBottom: spacing.lg },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: borderRadius.round },
  homePill: { borderWidth: 1, alignSelf: 'flex-start', marginTop: spacing.sm },
  pillText: { ...textStyles.caption, fontWeight: '600' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, marginBottom: spacing.lg },
  heroText: { flex: 1 },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  name: { ...textStyles.h1, marginTop: spacing.xs },
  card: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base, marginBottom: spacing.base },
  label: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, marginBottom: spacing.sm },
  body: { ...textStyles.bodyLarge },
  source: { ...textStyles.micro, marginTop: spacing.sm },
  stages: { flexDirection: 'row', gap: spacing.sm },
  stage: { flex: 1, alignItems: 'center' },
  stageTitle: { ...textStyles.body, fontWeight: '600', textAlign: 'center' },
  stageHint: { ...textStyles.caption, textAlign: 'center', marginTop: 2 },
  perTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  perSource: { marginTop: 0 },
  values: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.base },
  value: { minWidth: 56 },
  valueNum: { ...textStyles.bodyLarge, fontWeight: '700' },
  valueLabel: { ...textStyles.caption },
  center: { marginTop: spacing['3xl'], alignItems: 'center', gap: spacing.base },
  footer: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.base, paddingTop: spacing.sm },
});
