/**
 * The four 1.3 question types (spec 7): L1 swipe (05), L2 shelf life (06),
 * L3 compare (07), L7 order (11). Each shows the question and, once answered,
 * the marks; the lesson screen owns feedback, Continue and the store.
 *
 * Every gesture has buttons beside it. Under Reduce Motion the L1 card does
 * not tilt or slide. L7 reorders by tap-then-tap, the arrows, or the
 * VoiceOver adjust actions.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { intlLocale } from '@/i18n/intlLocale';
import { borderRadius, spacing, textStyles } from '@/theme';
import type { Choice, Question } from '@/academy/lesson';
import { OptionRow, ProductDisc, TURQUOISE_BORDER, TURQUOISE_TINT, type OptionState } from './LessonParts';
import { AnswerBurst } from './AnswerBurst';

type Q<T extends Question['template']> = Extract<Question, { template: T }>;

export interface Result {
  choice: Choice;
  correct: boolean;
}

interface Props<T extends Question['template']> {
  q: Q<T>;
  names: Record<string, string>;
  result: Result | null;
  onChoose: (choice: Choice) => void;
  reduceMotion: boolean;
}

/** Server name in the app language; an English fallback (old cache, missing row) still goes through the app dictionary. */
const nameOf = (names: Record<string, string>, key: string) => {
  const name = names[key] ?? key;
  try {
    // Lazy: the dictionary pulls in the i18n setup, which screen tests replace.
    return (require('@/utils/productNameTranslation') as typeof import('@/utils/productNameTranslation')).translateProductName(name);
  } catch {
    return name;
  }
};

function optionState(option: string, answer: string, result: Result | null): OptionState {
  if (!result) return 'idle';
  if (option === result.choice) return result.correct ? 'right' : 'chosen_wrong';
  if (option === answer) return 'answer';
  return 'idle';
}

// ── L1 · Fridge or counter ──────────────────────────────────────────────────

const SWIPE_AT = 90;

export function SortQuestion({ q, names, result, onChoose, reduceMotion }: Props<'L1'>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const name = nameOf(names, q.product_key);
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = 0;
  }, [q.key, x]);

  const canSwipe = !result && !reduceMotion;
  const pan = Gesture.Pan()
    .enabled(canSwipe)
    .activeOffsetX([-12, 12])
    .onUpdate((e) => {
      x.value = e.translationX;
    })
    .onEnd((e) => {
      if (e.translationX > SWIPE_AT) runOnJS(onChoose)('fridge');
      else if (e.translationX < -SWIPE_AT) runOnJS(onChoose)('counter');
      x.value = withSpring(0);
    });
  const card = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotate: `${x.value / 24}deg` }] }));

  const answerIcon = q.answer === 'counter' ? 'sunny-outline' : 'snow-outline';
  const right = Boolean(result?.correct);
  return (
    <View style={styles.block}>
      <View style={styles.stack}>
        {!result ? <View style={[styles.stackBack, styles.stackBack2, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} /> : null}
        {!result ? <View style={[styles.stackBack, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} /> : null}
        <AnswerBurst play={right ? q.key : null} reduceMotion={reduceMotion} style={[styles.cardSlot, result ? (right ? styles.tiltRight : styles.tiltWrong) : null]}>
          <GestureDetector gesture={pan}>
            <Animated.View
              style={[styles.sortCard, { backgroundColor: colors.surface, borderColor: result && !right ? colors.cardBorder : TURQUOISE_BORDER }, card]}
              accessible
              accessibilityLabel={result ? `${name}. ${t(`academy.sort.${q.answer}`)}` : `${name}. ${t('academy.sort.card_hint')}`}
              testID="academy-sort-card"
            >
              <ProductDisc name={name} size={128} />
              <Text style={[styles.sortName, { color: colors.text }]} numberOfLines={2}>
                {name}
              </Text>
              {result ? (
                <View style={[styles.answerPill, { backgroundColor: right ? TURQUOISE_TINT : colors.card, borderColor: right ? TURQUOISE_BORDER : colors.cardBorder }]} testID="academy-sort-answer">
                  <Ionicons name={answerIcon} size={14} color={right ? colors.deepTurquoise : colors.textSecondary} />
                  <Text style={[styles.answerPillText, { color: right ? colors.deepTurquoise : colors.textSecondary }]}>{t(`academy.sort.${q.answer}`)}</Text>
                </View>
              ) : null}
            </Animated.View>
          </GestureDetector>
        </AnswerBurst>
      </View>
      {!result ? (
        <>
          <View style={styles.hintRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <View style={styles.hintSide}>
              <Ionicons name="sunny-outline" size={18} color={colors.textSecondary} />
              <Text style={[styles.hintLabel, { color: colors.textSecondary }]}>{t('academy.sort.counter')}</Text>
            </View>
            <Text style={[styles.hintMid, { color: colors.textTertiary }]}>{t('academy.sort.swipe')}</Text>
            <View style={styles.hintSide}>
              <Text style={[styles.hintLabel, { color: colors.deepTurquoise }]}>{t('academy.sort.fridge')}</Text>
              <Ionicons name="snow-outline" size={18} color={colors.deepTurquoise} />
            </View>
          </View>
          <View style={styles.sortButtons}>
            {(['counter', ...q.options.filter((o) => o !== 'counter')] as string[]).map((o) => {
              const lit = o === 'fridge';
              return (
                <TouchableOpacity
                  key={o}
                  onPress={() => onChoose(o)}
                  style={[styles.sortButton, { borderColor: lit ? TURQUOISE_BORDER : colors.cardBorder, backgroundColor: lit ? TURQUOISE_TINT : colors.card }]}
                  accessibilityRole="button"
                  testID={`academy-sort-${o}`}
                >
                  <Text style={[styles.sortButtonText, { color: colors.text }]}>{t(`academy.sort.${o}`)}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      ) : null}
    </View>
  );
}

// ── L2 · Shelf life ─────────────────────────────────────────────────────────

export function ShelfQuestion({ q, names, result, onChoose }: Props<'L2'>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const name = nameOf(names, q.product_key);
  return (
    <View style={styles.block}>
      <View style={[styles.productRow, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
        <ProductDisc name={name} size={64} />
        <View style={styles.productText}>
          <Text style={[styles.productName, { color: colors.text }]} numberOfLines={2}>
            {name}
          </Text>
          <Text style={[styles.productState, { color: colors.textTertiary }]}>{t('academy.shelf.closed_box')}</Text>
        </View>
      </View>
      <View style={styles.options}>
        {q.options.map((o) => (
          <OptionRow key={o} label={t(`academy.shelf.bucket_${o}`)} state={optionState(o, q.answer, result)} disabled={Boolean(result)} onPress={() => onChoose(o)} testID={`academy-shelf-${o}`} />
        ))}
      </View>
    </View>
  );
}

// ── L3 · Compare ────────────────────────────────────────────────────────────

export function CompareQuestion({ q, names, result, onChoose }: Props<'L3'>) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const nutrient = t(`academy.nutrient.${q.nutrient}`);
  const fmt = useMemo(() => new Intl.NumberFormat(intlLocale(i18n.language), { maximumFractionDigits: q.nutrient === 'kcal' ? 0 : 1 }), [i18n.language, q.nutrient]);
  const value = (v: number) => (q.nutrient === 'kcal' ? t('academy.compare.kcal_value', { value: fmt.format(v) }) : t('academy.compare.grams', { value: fmt.format(v) }));
  return (
    <View style={[styles.block, styles.compareRow]}>
      {q.products.map((p) => {
        const name = nameOf(names, p.product_key);
        const isAnswer = p.product_key === q.answer;
        const chosen = result?.choice === p.product_key;
        const lit = Boolean(result) && isAnswer;
        return (
          <TouchableOpacity
            key={p.product_key}
            onPress={() => onChoose(p.product_key)}
            disabled={Boolean(result)}
            activeOpacity={0.85}
            style={[styles.compareCard, { backgroundColor: lit ? TURQUOISE_TINT : colors.card, borderColor: lit ? TURQUOISE_BORDER : colors.cardBorder }]}
            accessibilityRole="button"
            accessibilityLabel={result ? `${name}, ${value(p.value)}` : name}
            accessibilityState={{ disabled: Boolean(result), selected: chosen }}
            testID={`academy-compare-${p.product_key}`}
          >
            <ProductDisc name={name} size={88} />
            <Text style={[styles.compareName, { color: colors.text }]} numberOfLines={3}>
              {name}
            </Text>
            {result ? (
              <>
                <Text style={[styles.compareValue, { color: isAnswer ? colors.deepTurquoise : colors.text }]} testID={`academy-compare-value-${p.product_key}`}>
                  {value(p.value)}
                </Text>
                <Text style={[styles.compareUnit, { color: colors.textTertiary }]}>{t('academy.compare.per_100g', { nutrient })}</Text>
              </>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ── L7 · Order ──────────────────────────────────────────────────────────────

/** Steps in the user's order; after a Check the ones in place are marked. */
export function OrderQuestion({ q, result, order, setOrder }: { q: Q<'L7'>; result: Result | null; order: string[]; setOrder: (o: string[]) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [picked, setPicked] = useState<number | null>(null);
  const checked = Boolean(result);
  const marks = checked ? order.map((s, i) => s === q.answer[i]) : order.map(() => false);
  const locked = checked;

  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    const next = [...order];
    const [s] = next.splice(from, 1);
    next.splice(to, 0, s);
    setOrder(next);
  };
  const tap = (i: number) => {
    if (locked) return;
    if (picked === null) setPicked(i);
    else {
      move(picked, i);
      setPicked(null);
    }
  };

  return (
    <View style={[styles.block, styles.options]}>
      {order.map((stepKey, i) => {
        const inPlace = marks[i];
        const sel = picked === i;
        return (
          <TouchableOpacity
            key={stepKey}
            onPress={() => tap(i)}
            disabled={locked}
            activeOpacity={0.85}
            style={[styles.orderRow, { backgroundColor: inPlace || sel ? TURQUOISE_TINT : colors.card, borderColor: inPlace || sel ? TURQUOISE_BORDER : colors.cardBorder }]}
            accessibilityRole="button"
            accessibilityLabel={[t('academy.order.slot', { n: i + 1 }), t(stepKey), sel ? t('academy.order.selected') : null, inPlace ? t('academy.order.in_place') : null].filter(Boolean).join(', ')}
            accessibilityActions={locked ? [] : [{ name: 'increment', label: t('academy.order.move_up') }, { name: 'decrement', label: t('academy.order.move_down') }]}
            onAccessibilityAction={(e) => move(i, e.nativeEvent.actionName === 'increment' ? i - 1 : i + 1)}
            testID={`academy-order-row-${i}`}
          >
            <View style={[styles.orderNum, inPlace ? { backgroundColor: colors.deepTurquoise, borderColor: colors.deepTurquoise } : { borderColor: colors.textTertiary }]}>
              <Text style={[styles.orderNumText, { color: inPlace ? colors.background : colors.textSecondary }]}>{i + 1}</Text>
            </View>
            <Text style={[styles.orderText, { color: colors.text }]}>{t(stepKey)}</Text>
            {!locked ? (
              <View style={styles.orderArrows}>
                <TouchableOpacity onPress={() => move(i, i - 1)} disabled={i === 0} hitSlop={6} accessibilityElementsHidden importantForAccessibility="no" testID={`academy-order-up-${i}`}>
                  <Ionicons name="chevron-up" size={18} color={i === 0 ? colors.divider : colors.textTertiary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => move(i, i + 1)} disabled={i === order.length - 1} hitSlop={6} accessibilityElementsHidden importantForAccessibility="no" testID={`academy-order-down-${i}`}>
                  <Ionicons name="chevron-down" size={18} color={i === order.length - 1 ? colors.divider : colors.textTertiary} />
                </TouchableOpacity>
              </View>
            ) : null}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** Fades a new question in, or shows it at once under Reduce Motion. */
export function QuestionFade({ id, reduceMotion, children }: { id: string; reduceMotion: boolean; children: React.ReactNode }) {
  const o = useSharedValue(1);
  useEffect(() => {
    if (reduceMotion) {
      o.value = 1;
      return;
    }
    o.value = 0;
    o.value = withTiming(1, { duration: 220 });
  }, [id, reduceMotion, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  block: { marginTop: spacing.lg },
  stack: { height: 340, alignItems: 'center', justifyContent: 'center' },
  stackBack: { position: 'absolute', width: '88%', height: 300, borderRadius: borderRadius.large, borderWidth: 1, transform: [{ rotate: '-4deg' }] },
  stackBack2: { transform: [{ rotate: '5deg' }] },
  cardSlot: { width: '84%', height: 300 },
  tiltRight: { transform: [{ rotate: '-3deg' }] },
  tiltWrong: { transform: [{ rotate: '3deg' }] },
  sortCard: { width: '100%', height: 300, borderRadius: borderRadius.large, borderWidth: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  answerPill: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, borderWidth: 1, borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, marginTop: spacing.md },
  answerPillText: { ...textStyles.caption, fontWeight: '600' },
  sortName: { ...textStyles.h2, fontWeight: '700', marginTop: spacing.lg, textAlign: 'center' },
  hintRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.base, paddingHorizontal: spacing.xs },
  hintSide: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  hintLabel: { ...textStyles.bodyLarge, fontWeight: '600' },
  hintMid: { ...textStyles.caption },
  sortButtons: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.base },
  sortButton: { flex: 1, minHeight: 56, borderRadius: borderRadius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.base },
  sortButtonText: { ...textStyles.bodyLarge, fontWeight: '600' },
  productRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: borderRadius.large, padding: spacing.lg, gap: spacing.base },
  productText: { flex: 1 },
  productName: { ...textStyles.h3, fontWeight: '600' },
  productState: { ...textStyles.body, marginTop: 2 },
  options: { gap: spacing.md, marginTop: spacing.md },
  compareRow: { flexDirection: 'row', gap: spacing.md },
  compareCard: { flex: 1, alignItems: 'center', borderWidth: 1, borderRadius: borderRadius.large, paddingVertical: spacing.xl, paddingHorizontal: spacing.md },
  compareName: { ...textStyles.bodyLarge, fontWeight: '700', marginTop: spacing.base, textAlign: 'center' },
  compareValue: { ...textStyles.h1, fontWeight: '400', marginTop: spacing.md },
  compareUnit: { ...textStyles.caption, marginTop: spacing.xs },
  orderRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: borderRadius.medium, paddingHorizontal: spacing.base, paddingVertical: spacing.base, gap: spacing.md, minHeight: 64 },
  orderNum: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  orderNumText: { ...textStyles.caption, fontWeight: '700' },
  orderText: { ...textStyles.body, flex: 1 },
  orderArrows: { alignItems: 'center' },
});
