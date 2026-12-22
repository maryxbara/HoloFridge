/**
 * "Your usuals" on the fridge page: the products this person keeps buying and
 * using (store/useProductHistoryStore.ts), one tap to put one back in the
 * fridge, and History: what came in and what was used, newest first.
 * Shown once there is something usual that is not already in the fridge.
 *
 * 26 Nov 2026 (Mariia: "make history of what user usually buying, how in shopping
 * list we have"): until the fridge has its own history, the chips are filled from
 * the same purchase history as Shopping → Buy again (products ticked off on two
 * or more shop days), so the card is useful from the first day.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { EmojiTile, Eyebrow, LuxCard, LuxSheet, Pill, useLux } from '@/components/lux/kit';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { holoToast } from '@/store/useHoloToastStore';
import { useInventoryLimitGate } from '@/features/subscription/useInventoryLimitGate';
import { resolveProductEmoji } from '@/lib/emoji/resolveProductEmoji';
import { productKey, selectUsuals, useMyHistoryBook, type UsualProduct } from '@/store/useProductHistoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { activeNotUsual, deriveUsuals, localDayKey, useNotUsualStore, type PastList, type Usual } from '@/shopping/buyAgain';
import { getProductCategory } from '@/utils/productDetection';

const USUALS_LIMIT = 12;

/** A Buy again usual as a fridge chip: bought on `days.length` shop days. */
export function boughtToUsual(u: Usual): UsualProduct {
  let category: string | null = null;
  let location: string | null = null;
  try {
    const c = getProductCategory(u.name);
    category = c.category ?? null;
    location = c.location ?? null;
  } catch {
    // Detection is best effort; the fridge files it under "other".
  }
  return {
    key: productKey(u.name),
    name: u.name,
    emoji: null,
    category,
    location,
    unit: u.size?.unit ?? null,
    quantity: u.size?.quantity ?? null,
    added: u.days.length,
    used: 0,
    lastAt: Date.parse(u.lastDay) || 0,
  };
}

/** Fridge usuals first, then what the shopping list says they keep buying, no repeats, nothing already in. */
export function mergeUsuals(own: UsualProduct[], bought: Usual[], inFridge: Iterable<string>, limit = USUALS_LIMIT): UsualProduct[] {
  const skip = new Set([...inFridge].map(productKey));
  const out = [...own];
  const seen = new Set(own.map((u) => u.key));
  for (const b of [...bought].sort((a, z) => z.days.length - a.days.length || a.daysLeft - z.daysLeft)) {
    if (out.length >= limit) break;
    const u = boughtToUsual(b);
    if (seen.has(u.key) || skip.has(u.key)) continue;
    seen.add(u.key);
    out.push(u);
  }
  return out.slice(0, limit);
}

function dayLabel(at: number, t: (k: string, o?: any) => string, now = Date.now()): string {
  const days = Math.floor((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return t('usuals.today');
  if (days === 1) return t('usuals.yesterday');
  return t('usuals.days_ago', { count: days });
}

/** The person's usuals (fridge history first, then Buy again), minus what is already in. Shared with QuickFridge (27 Nov 2026). */
export function useUsualProducts(inFridge: string[]) {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const book = useMyHistoryBook(userId);
  const lists = useShoppingListStore((s) => s.lists);
  const notUsualMarks = useNotUsualStore((s) => s.marks);
  const bought = useMemo(() => {
    const loaded = (lists ?? []).filter((l: any) => Array.isArray(l.items)) as PastList[];
    if (!loaded.length) return [] as Usual[];
    const notUsual = activeNotUsual(notUsualMarks, loaded);
    return deriveUsuals(loaded, localDayKey(new Date())).filter((u) => !notUsual.has(u.key));
  }, [lists, notUsualMarks]);
  const usuals = useMemo(
    () => mergeUsuals(selectUsuals(book, { exclude: inFridge, limit: USUALS_LIMIT }), bought, inFridge),
    [book, bought, inFridge],
  );
  return { usuals, book };
}

/** A usual as manual add saves it: its own size when known, else one piece; the store estimates the date. */
export function usualInventoryItem(u: UsualProduct) {
  return {
    name: u.name,
    category: u.category ?? 'other',
    location: (u.location as any) ?? 'fridge',
    quantity: u.quantity && u.quantity > 0 ? u.quantity : 1,
    unit: u.unit ?? 'pcs',
    is_open: false,
    expiration_date: null,
    price_per_unit: null,
    emoji: resolveProductEmoji(u.name, u.category ?? 'other', u.emoji ?? undefined),
    calories_per_100g: null,
    protein_per_100g: null,
    fat_per_100g: null,
    carbs_per_100g: null,
    nutrition_source: null,
  } as any;
}

/** One tap puts a usual back in the fridge (shared by the card and the Fridge shortcuts sheet). */
function useAddUsual() {
  const { t } = useTranslation();
  const [adding, setAdding] = useState<string | null>(null);
  const handleLimit = useInventoryLimitGate();

  const add = useCallback(
    async (u: UsualProduct) => {
      if (adding) return;
      setAdding(u.key);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      try {
        await useInventoryStore.getState().addItem(
          {
            name: u.name,
            category: u.category ?? 'other',
            location: (u.location as any) ?? 'fridge',
            quantity: u.quantity && u.quantity > 0 ? u.quantity : 1,
            unit: u.unit ?? 'pcs',
            is_open: false,
            expiration_date: null,
            price_per_unit: null,
            emoji: resolveProductEmoji(u.name, u.category ?? 'other', u.emoji ?? undefined),
            calories_per_100g: null,
            protein_per_100g: null,
            fat_per_100g: null,
            carbs_per_100g: null,
            nutrition_source: null,
          } as any,
          { locationSource: 'auto' },
        );
        holoToast.success(t('usuals.added', { name: u.name }));
      } catch (e) {
        if (!handleLimit(e)) holoToast.error(t('usuals.add_failed'));
      } finally {
        setAdding(null);
      }
    },
    [adding, handleLimit, t],
  );
  return { adding, add };
}

export const UsualsCard: React.FC<{ inFridge: string[] }> = ({ inFridge }) => {
  const { t } = useTranslation();
  const p = useLux();
  const { usuals, book } = useUsualProducts(inFridge);
  const [historyOpen, setHistoryOpen] = useState(false);
  const { adding, add } = useAddUsual();
  const events = book?.events ?? [];
  if (usuals.length === 0 && events.length === 0) return null;

  return (
    <View style={styles.gutter} testID="fridge-usuals">
      <LuxCard>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Eyebrow text={t('usuals.eyebrow')} />
            <Text style={[styles.title, { color: p.ink }]}>{usuals.length ? t('usuals.title') : t('usuals.title_all_in')}</Text>
          </View>
          {events.length ? <Pill small kind="ghost" label={t('usuals.history')} onPress={() => setHistoryOpen(true)} testID="fridge-usuals-history" /> : null}
        </View>
        {usuals.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsRow}>
            {usuals.map((u) => (
              <TouchableOpacity
                key={u.key}
                onPress={() => void add(u)}
                disabled={!!adding}
                accessibilityRole="button"
                accessibilityLabel={t('usuals.add_a11y', { name: u.name })}
                style={[styles.chip, { borderColor: p.cardBorder, opacity: adding && adding !== u.key ? 0.5 : 1 }]}
                testID={`fridge-usual-${u.key}`}
              >
                <EmojiTile emoji={u.emoji} name={u.name} size={28} />
                <Text style={[styles.chipText, { color: p.ink }]} numberOfLines={1}>
                  {u.name}
                </Text>
                <Text style={[styles.plus, { color: p.teal }]}>+</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : null}
      </LuxCard>

      <LuxSheet visible={historyOpen} onClose={() => setHistoryOpen(false)} title={t('usuals.history_title')} subtitle={t('usuals.history_sub')} testID="fridge-history-sheet">
        <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
          {events.slice(0, 80).map((e, n) => (
            <View key={`${e.key}-${e.at}-${n}`} style={[styles.row, { borderBottomColor: p.line }]}>
              <EmojiTile emoji={e.emoji} name={e.name} size={32} />
              <Text style={[styles.rowName, { color: p.ink }]} numberOfLines={1}>
                {e.name}
              </Text>
              <Text style={[styles.rowMeta, { color: e.kind === 'used' ? p.gold : p.teal }]}>{e.kind === 'used' ? t('usuals.used') : t('usuals.added_label')}</Text>
              <Text style={[styles.rowMeta, { color: p.muted, width: 84, textAlign: 'right' }]}>{dayLabel(e.at, t)}</Text>
            </View>
          ))}
        </ScrollView>
      </LuxSheet>
    </View>
  );
};

/**
 * 1 Dec 2026 (Mariia: "these 3 elements like filter, more minimalistic, main to see products"):
 * the Fridge shows Usuals as a quiet chip; this sheet holds the usuals and their history.
 */
export function useHasUsuals(inFridge: string[]) {
  const { usuals, book } = useUsualProducts(inFridge);
  return usuals.length > 0 || (book?.events?.length ?? 0) > 0;
}

export const UsualsSheet: React.FC<{ visible: boolean; onClose: () => void; inFridge: string[] }> = ({ visible, onClose, inFridge }) => {
  const { t } = useTranslation();
  const p = useLux();
  const { usuals, book } = useUsualProducts(inFridge);
  const { adding, add } = useAddUsual();
  const [history, setHistory] = useState(false);
  const events = book?.events ?? [];
  const close = () => {
    setHistory(false);
    onClose();
  };
  return (
    <LuxSheet
      visible={visible}
      onClose={close}
      title={history ? t('usuals.history_title') : t('usuals.eyebrow')}
      subtitle={history ? t('usuals.history_sub') : usuals.length ? t('usuals.title') : t('usuals.title_all_in')}
      testID="fridge-usuals-sheet"
    >
      {history ? (
        <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
          {events.slice(0, 80).map((e, n) => (
            <View key={`${e.key}-${e.at}-${n}`} style={[styles.row, { borderBottomColor: p.line }]}>
              <EmojiTile emoji={e.emoji} name={e.name} size={32} />
              <Text style={[styles.rowName, { color: p.ink }]} numberOfLines={1}>
                {e.name}
              </Text>
              <Text style={[styles.rowMeta, { color: e.kind === 'used' ? p.gold : p.teal }]}>{e.kind === 'used' ? t('usuals.used') : t('usuals.added_label')}</Text>
              <Text style={[styles.rowMeta, { color: p.muted, width: 84, textAlign: 'right' }]}>{dayLabel(e.at, t)}</Text>
            </View>
          ))}
        </ScrollView>
      ) : (
        <View>
          {usuals.length ? (
            <View style={styles.wrap}>
              {usuals.map((u) => (
                <TouchableOpacity
                  key={u.key}
                  onPress={() => void add(u)}
                  disabled={!!adding}
                  accessibilityRole="button"
                  accessibilityLabel={t('usuals.add_a11y', { name: u.name })}
                  style={[styles.chip, { borderColor: p.cardBorder, opacity: adding && adding !== u.key ? 0.5 : 1 }]}
                  testID={`fridge-usual-${u.key}`}
                >
                  <EmojiTile emoji={u.emoji} name={u.name} size={28} />
                  <Text style={[styles.chipText, { color: p.ink }]} numberOfLines={1}>
                    {u.name}
                  </Text>
                  <Text style={[styles.plus, { color: p.teal }]}>+</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          {events.length ? <Pill kind="ghost" label={t('usuals.history')} onPress={() => setHistory(true)} style={{ marginTop: 18 }} testID="fridge-usuals-history" /> : null}
        </View>
      )}
    </LuxSheet>
  );
};

const styles = StyleSheet.create({
  gutter: { marginHorizontal: 16, marginTop: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 15, fontWeight: '600', marginTop: 4 },
  chipsRow: { marginHorizontal: -18, marginTop: 14 },
  chips: { paddingHorizontal: 18, gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 18, paddingLeft: 4, paddingRight: 12, height: 38, maxWidth: 200 },
  chipText: { fontSize: 13, fontWeight: '500', flexShrink: 1 },
  plus: { fontSize: 16, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  rowName: { flex: 1, fontSize: 15 },
  rowMeta: { fontSize: 12 },
});
