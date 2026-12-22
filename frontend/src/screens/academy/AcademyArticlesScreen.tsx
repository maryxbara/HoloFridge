/**
 * One section of the knowledge layer, card by card (23 Nov 2026): cover,
 * title, the lead line, "The point" (3–5 bullets), "Apply it" (2–4 steps),
 * "Important" when the card has one, the action button (a bridge route, the
 * recipes page with a filter, or the list), the sources line, and Next.
 * Cards flagged hide_when_kcal_off are skipped when the profile has kcal off.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useLux } from '@/components/lux/kit';
import { V3Back, V3LoadFailed } from '@/screens/academy/AcademyTracksScreen';
import { openBridge } from '@/academy/v3/bridge';
import { enrichForRecipeSearch } from '@/utils/productDetection';
import { fetchArticles, fetchKnowledgeDone, FINAL_TEST, pick, type Article } from '@/academy/articles/api';
import { Ionicons } from '@expo/vector-icons';
import type { RootStackParamList } from '@/navigation/types';
import { coverFor } from '@/academy/articles/covers';

type Route = RouteProp<RootStackParamList, 'AcademyArticles'>;
const HOLO_HAPPY = require('@/assets/holo/poses/holo_happy.png');

export const AcademyArticlesScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const navigation = useNavigation<any>();
  const { params } = useRoute<Route>();
  const [articles, setArticles] = useState<Article[] | null>(null);
  const [i, setI] = useState(0);
  const [failed, setFailed] = useState(false);
  const lang = i18n.language;

  const load = useCallback(async () => {
    setFailed(false);
    const a = await fetchArticles(params.sectionKey);
    if (!a.length) setFailed(true);
    setArticles(a);
    setI(0);
  }, [params.sectionKey]);
  useEffect(() => {
    void load();
  }, [load]);
  const [done, setDone] = useState<Set<string>>(new Set());
  useFocusEffect(
    useCallback(() => {
      void fetchKnowledgeDone().then((r) => {
        if (!r.ok) return;
        setDone(new Set(r.data.slugs));
        setFinalPassed((r.data.finals ?? []).includes(params.sectionKey));
      });
    }, [params.sectionKey]),
  );
  const [finalPassed, setFinalPassed] = useState(false);
  const gameCards = (articles ?? []).filter((x) => (x.game?.questions?.length ?? 0) > 0).length;

  const a = articles?.[i] ?? null;
  const total = articles?.length ?? 0;
  const last = i >= total - 1;
  const cover = useMemo(() => (a ? coverFor(a.section_key, a.cover_url) : null), [a]);

  const act = () => {
    if (!a) return;
    const { kind, route, filter } = a.action;
    // 25 Nov 2026: Holo waits on the opened page and brings you back to this card when it's done.
    if (kind === 'route' && route && openBridge(navigation, route, { action: pick(a.action.label, lang), lessonId: null, back: { screen: 'AcademyArticles', params: { ...params } } })) return;
    if (kind === 'recipes' || kind === 'filter') {
      // "ingredient:bread" → the recipes that use bread, the same search a product's "Recipes" opens.
      const ingredient = filter?.startsWith('ingredient:') ? filter.slice('ingredient:'.length).replace(/_/g, ' ') : null;
      navigation.popTo('Main', { screen: 'Recipes', params: ingredient ? { selectedItems: enrichForRecipeSearch([ingredient]) } : undefined });
      return;
    }
    if (kind === 'list') navigation.popTo('Main', { screen: 'ShoppingList' });
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScrollView contentContainerStyle={styles.scroll} testID="academy-articles">
          <View style={styles.top}>
            <V3Back testID="academy-articles-back" />
            {total > 0 ? <Text style={[styles.count, { color: p.muted }]}>{t('academy.knowledge.count', { n: i + 1, total })}</Text> : null}
          </View>
          {articles === null ? (
            <ActivityIndicator color={p.teal} style={styles.spinner} />
          ) : failed || !a ? (
            <V3LoadFailed onRetry={load} />
          ) : (
            <View style={[styles.card, { backgroundColor: p.card, borderColor: p.cardBorder }]} testID={`academy-article-${a.slug}`}>
              {cover ? <Image source={cover} style={styles.cover} contentFit="cover" transition={200} accessibilityIgnoresInvertColors /> : null}
              <Text style={[styles.eyebrow, { color: p.tealSoft }]}>
                {/* 24 Nov 2026 (Mariia): full courses — 12 cards in three chapters of four. */}
                {total >= 12 ? t('academy.knowledge.chapter', { n: Math.min(3, Math.floor(i / 4) + 1), name: t(`academy.knowledge.chapter_name.${Math.min(3, Math.floor(i / 4) + 1)}`) }) : params.title}
              </Text>
              <Text style={[styles.title, { color: p.ink }]}>{pick(a.title, lang)}</Text>
              <Text style={[styles.lead, { color: p.soft }]}>{pick(a.body.lead, lang)}</Text>

              <Text style={[styles.h, { color: p.faint }]}>{t('academy.knowledge.point')}</Text>
              {a.body.point.map((x, k) => (
                <View key={k} style={styles.bullet}>
                  <View style={[styles.dot, { backgroundColor: p.teal }]} />
                  <Text style={[styles.text, { color: p.ink }]}>{pick(x, lang)}</Text>
                </View>
              ))}

              <Text style={[styles.h, { color: p.faint }]}>{t('academy.knowledge.apply')}</Text>
              {a.body.apply.map((x, k) => (
                <View key={k} style={styles.bullet}>
                  <View style={[styles.num, { borderColor: p.holoRing, backgroundColor: p.holoBg }]}>
                    <Text style={[styles.numText, { color: p.teal }]}>{k + 1}</Text>
                  </View>
                  <Text style={[styles.text, { color: p.ink }]}>{pick(x, lang)}</Text>
                </View>
              ))}

              {a.body.important ? (
                <View style={[styles.important, { borderColor: p.cardBorder }]}>
                  <Text style={[styles.h, { color: p.faint, marginTop: 0 }]}>{t('academy.knowledge.important')}</Text>
                  <Text style={[styles.text, { color: p.ink }]}>{pick(a.body.important, lang)}</Text>
                </View>
              ) : null}

              <View style={styles.actions}>
                <View style={styles.primary}>
                  <Button title={pick(a.action.label, lang)} onPress={act} />
                </View>
                <Button title={last ? t('academy.knowledge.done') : t('academy.knowledge.next')} variant="secondary" onPress={() => (last ? navigation.goBack() : setI((v) => v + 1))} />
              </View>

              {a.game?.questions?.length ? (
                <Pressable
                  onPress={() => navigation.navigate('AcademyKnowledgeGame', { sectionKey: params.sectionKey, title: params.title, slug: a.slug })}
                  style={[styles.game, { borderColor: p.holoRing, backgroundColor: p.holoBg }]}
                  accessibilityRole="button"
                  testID={`academy-article-${a.slug}-game`}
                >
                  <Image source={HOLO_HAPPY} style={styles.gameHolo} contentFit="contain" accessibilityIgnoresInvertColors />
                  <View style={styles.gameText}>
                    <Text style={[styles.gameTitle, { color: p.ink }]}>{done.has(a.slug) ? t('academy.game.again') : t('academy.game.check')}</Text>
                    <Text style={[styles.gameSub, { color: p.tealSoft }]}>{done.has(a.slug) ? t('academy.game.cleared') : t('academy.game.up_to', { xp: 16 })}</Text>
                  </View>
                  <Ionicons name={done.has(a.slug) ? 'checkmark-circle' : 'play-circle'} size={28} color={p.teal} />
                </Pressable>
              ) : null}

              {last && gameCards >= 3 ? (
                <Pressable
                  onPress={() => navigation.navigate('AcademyKnowledgeGame', { sectionKey: params.sectionKey, title: params.title, final: true })}
                  style={[styles.game, styles.final, { borderColor: 'rgba(217,192,138,0.55)', backgroundColor: p.holoBg }]}
                  accessibilityRole="button"
                  testID="academy-articles-final"
                >
                  <Ionicons name={finalPassed ? 'ribbon' : 'ribbon-outline'} size={26} color="#C9A967" />
                  <View style={styles.gameText}>
                    <Text style={[styles.gameTitle, { color: p.ink }]}>{finalPassed ? t('academy.final.passed_row') : t('academy.final.row')}</Text>
                    <Text style={[styles.gameSub, { color: '#C9A967' }]}>
                      {finalPassed ? t('academy.final.passed_sub') : t('academy.final.row_sub', { count: FINAL_TEST.questions, pass: FINAL_TEST.pass, xp: FINAL_TEST.xp })}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={22} color="#C9A967" />
                </Pressable>
              ) : null}

              {a.sources.length ? (
                <Text style={[styles.sources, { color: p.faint }]}>
                  {t('academy.knowledge.sources')}:{' '}
                  {a.sources.map((s, k) => (
                    <Text key={k} onPress={s.url ? () => void Linking.openURL(s.url!) : undefined} style={s.url ? { textDecorationLine: 'underline' } : undefined}>
                      {s.title}
                      {k < a.sources.length - 1 ? ' · ' : ''}
                    </Text>
                  ))}
                </Text>
              ) : null}
            </View>
          )}
          {!a ? null : (
            <Pressable onPress={() => setI((v) => Math.max(0, v - 1))} disabled={i === 0} style={styles.prev} accessibilityRole="button">
              <Text style={[styles.prevText, { color: i === 0 ? p.dim : p.muted }]}>{t('academy.knowledge.prev')}</Text>
            </Pressable>
          )}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  final: { marginTop: 12 },
  scroll: { paddingHorizontal: 16, paddingBottom: 120 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, marginBottom: 14, paddingHorizontal: 4 },
  count: { fontSize: 13, fontWeight: '500' },
  spinner: { marginTop: 40 },
  card: { borderRadius: 28, borderWidth: 1, padding: 16, paddingBottom: 20 },
  cover: { width: '100%', aspectRatio: 358 / 180, borderRadius: 18, backgroundColor: 'rgba(127,127,127,0.12)', marginBottom: 16 },
  eyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600', textTransform: 'uppercase' },
  title: { fontSize: 26, lineHeight: 31, fontWeight: '600', letterSpacing: -0.5, marginTop: 6 },
  lead: { fontSize: 16, lineHeight: 23, marginTop: 8 },
  h: { fontSize: 12, letterSpacing: 1.8, fontWeight: '600', textTransform: 'uppercase', marginTop: 20, marginBottom: 8 },
  bullet: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 9 },
  num: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  numText: { fontSize: 11, fontWeight: '700' },
  text: { flex: 1, fontSize: 15.5, lineHeight: 22 },
  important: { marginTop: 18, padding: 14, borderRadius: 16, borderWidth: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 22 },
  primary: { flex: 1 },
  sources: { fontSize: 11.5, lineHeight: 17, marginTop: 14 },
  game: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, borderWidth: 1, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14 },
  gameHolo: { width: 44, height: 44 },
  gameText: { flex: 1, minWidth: 0 },
  gameTitle: { fontSize: 16, fontWeight: '600' },
  gameSub: { fontSize: 13, marginTop: 2, fontWeight: '500' },
  prev: { alignSelf: 'center', paddingVertical: 14 },
  prevText: { fontSize: 14, fontWeight: '500' },
});
