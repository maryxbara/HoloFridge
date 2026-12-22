/**
 * One product (board S-Item, 17 Nov 2026): the letter tile, name, shelf and
 * place; Ends with Change; Amount with − / +; "Use it in" the library recipe
 * that uses it; Used it · Freeze · Let go. "···" opens every detail (the
 * full product page: nutrition, name, unit, price).
 *
 * Flows that need the full page (edit mode, a recipe's used amounts, merged
 * rows) go there straight away, so nothing they relied on changes.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore, type InventoryItem } from '@/store/useInventoryStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { normalizeRecipe, type Recipe } from '@/store/useRecipeStore';
import { searchRecipeLibrary } from '@/services/recipeLibraryApi';
import { enrichForRecipeSearch } from '@/utils/productDetection';
import { resolveSectionKey } from '@/utils/sectionPlacement';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { holoAlert } from '@/store/useHoloPromptStore';
import { reportActionError } from '@/utils/asyncSafety';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { LineIcon } from '@/components/lux/LineIcon';
import { Eyebrow, LuxCard, LuxSheet, Pill, RoundButton, SheetOption, StatusScrim, useLux } from '@/components/lux/kit';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { amountLine, dayDiff, dueWords, SECTION_LABEL_KEYS } from '@/inventory/fridgeView';
import { intlLocale } from '@/i18n/intlLocale';

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export default function ItemV2Screen() {
  const { t, i18n } = useTranslation();
  const p = useLux();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const params = (route.params ?? {}) as { itemId: string; startInEditMode?: boolean; returnToUsedIngredientsModal?: boolean; recipeId?: string; mergedItemIds?: string[] };
  const needsFull = !!(params.startInEditMode || params.returnToUsedIngredientsModal || params.recipeId || (params.mergedItemIds && params.mergedItemIds.length > 1));

  useEffect(() => {
    if (needsFull) navigation.replace('ItemDetailFull', params);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsFull]);

  const items = useInventoryStore((s) => s.items);
  const familyItems = useFamilyStore((s) => s.familyItems);
  const updateItem = useInventoryStore((s) => s.updateItem);
  const deleteItem = useInventoryStore((s) => s.deleteItem);
  const markAsUsed = useInventoryStore((s) => s.markAsUsed);
  const ensureCanDeleteProducts = useFamilyStore((s) => s.ensureCanDeleteProducts);
  const item: InventoryItem | undefined = useMemo(
    () => items.find((i) => i.id === params.itemId) ?? (familyItems as any[]).find((i) => i.id === params.itemId),
    [items, familyItems, params.itemId],
  );
  const { getTranslatedName } = useProductTranslation(item ? [item.name] : []);
  const [dateOpen, setDateOpen] = useState(false);
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!item) return;
    let alive = true;
    (async () => {
      try {
        const token = useAuthStore.getState().session?.access_token;
        const lang = useLanguageStore.getState().language;
        const r = await searchRecipeLibrary({ ingredients: enrichForRecipeSearch([item.name]), limit: 1, lang, tier: 'all' } as any, token);
        if (alive && r?.recipes?.[0]) setRecipe(normalizeRecipe(r.recipes[0]));
      } catch {
        // No suggestion is a quiet card-less page, not an error.
      }
    })();
    return () => {
      alive = false;
    };
  }, [item?.name]);

  if (needsFull) return <View style={{ flex: 1, backgroundColor: p.bg }} />;
  if (!item) {
    return (
      <ScreenBackground>
        <View style={{ paddingTop: insets.top + 16, paddingHorizontal: 16 }}>
          <RoundButton icon="back" label={t('common.back')} onPress={() => navigation.goBack()} testID="item-v2-back" />
          <Text style={[styles.gone, { color: p.muted }]} testID="item-v2-gone">
            {t('itemV2.gone')}
          </Text>
        </View>
      </ScreenBackground>
    );
  }

  const name = getTranslatedName(item.name);
  const diff = dayDiff(item.expiration_date);
  const due = dueWords(diff, t);
  const section = t(SECTION_LABEL_KEYS[resolveSectionKey(item.category, item.location as any)] ?? 'home.categories.readyMealsLeftovers');
  const place = t(`fridgeV2.place.${item.location === 'longTerm' ? 'pantry' : item.location}`);
  const dateText = item.expiration_date ? (() => {
    const d = new Date(`${item.expiration_date.slice(0, 10)}T12:00:00`);
    // A date in another year says the year: "36 months" next to "October 18" read as this October.
    const year = d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {};
    return new Intl.DateTimeFormat(intlLocale(i18n.language), { day: 'numeric', month: 'long', ...year }).format(d);
  })() : null;
  const step = item.unit === 'pcs' || !item.unit ? 1 : item.quantity >= 200 ? 50 : 10;
  const qty = Math.round(Number(item.quantity) * 100) / 100;

  const run = async (fn: () => Promise<void>, errKey = 'inventory.updateError') => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      reportActionError(e, t(errKey));
    } finally {
      setBusy(false);
    }
  };
  const setAmount = (n: number) => run(() => updateItem(item.id, { quantity: Math.max(0, n) }));
  const setDate = (days: number | null) => {
    setDateOpen(false);
    if (days === null) return;
    const d = new Date();
    d.setDate(d.getDate() + days);
    void run(() => updateItem(item.id, { expiration_date: isoDay(d) }));
  };
  const used = () =>
    run(async () => {
      await markAsUsed(item.id);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      navigation.goBack();
    });
  const freeze = () => run(() => updateItem(item.id, { location: item.location === 'freezer' ? 'fridge' : 'freezer', location_source: 'user' } as any));
  const letGo = async () => {
    const { permission } = await ensureCanDeleteProducts([item as any]);
    if (!permission.allowed) {
      holoAlert(t('profile.family.deleteNotAllowedTitle'), t('profile.family.deleteNotAllowedMessage'));
      return;
    }
    holoAlert(t('itemV2.letgo_title', { name }), t('itemV2.letgo_body'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('itemV2.letgo'),
        style: 'destructive',
        onPress: () =>
          run(async () => {
            await deleteItem(item.id);
            navigation.goBack();
          }, 'inventory.deleteError'),
      },
    ]);
  };
  const minutes = recipe ? (recipe.prep_time ?? 0) + (recipe.cook_time ?? 0) : 0;

  return (
    <View style={{ flex: 1 }} testID="item-v2">
      <ScreenBackground>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 140 + insets.bottom }} showsVerticalScrollIndicator={false}>
          <View style={styles.top}>
            <RoundButton icon="back" label={t('common.back')} onPress={() => navigation.goBack()} testID="item-v2-back" />
            <RoundButton icon="more" label={t('itemV2.more')} onPress={() => navigation.navigate('ItemDetailFull', { itemId: item.id })} testID="item-v2-more" />
          </View>

          <View style={styles.hero}>
            <View style={[styles.tile, { backgroundColor: p.dark ? '#151918' : '#EFECE5', borderColor: p.cardBorder }]}>
              <HoloEmoji emoji={(item as any).emoji ?? undefined} name={item.name} size={60} />
            </View>
            <Text style={[styles.name, { color: p.ink }]} testID="item-v2-name">
              {name}
            </Text>
            <Text style={[styles.sub, { color: p.muted }]}>{`${section} · ${place}`}</Text>
          </View>

          <View style={styles.cards}>
            <LuxCard style={styles.cardPad} testID="item-v2-ends">
              <View style={styles.cardRow}>
                <View style={{ flex: 1 }}>
                  <Eyebrow text={t('itemV2.ends')} color={due.tone === 'muted' ? p.muted : due.tone === 'danger' ? p.dangerSoft : p.gold} />
                  <Text style={[styles.big, { color: p.ink }]}>{due.text || t('itemV2.no_date')}</Text>
                  <Text style={[styles.small, { color: p.muted }]}>
                    {[dateText ? t('itemV2.best_before', { date: dateText }) : null, item.is_open ? t('fridgeV2.opened') : null].filter(Boolean).join(' · ') || t('itemV2.add_date')}
                  </Text>
                </View>
                <Pill small kind="ghost" label={t('itemV2.change')} onPress={() => setDateOpen(true)} testID="item-v2-change" />
              </View>
            </LuxCard>

            <LuxCard style={styles.cardPad} testID="item-v2-amount">
              <View style={styles.cardRow}>
                <View style={{ flex: 1 }}>
                  <Eyebrow text={t('itemV2.amount')} />
                  <Text style={[styles.big, { color: p.ink }]}>{amountLine({ ...item, is_open: false }, t)}</Text>
                </View>
                <View style={styles.stepper}>
                  <TouchableOpacity onPress={() => setAmount(qty - step)} accessibilityLabel={t('itemV2.less')} hitSlop={10} testID="item-v2-minus" disabled={qty <= 0}>
                    <Text style={[styles.stepSign, { color: p.muted }]}>−</Text>
                  </TouchableOpacity>
                  <Text style={[styles.stepVal, { color: p.ink }]}>{qty}</Text>
                  <TouchableOpacity onPress={() => setAmount(qty + step)} accessibilityLabel={t('itemV2.more_amount')} hitSlop={10} testID="item-v2-plus">
                    <Text style={[styles.stepSign, { color: p.teal }]}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </LuxCard>

            {recipe ? (
              <LuxCard style={[styles.cardPad, { marginTop: 14 }]} onPress={() => navigation.navigate('RecipeDetail', { recipeId: recipe.id, source: 'item' })} testID="item-v2-recipe">
                <View style={styles.cardRow}>
                  {recipe.image_url ? <Image source={{ uri: recipe.image_url }} style={styles.recipeImg} /> : <View style={[styles.recipeImg, { backgroundColor: p.holoBg }]} />}
                  <View style={{ flex: 1 }}>
                    <Eyebrow text={t('itemV2.use_in')} color={p.tealSoft} />
                    <Text style={[styles.recipeTitle, { color: p.ink }]} numberOfLines={2}>
                      {recipe.title}
                    </Text>
                    {minutes > 0 ? <Text style={[styles.small, { color: p.muted }]}>{t('itemV2.minutes', { count: minutes })}</Text> : null}
                  </View>
                  <LineIcon name="chev" size={16} color={p.faint} />
                </View>
              </LuxCard>
            ) : null}
          </View>
        </ScrollView>
        <StatusScrim />

        <View style={[styles.actions, { paddingBottom: insets.bottom + 18 }]}>
          <Pill label={t('itemV2.used')} onPress={used} style={styles.act} testID="item-v2-used" disabled={busy} />
          <Pill kind="ghost" label={item.location === 'freezer' ? t('itemV2.to_fridge') : t('itemV2.freeze')} onPress={freeze} style={styles.act} testID="item-v2-freeze" disabled={busy} />
          <Pill kind="ghost" label={t('itemV2.letgo')} onPress={letGo} style={styles.act} testID="item-v2-letgo" disabled={busy} />
        </View>
      </ScreenBackground>

      <LuxSheet visible={dateOpen} onClose={() => setDateOpen(false)} title={t('itemV2.date_title')} subtitle={t('itemV2.date_sub')} testID="item-v2-date">
        <SheetOption icon="clock" title={t('fridgeV2.due.tomorrow')} onPress={() => setDate(1)} testID="item-v2-date-1" />
        <SheetOption icon="clock" title={t('fridgeV2.due.days', { count: 3 })} onPress={() => setDate(3)} testID="item-v2-date-3" />
        <SheetOption icon="clock" title={t('fridgeV2.due.weeks', { count: 1 })} onPress={() => setDate(7)} testID="item-v2-date-7" />
        <SheetOption icon="clock" title={t('fridgeV2.due.weeks', { count: 2 })} onPress={() => setDate(14)} testID="item-v2-date-14" />
        <SheetOption
          icon="cal"
          title={t('itemV2.pick_date')}
          onPress={() => {
            setDateOpen(false);
            navigation.navigate('ItemDetailFull', { itemId: item.id, startInEditMode: true });
          }}
          divider={false}
          testID="item-v2-date-pick"
        />
      </LuxSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 },
  hero: { alignItems: 'center', marginTop: 12, paddingHorizontal: 24 },
  tile: { width: 90, height: 90, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 26, fontWeight: '600', letterSpacing: -0.3, marginTop: 18, textAlign: 'center' },
  sub: { fontSize: 13, marginTop: 6, textAlign: 'center' },
  cards: { marginHorizontal: 16, marginTop: 26, gap: 10 },
  cardPad: { paddingVertical: 16, paddingHorizontal: 18 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  big: { fontSize: 22, fontWeight: '600', marginTop: 6 },
  small: { fontSize: 12, marginTop: 4 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  stepSign: { fontSize: 22, fontWeight: '400' },
  stepVal: { fontSize: 18, fontWeight: '500', minWidth: 28, textAlign: 'center' },
  recipeImg: { width: 64, height: 64, borderRadius: 14 },
  recipeTitle: { fontSize: 15, fontWeight: '600', marginTop: 4 },
  actions: { position: 'absolute', left: 16, right: 16, bottom: 0, flexDirection: 'row', gap: 8 },
  act: { flex: 1, paddingHorizontal: 10 },
  gone: { fontSize: 15, marginTop: 40, textAlign: 'center' },
});
