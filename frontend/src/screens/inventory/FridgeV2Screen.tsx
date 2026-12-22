/**
 * Fridge (board C1, 17 Nov 2026). "38 products", Fridge / Freezer / Pantry,
 * the past-date card with Review, then Ends soon (gold) and the shelves in the
 * app's order. A row opens the product. Search filters every place at once.
 * Review walks the past-date products one by one: used it, still good, let go.
 * Cook (18 Nov 2026): choose products, then a library recipe that uses them all
 * or one Holo writes from them, as the shelf screen had.
 *
 * Data is the inventory store (and the family's products when shown); every
 * write goes through the store's own actions and the family delete rule.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { HoloScanLoadingOverlay } from '@/components/ui/HoloScanLoadingOverlay';
import { LineIcon } from '@/components/lux/LineIcon';
import { useCookFromProducts } from '@/inventory/useCookFromProducts';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore, type InventoryItem } from '@/store/useInventoryStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import { mergeFamilyAwareInventory } from '@/utils/familyAwareInventory';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { holoAlert } from '@/store/useHoloPromptStore';
import { reportActionError } from '@/utils/asyncSafety';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { AddProductsSheet } from '@/components/lux/AddProductsSheet';
import { EmojiTile, EmptyState, StatusScrim, Eyebrow, Fab, ListRow, LuxSearch, LuxSheet, Pill, RoundButton, Segmented, useLux } from '@/components/lux/kit';
import { reservedIds, thawDay, useHolidayTableStore } from '@/season/holidayTable';
import { UsualsSheet, useHasUsuals } from '@/components/inventory/UsualsCard';
import { adventYear } from '@/season/advent';
import { useWinterOn } from '@/season/winter';
import { amountLine, buildFridgeView, dayDiff, dueWords, SECTION_LABEL_KEYS, type FridgeTab } from '@/inventory/fridgeView';

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Params = { openExpiring?: boolean; openSearch?: boolean; storage?: 'fridge' | 'freezer' | 'pantry' | 'longTerm' } | undefined;

const SHORTCUTS_TIP_KEY = 'holo.fridge.shortcutsTip.v1';
const HOLO_GUIDE: number = require('@/assets/holo/holo.png');
const HOLO_GUIDE_WINTER: number = require('@/assets/holo/holo_winter.png');

export default function FridgeV2Screen() {
  const route = useRoute<any>();
  const params = route.params as Params;
  const initialTab: FridgeTab = params?.storage === 'freezer' ? 'freezer' : params?.storage === 'pantry' || params?.storage === 'longTerm' ? 'pantry' : 'fridge';
  const { t } = useTranslation();
  const p = useLux();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const userId = useAuthStore((s) => s.user?.id);
  const items = useInventoryStore((s) => s.items);
  const fetchItems = useInventoryStore((s) => s.fetchItems);
  const updateItem = useInventoryStore((s) => s.updateItem);
  const deleteItem = useInventoryStore((s) => s.deleteItem);
  const markAsUsed = useInventoryStore((s) => s.markAsUsed);
  const showFamilyItems = useFamilyStore((s) => s.showFamilyItems);
  const familyItems = useFamilyStore((s) => s.familyItems);
  const ensureCanDeleteProducts = useFamilyStore((s) => s.ensureCanDeleteProducts);

  const [tab, setTab] = useState<FridgeTab>(initialTab);
  const [searchOpen, setSearchOpen] = useState(!!params?.openSearch);
  const [query, setQuery] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(!!params?.openExpiring);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [cooking, setCooking] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  // 25 Nov 2026: Holiday table — set products aside for the festive table (winter season only).
  const winter = useWinterOn();
  const holiday = useHolidayTableStore();
  const reserved = useMemo(() => reservedIds(holiday), [holiday]);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [usualsOpen, setUsualsOpen] = useState(false);
  // The chips are new: one quiet hint the first time, then never again.
  const [tipVisible, setTipVisible] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(SHORTCUTS_TIP_KEY)
      .then((v) => setTipVisible(!v))
      .catch(() => {});
  }, []);
  const dismissTip = useCallback(() => {
    setTipVisible(false);
    AsyncStorage.setItem(SHORTCUTS_TIP_KEY, '1').catch(() => {});
  }, []);
  const [picking, setPicking] = useState(false);
  const toggleReserved = (id: string) => {
    void Haptics.selectionAsync().catch(() => undefined);
    holiday.toggle(id, adventYear());
  };
  const cook = useCookFromProducts();

  useFocusEffect(
    useCallback(() => {
      if (userId) void fetchItems(userId, { maxAgeMs: 30_000 });
    }, [userId, fetchItems]),
  );

  const all = useMemo(() => mergeFamilyAwareInventory(items, familyItems, showFamilyItems) as InventoryItem[], [items, familyItems, showFamilyItems]);
  const names = useMemo(() => [...new Set(all.map((i) => i.name))], [all]);
  const { getTranslatedName } = useProductTranslation(names);
  const view = useMemo(() => buildFridgeView(all, tab, new Date(), searchOpen ? query : '', getTranslatedName), [all, tab, query, searchOpen, getTranslatedName]);
  // "Your usuals" offers only what is not already here (Just used doesn't count as here).
  const inFridgeNames = useMemo(() => all.filter((i) => i.category !== 'just_used').map((i) => i.name), [all]);
  const hasUsuals = useHasUsuals(inFridgeNames);

  const onRefresh = async () => {
    if (!userId) return;
    setRefreshing(true);
    try {
      await fetchItems(userId);
    } finally {
      setRefreshing(false);
    }
  };

  const open = (i: InventoryItem) => navigation.navigate('ItemDetail', { itemId: i.id });
  const toggleChosen = (id: string) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  };
  const endCooking = () => {
    setCooking(false);
    setChosen([]);
  };
  const chosenNames = () => all.filter((i) => chosen.includes(i.id)).map((i) => getTranslatedName(i.name));
  const cookWith = async (how: 'library' | 'holo') => {
    const ok = how === 'library' ? await cook.fromLibrary(chosenNames()) : await cook.fromHolo(chosenNames());
    if (ok) endCooking();
  };

  // --- Review -------------------------------------------------------------
  const reviewList = view.pastDate;
  const current = reviewList[0];
  const nextReview = () => {
    void Haptics.selectionAsync().catch(() => undefined);
    // The list shrinks as each product leaves it; the count of done ones is the progress.
    setReviewIndex((n) => n + 1);
    if (reviewList.length <= 1) setReviewOpen(false);
  };
  const reviewUsed = async () => {
    if (!current) return;
    try {
      await markAsUsed(current.id);
      nextReview();
    } catch (e) {
      reportActionError(e, t('inventory.updateError'));
    }
  };
  const reviewStillGood = async () => {
    if (!current) return;
    const d = new Date();
    d.setDate(d.getDate() + 3);
    try {
      await updateItem(current.id, { expiration_date: isoDay(d) });
      nextReview();
    } catch (e) {
      reportActionError(e, t('inventory.updateError'));
    }
  };
  const reviewLetGo = async () => {
    if (!current) return;
    const { permission } = await ensureCanDeleteProducts([current as any]);
    if (!permission.allowed) {
      holoAlert(t('profile.family.deleteNotAllowedTitle'), t('profile.family.deleteNotAllowedMessage'));
      return;
    }
    try {
      await deleteItem(current.id);
      nextReview();
    } catch (e) {
      reportActionError(e, t('inventory.deleteError'));
    }
  };

  const tabs = [
    { key: 'fridge' as const, label: `${t('fridgeV2.tabs.fridge')} · ${view.counts.fridge}` },
    { key: 'freezer' as const, label: `${t('fridgeV2.tabs.freezer')} · ${view.counts.freezer}` },
    { key: 'pantry' as const, label: `${t('fridgeV2.tabs.pantry')} · ${view.counts.pantry}` },
  ];

  return (
    <View style={{ flex: 1 }} testID="fridge-v2">
      <ScreenBackground>
        <ScrollView
          contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: (cooking ? 360 : 190) + insets.bottom }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={p.teal} />}
        >
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Eyebrow text={cooking ? t('fridgeV2.cook.eyebrow') : t('fridgeV2.count', { count: view.total })} color={cooking ? p.teal : undefined} testID="fridge-v2-count" />
              <Text style={[styles.title, { color: p.ink }]}>{t('fridgeV2.title')}</Text>
            </View>
            <View style={styles.headerRight}>
              <RoundButton
                icon={cooking ? 'close' : 'recipes'}
                label={t('fridgeV2.cook.title')}
                onPress={() => (cooking ? endCooking() : (setPicking(false), setCooking(true)))}
                testID="fridge-v2-cook"
                active={cooking}
              />
              <RoundButton
                icon={searchOpen ? 'close' : 'search'}
                label={t('fridgeV2.search')}
                onPress={() => {
                  setSearchOpen((v) => !v);
                  setQuery('');
                }}
                testID="fridge-v2-search"
                active={searchOpen}
              />
              <RoundButton icon="plus" label={t('fridgeV2.add.title')} onPress={() => setAddOpen(true)} testID="fridge-v2-add" />
            </View>
          </View>

          {searchOpen ? (
            <View style={styles.gutter}>
              <LuxSearch value={query} onChangeText={setQuery} placeholder={t('fridgeV2.search_ph')} autoFocus testID="fridge-v2-search-input" />
            </View>
          ) : (
            <View style={styles.gutter}>
              <Segmented items={tabs} value={tab} onChange={setTab} testID="fridge-v2-tabs" />
            </View>
          )}


          {/* 1 Dec 2026 (Mariia: "these 3 elements like filter, more minimalistic ... main to see products"):
              past date, Holiday table and Usuals are one quiet row of chips; each opens its sheet. */}
          {!searchOpen && !cooking && (view.pastDate.length > 0 || winter.mood || hasUsuals) ? (
            <View style={[styles.gutter, { marginTop: 14 }]}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scChips} style={styles.scRow} testID="fridge-v2-shortcuts">
                {picking ? (
                  <Pill small kind="gold" icon="check" label={t('holidayTable.done')} onPress={() => setPicking(false)} testID="fridge-v2-holiday-pick" />
                ) : (
                  <>
                    {view.pastDate.length > 0 ? (
                      <TouchableOpacity
                        accessibilityRole="button"
                        onPress={() => {
                          setReviewIndex(0);
                          setReviewOpen(true);
                        }}
                        style={[styles.scChip, { borderColor: 'rgba(217,192,138,0.55)', backgroundColor: p.dark ? 'rgba(217,192,138,0.10)' : 'rgba(168,136,74,0.08)' }]}
                        testID="fridge-v2-review"
                      >
                        <View style={[styles.scDot, { backgroundColor: p.gold }]} />
                        <Text style={[styles.scText, { color: p.ink }]}>{t('fridgeV2.chips.check', { n: view.pastDate.length })}</Text>
                      </TouchableOpacity>
                    ) : null}
                    {winter.mood ? (
                      <Pill
                        small
                        kind="ghost"
                        icon="star"
                        label={reserved.size ? t('holidayTable.title_count', { count: reserved.size }) : t('holidayTable.title')}
                        onPress={() => setHolidayOpen(true)}
                        testID="fridge-v2-holiday"
                      />
                    ) : null}
                    {hasUsuals ? <Pill small kind="ghost" icon="restore" label={t('fridgeV2.chips.usuals')} onPress={() => setUsualsOpen(true)} testID="fridge-v2-usuals" /> : null}
                  </>
                )}
              </ScrollView>
              {tipVisible && !picking ? (
                // 2 Dec 2026 (Mariia): Holo himself introduces the new chips — velvet card, Holo in the corner, one calm button.
                <View style={styles.guide} testID="fridge-v2-shortcuts-tip">
                  <LinearGradient colors={['#16231F', '#0E1312']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                  <LinearGradient colors={['rgba(46,196,182,0)', 'rgba(46,196,182,0.18)']} start={{ x: 0.3, y: 0.2 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                  <View style={styles.guideBody}>
                    <Text style={styles.guideK}>HOLO</Text>
                    <Text style={styles.guideTitle}>{t('fridgeV2.chips.tip_title')}</Text>
                    <Text style={styles.guideText}>{t('fridgeV2.chips.tip_body')}</Text>
                    <TouchableOpacity onPress={dismissTip} style={styles.guideBtn} accessibilityRole="button" testID="fridge-v2-shortcuts-tip-ok">
                      <Text style={styles.guideBtnText}>{t('fridgeV2.chips.tip_ok')}</Text>
                    </TouchableOpacity>
                  </View>
                  <Image source={winter.mood ? HOLO_GUIDE_WINTER : HOLO_GUIDE} style={styles.guideHolo} contentFit="contain" accessibilityIgnoresInvertColors />
                </View>
              ) : null}
            </View>
          ) : null}

          <View style={styles.list}>
            {view.sections.length === 0 ? (
              searchOpen ? (
                <EmptyState icon="search" title={t('fridgeV2.empty.search_title')} body={t('fridgeV2.empty.search_body')} testID="fridge-v2-empty-search" />
              ) : (
                <EmptyState
                  icon="box"
                  title={t(`fridgeV2.empty.${tab}_title`)}
                  body={t('fridgeV2.empty.body')}
                  action={{ label: t('fridgeV2.add.title'), onPress: () => setAddOpen(true), testID: 'fridge-v2-empty-add' }}
                  testID="fridge-v2-empty"
                />
              )
            ) : (
              view.sections.map((s, si) => (
                <View key={s.key} style={{ marginTop: si === 0 ? 0 : 18 }} testID={`fridge-v2-section-${s.key}`}>
                  <Eyebrow text={s.kind === 'soon' ? t('fridgeV2.soon') : t(SECTION_LABEL_KEYS[s.key] ?? 'home.categories.readyMealsLeftovers')} color={s.kind === 'soon' ? p.gold : p.muted} />
                  {s.items.map((i, ii) => {
                    const due = dueWords(dayDiff(i.expiration_date), t);
                    return (
                      <ListRow
                        key={i.id}
                        left={<EmojiTile emoji={i.emoji} name={i.name} />}
                        title={reserved.has(i.id) ? `✦ ${getTranslatedName(i.name)}` : getTranslatedName(i.name)}
                        detail={amountLine(i, t)}
                        rightText={!picking && reserved.has(i.id) && winter.mood ? t('holidayTable.tag') : due.text}
                        rightTone={!picking && reserved.has(i.id) && winter.mood ? 'gold' : due.tone}
                        right={cooking ? <ChooseMark on={chosen.includes(i.id)} /> : picking ? <ChooseMark on={reserved.has(i.id)} /> : undefined}
                        divider={ii < s.items.length - 1 || si < view.sections.length - 1}
                        onPress={() => (cooking ? toggleChosen(i.id) : picking ? toggleReserved(i.id) : open(i))}
                        testID={`fridge-v2-row-${i.id}`}
                      />
                    );
                  })}
                </View>
              ))
            )}
          </View>
        </ScrollView>
        <StatusScrim />
        {cooking ? (
          <View style={[styles.cookBar, { bottom: 34 + insets.bottom * 0.4 }]} pointerEvents="box-none">
            <View testID="fridge-v2-cook-bar" style={[styles.cookCard, { backgroundColor: p.dark ? '#121514' : '#FFFFFF', borderColor: p.cardBorder }]}>
              <Text style={[styles.cookCount, { color: chosen.length ? p.ink : p.muted }]}>
                {chosen.length ? t('fridgeV2.cook.chosen', { count: chosen.length }) : t('fridgeV2.cook.hint')}
              </Text>
              {chosen.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsRow} testID="fridge-v2-cook-chips">
                  {chosen.map((id) => {
                    const it = all.find((x) => x.id === id);
                    if (!it) return null;
                    return (
                      <TouchableOpacity
                        key={id}
                        onPress={() => toggleChosen(id)}
                        accessibilityRole="button"
                        accessibilityLabel={`${getTranslatedName(it.name)}, ${t('fridgeV2.cook.remove')}`}
                        style={[styles.chip, { borderColor: p.cardBorder, backgroundColor: p.dark ? 'rgba(255,255,255,0.05)' : '#F3F0E9' }]}
                        testID={`fridge-v2-chip-${id}`}
                      >
                        <EmojiTile emoji={it.emoji} name={it.name} size={26} />
                        <Text style={[styles.chipText, { color: p.ink }]} numberOfLines={1}>
                          {getTranslatedName(it.name)}
                        </Text>
                        <LineIcon name="close" size={12} color={p.muted} />
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              ) : null}
              <View style={styles.cookActions}>
                <Pill label={t('fridgeV2.cook.library')} onPress={() => void cookWith('library')} disabled={!chosen.length || !!cook.busy} style={{ flex: 1 }} testID="fridge-v2-cook-library" />
                <Pill kind="gold" label={t('fridgeV2.cook.holo')} onPress={() => void cookWith('holo')} disabled={!chosen.length || !!cook.busy} style={{ flex: 1 }} testID="fridge-v2-cook-holo" />
              </View>
            </View>
          </View>
        ) : (
          <Fab onPress={() => setAddOpen(true)} label={t('fridgeV2.add.title')} testID="fridge-v2-fab" />
        )}
      </ScreenBackground>

      <AddProductsSheet visible={addOpen} onClose={() => setAddOpen(false)} />

      <HoloScanLoadingOverlay visible={cook.busy === 'library'} context="recipe" mainText={t('recipesScreen.loading.filtering')} hintText={t('recipesScreen.loading.filteringHint')} />
      <HoloScanLoadingOverlay visible={cook.busy === 'holo'} context="recipe" mainText={t('home.generatingRecipe')} />

      <LuxSheet visible={holidayOpen} onClose={() => setHolidayOpen(false)} title={reserved.size ? t('holidayTable.title_count', { count: reserved.size }) : t('holidayTable.title')} subtitle={thawDay() && all.some((i) => reserved.has(i.id) && i.location === 'freezer') ? t('holidayTable.thaw') : t('holidayTable.sub')} testID="fridge-v2-holiday-sheet">
        <Pill
          kind="gold"
          label={reserved.size ? t('holidayTable.edit') : t('holidayTable.pick')}
          onPress={() => {
            setHolidayOpen(false);
            setCooking(false);
            setPicking(true);
          }}
          style={{ marginTop: 6 }}
          testID="fridge-v2-holiday-start"
        />
      </LuxSheet>
      <UsualsSheet visible={usualsOpen} onClose={() => setUsualsOpen(false)} inFridge={inFridgeNames} />
      <LuxSheet
        visible={reviewOpen && !!current}
        onClose={() => setReviewOpen(false)}
        title={t('fridgeV2.review.title')}
        subtitle={t('fridgeV2.review.step', { n: reviewIndex + 1, count: reviewIndex + reviewList.length })}
        testID="fridge-v2-review-sheet"
      >
        {current ? (
          <View>
            <ListRow
              left={<EmojiTile emoji={current.emoji} name={current.name} />}
              title={getTranslatedName(current.name)}
              detail={amountLine(current, t)}
              rightText={t('fridgeV2.review.since', { count: Math.abs(dayDiff(current.expiration_date) ?? 0) })}
              rightTone="danger"
              divider={false}
              testID="fridge-v2-review-item"
            />
            <Text style={[styles.reviewNote, { color: p.muted }]}>{t('fridgeV2.review.note')}</Text>
            <View style={styles.reviewActions}>
              <Pill label={t('fridgeV2.review.used')} onPress={reviewUsed} style={{ flex: 1 }} testID="fridge-v2-review-used" />
              <Pill kind="ghost" label={t('fridgeV2.review.good')} onPress={reviewStillGood} style={{ flex: 1 }} testID="fridge-v2-review-good" />
            </View>
            <Pill kind="ghost" label={t('fridgeV2.review.letgo')} onPress={reviewLetGo} style={{ marginTop: 10 }} testID="fridge-v2-review-letgo" />
          </View>
        ) : null}
      </LuxSheet>
    </View>
  );
}

/** The round check a product wears while it is being chosen to cook with. */
function ChooseMark({ on }: { on: boolean }) {
  const p = useLux();
  return (
    <View style={[styles.mark, { borderColor: on ? p.teal : p.ring, backgroundColor: on ? p.teal : 'transparent' }]}>
      {on ? <LineIcon name="check" size={14} color={p.dark ? '#062523' : '#FFFFFF'} strokeWidth={2.2} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-end', paddingLeft: 24, paddingRight: 16, paddingTop: 20, paddingBottom: 22 },
  headerRight: { flexDirection: 'row', gap: 8 },
  title: { fontSize: 30, fontWeight: '600', letterSpacing: -0.5, marginTop: 6 },
  gutter: { marginHorizontal: 16 },
  pastRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  scRow: { marginHorizontal: -16 },
  scChips: { paddingHorizontal: 16, gap: 8 },
  scChip: { height: 34, borderRadius: 999, borderWidth: 1, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  scDot: { width: 7, height: 7, borderRadius: 4 },
  scText: { fontSize: 13, fontWeight: '500' },
  guide: { marginTop: 14, borderRadius: 24, overflow: 'hidden', flexDirection: 'row', alignItems: 'flex-end', borderWidth: 1, borderColor: 'rgba(46,196,182,0.28)', minHeight: 150 },
  guideBody: { flex: 1, paddingVertical: 18, paddingLeft: 18, paddingRight: 6 },
  guideK: { fontSize: 10, fontWeight: '700', letterSpacing: 3, color: '#D9C08A' },
  guideTitle: { marginTop: 6, fontSize: 17, fontWeight: '600', color: '#F4F1EA' },
  guideText: { marginTop: 4, fontSize: 13.5, lineHeight: 19, color: 'rgba(244,241,234,0.72)' },
  guideBtn: { marginTop: 14, alignSelf: 'flex-start', paddingHorizontal: 20, height: 38, borderRadius: 19, backgroundColor: '#5EC4B6', alignItems: 'center', justifyContent: 'center' },
  guideBtnText: { fontSize: 14, fontWeight: '600', color: '#0B1614' },
  guideHolo: { width: 92, height: 122, marginRight: 8, marginBottom: -6 },
  pastTitle: { fontSize: 14, fontWeight: '600' },
  pastSub: { fontSize: 12, marginTop: 2 },
  list: { marginHorizontal: 24, marginTop: 26 },
  reviewNote: { fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 16 },
  reviewActions: { flexDirection: 'row', gap: 10 },
  cookBar: { position: 'absolute', left: 16, right: 16 },
  // Solid, not glass: the list must never show through the buttons.
  cookCard: { borderRadius: 26, borderWidth: 1, padding: 18, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 12 },
  cookCount: { fontSize: 14, fontWeight: '600', marginBottom: 12 },
  chipsRow: { marginHorizontal: -18, marginBottom: 14 },
  chips: { paddingHorizontal: 18, gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 18, paddingLeft: 4, paddingRight: 12, height: 36, maxWidth: 200 },
  chipText: { fontSize: 13, fontWeight: '500', flexShrink: 1 },
  cookActions: { flexDirection: 'row', gap: 10 },
  mark: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
