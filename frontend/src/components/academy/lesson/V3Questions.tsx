/**
 * The V3 question types (LESSONS_SPEC.md): choice, true or false, order,
 * match and watch. Each keeps its draft in the screen; the screen checks it.
 * After a check the right answer is shown in place, from the lesson's own
 * answer or the one the server sent back for an exam question.
 */

import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/hooks/useTheme';
import { borderRadius, spacing, textStyles } from '@/theme';
import type { V3Choice, V3PlayQuestion } from '@/academy/v3/types';
import { v3MediaUrl } from '@/academy/v3/media';
import { optionIcons, type OptionIcon } from '@/academy/v3/optionIcons';
import { OptionRow, TURQUOISE_BORDER, TURQUOISE_TINT, type OptionState } from './LessonParts';
import { Clip, loadVideo } from './TaskQuestions';

export interface V3Checked {
  correct: boolean;
  /** The right answer in the question's encoding; null when not known. */
  answer: V3Choice | null;
  choice: V3Choice;
}

interface Props {
  q: V3PlayQuestion;
  result: V3Checked | null;
  setDraft: (c: V3Choice | null) => void;
}

function optionState(id: string, chosen: string | null, result: V3Checked | null): OptionState {
  if (!result) return chosen === id ? 'right' : 'idle';
  if (result.choice === id) return result.correct ? 'right' : 'chosen_wrong';
  return result.answer === id ? 'answer' : 'idle';
}

/** The server's icons (read from the English copy), else the same rules on the text shown. */
export const iconsFor = (q: { options: string[]; icons?: (OptionIcon | null)[] }): (OptionIcon | null)[] | null =>
  q.icons && q.icons.length === q.options.length ? q.icons : optionIcons(q.options);

function Options({ ids, labels, icons, result, setDraft, testPrefix }: { ids: string[]; labels: string[]; icons?: (OptionIcon | null)[] | null; result: V3Checked | null; setDraft: (c: string | null) => void; testPrefix: string }) {
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => setDraft(chosen), [chosen, setDraft]);
  return (
    <View style={styles.options}>
      {ids.map((id, i) => (
        <OptionRow key={id} label={labels[i]} icon={icons?.[i] ?? null} state={optionState(id, chosen, result)} disabled={Boolean(result)} onPress={() => setChosen(id)} testID={`${testPrefix}-${id}`} />
      ))}
    </View>
  );
}

export function V3Question({ q, result, setDraft }: Props) {
  const { t } = useTranslation();
  switch (q.type) {
    case 'choice':
      return <Options ids={q.options.map((_, i) => String(i))} labels={q.options} icons={iconsFor(q)} result={result} setDraft={setDraft} testPrefix="academy-v3-option" />;
    case 'truefalse':
      return <Options ids={['true', 'false']} labels={[t('academy.v3.q.true'), t('academy.v3.q.false')]} result={result} setDraft={setDraft} testPrefix="academy-v3-tf" />;
    case 'watch':
      return <WatchQuestion q={q} result={result} setDraft={setDraft} />;
    case 'order':
      return <OrderV3 q={q} result={result} setDraft={setDraft} />;
    case 'match':
      return <MatchV3 q={q} result={result} setDraft={setDraft} />;
  }
}

function WatchQuestion({ q, result, setDraft }: Props & { q: Extract<V3PlayQuestion, { type: 'watch' }> }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const video = loadVideo();
  const uri = v3MediaUrl(q.video);
  return (
    <View>
      <View style={[styles.watchFrame, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-v3-watch-frame">
        {uri && video ? (
          <Clip video={video} uri={uri} />
        ) : (
          <View style={styles.center}>
            <Text style={[styles.note, { color: colors.textTertiary }]}>{t('academy.task.watch.offline')}</Text>
          </View>
        )}
      </View>
      <Options ids={q.options.map((_, i) => String(i))} labels={q.options} icons={iconsFor(q)} result={result} setDraft={setDraft} testPrefix="academy-v3-option" />
    </View>
  );
}

/** Tap one step, then the place it goes; or use the arrows. */
function OrderV3({ q, result, setDraft }: Props & { q: Extract<V3PlayQuestion, { type: 'order' }> }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [order, setOrder] = useState(q.items);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setDraft(order.map((x) => String(x.id))), [order, setDraft]);
  const locked = Boolean(result);
  const shown = result && !result.correct ? [...q.items].sort((a, b) => a.id - b.id) : order;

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
    <View style={styles.options}>
      {shown.map((item, i) => {
        const inPlace = locked && item.id === i;
        const sel = picked === i;
        return (
          <TouchableOpacity
            key={item.id}
            onPress={() => tap(i)}
            disabled={locked}
            activeOpacity={0.85}
            style={[styles.orderRow, { backgroundColor: inPlace || sel ? TURQUOISE_TINT : colors.card, borderColor: inPlace || sel ? TURQUOISE_BORDER : colors.cardBorder }]}
            accessibilityRole="button"
            accessibilityLabel={[t('academy.order.slot', { n: i + 1 }), item.text, sel ? t('academy.order.selected') : null, inPlace ? t('academy.order.in_place') : null].filter(Boolean).join(', ')}
            accessibilityActions={locked ? [] : [{ name: 'increment', label: t('academy.order.move_up') }, { name: 'decrement', label: t('academy.order.move_down') }]}
            onAccessibilityAction={(e) => move(i, e.nativeEvent.actionName === 'increment' ? i - 1 : i + 1)}
            testID={`academy-v3-order-row-${i}`}
          >
            <View style={[styles.orderNum, inPlace ? { backgroundColor: colors.deepTurquoise, borderColor: colors.deepTurquoise } : { borderColor: colors.textTertiary }]}>
              <Text style={[styles.orderNumText, { color: inPlace ? colors.background : colors.textSecondary }]}>{i + 1}</Text>
            </View>
            <Text style={[styles.orderText, { color: colors.text }]}>{item.text}</Text>
            {!locked ? (
              <View style={styles.orderArrows}>
                <TouchableOpacity onPress={() => move(i, i - 1)} disabled={i === 0} hitSlop={6} accessibilityElementsHidden importantForAccessibility="no" testID={`academy-v3-order-up-${i}`}>
                  <Ionicons name="chevron-up" size={18} color={i === 0 ? colors.divider : colors.textTertiary} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => move(i, i + 1)} disabled={i === order.length - 1} hitSlop={6} accessibilityElementsHidden importantForAccessibility="no" testID={`academy-v3-order-down-${i}`}>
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

/** Tap a left side, then the right side it goes with: that one moves into its row. */
function MatchV3({ q, result, setDraft }: Props & { q: Extract<V3PlayQuestion, { type: 'match' }> }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [right, setRight] = useState(q.right);
  const [paired, setPaired] = useState<boolean[]>(() => q.left.map(() => false));
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setDraft(paired.every(Boolean) ? right.map((r) => String(r.id)) : null), [right, paired, setDraft]);

  const place = (row: number) => {
    if (result || picked === null) return;
    const next = [...right];
    [next[picked], next[row]] = [next[row], next[picked]];
    setRight(next);
    setPaired((p) => p.map((v, i) => (i === picked ? true : i === row && row !== picked ? false : v)));
    setPicked(null);
  };

  const answers = Array.isArray(result?.answer) ? result!.answer : null;
  const rowRight = (i: number) => Boolean(result) && (answers ? right[i].text === answers[i] : result!.correct);
  const text = (i: number) => (result && !result.correct && answers ? answers[i] : right[i].text);

  return (
    <View style={styles.matchGrid}>
      {q.left.map((left, i) => {
        const lit = result ? rowRight(i) : paired[i] || picked === i;
        const placeLit = result ? rowRight(i) || !result.correct : paired[i];
        return (
          <View key={left} style={styles.matchRow}>
            <TouchableOpacity
              onPress={() => !result && setPicked(picked === i ? null : i)}
              disabled={Boolean(result)}
              activeOpacity={0.85}
              style={[styles.matchCell, { backgroundColor: lit ? TURQUOISE_TINT : colors.card, borderColor: picked === i ? colors.text : lit ? TURQUOISE_BORDER : colors.cardBorder }]}
              accessibilityRole="button"
              accessibilityLabel={[left, picked === i ? t('academy.order.selected') : null, paired[i] && !result ? t('academy.task.match.paired', { item: left, place: right[i].text }) : null].filter(Boolean).join(', ')}
              accessibilityState={{ selected: picked === i, disabled: Boolean(result) }}
              testID={`academy-v3-match-left-${i}`}
            >
              <Text style={[styles.matchText, { color: lit ? colors.deepTurquoise : colors.text }]}>{left}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => place(i)}
              disabled={Boolean(result) || picked === null}
              activeOpacity={0.85}
              style={[styles.matchCell, { backgroundColor: placeLit ? TURQUOISE_TINT : colors.card, borderColor: placeLit ? TURQUOISE_BORDER : colors.cardBorder }]}
              accessibilityRole="button"
              accessibilityLabel={text(i)}
              accessibilityState={{ disabled: Boolean(result) || picked === null }}
              testID={`academy-v3-match-right-${i}`}
            >
              <Text style={[styles.matchText, { color: placeLit ? colors.deepTurquoise : colors.text }]}>{text(i)}</Text>
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  options: { gap: spacing.md, marginTop: spacing.md },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  note: { ...textStyles.body, textAlign: 'center' },
  watchFrame: { width: '100%', aspectRatio: 16 / 10, borderRadius: borderRadius.large, borderWidth: 1, overflow: 'hidden', marginTop: spacing.md },
  orderRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: borderRadius.medium, paddingHorizontal: spacing.base, paddingVertical: spacing.base, gap: spacing.md, minHeight: 64 },
  orderNum: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  orderNumText: { ...textStyles.caption, fontWeight: '700' },
  orderText: { ...textStyles.body, flex: 1 },
  orderArrows: { alignItems: 'center' },
  matchGrid: { gap: spacing.md, marginTop: spacing.md },
  matchRow: { flexDirection: 'row', gap: spacing.md },
  matchCell: { flex: 1, minHeight: 56, borderWidth: 1, borderRadius: borderRadius.medium, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  matchText: { ...textStyles.bodyLarge, textAlign: 'center' },
});
