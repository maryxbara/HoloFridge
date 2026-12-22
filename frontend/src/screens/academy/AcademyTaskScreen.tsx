/**
 * Task brief (Academy 1.3, board T1): Holo in his ring, what the task is and
 * why, three steps, the XP the server pays and the goal. "Show me" starts the
 * guide and opens the real screen; on a quiz day it opens the lesson.
 */

import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import Animated, { FadeIn } from 'react-native-reanimated';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { nodeById } from '@/academy/path';
import { localDate } from '@/academy/lesson';
import { briefFor, briefGoal, briefKey, briefXp, guideProgress, type GuideTask } from '@/academy/guide';
import { useAcademyGuide } from '@/academy/useAcademyGuide';
import { holoOutfitForDay } from '@/academy/outfit';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { HoloLine, TURQUOISE_BORDER, TURQUOISE_TINT } from '@/components/academy/lesson/LessonParts';
import { RingGlow } from '@/components/academy/RingGlow';

type Route = RouteProp<RootStackParamList, 'AcademyTask'>;

const GOAL_ICON: Record<GuideTask | 'quiz', keyof typeof Ionicons.glyphMap> = {
  fill: 'snow-outline',
  list: 'cart-outline',
  rescue: 'leaf-outline',
  quiz: 'help-circle-outline',
};

/** What the stores hold now: where the guide starts counting, and the ids it has already seen. */
export function guideStart(task: GuideTask): { done: number; seen: string[] } {
  if (task === 'fill') {
    const items = useInventoryStore.getState().items ?? [];
    return { done: guideProgress('fill', { products: items.length, listItems: 0, rescued: 0 }), seen: items.map((i) => i.id) };
  }
  if (task === 'list') {
    const items = (useShoppingListStore.getState().lists ?? []).flatMap((l) => l.items ?? []);
    return { done: guideProgress('list', { products: 0, listItems: items.length, rescued: 0 }), seen: items.map((i) => i.id) };
  }
  return { done: 0, seen: [] };
}

export const AcademyTaskScreen: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { params } = useRoute<Route>();
  const reduceMotion = useReduceMotion();

  const node = nodeById(params.nodeId);
  const brief = node ? briefFor(node.id) : null;
  if (!node || !brief) return null;

  const key = briefKey(node.id);
  const goal = briefGoal(node);
  const xp = briefXp(node);
  const guide = brief.guide;

  const showMe = () => {
    const date = params.date ?? localDate();
    if (!guide) {
      navigation.replace('AcademyLesson', { nodeId: node.id, date });
      return;
    }
    const { done, seen } = guideStart(guide);
    useAcademyGuide.getState().start({ id: node.id, day: node.day, kind: node.kind }, guide, done, seen, date);
    if (guide === 'fill') navigation.replace('Inventory');
    else if (guide === 'rescue') navigation.replace('RescueMission');
    else navigation.popTo('Main', { screen: 'ShoppingList' });
  };

  const eyebrow = t(node.kind === 'cook' ? 'academy.task.eyebrow_cook' : 'academy.task.eyebrow_lesson', { min: node.minutes });
  const xpLabel = xp.min === xp.max ? t('academy.task.xp', { n: xp.max }) : t('academy.task.xp_up_to', { n: xp.max });

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel={t('academy.lesson.close')}
            style={[styles.round, { borderColor: colors.cardBorder }]}
            testID="academy-task-close"
          >
            <Ionicons name="close" size={22} color={colors.text} />
          </TouchableOpacity>
          <View style={[styles.dayPill, { borderColor: colors.cardBorder }]}>
            <Text style={[styles.dayText, { color: colors.textSecondary }]}>{t('academy.task.day_track', { n: node.day, track: t(`academy.track.${node.track}`) })}</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(320)} style={styles.hero}>
            <RingGlow reduceMotion={reduceMotion} style={[styles.ring, { borderColor: TURQUOISE_BORDER, shadowColor: colors.glowTurquoise }]}>
              <Image source={holoOutfitForDay(node.day)} style={styles.holo} contentFit="contain" accessibilityIgnoresInvertColors />
            </RingGlow>
          </Animated.View>
          <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{eyebrow.toUpperCase()}</Text>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header" testID="academy-task-title">
            {t(node.titleKey)}
          </Text>
          <HoloLine text={t(`${key}.why`)} />

          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-task-steps">
            <Text style={[styles.label, { color: colors.textTertiary }]}>{t('academy.task.how').toUpperCase()}</Text>
            {[1, 2, 3].map((n) => (
              <View key={n} style={styles.stepRow}>
                <View style={[styles.stepNum, { backgroundColor: TURQUOISE_TINT }]}>
                  <Text style={[styles.stepNumText, { color: colors.deepTurquoise }]}>{n}</Text>
                </View>
                <Text style={[styles.stepText, { color: colors.text }]}>{t(`${key}.step${n}`)}</Text>
              </View>
            ))}
          </View>

          <View style={styles.pills}>
            <View style={[styles.pill, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-task-xp">
              <Text style={[styles.pillText, { color: colors.text }]}>{xpLabel}</Text>
            </View>
            <View style={[styles.pill, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-task-goal">
              <Ionicons name={GOAL_ICON[guide ?? 'quiz']} size={14} color={colors.textSecondary} />
              <Text style={[styles.pillText, { color: colors.text }]}>{t(brief.goalKey, { count: goal })}</Text>
            </View>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Button title={t(guide ? 'academy.task.show_me' : 'academy.task.start')} onPress={showMe} />
          {guide ? <Text style={[styles.note, { color: colors.textTertiary }]}>{t('academy.task.real_screen')}</Text> : null}
        </View>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const RING = 220;

const styles = StyleSheet.create({
  safe: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: layout.screenPadding, paddingTop: spacing.sm },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  dayPill: { borderWidth: 1, borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  dayText: { ...textStyles.caption, fontWeight: '600' },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  hero: { alignItems: 'center', marginBottom: spacing.xl },
  ring: { width: RING, height: RING, borderRadius: RING / 2, borderWidth: 1, alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.35, shadowRadius: 32, shadowOffset: { width: 0, height: 0 } },
  holo: { width: RING * 0.6, height: RING * 0.6 },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textAlign: 'center' },
  title: { ...textStyles.h1, fontWeight: '700', textAlign: 'center', marginTop: spacing.xs },
  card: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.lg, marginTop: spacing.lg },
  label: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, marginBottom: spacing.xs },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md },
  stepNum: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { ...textStyles.caption, fontWeight: '700' },
  stepText: { ...textStyles.body, flex: 1 },
  pills: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.lg },
  pill: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderWidth: 1, borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.sm - 2 },
  pillText: { ...textStyles.caption, fontWeight: '600' },
  footer: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.base, paddingTop: spacing.sm },
  note: { ...textStyles.caption, textAlign: 'center', marginTop: spacing.sm },
});
