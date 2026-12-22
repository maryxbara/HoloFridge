/**
 * Sunday fridge check (14 Dec 2026, Mariia): "Still in your fridge?", one
 * product card at a time. Swipe right or "Still have" keeps it, up or "Used"
 * takes it out as eaten, left or "Thrown away" deletes it and records it as
 * wasted (Holo's jar, the week recap and Saved this month count it; a restore
 * from Recently Deleted takes the record back). Rules only, no AI, every plan.
 *
 * Undo (14 Dec 2026): an answer changes the fridge only when the next one is
 * given, the last card is answered or the screen is left, so "Undo" simply
 * steps back while the answer is still waiting. The list is taken once when the screen
 * opens, so a card never moves under the user's finger while the fridge refreshes.
 *
 * Used is the Rescue mission's "Already used": one POST /api/stock/consume
 * with an Idempotency-Key, so the savings and the stock history see it like
 * any other use. Nothing is recorded for "Still have".
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { ProductDisc, TURQUOISE_BORDER } from '@/components/academy/lesson/LessonParts';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useInventoryStore, type InventoryItem } from '@/store/useInventoryStore';
import { useAuthStore } from '@/store/useAuthStore';
import { holoAlert } from '@/store/useHoloPromptStore';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { consumeFromFridge } from '@/kcal/stockApi';
import { makeIdempotencyKey } from '@/kcal/mealsApi';
import { trackFeature, trackInventoryConsumed } from '@/services/insightEventTracker';
import { daysLeft } from '@/rescue/mission';
import { outcomeRow, recordRescueOutcome } from '@/rescue/outcomes';
import { useUserCurrency } from '@/achievements/useSavingsCurrency';
import { checkItems, type FridgeCheckAnswer } from '@/fridgecheck/check';
import { useFridgeCheckStore } from '@/fridgecheck/useFridgeCheckStore';

const FRESH_MS = 60_000;
const SWIPE_X = 90;
const SWIPE_UP = 110;

export const FridgeCheckScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const reduceMotion = useReduceMotion();
  const { formatWithUnit } = useMeasurementSystem();
  const { getTranslatedName } = useProductTranslation([]);
  const fetchItems = useInventoryStore((s) => s.fetchItems);
  const deleteItem = useInventoryStore((s) => s.deleteItem);
  const userId = useAuthStore((s) => s.user?.id);
  const markDone = useFridgeCheckStore((s) => s.markDone);
  const currencyCode = useUserCurrency();

  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!userId) {
      setLoaded(true);
      return;
    }
    let live = true;
    fetchItems(userId, { maxAgeMs: FRESH_MS })
      .catch(() => undefined)
      .finally(() => {
        if (live) setLoaded(true);
      });
    return () => {
      live = false;
    };
  }, [userId, fetchItems]);

  const [queue, setQueue] = useState<InventoryItem[] | null>(null);
  useEffect(() => {
    if (queue === null && loaded) setQueue(checkItems(useInventoryStore.getState().items));
  }, [queue, loaded]);

  const [index, setIndex] = useState(0);
  const [counts, setCounts] = useState({ keep: 0, used: 0, gone: 0 });
  const countsRef = useRef(counts);
  countsRef.current = counts;
  const [busy, setBusy] = useState(false);
  const keys = useRef(new Map<string, string>());
  const total = queue?.length ?? 0;
  const current = queue && index < total ? queue[index] : null;
  const done = queue !== null && total > 0 && index >= total;

  // The answer still waiting to change the fridge; "Undo" takes it back.
  const [pending, setPending] = useState<{ item: InventoryItem; kind: FridgeCheckAnswer } | null>(null);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const keyFor = useCallback((item: InventoryItem, kind: FridgeCheckAnswer) => {
    const keyId = `${item.id}:${kind}`;
    const key = keys.current.get(keyId) ?? makeIdempotencyKey();
    keys.current.set(keyId, key);
    return key;
  }, []);

  /** Changes the fridge for one answer; false when it did not save. */
  const commit = useCallback(
    async (p: { item: InventoryItem; kind: FridgeCheckAnswer }): Promise<boolean> => {
      const { item, kind } = p;
      if (kind === 'keep') return true;
      const key = keyFor(item, kind);
      if (kind === 'used') {
        const res = await consumeFromFridge({ mode: 'remove', items: [{ inventory_item_id: item.id, used: Number(item.quantity) }] }, key);
        if (res.ok) trackInventoryConsumed(item, item.quantity, 0);
        if (userId) void fetchItems(userId).catch(() => undefined);
        return res.ok;
      }
      try {
        await deleteItem(item.id);
      } catch {
        return false;
      }
      if (userId) void recordRescueOutcome(outcomeRow(userId, item, 'wasted', currencyCode, key));
      return true;
    },
    [keyFor, userId, fetchItems, deleteItem, currencyCode],
  );

  const flush = useCallback(async (): Promise<boolean> => {
    const p = pendingRef.current;
    if (!p) return true;
    pendingRef.current = null;
    setPending(null);
    const ok = await commit(p);
    if (!ok) holoAlert(t('rescue.errors.title'), t('rescue.errors.body'));
    return ok;
  }, [commit, t]);

  // The last card answered: its answer goes through and the week counts as checked.
  useEffect(() => {
    if (!done) return;
    void flush();
    markDone();
    trackFeature('fridge_check', 'done', { kept: countsRef.current.keep, used: countsRef.current.used, gone: countsRef.current.gone });
  }, [done, flush, markDone]);
  useEffect(() => trackFeature('fridge_check', 'open'), []);

  // Leaving mid-way still saves the answer that was waiting.
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => () => void flushRef.current(), []);

  const x = useSharedValue(0);
  const y = useSharedValue(0);
  useEffect(() => {
    x.value = 0;
    y.value = 0;
  }, [index, x, y]);

  const answer = useCallback(
    async (kind: FridgeCheckAnswer) => {
      if (!current || busy) return;
      const item = current;
      void Haptics.selectionAsync().catch(() => undefined);
      if (pendingRef.current) {
        setBusy(true);
        const ok = await flush();
        setBusy(false);
        if (!ok) {
          x.value = withSpring(0);
          y.value = withSpring(0);
          return;
        }
      }
      setPending({ item, kind });
      pendingRef.current = { item, kind };
      setCounts((c) => ({ ...c, [kind]: c[kind] + 1 }));
      setIndex((i) => (queue?.[i]?.id === item.id ? i + 1 : i));
    },
    [current, busy, flush, queue, x, y],
  );

  const undo = useCallback(() => {
    const p = pendingRef.current;
    if (!p || busy) return;
    pendingRef.current = null;
    setPending(null);
    setCounts((c) => ({ ...c, [p.kind]: Math.max(0, c[p.kind] - 1) }));
    setIndex((i) => Math.max(0, i - 1));
    trackFeature('fridge_check', 'undo');
  }, [busy]);

  const pan = Gesture.Pan()
    .enabled(!!current && !busy && !reduceMotion)
    .onUpdate((e) => {
      x.value = e.translationX;
      y.value = Math.min(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY < -SWIPE_UP && Math.abs(e.translationY) > Math.abs(e.translationX)) runOnJS(answer)('used');
      else if (e.translationX > SWIPE_X) runOnJS(answer)('keep');
      else if (e.translationX < -SWIPE_X) runOnJS(answer)('gone');
      else {
        x.value = withSpring(0);
        y.value = withSpring(0);
      }
    });
  const cardStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${x.value / 24}deg` }] }));

  // One piece needs no number ("Cucumber", not "Cucumber · 1"); anything else keeps its amount.
  const qtyLabel = (item: InventoryItem): string | null => {
    const unit = (item.unit || '').toLowerCase().trim();
    const piece = !unit || unit === 'pcs' || unit === 'pc' || unit === 'piece' || unit === 'pieces';
    return piece && Number(item.quantity) === 1 ? null : formatWithUnit(item.quantity, item.unit);
  };
  /** Past its date, today or tomorrow: the date reads amber. */
  const urgent = (item: InventoryItem): boolean => {
    const days = daysLeft(item.expiration_date);
    return days !== null && days <= 1;
  };
  const dateLine = (item: InventoryItem) => {
    const days = daysLeft(item.expiration_date);
    if (days === null) return null;
    if (days < 0) return t('fridgeCheck.past');
    if (days === 0) return t('rescue.ends.today');
    if (days === 1) return t('rescue.ends.tomorrow');
    return t('rescue.ends.in_days', { count: days });
  };

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} testID="fridge-check-back">
            <Ionicons name="chevron-back" size={26} color={colors.textSecondary} />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t(new Date().getDay() <= 1 ? 'fridgeCheck.eyebrow' : 'fridgeCheck.eyebrow_week')}</Text>
            {current ? <Text style={[styles.title, { color: colors.text }]}>{t('fridgeCheck.title')}</Text> : null}
          </View>
          {current ? <Text style={[styles.count, { color: colors.textTertiary }]}>{t('fridgeCheck.progress', { current: index + 1, total })}</Text> : null}
        </View>

        {total > 0 && !done ? (
          <View style={styles.progress}>
            {queue!.map((item, i) => (
              <View key={item.id} style={[styles.segment, { backgroundColor: i < index ? colors.deepTurquoise : i === index ? TURQUOISE_BORDER : colors.divider }]} />
            ))}
          </View>
        ) : null}

        {current ? (
          <View style={styles.body} testID="fridge-check">
            <View style={styles.stack}>
              {index + 1 < total ? <View style={[styles.stackBack, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} /> : null}
              <GestureDetector gesture={pan}>
                <Animated.View
                  style={[styles.card, { backgroundColor: colors.surface, borderColor: TURQUOISE_BORDER }, cardStyle]}
                  accessible
                  accessibilityLabel={`${getTranslatedName(current.name) || current.name}. ${t('fridgeCheck.hint')}`}
                  testID={`fridge-check-card-${current.id}`}
                >
                  <ProductDisc name={current.name} size={120} />
                  <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
                    {getTranslatedName(current.name) || current.name}
                  </Text>
                  {qtyLabel(current) ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{qtyLabel(current)}</Text> : null}
                  {dateLine(current) ? (
                    <View style={[styles.datePill, urgent(current) ? styles.datePillWarm : { borderColor: colors.cardBorder }]}>
                      <Text style={[styles.datePillText, { color: urgent(current) ? colors.warning : colors.textSecondary }]}>{dateLine(current)}</Text>
                    </View>
                  ) : null}
                </Animated.View>
              </GestureDetector>
            </View>
            {pending ? (
              <TouchableOpacity onPress={undo} disabled={busy} style={[styles.undo, { borderColor: colors.cardBorder }]} accessibilityRole="button" accessibilityLabel={t('fridgeCheck.undo_label', { item: getTranslatedName(pending.item.name) || pending.item.name })} testID="fridge-check-undo">
                <Ionicons name="arrow-undo-outline" size={14} color={colors.deepTurquoise} />
                <Text style={[styles.undoText, { color: colors.deepTurquoise }]}>{t('fridgeCheck.undo')}</Text>
              </TouchableOpacity>
            ) : (
              <Text style={[styles.hint, { color: colors.textTertiary }]}>{t('fridgeCheck.hint')}</Text>
            )}
            {/* 14 Dec 2026 (lux pass): three equal round controls, each where its swipe goes, the word under it. */}
            <View style={styles.actions}>
              {(
                [
                  { kind: 'gone', icon: 'close', label: t('fridgeCheck.actions.gone') },
                  { kind: 'used', icon: 'arrow-up', label: t('fridgeCheck.actions.used') },
                  { kind: 'keep', icon: 'checkmark', label: t('fridgeCheck.actions.keep') },
                ] as const
              ).map((a) => {
                const primary = a.kind === 'keep';
                return (
                  <TouchableOpacity
                    key={a.kind}
                    onPress={() => void answer(a.kind)}
                    disabled={busy}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={a.label}
                    style={styles.action}
                    testID={`fridge-check-${a.kind}`}
                  >
                    <View
                      style={[
                        styles.round,
                        primary
                          ? { backgroundColor: colors.deepTurquoise, borderColor: colors.deepTurquoise, shadowColor: colors.deepTurquoise }
                          : { backgroundColor: colors.card, borderColor: colors.cardBorder },
                        primary && styles.roundGlow,
                      ]}
                    >
                      <Ionicons name={a.icon} size={26} color={primary ? '#0A0A0A' : colors.text} />
                    </View>
                    <Text style={[styles.actionLabel, { color: primary ? colors.deepTurquoise : colors.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                      {a.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ) : done ? (
          <View style={styles.done} testID="fridge-check-done">
            <HoloHologram size={120} intensity={0.9} interactive={false} animationState="idle" />
            <Text style={[styles.doneTitle, { color: colors.text }]}>{t('fridgeCheck.done_title')}</Text>
            <View style={styles.tiles} accessible accessibilityLabel={t('fridgeCheck.done_body', { kept: counts.keep, used: counts.used, gone: counts.gone })}>
              {(
                [
                  { key: 'keep', n: counts.keep, label: t('fridgeCheck.actions.keep') },
                  { key: 'used', n: counts.used, label: t('fridgeCheck.actions.used') },
                  { key: 'gone', n: counts.gone, label: t('fridgeCheck.actions.gone') },
                ] as const
              ).map((tile) => (
                <View
                  key={tile.key}
                  style={[styles.tile, tile.key === 'used' && tile.n > 0 ? { borderColor: TURQUOISE_BORDER } : { borderColor: colors.cardBorder }, { backgroundColor: colors.card }]}
                >
                  <Text style={[styles.tileNum, { color: tile.key === 'used' && tile.n > 0 ? colors.deepTurquoise : colors.text }]}>{tile.n}</Text>
                  <Text style={[styles.tileLabel, { color: colors.textTertiary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {tile.label}
                  </Text>
                </View>
              ))}
            </View>
            {counts.gone > 0 ? <Text style={[styles.doneNote, { color: colors.textTertiary }]}>{t('fridgeCheck.done_thrown_note')}</Text> : null}
            <View style={styles.doneAction}>
              <Button title={t('common.done')} onPress={() => navigation.goBack()} />
            </View>
          </View>
        ) : queue !== null ? (
          <View style={styles.done} testID="fridge-check-empty">
            <Text style={[styles.doneBody, { color: colors.textSecondary }]}>{t('fridgeCheck.empty')}</Text>
            <View style={styles.doneAction}>
              <Button title={t('common.done')} variant="secondary" onPress={() => navigation.goBack()} />
            </View>
          </View>
        ) : null}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: layout.screenPadding, paddingTop: spacing.md },
  headerText: { flex: 1, marginLeft: spacing.sm, marginRight: spacing.md },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, textTransform: 'uppercase' },
  title: { ...textStyles.h2, fontSize: 22, fontWeight: '600', letterSpacing: -0.2 },
  count: { ...textStyles.caption },
  progress: { flexDirection: 'row', gap: 4, paddingHorizontal: layout.screenPadding, marginTop: spacing.base },
  segment: { flex: 1, height: 3, borderRadius: borderRadius.round },
  body: { flex: 1, paddingHorizontal: layout.screenPadding, justifyContent: 'center' },
  stack: { height: 340, alignItems: 'center', justifyContent: 'center' },
  stackBack: { position: 'absolute', width: '84%', height: 300, borderRadius: borderRadius.large, borderWidth: 1, transform: [{ rotate: '-4deg' }] },
  card: { width: '84%', height: 300, borderRadius: borderRadius.large, borderWidth: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  name: { ...textStyles.h2, fontWeight: '700', marginTop: spacing.lg, textAlign: 'center' },
  meta: { ...textStyles.body, marginTop: spacing.xs, textAlign: 'center' },
  hint: { ...textStyles.caption, textAlign: 'center', marginTop: spacing.base },
  undo: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, marginTop: spacing.base, minHeight: 36, paddingHorizontal: spacing.base, borderRadius: borderRadius.round, borderWidth: 1 },
  undoText: { ...textStyles.caption, fontWeight: '600' },
  actions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xl, paddingHorizontal: spacing.lg },
  action: { flex: 1, alignItems: 'center', gap: spacing.sm },
  round: { width: 68, height: 68, borderRadius: 34, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  roundGlow: { shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 0 }, elevation: 8 },
  actionLabel: { ...textStyles.caption, fontWeight: '600', letterSpacing: 0.2 },
  datePill: { marginTop: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
  datePillWarm: { backgroundColor: 'rgba(245, 193, 86, 0.12)', borderColor: 'rgba(245, 193, 86, 0.4)' },
  datePillText: { ...textStyles.caption, fontWeight: '600' },
  tiles: { flexDirection: 'row', gap: spacing.sm, alignSelf: 'stretch', marginTop: spacing.lg },
  tile: { flex: 1, borderWidth: 1, borderRadius: borderRadius.large, paddingVertical: spacing.base, alignItems: 'center' },
  tileNum: { ...textStyles.h2, fontWeight: '500' },
  tileLabel: { ...textStyles.caption, marginTop: 2 },
  done: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: layout.screenPadding },
  doneTitle: { ...textStyles.h3, textAlign: 'center', marginTop: spacing.lg },
  doneBody: { ...textStyles.body, textAlign: 'center', marginTop: spacing.sm },
  doneNote: { ...textStyles.caption, textAlign: 'center', marginTop: spacing.sm },
  doneAction: { alignSelf: 'stretch', marginTop: spacing.xl },
});
