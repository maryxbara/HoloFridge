/**
 * Holo Christmas collection (17 Nov 2026; 24 Nov: Mariia — tappable before
 * December too, in the light lux look). From 1 December to 6 January every
 * recipe opens. Before that the whole winter table is on show — photos,
 * names, times — behind a soft lock, with the countdown on top: a preview to
 * look forward to, nothing to cook yet.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { EmptyState, RoundButton, useInsets, useLux } from '@/components/lux/kit';
import { LEVEL_ORDER, christmasPhase, fetchChristmasRecipes, type ChristmasPhase, type ChristmasRecipe } from '@/recipes/christmas';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { recipeTitle } from '@/utils/recipeTitle';
import { useRecipeNameTranslation } from '@/hooks/useRecipeNameTranslation';
import { RecipePhoto } from '@/components/recipes/RecipePhoto';
import { festiveColors, GoldTree, VELVET, VelvetBackdrop } from '@/components/recipes/FestiveWinter';

/** Course groups for the sheet, from recipes_core.meal_type. */
const COURSE_ORDER = ['main', 'starter', 'dessert', 'drink'] as const;
function courseOf(r: ChristmasRecipe): string {
  const m = r.meal_type ?? '';
  if (m === 'dessert') return 'dessert';
  if (m === 'snack') return r.title.toLowerCase().match(/cider|punch|ponche|uzvar|compote/) ? 'drink' : 'starter';
  if (m === 'lunch') return 'starter';
  return 'main';
}

const ART = require('@/assets/holo/holo_winter.png');

export default function ChristmasRecipesScreen() {
  const { t } = useTranslation();
  const p = useLux();
  const insets = useInsets();
  const navigation = useNavigation<any>();
  const [phase, setPhase] = useState<ChristmasPhase>(() => christmasPhase());
  const open = phase.kind === 'open';
  const [rows, setRows] = useState<ChristmasRecipe[] | null>(null);
  const [heroH, setHeroH] = useState(240);

  useEffect(() => {
    const id = setInterval(() => setPhase(christmasPhase()), 30_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    let alive = true;
    fetchChristmasRecipes()
      .then((r) => alive && setRows(r))
      .catch(() => alive && setRows([]));
    return () => {
      alive = false;
    };
  }, []);

  // 24 Nov 2026 (Mariia): sort the winter table by level and by cuisine.
  const [level, setLevel] = useState<string | null>(null);
  const [cuisine, setCuisine] = useState<string | null>(null);
  const cuisines = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of rows ?? []) if (r.cuisine) n.set(r.cuisine, (n.get(r.cuisine) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  }, [rows]);
  const levels = useMemo(() => LEVEL_ORDER.filter((l) => (rows ?? []).some((r) => r.difficulty === l)), [rows]);
  const shown = useMemo(
    () =>
      (rows ?? [])
        .filter((r) => (!level || r.difficulty === level) && (!cuisine || r.cuisine === cuisine))
        .sort((a, b) => LEVEL_ORDER.indexOf(a.difficulty ?? 'medium') - LEVEL_ORDER.indexOf(b.difficulty ?? 'medium')),
    [rows, level, cuisine],
  );
  const ids = useMemo(() => (rows ?? []).map((r) => r.id), [rows]);
  // 24 Nov 2026: the winter recipes have no translation rows yet, so the titles resolve by name (recipe_name_translations).
  const titles = useMemo(() => new Map((rows ?? []).map((r) => [r.id, r.title] as [string, string])), [rows]);
  const { getTranslatedRecipeName } = useRecipeNameTranslation(ids, titles);
  const countdown =
    phase.kind === 'soon'
      ? `${phase.days} ${t('christmas.days', { count: phase.days })} · ${phase.hours} ${t('christmas.hours', { count: phase.hours })} · ${phase.minutes} ${t('christmas.minutes', { count: phase.minutes })}`
      : '';
  // 24 Nov 2026 (Mariia approved the design): festive red-and-green, gold in dark; Holo stays.
  const fc = festiveColors(p.dark);
  const teal = fc.accent;
  const GOLD_SOFT = fc.accentSoft;
  const [sheet, setSheet] = useState(false);
  const [course, setCourse] = useState<string | null>(null);
  const courses = useMemo(() => COURSE_ORDER.filter((c) => (rows ?? []).some((r) => courseOf(r) === c)), [rows]);
  const active = (level ? 1 : 0) + (cuisine ? 1 : 0) + (course ? 1 : 0);
  const visible = useMemo(() => shown.filter((r) => !course || courseOf(r) === course), [shown, course]);
  const on = (x: boolean) => ({ borderColor: x ? teal : p.cardBorder, backgroundColor: x ? (p.dark ? 'rgba(217,192,138,0.14)' : 'rgba(158,43,43,0.08)') : 'transparent' });

  return (
    <View style={{ flex: 1 }} testID="christmas-recipes">
      <ScreenBackground>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 120 + insets.bottom }} showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <RoundButton icon="back" label={t('common.back')} onPress={() => navigation.goBack()} testID="christmas-back" />
          </View>

          {/* 24 Nov 2026 (Mariia picked A1): pine velvet hero, tree beside Holo, the pill on its own line. */}
          <View style={[styles.hero, { borderColor: VELVET.border }]} onLayout={(e) => setHeroH(e.nativeEvent.layout.height)}>
            <VelvetBackdrop height={heroH} glow={{ left: 120, top: heroH - 230, size: 240 }} />
            <GoldTree size={112} style={{ right: 108, bottom: 14 }} />
            <Image source={ART} style={styles.art} resizeMode="contain" />
            <Text style={[styles.eyebrow, { color: VELVET.accent }]}>{t('christmas.eyebrow').toUpperCase()}</Text>
            <Text style={[styles.title, { color: VELVET.ink }]}>{t('christmas.title')}</Text>
            <Text style={[styles.line, { color: VELVET.muted }]}>{rows?.length ? t('christmas.recipes', { count: rows.length }) : t('christmas.sub')}</Text>
            {open ? null : (
              <>
                <View style={[styles.pill, { borderColor: VELVET.pillBorder, backgroundColor: VELVET.pillBg }]} testID="christmas-countdown">
                  <Text style={[styles.pillText, { color: VELVET.accentSoft }]}>{countdown}</Text>
                </View>
              </>
            )}
          </View>

          {rows === null ? (
            <ActivityIndicator color={p.teal} style={{ marginTop: 40 }} />
          ) : rows.length === 0 ? (
            <EmptyState icon="gift" title={t('christmas.empty')} testID="christmas-empty" />
          ) : (
            <>
            <View style={styles.toolbar} testID="christmas-toolbar">
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quick} style={{ flex: 1 }}>
                {active === 0 ? (
                  <>
                    {[null, 'easy', 'dessert'].map((q) => {
                      const sel = q === null ? !level && !course : q === 'easy' ? level === 'easy' : course === 'dessert';
                      return (
                        <Pressable key={q ?? 'all'} onPress={() => (q === null ? (setLevel(null), setCourse(null)) : q === 'easy' ? setLevel(level === 'easy' ? null : 'easy') : setCourse(course === 'dessert' ? null : 'dessert'))} style={[styles.chip, on(sel)]} accessibilityRole="button" accessibilityState={{ selected: sel }} testID={`christmas-quick-${q ?? 'all'}`}>
                          <Text style={[styles.chipText, { color: sel ? teal : p.ink }]}>{q === null ? t('christmas.all') : q === 'easy' ? t('christmas.level.easy') : t('christmas.course.dessert')}</Text>
                        </Pressable>
                      );
                    })}
                  </>
                ) : (
                  [level ? { k: 'level', label: t(`christmas.level.${level}`), clear: () => setLevel(null) } : null, cuisine ? { k: 'cuisine', label: t(`christmas.cuisine.${cuisine}`, { defaultValue: cuisine }), clear: () => setCuisine(null) } : null, course ? { k: 'course', label: t(`christmas.course.${course}`), clear: () => setCourse(null) } : null]
                    .filter(Boolean)
                    .map((x) => (
                      <Pressable key={x!.k} onPress={x!.clear} style={[styles.chip, on(true), styles.chipRow]} accessibilityRole="button" accessibilityLabel={`${x!.label}, ${t('christmas.remove')}`} testID={`christmas-active-${x!.k}`}>
                        <Text style={[styles.chipText, { color: teal }]}>{x!.label}</Text>
                        <Ionicons name="close" size={13} color={teal} />
                      </Pressable>
                    ))
                )}
              </ScrollView>
              <Pressable onPress={() => setSheet(true)} style={[styles.filterBtn, { borderColor: p.cardBorder, backgroundColor: p.dark ? 'rgba(255,255,255,0.04)' : '#FFFFFF' }]} accessibilityRole="button" accessibilityLabel={t('christmas.filters')} testID="christmas-filter-open">
                <Ionicons name="options-outline" size={19} color={p.dark ? fc.accentSoft : p.ink} />
                {active ? (
                  <View style={[styles.badge, { backgroundColor: p.dark ? fc.accent : fc.accent }]}>
                    <Text style={[styles.badgeText, { color: p.dark ? '#1A1610' : '#FFFFFF' }]}>{active}</Text>
                  </View>
                ) : null}
              </Pressable>
            </View>

            <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
              <Pressable style={styles.scrim} onPress={() => setSheet(false)} accessibilityRole="button" accessibilityLabel={t('common.close')} testID="christmas-sheet-scrim" />
              <View style={[styles.sheet, { backgroundColor: p.dark ? '#15201B' : '#FFFDF8', borderColor: p.dark ? 'rgba(217,192,138,0.3)' : 'transparent', paddingBottom: insets.bottom + 18 }]} testID="christmas-sheet">
                <View style={styles.grab} />
                <Text style={[styles.sheetTitle, { color: fc.ink }]}>{t('christmas.filters')}</Text>
                <Text style={[styles.group, { color: fc.muted }]}>{t('christmas.group.level').toUpperCase()}</Text>
                <View style={styles.wrap}>
                  {[null, ...levels].map((l) => (
                    <Pressable key={l ?? 'all'} onPress={() => setLevel(l)} style={[styles.chip, on(level === l)]} accessibilityRole="button" accessibilityState={{ selected: level === l }} testID={`christmas-level-${l ?? 'all'}`}>
                      <Text style={[styles.chipText, { color: level === l ? teal : p.ink }]}>{l ? t(`christmas.level.${l}`) : t('christmas.all_levels')}</Text>
                    </Pressable>
                  ))}
                </View>
                {cuisines.length > 1 ? (
                  <>
                    <Text style={[styles.group, { color: fc.muted }]}>{t('christmas.group.cuisine').toUpperCase()}</Text>
                    <View style={styles.wrap}>
                      {[null, ...cuisines].map((c) => (
                        <Pressable key={c ?? 'all'} onPress={() => setCuisine(c)} style={[styles.chip, on(cuisine === c)]} accessibilityRole="button" accessibilityState={{ selected: cuisine === c }} testID={`christmas-cuisine-${c ?? 'all'}`}>
                          <Text style={[styles.chipText, { color: cuisine === c ? teal : p.ink }]}>{c ? t(`christmas.cuisine.${c}`, { defaultValue: c }) : t('christmas.all_cuisines')}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                ) : null}
                {courses.length > 1 ? (
                  <>
                    <Text style={[styles.group, { color: fc.muted }]}>{t('christmas.group.course').toUpperCase()}</Text>
                    <View style={styles.wrap}>
                      {[null, ...courses].map((c) => (
                        <Pressable key={c ?? 'all'} onPress={() => setCourse(c)} style={[styles.chip, on(course === c)]} accessibilityRole="button" accessibilityState={{ selected: course === c }} testID={`christmas-course-${c ?? 'all'}`}>
                          <Text style={[styles.chipText, { color: course === c ? teal : p.ink }]}>{c ? t(`christmas.course.${c}`) : t('christmas.all')}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                ) : null}
                <Pressable onPress={() => setSheet(false)} style={[styles.cta, { backgroundColor: fc.accent }]} accessibilityRole="button" testID="christmas-sheet-show">
                  <Text style={[styles.ctaText, { color: p.dark ? '#1A1610' : '#FFFFFF' }]}>{t('christmas.show', { count: visible.length })}</Text>
                </Pressable>
                {active ? (
                  <Pressable onPress={() => (setLevel(null), setCuisine(null), setCourse(null))} style={styles.reset} accessibilityRole="button" testID="christmas-sheet-reset">
                    <Text style={[styles.resetText, { color: fc.muted }]}>{t('christmas.reset')}</Text>
                  </Pressable>
                ) : null}
              </View>
            </Modal>

            <View style={styles.grid}>
              {visible.map((r) => {
                const minutes = (r.prep_time ?? 0) + (r.cook_time ?? 0);
                return (
                  <Pressable
                    key={r.id}
                    style={styles.cell}
                    disabled={!open}
                    onPress={() => navigation.navigate('RecipeDetail', { recipeId: r.id, source: 'christmas' })}
                    accessibilityRole={open ? 'button' : 'text'}
                    accessibilityState={{ disabled: !open }}
                    testID={`christmas-${r.id}`}
                  >
                    <View>
                      <RecipePhoto id={r.id} url={r.image_url} style={[styles.img, { backgroundColor: p.dark ? '#151918' : '#EFECE5' }]} />
                      {open ? null : (
                        <View style={[styles.lock, p.dark && styles.lockDark]} testID={`christmas-${r.id}-locked`}>
                          <Ionicons name="lock-closed" size={11} color={p.dark ? GOLD_SOFT : fc.accent} />
                          <Text style={[styles.lockText, { color: p.dark ? GOLD_SOFT : fc.accent }]}>{t('christmas.lock')}</Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.name, { color: p.ink }]} numberOfLines={2}>
                      {getTranslatedRecipeName(r.id, recipeTitle(r.title))}
                    </Text>
                    <Text style={[styles.meta, { color: p.muted }]} numberOfLines={1}>
                      {[minutes > 0 ? t('itemV2.minutes', { count: minutes }) : null, r.difficulty ? t(`christmas.level.${r.difficulty}`) : null, r.cuisine ? t(`christmas.cuisine.${r.cuisine}`, { defaultValue: r.cuisine }) : null].filter(Boolean).join(' · ')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            </>
          )}
        </ScrollView>
      </ScreenBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 12 },
  hero: { marginHorizontal: 16, borderRadius: 28, borderWidth: 1, overflow: 'hidden', padding: 22, paddingRight: 210, minHeight: 250 },
  art: { position: 'absolute', right: -6, bottom: -6, width: 132, height: 170 },
  eyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600' },
  title: { fontSize: 28, fontWeight: '600', letterSpacing: -0.5, marginTop: 8 },
  line: { fontSize: 14, marginTop: 6 },
  pill: { alignSelf: 'flex-start', marginTop: 18, paddingHorizontal: 14, height: 34, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  pillText: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  note: { fontSize: 12.5, lineHeight: 17, marginTop: 10 },
  chips: { paddingHorizontal: 16, gap: 8, marginTop: 18 },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  chipText: { fontSize: 13, fontWeight: '500' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 16, marginTop: 18 },
  quick: { gap: 8, paddingRight: 8 },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  filterBtn: { width: 42, height: 42, borderRadius: 21, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  badgeText: { fontSize: 10.5, fontWeight: '700' },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1, paddingHorizontal: 20, paddingTop: 10 },
  grab: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 14, backgroundColor: 'rgba(127,127,127,0.35)' },
  sheetTitle: { fontSize: 19, fontWeight: '600', marginBottom: 6 },
  group: { fontSize: 10.5, letterSpacing: 2, fontWeight: '600', marginTop: 14, marginBottom: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cta: { marginTop: 22, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontSize: 15, fontWeight: '600' },
  reset: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 20 },
  resetText: { fontSize: 13.5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, marginTop: 16, gap: 12 },
  cell: { width: '47.5%' },
  img: { width: '100%', aspectRatio: 1.32, borderRadius: 20 },
  lock: { position: 'absolute', left: 10, top: 10, flexDirection: 'row', alignItems: 'center', gap: 5, height: 24, paddingHorizontal: 9, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.88)' },
  lockText: { fontSize: 11, fontWeight: '600', color: '#1F9E93' },
  lockDark: { backgroundColor: 'rgba(20,18,13,0.72)', borderWidth: 1, borderColor: 'rgba(217,192,138,0.45)' },
  name: { fontSize: 15, fontWeight: '500', marginTop: 10 },
  meta: { fontSize: 12, marginTop: 3 },
});
