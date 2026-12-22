/**
 * Fast healthy food (22 Dec 2026, Mariia): "not fast food — fast healthy food".
 * Every recipe ready in 30 minutes or less, not a dessert, 1–700 kcal per serving.
 * Light Holo lux hero like the other collections, then the same quick chips + filter
 * sheet as the Christmas collection (time, kcal, level, cuisine, course).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { EmptyState, RoundButton, useInsets, useLux } from '@/components/lux/kit';
import { collectionCoverUrl } from '@/recipes/collections';
import { FAST_LIGHT_KCAL, FAST_TIME_STEPS, fetchFastHealthy, roundedCount, type FastRecipe } from '@/recipes/fastHealthy';
import { LEVEL_ORDER } from '@/recipes/christmas';
import { recipeTitle } from '@/utils/recipeTitle';
import { useRecipeNameTranslation } from '@/hooks/useRecipeNameTranslation';
import { RecipePhoto } from '@/components/recipes/RecipePhoto';

const COURSE_ORDER = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
const PAGE = 40;

export default function FastHealthyScreen() {
  const { t } = useTranslation();
  const p = useLux();
  const insets = useInsets();
  const navigation = useNavigation<any>();
  const [rows, setRows] = useState<FastRecipe[] | null>(null);

  useEffect(() => {
    let alive = true;
    fetchFastHealthy()
      .then((r) => alive && setRows(r))
      .catch(() => alive && setRows([]));
    return () => {
      alive = false;
    };
  }, []);

  const [time, setTime] = useState<number | null>(null);
  const [light, setLight] = useState(false);
  const [level, setLevel] = useState<string | null>(null);
  const [cuisine, setCuisine] = useState<string | null>(null);
  const [course, setCourse] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  const levels = useMemo(() => LEVEL_ORDER.filter((l) => (rows ?? []).some((r) => r.difficulty === l)), [rows]);
  const cuisines = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of rows ?? []) if (r.cuisine) n.set(r.cuisine, (n.get(r.cuisine) ?? 0) + 1);
    return [...n.entries()].filter(([, c]) => c >= 3).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, [rows]);
  const courses = useMemo(() => COURSE_ORDER.filter((c) => (rows ?? []).some((r) => r.meal_type === c)), [rows]);
  const visible = useMemo(
    () =>
      (rows ?? []).filter(
        (r) =>
          (!time || r.minutes <= time) &&
          (!light || (r.kcal ?? 0) <= FAST_LIGHT_KCAL) &&
          (!level || r.difficulty === level) &&
          (!cuisine || r.cuisine === cuisine) &&
          (!course || r.meal_type === course),
      ),
    [rows, time, light, level, cuisine, course],
  );
  useEffect(() => setLimit(PAGE), [time, light, level, cuisine, course]);
  const page = useMemo(() => visible.slice(0, limit), [visible, limit]);

  const ids = useMemo(() => page.map((r) => r.id), [page]);
  const titles = useMemo(() => new Map(page.map((r) => [r.id, r.title] as [string, string])), [page]);
  const { getTranslatedRecipeName } = useRecipeNameTranslation(ids, titles);

  const teal = p.teal;
  const active = (time ? 1 : 0) + (light ? 1 : 0) + (level ? 1 : 0) + (cuisine ? 1 : 0) + (course ? 1 : 0);
  const on = (x: boolean) => ({ borderColor: x ? teal : p.cardBorder, backgroundColor: x ? (p.dark ? 'rgba(91,214,201,0.12)' : 'rgba(31,158,147,0.08)') : 'transparent' });
  const clearAll = () => (setTime(null), setLight(false), setLevel(null), setCuisine(null), setCourse(null));

  const [coverFailed, setCoverFailed] = useState(false);
  const own = collectionCoverUrl('fast');
  const cover = !coverFailed && own ? own : rows?.[0]?.image_url ?? null;
  const count = rows?.length ? roundedCount(rows.length) : 0;

  const onScroll = (e: any) => {
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
    if (layoutMeasurement.height + contentOffset.y > contentSize.height - 900 && limit < visible.length) setLimit((n) => n + PAGE);
  };

  const chip = (key: string, label: string, sel: boolean, onPress: () => void) => (
    <Pressable key={key} onPress={onPress} style={[styles.chip, on(sel)]} accessibilityRole="button" accessibilityState={{ selected: sel }} testID={`fast-${key}`}>
      <Text style={[styles.chipText, { color: sel ? teal : p.ink }]}>{label}</Text>
    </Pressable>
  );
  const upTo = (m: number) => t('fast.upto', { count: m });

  return (
    <View style={{ flex: 1 }} testID="fast-healthy">
      <ScreenBackground>
        <ScrollView
          contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 120 + insets.bottom }}
          showsVerticalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={200}
        >
          <View style={styles.header}>
            <RoundButton icon="back" label={t('common.back')} onPress={() => navigation.goBack()} testID="fast-back" />
          </View>

          <View style={[styles.hero, { borderColor: p.dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.06)', backgroundColor: p.dark ? '#151918' : '#EFECE5' }]} testID="fast-hero">
            {cover ? (
              <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={150} onError={() => setCoverFailed(true)} accessibilityIgnoresInvertColors />
            ) : null}
            <LinearGradient colors={['rgba(8,10,10,0)', 'rgba(8,10,10,0.38)', 'rgba(8,10,10,0.92)']} locations={[0.25, 0.5, 1]} style={StyleSheet.absoluteFill} />
            <View style={styles.heroText}>
              <Text style={[styles.eyebrow, { color: '#9FEBE2' }]}>{t('collections.eyebrow').toUpperCase()}</Text>
              <Text style={styles.strike}>{t('fast.not')}</Text>
              <Text style={[styles.title, { color: '#FFFFFF' }]}>{t('collections.fast.title')}</Text>
              <Text style={[styles.line, { color: 'rgba(255,255,255,0.86)' }]}>{count ? t('collections.fast.line', { count }) : t('collections.fast.line_nocount')}</Text>
            </View>
          </View>

          {rows === null ? (
            <ActivityIndicator color={p.teal} style={{ marginTop: 40 }} />
          ) : rows.length === 0 ? (
            <EmptyState icon="gift" title={t('collections.empty')} testID="fast-empty" />
          ) : (
            <>
              <View style={styles.toolbar} testID="fast-toolbar">
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quick} style={{ flex: 1 }}>
                  {chip('all', t('christmas.all'), active === 0, clearAll)}
                  {FAST_TIME_STEPS.map((m) => chip(`time-${m}`, upTo(m), time === m, () => setTime(time === m ? null : m)))}
                  {chip('light', t('fast.light', { count: FAST_LIGHT_KCAL }), light, () => setLight(!light))}
                </ScrollView>
                <Pressable onPress={() => setSheet(true)} style={[styles.filterBtn, { borderColor: p.cardBorder, backgroundColor: p.dark ? 'rgba(255,255,255,0.04)' : '#FFFFFF' }]} accessibilityRole="button" accessibilityLabel={t('christmas.filters')} testID="fast-filter-open">
                  <Ionicons name="options-outline" size={19} color={p.ink} />
                  {active ? (
                    <View style={[styles.badge, { backgroundColor: teal }]}>
                      <Text style={styles.badgeText}>{active}</Text>
                    </View>
                  ) : null}
                </Pressable>
              </View>

              <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
                <Pressable style={styles.scrim} onPress={() => setSheet(false)} accessibilityRole="button" accessibilityLabel={t('common.close')} testID="fast-sheet-scrim" />
                <View style={[styles.sheet, { backgroundColor: p.dark ? '#141A19' : '#FFFFFF', borderColor: p.dark ? 'rgba(91,214,201,0.25)' : 'transparent', paddingBottom: insets.bottom + 18 }]} testID="fast-sheet">
                  <View style={styles.grab} />
                  <Text style={[styles.sheetTitle, { color: p.ink }]}>{t('christmas.filters')}</Text>
                  <Text style={[styles.group, { color: p.muted }]}>{t('fast.group_time').toUpperCase()}</Text>
                  <View style={styles.wrap}>
                    {chip('s-time-all', t('fast.any_time'), time === null, () => setTime(null))}
                    {FAST_TIME_STEPS.map((m) => chip(`s-time-${m}`, upTo(m), time === m, () => setTime(m)))}
                  </View>
                  <Text style={[styles.group, { color: p.muted }]}>{t('fast.group_kcal').toUpperCase()}</Text>
                  <View style={styles.wrap}>
                    {chip('s-kcal-all', t('fast.any_kcal'), !light, () => setLight(false))}
                    {chip('s-kcal-light', t('fast.light', { count: FAST_LIGHT_KCAL }), light, () => setLight(true))}
                  </View>
                  {levels.length > 1 ? (
                    <>
                      <Text style={[styles.group, { color: p.muted }]}>{t('christmas.group.level').toUpperCase()}</Text>
                      <View style={styles.wrap}>
                        {[null, ...levels].map((l) => chip(`s-level-${l ?? 'all'}`, l ? t(`christmas.level.${l}`) : t('christmas.all_levels'), level === l, () => setLevel(l)))}
                      </View>
                    </>
                  ) : null}
                  {courses.length > 1 ? (
                    <>
                      <Text style={[styles.group, { color: p.muted }]}>{t('christmas.group.course').toUpperCase()}</Text>
                      <View style={styles.wrap}>
                        {[null, ...courses].map((c) => chip(`s-course-${c ?? 'all'}`, c ? t(`fast.course.${c}`) : t('christmas.all'), course === c, () => setCourse(c)))}
                      </View>
                    </>
                  ) : null}
                  {cuisines.length > 1 ? (
                    <>
                      <Text style={[styles.group, { color: p.muted }]}>{t('christmas.group.cuisine').toUpperCase()}</Text>
                      <ScrollView style={{ maxHeight: 150 }} showsVerticalScrollIndicator={false}>
                        <View style={styles.wrap}>
                          {[null, ...cuisines].map((c) => chip(`s-cuisine-${c ?? 'all'}`, c ? t(`christmas.cuisine.${c}`, { defaultValue: c.charAt(0).toUpperCase() + c.slice(1) }) : t('christmas.all_cuisines'), cuisine === c, () => setCuisine(c)))}
                        </View>
                      </ScrollView>
                    </>
                  ) : null}
                  <Pressable onPress={() => setSheet(false)} style={[styles.cta, { backgroundColor: teal }]} accessibilityRole="button" testID="fast-sheet-show">
                    <Text style={styles.ctaText}>{t('christmas.show', { count: visible.length })}</Text>
                  </Pressable>
                  {active ? (
                    <Pressable onPress={clearAll} style={styles.reset} accessibilityRole="button" testID="fast-sheet-reset">
                      <Text style={[styles.resetText, { color: p.muted }]}>{t('christmas.reset')}</Text>
                    </Pressable>
                  ) : null}
                </View>
              </Modal>

              {visible.length === 0 ? (
                <EmptyState icon="search" title={t('fast.none')} testID="fast-none" />
              ) : (
                <View style={styles.grid}>
                  {page.map((r) => (
                    <Pressable
                      key={r.id}
                      style={styles.cell}
                      onPress={() => navigation.navigate('RecipeDetail', { recipeId: r.id, source: 'collection:fast' })}
                      accessibilityRole="button"
                      testID={`fast-${r.id}`}
                    >
                      <RecipePhoto id={r.id} url={r.image_url} style={[styles.img, { backgroundColor: p.dark ? '#151918' : '#EFECE5' }]} />
                      <View style={[styles.timeTag, p.dark && styles.timeTagDark]}>
                        <Ionicons name="time-outline" size={11} color={p.dark ? '#9FEBE2' : '#1F9E93'} />
                        <Text style={[styles.timeText, { color: p.dark ? '#9FEBE2' : '#1F9E93' }]}>{t('itemV2.minutes', { count: r.minutes })}</Text>
                      </View>
                      <Text style={[styles.name, { color: p.ink }]} numberOfLines={2}>
                        {getTranslatedRecipeName(r.id, recipeTitle(r.title))}
                      </Text>
                      <Text style={[styles.meta, { color: p.muted }]} numberOfLines={1}>
                        {[r.kcal ? `${r.kcal} ${t('collections.kcal')}` : null, r.difficulty ? t(`christmas.level.${r.difficulty}`) : null].filter(Boolean).join(' · ')}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {limit < visible.length ? <ActivityIndicator color={p.teal} style={{ marginTop: 24 }} /> : null}
            </>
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
  strike: { fontSize: 15, fontWeight: '500', color: 'rgba(255,255,255,0.55)', textDecorationLine: 'line-through', marginTop: 10 },
  title: { fontSize: 30, fontWeight: '600', letterSpacing: -0.6, marginTop: 2 },
  line: { fontSize: 14, lineHeight: 19, marginTop: 6 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, marginTop: 18 },
  quick: { gap: 8, paddingRight: 8 },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  chipText: { fontSize: 13, fontWeight: '500' },
  filterBtn: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  badgeText: { fontSize: 10.5, fontWeight: '700', color: '#FFFFFF' },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1, paddingHorizontal: 20, paddingTop: 10 },
  grab: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 14, backgroundColor: 'rgba(127,127,127,0.35)' },
  sheetTitle: { fontSize: 19, fontWeight: '600', marginBottom: 6 },
  group: { fontSize: 10.5, letterSpacing: 2, fontWeight: '600', marginTop: 14, marginBottom: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cta: { marginTop: 22, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  reset: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 20 },
  resetText: { fontSize: 13.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, marginTop: 16, gap: 12 },
  cell: { width: '47.5%' },
  img: { width: '100%', aspectRatio: 1.32, borderRadius: 20 },
  timeTag: { position: 'absolute', left: 10, top: 10, flexDirection: 'row', alignItems: 'center', gap: 4, height: 24, paddingHorizontal: 9, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.9)' },
  timeTagDark: { backgroundColor: 'rgba(12,16,15,0.75)', borderWidth: 1, borderColor: 'rgba(91,214,201,0.35)' },
  timeText: { fontSize: 11, fontWeight: '600' },
  name: { fontSize: 15, fontWeight: '500', marginTop: 10 },
  meta: { fontSize: 12, marginTop: 3 },
});
