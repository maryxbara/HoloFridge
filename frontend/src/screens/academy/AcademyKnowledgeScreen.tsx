/**
 * Holo Academy — the knowledge layer's front page (23 Nov 2026): the 24
 * sections in their 7 blocks, each with its cover and the number of cards it
 * has. A section with no published cards shows "Soon" and does not open.
 * Behind the academy_articles_v1 flag (the Academy tracks page links here).
 */

import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { coverFor } from '@/academy/articles/covers';
import { useLux } from '@/components/lux/kit';
import { V3Back, V3LoadFailed } from '@/screens/academy/AcademyTracksScreen';
import { BLOCKS, fetchKnowledgeDone, fetchSectionSlugs, fetchSections, pick, type ArticleSection } from '@/academy/articles/api';
import { Ionicons } from '@expo/vector-icons';


export const AcademyKnowledgeScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const navigation = useNavigation<any>();
  const [sections, setSections] = useState<ArticleSection[] | null>(null);
  const [slugs, setSlugs] = useState<Record<string, string[]>>({});
  const [done, setDone] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const [s, c] = await Promise.all([fetchSections(), fetchSectionSlugs()]);
    if (!s.length) setFailed(true);
    setSections(s);
    setSlugs(c);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  // Back from a game: the finished cards are ticked.
  useFocusEffect(
    useCallback(() => {
      void fetchKnowledgeDone().then((r) => r.ok && setDone(new Set(r.data.slugs)));
    }, []),
  );

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <ScrollView contentContainerStyle={styles.scroll} testID="academy-knowledge">
          <View style={styles.top}>
            <V3Back testID="academy-knowledge-back" />
          </View>
          <Text style={[styles.eyebrow, { color: p.tealSoft }]}>{t('academy.knowledge.eyebrow')}</Text>
          <Text style={[styles.title, { color: p.ink }]}>{t('academy.knowledge.title')}</Text>
          <Text style={[styles.sub, { color: p.muted }]}>{t('academy.knowledge.sub')}</Text>

          {sections === null ? (
            <ActivityIndicator color={p.teal} style={styles.spinner} />
          ) : failed ? (
            <V3LoadFailed onRetry={load} />
          ) : (
            BLOCKS.map((block) => {
              const rows = sections.filter((s) => s.block === block);
              if (!rows.length) return null;
              return (
                <View key={block} style={styles.block}>
                  <Text style={[styles.blockTitle, { color: p.faint }]}>{t(`academy.knowledge.block.${block}`)}</Text>
                  <View style={styles.grid}>
                    {rows.map((s) => {
                      const list = slugs[s.key] ?? [];
                      const n = list.length;
                      const open = n > 0;
                      const cleared = list.filter((x) => done.has(x)).length;
                      const title = pick(s.title, i18n.language);
                      return (
                        <Pressable
                          key={s.key}
                          disabled={!open}
                          onPress={() => navigation.navigate('AcademyArticles', { sectionKey: s.key, title })}
                          style={({ pressed }) => [styles.tile, { backgroundColor: p.card, borderColor: p.cardBorder, opacity: pressed ? 0.85 : open ? 1 : 0.55 }]}
                          accessibilityRole="button"
                          accessibilityLabel={pick(s.title, i18n.language)}
                          testID={`academy-section-${s.key}`}
                        >
                          <View>
                            <Image source={coverFor(s.key)} style={styles.cover} contentFit="cover" transition={200} accessibilityIgnoresInvertColors />
                            {open && cleared === n ? (
                              <View style={[styles.badge, { backgroundColor: p.teal }]} testID={`academy-section-${s.key}-cleared`}>
                                <Ionicons name="checkmark" size={14} color={p.tealInk} />
                              </View>
                            ) : null}
                          </View>
                          <Text style={[styles.tileTitle, { color: p.ink }]} numberOfLines={2}>
                            {title}
                          </Text>
                          <Text style={[styles.tileSub, { color: open ? p.tealSoft : p.faint }]}>
                            {open ? (cleared ? t('academy.knowledge.cards_progress', { done: cleared, count: n }) : t('academy.knowledge.cards', { count: n })) : t('academy.knowledge.soon')}
                          </Text>
                          {open ? (
                            <Pressable
                              onPress={() => navigation.navigate('AcademyKnowledgeGame', { sectionKey: s.key, title })}
                              style={[styles.play, { borderColor: p.holoRing, backgroundColor: p.holoBg }]}
                              accessibilityRole="button"
                              accessibilityLabel={`${t('academy.game.play')}, ${title}`}
                              testID={`academy-section-${s.key}-play`}
                            >
                              <Ionicons name="play" size={12} color={p.tealSoft} />
                              <Text style={[styles.playText, { color: p.tealSoft }]} numberOfLines={1}>
                                {t('academy.game.play_xp', { xp: n * 16 })}
                              </Text>
                            </Pressable>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingBottom: 120 },
  top: { flexDirection: 'row', marginTop: 6, marginBottom: 14 },
  eyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600', textTransform: 'uppercase' },
  title: { fontSize: 30, lineHeight: 36, fontWeight: '600', letterSpacing: -0.6, marginTop: 6 },
  sub: { fontSize: 15, lineHeight: 21, marginTop: 8 },
  spinner: { marginTop: 40 },
  block: { marginTop: 28 },
  blockTitle: { fontSize: 11, letterSpacing: 2, fontWeight: '600', textTransform: 'uppercase', marginBottom: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { width: '47.5%', borderRadius: 22, borderWidth: 1, padding: 10, paddingBottom: 14 },
  cover: { width: '100%', aspectRatio: 1.3, borderRadius: 14, backgroundColor: 'rgba(127,127,127,0.12)' },
  tileTitle: { fontSize: 15, fontWeight: '600', letterSpacing: -0.2, marginTop: 10, lineHeight: 19 },
  tileSub: { fontSize: 12, marginTop: 4 },
  badge: { position: 'absolute', top: 8, right: 8, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  play: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 10, borderWidth: 1, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 10 },
  playText: { fontSize: 12.5, fontWeight: '600', letterSpacing: 0.2 },
});
