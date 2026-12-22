/**
 * Knowledge as courses on the Academy home (24 Nov 2026, Mariia approved the
 * design): a "Continue" card for the course you started, then the published
 * courses grouped by block as list rows (25 Nov 2026, Mariia: like the
 * "four more tracks" list): photo, title, "N cards" or progress, chevron. "All courses" opens the full list.
 */
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { BLOCKS, fetchKnowledgeDone, fetchSections, fetchSectionSlugs, pick, type ArticleSection } from '@/academy/articles/api';
import { coverFor } from '@/academy/articles/covers';
import { LUX } from './PathParts';

type Course = { s: ArticleSection; total: number; done: number };

export function KnowledgeCourses() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const [courses, setCourses] = useState<Course[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([fetchSections().catch(() => []), fetchSectionSlugs().catch(() => ({}) as Record<string, string[]>), fetchKnowledgeDone().catch(() => null)]).then(([sections, slugs, done]) => {
        if (!alive) return;
        const doneSet = new Set(done?.ok ? done.data.slugs : []);
        setCourses(
          sections
            .filter((s) => (slugs[s.key]?.length ?? 0) > 0)
            .map((s) => ({ s, total: slugs[s.key].length, done: slugs[s.key].filter((x) => doneSet.has(x)).length })),
        );
      });
      return () => {
        alive = false;
      };
    }, []),
  );

  if (!courses || courses.length === 0) return null;
  const open = (c: Course) => navigation.navigate('AcademyArticles', { sectionKey: c.s.key, title: pick(c.s.title, i18n.language) });
  const resume = courses.find((c) => c.done > 0 && c.done < c.total);

  return (
    <View testID="academy-home-knowledge">
      <Text style={[styles.eyebrow, { color: LUX.muted }]}>{t('academy.knowledge.eyebrow').toUpperCase()}</Text>
      {resume ? (
        <Pressable onPress={() => open(resume)} style={[styles.resume, { backgroundColor: LUX.card, borderColor: LUX.tealLine }]} accessibilityRole="button" testID="academy-knowledge-resume">
          {coverFor(resume.s.key) ? <Image source={coverFor(resume.s.key)!} style={styles.resumeImg} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
          <View style={styles.flex}>
            <Text style={[styles.small, { color: colors.deepTurquoise }]} numberOfLines={1}>
              {t('academy.knowledge.continue').toUpperCase()}
            </Text>
            <Text style={[styles.resumeTitle, { color: colors.text }]} numberOfLines={1}>
              {pick(resume.s.title, i18n.language)} · {t('academy.knowledge.count', { n: resume.done + 1, total: resume.total })}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.deepTurquoise} />
        </Pressable>
      ) : null}
      {BLOCKS.map((b) => {
        const row = courses.filter((c) => c.s.block === b);
        if (!row.length) return null;
        return (
          <View key={b}>
            <Text style={[styles.block, { color: LUX.muted }]}>{t(`academy.knowledge.block.${b}`).toUpperCase()}</Text>
            <View style={[styles.list, { backgroundColor: LUX.card, borderColor: LUX.tealLine }]}>
              {row.map((c, idx) => {
                const cover = coverFor(c.s.key);
                const started = c.done > 0;
                return (
                  <Pressable
                    key={c.s.key}
                    onPress={() => open(c)}
                    style={[styles.item, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: LUX.tealLine }]}
                    accessibilityRole="button"
                    testID={`academy-course-${c.s.key}`}
                  >
                    {cover ? (
                      <Image source={cover} style={styles.thumb} contentFit="cover" accessibilityIgnoresInvertColors />
                    ) : (
                      <View style={[styles.thumb, { backgroundColor: LUX.tealDeep }]} />
                    )}
                    <View style={styles.flex}>
                      <Text style={[styles.itemTitle, { color: colors.text }]} numberOfLines={1}>
                        {pick(c.s.title, i18n.language)}
                      </Text>
                      <Text style={[styles.itemSub, { color: started ? colors.deepTurquoise : LUX.muted }]} numberOfLines={1}>
                        {started ? t('academy.knowledge.cards_progress', { done: c.done, count: c.total }) : t('academy.knowledge.cards', { count: c.total })}
                      </Text>
                      {started ? (
                        <View style={[styles.prog, { backgroundColor: LUX.pearlDim }]}>
                          <View style={{ width: `${(c.done / c.total) * 100}%`, height: '100%', backgroundColor: colors.deepTurquoise }} />
                        </View>
                      ) : null}
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={LUX.muted} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        );
      })}
      <Pressable onPress={() => navigation.navigate('AcademyKnowledge')} style={styles.all} accessibilityRole="button" testID="academy-knowledge-all">
        <Text style={[styles.allText, { color: colors.deepTurquoise }]}>{t('academy.knowledge.all', { count: courses.length })} ›</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  eyebrow: { fontSize: 11, fontWeight: '600', letterSpacing: 3, marginTop: 28, marginBottom: 12, paddingHorizontal: 8 },
  small: { fontSize: 10, fontWeight: '600', letterSpacing: 2 },
  resume: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 20, padding: 12, marginBottom: 6 },
  resumeImg: { width: 48, height: 48, borderRadius: 12 },
  resumeTitle: { fontSize: 15, fontWeight: '600', marginTop: 3 },
  block: { fontSize: 10, fontWeight: '600', letterSpacing: 2.4, marginTop: 18, marginBottom: 10, paddingHorizontal: 8 },
  list: { borderWidth: 1, borderRadius: 22, paddingHorizontal: 12 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 },
  thumb: { width: 56, height: 56, borderRadius: 14 },
  itemTitle: { fontSize: 16.5, fontWeight: '600' },
  itemSub: { fontSize: 13, marginTop: 3 },
  prog: { height: 3, borderRadius: 2, overflow: 'hidden', marginTop: 7, width: '70%' },
  all: { paddingVertical: 18, paddingHorizontal: 8 },
  allText: { fontSize: 14, fontWeight: '600' },
});
