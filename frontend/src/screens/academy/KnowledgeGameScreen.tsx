/**
 * Knowledge games (24 Nov 2026, Mariia: "from the knowledge cards make the same
 * blocks as games, interactive, with XP, lux premium"). One card or a whole
 * section, three questions per card: pick one, true or myth, sort into two.
 * Each finished card pays its XP once (the server keeps the first time); the
 * last screen is Holo, proud, with the XP the round earned.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useInsets, useLux } from '@/components/lux/kit';
import { V3LoadFailed } from '@/screens/academy/AcademyTracksScreen';
import { fetchArticles, finalQuestions, FINAL_TEST, gameXp, pick, postKnowledgeComplete, postKnowledgeFinal, type Article, type GameQuestion } from '@/academy/articles/api';
import { coverFor } from '@/academy/articles/covers';
import { localDate } from '@/academy/lesson';
import { newKey } from '@/academy/outbox';
import type { RootStackParamList } from '@/navigation/types';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { LABELS, NutritionLabel } from '@/components/academy/NutritionLabel';
import { LessonReward } from '@/components/academy/LessonReward';

/**
 * 24 Nov 2026 (Mariia: show the products, not just words). A short label that
 * names a product ("Raisins", "Olive oil") gets its Holo product picture; longer
 * phrases stay text-only so a sentence never gets a wrong picture.
 */
function productEmoji(loc: { en: string } | null | undefined): string | null {
  const en = loc?.en?.trim();
  if (!en || en.split(/\s+/).length > 3 || /\d/.test(en) || /\b(on|of|in|with|the|a|to|for|per|by|at)\b/i.test(en)) return null;
  let e: string | null = null;
  try {
    // Lazy: productIcons pulls in i18n, which the screen tests don't load.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    e = (require('@/utils/productIcons') as typeof import('@/utils/productIcons')).getProductIcon(en);
  } catch {
    return null;
  }
  return e && e !== '📦' ? e : null;
}

type Route = RouteProp<RootStackParamList, 'AcademyKnowledgeGame'>;
type Step = { card: Article; q: GameQuestion; index: number; last: boolean };

const HOLO_PROUD = require('@/assets/holo/poses/holo_proud.png');
const HOLO_THINK = require('@/assets/holo/poses/holo_thinking.png');
const HOLO_HAPPY = require('@/assets/holo/poses/holo_happy.png');
const HOLO_ENCOURAGE = require('@/assets/holo/poses/holo_encouraging.png');

/** Stable shuffle per card and question, so a retry shows the same order. */
function order(n: number, seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    const j = Math.abs(h) % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const tap = () => void Haptics.selectionAsync().catch(() => undefined);
const buzz = (ok: boolean) => void Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => undefined);

export const KnowledgeGameScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const insets = useInsets();
  const navigation = useNavigation<any>();
  const { params } = useRoute<Route>();
  const lang = i18n.language;

  const [cards, setCards] = useState<Article[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    const all = (await fetchArticles(params.sectionKey)).filter((a) => a.game?.questions?.length);
    const chosen = params.slug ? all.filter((a) => a.slug === params.slug) : all;
    if (!chosen.length) setFailed(true);
    setCards(chosen);
  }, [params.sectionKey, params.slug]);
  useEffect(() => {
    void load();
  }, [load]);

  const isFinal = !!params.final;
  const steps = useMemo<Step[]>(() => {
    if (isFinal) return finalQuestions(cards ?? []).map(({ card, index }) => ({ card, q: card.game!.questions[index], index, last: false }));
    const out: Step[] = [];
    for (const card of cards ?? []) {
      const qs = card.game!.questions;
      qs.forEach((q, index) => out.push({ card, q, index, last: index === qs.length - 1 }));
    }
    return out;
  }, [cards, isFinal]);

  const [at, setAt] = useState(0);
  /** First-try right answers per card slug. */
  const right = useRef<Record<string, number>>({});
  const keys = useRef<Record<string, string>>({});
  const [earned, setEarned] = useState(0);
  /** 25 Nov 2026: what the round pays by our own count, shown at once while the server confirms (no "…" pill). */
  const [guess, setGuess] = useState(0);
  const [posting, setPosting] = useState(0);
  const [done, setDone] = useState(false);
  const [answered, setAnswered] = useState<null | boolean>(null);
  /** Final test: first-try right answers, and what the server said. */
  const finalRight = useRef(0);
  const finalKey = useRef<string | null>(null);
  const [finalResult, setFinalResult] = useState<null | { passed: boolean; xp: number; already: boolean }>(null);
  const postFinal = useCallback(async (correct: number, total: number) => {
    finalKey.current ??= newKey('academy-knf');
    setPosting((n) => n + 1);
    const res = await postKnowledgeFinal({ section: params.sectionKey, correct, total, date: localDate() }, finalKey.current).catch(() => null);
    const passed = correct >= Math.ceil((FINAL_TEST.pass / FINAL_TEST.questions) * total);
    setFinalResult(res?.ok ? { passed: res.data.passed, xp: res.data.xp, already: res.data.already } : { passed, xp: passed ? FINAL_TEST.xp : 0, already: false });
    setPosting((n) => n - 1);
  }, [params.sectionKey]);

  const step = steps[at];
  const total = steps.length;

  const finishCard = useCallback(
    async (card: Article) => {
      const correct = right.current[card.slug] ?? 0;
      keys.current[card.slug] ??= newKey('academy-kn');
      setGuess((g) => g + gameXp(card.game!, correct));
      setPosting((n) => n + 1);
      const res = await postKnowledgeComplete({ slug: card.slug, correct, date: localDate() }, keys.current[card.slug]).catch(() => null);
      const xp = res?.ok ? (res.data.already ? 0 : res.data.xp) : gameXp(card.game!, correct);
      setEarned((e) => e + xp);
      setPosting((n) => n - 1);
    },
    [],
  );

  const onAnswer = (ok: boolean) => {
    if (!step || answered !== null) return;
    buzz(ok);
    if (ok) right.current[step.card.slug] = (right.current[step.card.slug] ?? 0) + 1;
    if (ok && isFinal) finalRight.current += 1;
    setAnswered(ok);
  };

  const next = () => {
    if (!step) return;
    tap();
    if (step.last && !isFinal) void finishCard(step.card);
    setAnswered(null);
    if (at >= total - 1) {
      if (isFinal) void postFinal(finalRight.current, total);
      setDone(true);
    }
    else setAt((v) => v + 1);
  };

  // 24 Nov 2026: after a bridge the lesson can be the first screen above the tabs' root; never GO_BACK into nothing.
  const close = () => (navigation.canGoBack?.() !== false ? navigation.goBack() : (navigation as any).reset({ index: 0, routes: [{ name: 'Main' }] }));

  if (cards === null) {
    return (
      <ScreenBackground>
        <ActivityIndicator color={p.teal} style={{ marginTop: insets.top + 80 }} />
      </ScreenBackground>
    );
  }
  if (failed || !step) {
    return (
      <ScreenBackground>
        <View style={{ paddingTop: insets.top + 60, paddingHorizontal: 20 }}>
          <V3LoadFailed onRetry={load} />
        </View>
      </ScreenBackground>
    );
  }

  if (done && isFinal) {
    const passed = finalResult?.passed ?? false;
    const retry = () => {
      finalRight.current = 0;
      finalKey.current = null;
      right.current = {};
      setFinalResult(null);
      setAt(0);
      setDone(false);
    };
    return (
      <LessonReward
        eyebrow={params.title}
        title={finalResult === null ? t('academy.final.checking') : passed ? t('academy.final.passed') : t('academy.final.almost')}
        sub={t('academy.final.score', { right: finalRight.current, total, pass: Math.ceil((FINAL_TEST.pass / FINAL_TEST.questions) * total) })}
        xp={finalResult === null ? 0 : finalResult.xp}
        lines={finalResult?.passed && finalResult.xp > 0 ? [{ label: t('academy.final.badge'), xp: finalResult.xp }] : []}
        holo={passed ? t('academy.final.holo_passed') : t('academy.final.holo_almost')}
        xpText={t('academy.game.xp', { xp: finalResult?.xp ?? 0 })}
        xpTestID="knowledge-final-xp"
        cta={passed || finalResult === null ? t('academy.game.finish') : t('academy.final.retry')}
        onCta={passed || finalResult === null ? close : retry}
        secondary={!passed && finalResult !== null ? { label: t('academy.game.finish'), onPress: close } : null}
        testID="knowledge-final-done"
      />
    );
  }

  if (done) {
    const perfect = Object.values(right.current).reduce((s, n) => s + n, 0) === total;
    const shown = posting > 0 ? guess : earned;
    // 25 Nov 2026: the same reward screen as after a Challenge day — Holo, XP, rank, what's next.
    return (
      <LessonReward
        eyebrow={params.title}
        title={perfect ? t('academy.game.done_perfect') : t('academy.game.done_title')}
        sub={t('academy.game.done_score', { right: Object.values(right.current).reduce((s, n) => s + n, 0), total })}
        xp={shown}
        lines={shown > 0 ? [{ label: t('academy.game.done_cards', { count: cards.length }), xp: shown }] : []}
        holo={t('academy.game.done_line', { count: cards.length })}
        xpText={t('academy.game.xp', { xp: shown })}
        xpTestID="knowledge-game-xp"
        cta={t('academy.game.finish')}
        onCta={close}
        testID="knowledge-game-done"
      />
    );
  }

  const q = step.q;
  const holo = answered === null ? HOLO_THINK : answered ? HOLO_HAPPY : HOLO_ENCOURAGE;
  const bubble = answered === null ? t(`academy.game.prompt_${q.type}`) : answered ? t('academy.game.right') : t('academy.game.wrong');

  return (
    <ScreenBackground>
      <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <Round onPress={close} label={t('common.close')} />
        <View style={styles.segments} accessibilityRole="progressbar" accessibilityValue={{ now: at + 1, min: 1, max: total }}>
          {steps.map((_, k) => (
            <View key={k} style={[styles.segment, { backgroundColor: k <= at ? p.teal : p.dark ? p.ring : 'rgba(10,10,10,0.08)' }]} />
          ))}
        </View>
        <Text style={[styles.count, { color: p.muted }]}>{`${at + 1}/${total}`}</Text>
      </View>

      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 120 }]} showsVerticalScrollIndicator={false}>
        <View style={styles.cardHead}>
          <Image source={coverFor(step.card.section_key, step.card.cover_url)} style={styles.thumb} contentFit="cover" accessibilityIgnoresInvertColors />
          <View style={styles.flex}>
            <Text style={[styles.eyebrow, { color: p.tealSoft }]} numberOfLines={1}>
              {params.title.toUpperCase()}
            </Text>
            <Text style={[styles.cardTitle, { color: p.soft }]} numberOfLines={1}>
              {pick(step.card.title, lang)}
            </Text>
          </View>
        </View>

        <View style={styles.holoRow}>
          <View style={[styles.holoDisc, { borderColor: p.holoRing, backgroundColor: p.holoBg }]}>
            <Image source={holo} style={styles.holoImg} contentFit="contain" accessibilityIgnoresInvertColors />
          </View>
          <View style={[styles.bubble, { backgroundColor: p.card, borderColor: p.cardBorder }]}>
            <Text style={[styles.bubbleText, { color: p.ink }]}>{bubble}</Text>
          </View>
        </View>

        {LABELS[step.card.slug]?.[step.index] ? (
          <NutritionLabel spec={LABELS[step.card.slug]![step.index]!} ink={p.ink} soft={p.soft} border={p.cardBorder} surface={p.card} />
        ) : null}
        {q.type === 'pick' ? <PickQ key={at} q={q} seed={`${step.card.slug}:${step.index}`} lang={lang} onAnswer={onAnswer} /> : null}
        {q.type === 'tf' ? <TrueFalseQ key={at} q={q} lang={lang} onAnswer={onAnswer} /> : null}
        {q.type === 'split' ? <SplitQ key={at} q={q} seed={`${step.card.slug}:${step.index}`} lang={lang} onAnswer={onAnswer} /> : null}
      </ScrollView>

      {answered !== null ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + 20 }]}>
          <Pressable onPress={next} style={[styles.cta, { backgroundColor: p.teal }]} accessibilityRole="button" testID="knowledge-game-next">
            <Text style={[styles.ctaText, { color: p.tealInk }]}>{at >= total - 1 ? t('academy.game.see_result') : t('academy.game.next')}</Text>
          </Pressable>
        </View>
      ) : null}
    </ScreenBackground>
  );
};

function Round({ onPress, label }: { onPress: () => void; label: string }) {
  const p = useLux();
  return (
    <Pressable onPress={onPress} style={[styles.round, { borderColor: p.dark ? p.ring : 'rgba(10,10,10,0.08)', backgroundColor: p.dark ? p.glass : '#FFFFFF' }]} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} testID="knowledge-game-x">
      <Ionicons name="close" size={20} color={p.ink} />
    </Pressable>
  );
}

function Why({ text }: { text: string }) {
  const p = useLux();
  return (
    <View style={[styles.why, { borderColor: p.holoRing, backgroundColor: p.holoBg }]}>
      <Text style={[styles.whyText, { color: p.ink }]}>{text}</Text>
    </View>
  );
}

/** getProductIcon returns either a unicode emoji or a Holo id ("emoji_0408"). */
function ProductPic({ code, name, size }: { code: string; name: string; size: number }) {
  return code.startsWith('emoji_') ? <HoloEmoji id={code} name={name} size={size} /> : <HoloEmoji emoji={code} name={name} size={size} />;
}

function Option({ label, state, onPress, testID, emoji }: { label: string; state: 'idle' | 'right' | 'wrong' | 'answer' | 'dim'; onPress?: () => void; testID?: string; emoji?: string | null }) {
  const p = useLux();
  const border = state === 'right' || state === 'answer' ? p.teal : state === 'wrong' ? p.danger : p.cardBorder;
  const bg = state === 'right' ? (p.dark ? 'rgba(46,196,182,0.14)' : 'rgba(46,196,182,0.12)') : state === 'wrong' ? (p.dark ? 'rgba(232,120,110,0.12)' : 'rgba(232,120,110,0.10)') : p.card;
  const icon = state === 'right' || state === 'answer' ? 'checkmark-circle' : state === 'wrong' ? 'close-circle' : null;
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={[styles.option, { borderColor: border, backgroundColor: bg, opacity: state === 'dim' ? 0.55 : 1 }]} accessibilityRole="button" testID={testID}>
      {emoji ? <ProductPic code={emoji} name={label} size={34} /> : null}
      <Text style={[styles.optionText, { color: p.ink }]}>{label}</Text>
      {icon ? <Ionicons name={icon} size={22} color={state === 'wrong' ? p.danger : p.teal} /> : null}
    </Pressable>
  );
}

function PickQ({ q, seed, lang, onAnswer }: { q: Extract<GameQuestion, { type: 'pick' }>; seed: string; lang: string; onAnswer: (ok: boolean) => void }) {
  const p = useLux();
  const ord = useMemo(() => order(q.options.length, seed), [q.options.length, seed]);
  const [chosen, setChosen] = useState<number | null>(null);
  return (
    <View>
      <Text style={[styles.question, { color: p.ink }]}>{pick(q.q, lang)}</Text>
      <View style={styles.options}>
        {ord.map((i) => {
          const state = chosen === null ? 'idle' : i === chosen ? (i === q.answer ? 'right' : 'wrong') : i === q.answer ? 'answer' : 'dim';
          return (
            <Option
              key={i}
              label={pick(q.options[i], lang)}
              emoji={productEmoji(q.options[i])}
              state={state}
              onPress={chosen === null ? () => (setChosen(i), onAnswer(i === q.answer)) : undefined}
              testID={`knowledge-game-option-${i}`}
            />
          );
        })}
      </View>
      {chosen !== null ? <Why text={pick(q.why, lang)} /> : null}
    </View>
  );
}

function TrueFalseQ({ q, lang, onAnswer }: { q: Extract<GameQuestion, { type: 'tf' }>; lang: string; onAnswer: (ok: boolean) => void }) {
  const { t } = useTranslation();
  const p = useLux();
  const [chosen, setChosen] = useState<boolean | null>(null);
  const cell = (v: boolean) => {
    const state = chosen === null ? 'idle' : chosen === v ? (v === q.answer ? 'right' : 'wrong') : v === q.answer ? 'answer' : 'dim';
    return (
      <View style={styles.flex} key={String(v)}>
        <Option label={t(v ? 'academy.game.fact' : 'academy.game.myth')} state={state} onPress={chosen === null ? () => (setChosen(v), onAnswer(v === q.answer)) : undefined} testID={`knowledge-game-${v ? 'fact' : 'myth'}`} />
      </View>
    );
  };
  return (
    <View>
      <View style={[styles.statement, { borderColor: p.cardBorder, backgroundColor: p.card }]}>
        <Text style={[styles.statementText, { color: p.ink }]}>{/[«»"“”]/.test(pick(q.q, lang)) ? pick(q.q, lang) : `«${pick(q.q, lang)}»`}</Text>
      </View>
      <View style={styles.row}>{[true, false].map(cell)}</View>
      {chosen !== null ? <Why text={pick(q.why, lang)} /> : null}
    </View>
  );
}

function SplitQ({ q, seed, lang, onAnswer }: { q: Extract<GameQuestion, { type: 'split' }>; seed: string; lang: string; onAnswer: (ok: boolean) => void }) {
  const { t } = useTranslation();
  const p = useLux();
  const ord = useMemo(() => order(q.items.length, seed), [q.items.length, seed]);
  const [placed, setPlaced] = useState<{ item: number; bin: 0 | 1 }[]>([]);
  const k = placed.length;
  const current = k < ord.length ? ord[k] : null;
  const rights = placed.filter((x) => q.items[x.item].bin === x.bin).length;
  const put = (bin: 0 | 1) => {
    if (current === null) return;
    const ok = q.items[current].bin === bin;
    void (ok ? Haptics.selectionAsync() : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)).catch(() => undefined);
    const nextPlaced = [...placed, { item: current, bin }];
    setPlaced(nextPlaced);
    if (nextPlaced.length === ord.length) {
      const total = nextPlaced.filter((x) => q.items[x.item].bin === x.bin).length;
      onAnswer(total >= ord.length - 1);
    }
  };
  // 24 Nov 2026 (Mariia): the question says what to decide, and the two bins ARE the buttons —
  // no duplicate labels, and neither side is highlighted, so nothing hints at the answer.
  const bin = (b: 0 | 1) => (
    <Pressable
      key={b}
      onPress={() => put(b)}
      disabled={current === null}
      style={({ pressed }) => [styles.bin, { borderColor: pressed ? p.teal : p.cardBorder, backgroundColor: p.card }]}
      accessibilityRole="button"
      accessibilityLabel={pick(q.bins[b], lang)}
      testID={`knowledge-game-bin-${b}`}
    >
      <Text style={[styles.binTitle, { color: p.ink }]} numberOfLines={3}>
        {pick(q.bins[b], lang)}
      </Text>
      {placed
        .filter((x) => x.bin === b)
        .map((x) => {
          const ok = q.items[x.item].bin === x.bin;
          return (
            <View key={x.item} style={[styles.chip, { borderColor: ok ? p.teal : p.danger }]}>
              <Text style={[styles.chipText, { color: p.ink }]} numberOfLines={2}>
                {pick(q.items[x.item].label, lang)}
              </Text>
              <Ionicons name={ok ? 'checkmark' : 'close'} size={14} color={ok ? p.teal : p.danger} />
            </View>
          );
        })}
      {current !== null ? <Text style={[styles.binHint, { color: p.muted }]}>{t('academy.game.split_tap')}</Text> : null}
    </Pressable>
  );
  return (
    <View>
      <Text style={[styles.question, { color: p.ink }]}>{q.q ? pick(q.q, lang) : t('academy.game.split_q')}</Text>
      {current !== null ? (
        <View style={[styles.itemCard, { borderColor: p.teal, backgroundColor: p.card }]} testID="knowledge-game-item">
          {productEmoji(q.items[current].label) ? (
            <View style={[styles.itemDisc, { backgroundColor: p.dark ? 'rgba(255,255,255,0.06)' : '#FFFFFF', borderColor: p.cardBorder }]}>
              <ProductPic code={productEmoji(q.items[current].label)!} name={pick(q.items[current].label, lang)} size={64} />
            </View>
          ) : null}
          <Text style={[styles.itemText, { color: p.ink }]}>{pick(q.items[current].label, lang)}</Text>
          <Text style={[styles.itemHint, { color: p.muted }]}>{`${k + 1}/${ord.length}`}</Text>
        </View>
      ) : (
        <Why text={t('academy.game.split_result', { right: rights, total: ord.length })} />
      )}
      <View style={[styles.row, { marginTop: 14 }]}>
        {bin(0)}
        {bin(1)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  segments: { flex: 1, flexDirection: 'row', gap: 4 },
  segment: { flex: 1, height: 4, borderRadius: 2 },
  count: { fontSize: 13, fontWeight: '500', minWidth: 34, textAlign: 'right' },
  body: { paddingHorizontal: 20, paddingTop: 18 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 44, height: 44, borderRadius: 12 },
  eyebrow: { fontSize: 11, letterSpacing: 2.2, fontWeight: '600' },
  cardTitle: { fontSize: 14, marginTop: 3 },
  holoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 },
  holoDisc: { width: 58, height: 58, borderRadius: 29, borderWidth: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  holoImg: { width: 48, height: 48 },
  bubble: { flex: 1, borderWidth: 1, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 16 },
  bubbleText: { fontSize: 15, lineHeight: 21 },
  question: { fontSize: 24, lineHeight: 30, fontWeight: '600', letterSpacing: -0.4, marginTop: 24 },
  options: { gap: 10, marginTop: 18 },
  option: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderWidth: 1, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 14 },
  optionText: { flex: 1, fontSize: 16, lineHeight: 21, fontWeight: '500' },
  statement: { marginTop: 24, borderWidth: 1, borderRadius: 24, padding: 22 },
  statementText: { fontSize: 21, lineHeight: 28, fontWeight: '600', letterSpacing: -0.3 },
  row: { flexDirection: 'row', gap: 10, marginTop: 16 },
  why: { marginTop: 16, borderWidth: 1, borderRadius: 18, padding: 14 },
  whyText: { fontSize: 15, lineHeight: 21 },
  itemCard: { marginTop: 18, borderWidth: 1.5, borderRadius: 24, paddingVertical: 28, paddingHorizontal: 20, alignItems: 'center' },
  itemText: { fontSize: 22, lineHeight: 28, fontWeight: '600', textAlign: 'center' },
  itemDisc: { width: 104, height: 104, borderRadius: 52, borderWidth: 1, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 14 },
  itemHint: { fontSize: 12, marginTop: 8 },
  binBtn: { flex: 1, minHeight: 56, borderWidth: 1, borderRadius: 28, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  binBtnText: { fontSize: 15, fontWeight: '600', textAlign: 'center' },
  bin: { flex: 1, minHeight: 150, borderWidth: 1, borderRadius: 22, padding: 14, gap: 8 },
  binTitle: { fontSize: 16, lineHeight: 21, fontWeight: '600', marginBottom: 2 },
  binHint: { fontSize: 12, marginTop: 'auto' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 6 },
  chipText: { flex: 1, fontSize: 12.5 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16 },
  actions: { paddingHorizontal: 16 },
  cta: { height: 56, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontSize: 16, fontWeight: '600' },
  doneBody: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  glow: { position: 'absolute', width: 260, height: 260, borderRadius: 130, top: '16%' },
  doneHolo: { width: 180, height: 180 },
  doneTitle: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.5, textAlign: 'center', marginTop: 8 },
  xpPill: { marginTop: 16, borderWidth: 1, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8 },
  xpText: { fontSize: 16, fontWeight: '700', letterSpacing: 0.4 },
  doneLine: { fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 14, maxWidth: 320 },
});
