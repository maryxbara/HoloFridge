/**
 * A Chef's Table dish (17 Nov 2026, mockups I and J, 1:1).
 *
 * The photo, "THE CHEF'S TABLE · 01", the title and its time, level and
 * servings; one glass line with what is already at home and "Add N to the
 * list"; then the glass switch over the parts (base, sauce, garnish) and the
 * plating. Each part opens on its own photo, then its steps and technique;
 * the plating shows the finished plate and the numbered moves. Below: what
 * you need (in your kitchen or to get), nutrition from USDA rows and the
 * budget for the user's country, each with its source. "Cook with Holo"
 * floats at the bottom. Past the photo a glass bar keeps back, the dish name
 * and the bookmark on top, so the text never runs under the buttons.
 * Below Premium: the photo and the plan page.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { chefPhoto, cookOrder, fetchChefDish, loadSaved, matchName, stepPhoto, toggleSaved, type ChefCard, type ChefDish } from '@/recipes/chefsTable';
import { CHAMPAGNE } from '@/components/recipes/ChefsTableCard';
import { GlassRound } from './ChefsTableScreen';
import { useUserStore } from '@/store/useUserStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { assertShoppingRoomFor, useShoppingListStore } from '@/store/useShoppingListStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { holoToast } from '@/store/useHoloToastStore';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { canUseFeature, getRequiredPlan } from '@/features/subscription/entitlements';
import { isAlwaysAtHome } from '@/recipes/fridgeMatch';
import { isSameOrVariantProduct } from '@/utils/productDetection';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { getShoppingCategoryFromIngredient } from '@/utils/shoppingCategory';
import { toShoppingQuantity } from '@/utils/recipeShoppingQuantity';
import { formatPrice } from '@/utils/currencyConversion';

const BG = '#0B0C0C';
const INK = '#F4F2EC';
const MUTED = '#8E8B83';
const SOFT = '#C9C6BD';
const TEAL = '#2EC4B6';
const TEAL_SOFT = '#5ED6CB';
const HOLO = require('@/assets/holo/poses/holo_proud.png');
const HERO = 320;

type Tab = 'base' | 'sauce' | 'garnish' | 'plating';
const PART_ORDER: Tab[] = ['base', 'sauce', 'garnish'];

function Pill({ text }: { text: string }) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillText}>{text}</Text>
    </View>
  );
}

function Tabs({ tabs, value, onChange }: { tabs: { id: Tab; label: string }[]; value: Tab; onChange: (t: Tab) => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.tabs} accessibilityRole="tablist" accessibilityLabel={t('chefs.parts_a11y')} testID="chefs-tabs">
      <BlurView intensity={24} tint="dark" style={StyleSheet.absoluteFill} />
      {tabs.map((tab) => {
        const on = tab.id === value;
        return (
          <Pressable
            key={tab.id}
            onPress={() => onChange(tab.id)}
            style={[styles.tab, on && styles.tabOn]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            testID={`chefs-tab-${tab.id}`}
          >
            {on ? <LinearGradient colors={['rgba(46,196,182,0.22)', 'rgba(46,196,182,0.10)']} style={[StyleSheet.absoluteFill, styles.tabFill]} /> : null}
            <Text style={[styles.tabText, { color: on ? INK : MUTED, fontWeight: on ? '600' : '500' }]} numberOfLines={1}>
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Step({ n, text, on }: { n: number; text: string; on?: boolean }) {
  return (
    <View style={[styles.step, on && styles.stepTight]}>
      <View style={[styles.stepNum, on && styles.stepNumOn]}>
        <Text style={[styles.stepNumText, on && { color: TEAL_SOFT }]}>{n}</Text>
      </View>
      <Text style={[styles.stepText, on && styles.stepTextSm]}>{text}</Text>
    </View>
  );
}

export const ChefsDishScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const country = useUserStore((s) => s.settings.country);
  const user = useAuthStore((s) => s.user);
  const planId = useSubscriptionStore((s) => s.planId);
  const inventory = useInventoryStore((s) => s.items);
  const fetchItems = useInventoryStore((s) => s.fetchItems);
  const addShoppingItem = useShoppingListStore((s) => s.addItem);
  const currentListId = useShoppingListStore((s) => s.currentListId);
  const createList = useShoppingListStore((s) => s.createList);
  const handleShoppingLimit = useShoppingLimitGate();

  const id: string = route.params?.id;
  const card: ChefCard | undefined = route.params?.card;
  const [dish, setDish] = useState<ChefDish | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'locked' | 'failed'>('loading');
  const [tab, setTab] = useState<Tab>('base');
  const [saved, setSaved] = useState(false);
  const [adding, setAdding] = useState(false);
  const scroll = useRef<any>(null);
  const tabsY = useRef(0);
  const needY = useRef(0);
  const scrollY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let live = true;
    void fetchChefDish(id, i18n.language, country).then((r) => {
      if (!live) return;
      if (r.ok) {
        setDish(r.data);
        setState('ready');
        setTab((r.data.parts.find((p) => p.id === 'base') ?? r.data.parts[0])?.id ?? 'base');
      } else setState(r.locked ? 'locked' : 'failed');
    });
    void loadSaved().then((s) => live && setSaved(s.includes(id)));
    return () => {
      live = false;
    };
  }, [id, i18n.language, country]);

  useEffect(() => {
    if (!inventory.length && user?.id) void fetchItems(user.id, { maxAgeMs: 60_000 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const head = dish ?? card;
  const order = useMemo(() => (dish ? cookOrder(dish.parts) : []), [dish]);
  const tabs = useMemo(
    () =>
      dish ? [...PART_ORDER.filter((p) => dish.parts.some((x) => x.id === p)).map((p) => ({ id: p, label: t(`chefs.part.${p}`) })), { id: 'plating' as Tab, label: t('chefs.part.plating') }] : [],
    [dish, t],
  );
  const part = dish?.parts.find((p) => p.id === tab) ?? null;
  const startAt = order.find((o) => o.id === tab)?.startAt ?? 0;
  const money = (minor: number, currency: string) => formatPrice(minor / 100, currency);
  const hm = (min: number) =>
    min < 60 ? t('chefs.minutes', { count: min }) : min % 60 ? t('chefs.hours_minutes', { h: Math.floor(min / 60), m: String(min % 60).padStart(2, '0') }) : t('chefs.hours', { h: min / 60 });

  // In the kitchen or to get: the recipe page's own rule (fridge match + "always at home").
  const lines = useMemo(() => {
    if (!dish) return [];
    const names = inventory.map((i: any) => String(i.name ?? '')).filter(Boolean);
    return dish.ingredients.map((i) => {
      const m = matchName(i.key);
      const have = names.some((n) => isSameOrVariantProduct(n, m)) || isAlwaysAtHome(m);
      return { ...i, have };
    });
  }, [dish, inventory]);
  const missing = lines.filter((l) => !l.have);
  const haveCount = lines.length - missing.length;

  const shopName = (name: string) => cleanIngredientName(name.split(',')[0].replace(/^\d+\s*/, '')) || name;

  const addMissing = () => {
    if (!missing.length || adding) return;
    if (!canUseFeature(planId, 'shopping.add_from_recipe').allowed) {
      navigation.navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'shopping.add_from_recipe',
        requiredPlan: getRequiredPlan('shopping.add_from_recipe'),
        returnRoute: 'ChefsDish',
        returnParams: { id },
      });
      return;
    }
    const preview = missing.map((l) => `• ${shopName(l.name)}`).join('\n');
    holoAlert(t('recipeDetailScreen.alerts.confirmShoppingTitle'), `${t('recipeDetailScreen.alerts.confirmShoppingMessage', { count: missing.length })}\n\n${preview}`, [
      { text: t('recipeDetailScreen.alerts.confirmShoppingCancel'), style: 'cancel' },
      { text: t('recipeDetailScreen.alerts.confirmShoppingConfirm'), onPress: () => void performAdd() },
    ]);
  };

  const performAdd = async () => {
    if (!dish) return;
    setAdding(true);
    const toastId = holoToast.loading(t('holoToast.shopping.adding', 'Holo is adding to your shopping list'));
    try {
      assertShoppingRoomFor(
        currentListId,
        missing.map((l) => shopName(l.name)),
      );
      let listId = currentListId;
      if (!listId) listId = await createList('Shopping List', user?.id);
      const title = dish.title.length > 22 ? `${dish.title.slice(0, 20).trimEnd()}…` : dish.title;
      for (const l of missing) {
        const name = shopName(l.name);
        const aisle = getShoppingCategoryFromIngredient(matchName(l.key));
        const amount = l.pieces ? { quantity: l.pieces, unit: 'pcs' } : toShoppingQuantity(name, l.grams, 'g', aisle);
        await addShoppingItem(listId, { name, quantity: amount.quantity, unit: amount.unit, aisle_category: aisle, is_checked: false, source: 'recipe', recipe_id: null, recipe_name: title } as any);
      }
      holoToast.success(t('holoToast.shopping.added', { count: missing.length, defaultValue: '{{count}} items added to your shopping list' }), {
        id: toastId,
        title: t('holoToast.title.success', 'All set!'),
        onPress: () => navigation.popTo?.('Main', { screen: 'ShoppingList' }),
      });
    } catch (error) {
      if (!handleShoppingLimit(error, { toastId }))
        holoToast.error(t('holoToast.shopping.failed', "Holo couldn't add to your shopping list"), { id: toastId, title: t('holoToast.title.error', 'Oops') });
    } finally {
      setAdding(false);
    }
  };

  const onSave = async () => {
    const next = await toggleSaved(id);
    setSaved(next.includes(id));
  };

  // Start: every part in Holo's order, one step at a time, each part on its own photo, a timer on each timed step.
  const startCooking = () => {
    if (!dish) return;
    const parts = order.map((o) => dish.parts.find((p) => p.id === o.id)!).filter(Boolean);
    const steps = parts.flatMap((p) => p.steps.map((st) => `${p.title}: ${st}`));
    const photos = parts.flatMap((p) => p.steps.map(() => stepPhoto(dish.id, p.id) ?? chefPhoto(dish.photo)));
    navigation.navigate('Cook', { title: shortTitle, steps: [...steps, ...dish.plating], photos: [...photos, ...dish.plating.map(() => chefPhoto(dish.photo))] });
  };

  const barOpacity = scrollY.interpolate({ inputRange: [HERO - 140, HERO - 70], outputRange: [0, 1], extrapolate: 'clamp' });
  const shortTitle = head ? head.title.replace(/\.$/, '') : '';

  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        ref={scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + (state === 'ready' ? 130 : 40) }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        testID="chefs-dish"
      >
        <View style={styles.hero}>
          {head && chefPhoto(head.photo) ? <Image source={chefPhoto(head.photo)!} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
          <LinearGradient colors={['rgba(11,12,12,0.35)', 'rgba(11,12,12,0)', 'rgba(11,12,12,0.1)', BG]} locations={[0, 0.25, 0.6, 1]} style={StyleSheet.absoluteFill} />
        </View>
        <View style={styles.headText}>
          {head ? (
            <>
              <Text style={styles.eyebrow}>{t('chefs.dish_eyebrow', { n: String(head.n).padStart(2, '0') }).toUpperCase()}</Text>
              <Text style={styles.title} accessibilityRole="header">
                {`${shortTitle}.`}
              </Text>
              <View style={styles.pills}>
                <Pill text={hm(head.minutes.total)} />
                <Pill text={t(`chefs.level.${head.level}`)} />
                <Pill text={t('chefs.serves', { count: head.serves })} />
              </View>
            </>
          ) : null}
        </View>

        {state === 'loading' ? <ActivityIndicator style={styles.loading} color={MUTED} /> : null}
        {state === 'failed' ? <Text style={[styles.muted, styles.pad]}>{t('chefs.load_failed')}</Text> : null}
        {state === 'locked' ? (
          <View style={styles.lock} testID="chefs-locked">
            <Text style={styles.lockTitle}>{t('chefs.locked_title')}</Text>
            <Text style={styles.lockText}>{t('chefs.locked_text')}</Text>
            <Pressable
              onPress={() => navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: 'recipes.chefs_table', requiredPlan: 'premium', returnRoute: 'ChefsTable' })}
              style={styles.cta}
              accessibilityRole="button"
              testID="chefs-see-premium"
            >
              <Text style={styles.ctaText}>{t('chefs.see_premium')}</Text>
            </Pressable>
          </View>
        ) : null}

        {dish && state === 'ready' ? (
          <>
            <Pressable onPress={() => scroll.current?.scrollTo({ y: needY.current - insets.top - 70, animated: true })} style={styles.kitchen} accessibilityRole="button" testID="chefs-kitchen">
              <BlurView intensity={20} tint="dark" style={StyleSheet.absoluteFill} />
              <View style={styles.kitchenDot}>
                <Ionicons name={missing.length ? 'basket-outline' : 'checkmark'} size={15} color={TEAL_SOFT} />
              </View>
              <Text style={styles.kitchenText} numberOfLines={1}>
                {missing.length ? t('chefs.fridge_have', { have: haveCount, of: lines.length }) : t('chefs.have_all')}
              </Text>
              {missing.length ? (
                <Pressable onPress={addMissing} style={styles.kitchenAdd} accessibilityRole="button" disabled={adding} testID="chefs-add-missing-top" hitSlop={6}>
                  <Text style={styles.kitchenAddText}>{t('chefs.add_missing', { count: missing.length })}</Text>
                </Pressable>
              ) : null}
            </Pressable>

            <View style={styles.tabsAt} onLayout={(e) => (tabsY.current = e.nativeEvent.layout.y)}>
              <Tabs tabs={tabs} value={tab} onChange={setTab} />
            </View>

            {tab === 'plating' ? (
              <View testID="chefs-plating">
                <View style={styles.plateWrap}>
                  <View style={styles.plateGlow} />
                  {chefPhoto(dish.photo) ? <Image source={chefPhoto(dish.photo)!} style={styles.plate} contentFit="cover" accessibilityLabel={dish.title} /> : null}
                </View>
                <View style={styles.pad}>
                  <Text style={styles.partHead}>{t('chefs.plating_head', { count: dish.plating.length }).toUpperCase()}</Text>
                  {dish.plating.map((m, i) => (
                    <Step key={i} n={i + 1} text={m} on />
                  ))}
                </View>
              </View>
            ) : part ? (
              <View testID={`chefs-part-${part.id}`}>
                {stepPhoto(dish.id, part.id) ? (
                  <View style={styles.partPhotoWrap}>
                    <Image
                      source={stepPhoto(dish.id, part.id)!}
                      style={styles.partPhoto}
                      contentFit="cover"
                      transition={200}
                      accessibilityLabel={t('chefs.part_photo', { part: part.title })}
                      testID="chefs-part-photo"
                    />
                  </View>
                ) : null}
                <View style={styles.pad}>
                  <Text style={styles.partHead}>{`${part.title} · ${t('chefs.minutes', { count: part.minutes })}`.toUpperCase()}</Text>
                  {dish.parts.length > 1 ? <Text style={styles.startAt}>{startAt === 0 ? t('chefs.start_first') : t('chefs.start_at', { count: startAt })}</Text> : null}
                  {part.steps.map((s, i) => (
                    <Step key={i} n={i + 1} text={s} />
                  ))}
                </View>
                {part.technique ? (
                  <View style={styles.technique} testID="chefs-technique">
                    <Text style={styles.techName}>{t('chefs.technique', { name: part.technique.name }).toUpperCase()}</Text>
                    <Text style={styles.techText}>{part.technique.text}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            {dish.note ? <Text style={[styles.note, styles.pad]}>{dish.note}</Text> : null}

            <View onLayout={(e) => (needY.current = e.nativeEvent.layout.y)}>
              <View style={[styles.needHead, styles.pad]}>
                <Text style={styles.section}>{t('chefs.you_need').toUpperCase()}</Text>
                <Text style={styles.needCount}>{t('chefs.fridge_have', { have: haveCount, of: lines.length })}</Text>
              </View>
              <View style={styles.pad}>
                {lines.map((i) => (
                  <View key={i.key + i.grams} style={styles.ing} accessible accessibilityLabel={`${i.name}, ${i.have ? t('chefs.in_fridge') : t('chefs.to_get')}`} testID={`chefs-ing-${i.key}`}>
                    <View style={[styles.ingMark, i.have && styles.ingMarkOn]}>{i.have ? <Ionicons name="checkmark" size={12} color={TEAL_SOFT} /> : null}</View>
                    <Text style={[styles.ingName, !i.have && styles.ingNameGet]}>{i.name}</Text>
                    <Text style={styles.ingQty}>{i.pieces ? t('chefs.pieces', { count: i.pieces }) : i.grams < 1 ? t('chefs.pinch') : t('chefs.grams', { g: i.grams })}</Text>
                  </View>
                ))}
              </View>
              {missing.length ? (
                <Pressable onPress={addMissing} style={styles.addBtn} disabled={adding} accessibilityRole="button" testID="chefs-add-missing">
                  <BlurView intensity={24} tint="dark" style={StyleSheet.absoluteFill} />
                  <Ionicons name="cart-outline" size={17} color={INK} />
                  <Text style={styles.addText}>{t('chefs.add_missing', { count: missing.length })}</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.facts}>
              <View style={styles.fact} accessible accessibilityLabel={`${t('chefs.per_serving')} ${dish.nutrition.kcal} kcal`} testID="chefs-nutrition">
                <Text style={styles.factLabel}>{t('chefs.per_serving').toUpperCase()}</Text>
                <Text style={styles.factValue}>{t('chefs.kcal', { count: dish.nutrition.kcal })}</Text>
                <Text style={styles.factSub}>{t('chefs.macros', { p: dish.nutrition.protein_g, f: dish.nutrition.fat_g, c: dish.nutrition.carbs_g })}</Text>
              </View>
              <View style={styles.fact} testID="chefs-budget">
                <Text style={styles.factLabel}>{t('chefs.budget').toUpperCase()}</Text>
                {dish.budget ? (
                  <>
                    <Text style={styles.factValue}>{money(dish.budget.per_serving_minor, dish.budget.currency)}</Text>
                    <Text style={styles.factSub}>{t('chefs.budget_sub', { total: money(dish.budget.shop_minor, dish.budget.currency), priced: dish.budget.priced, of: dish.budget.of })}</Text>
                  </>
                ) : (
                  <Text style={styles.factSub}>{t('chefs.no_budget')}</Text>
                )}
              </View>
            </View>
            <Text style={[styles.source, styles.pad]}>{`${t('chefs.nutrition_source', { source: dish.nutrition.source })} ${dish.nutrition.basis}`}</Text>
            {dish.budget ? <Text style={[styles.source, styles.pad]}>{t('chefs.budget_source', { source: dish.budget.source, country: dish.budget.country })}</Text> : null}

            {dish.safety ? (
              <Pressable onPress={() => void Linking.openURL(dish.safety!.source.url)} style={styles.safety} accessibilityRole="link" testID="chefs-safety">
                <Text style={styles.safetyText}>{dish.safety.text}</Text>
                <Text style={styles.safetySource}>{dish.safety.source.title}</Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
      </Animated.ScrollView>

      <Animated.View pointerEvents="none" style={[styles.topBar, { height: insets.top + 62, opacity: barOpacity }]}>
        <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={styles.topBarFill} />
        <Text style={[styles.topTitle, { top: insets.top + 21 }]} numberOfLines={1}>
          {shortTitle.toUpperCase()}
        </Text>
      </Animated.View>
      <View style={[styles.top, { top: insets.top + 6 }]}>
        <GlassRound icon="chevron-back" onPress={() => navigation.goBack()} label={t('common.back')} testID="chefs-dish-back" />
        {state === 'ready' ? <GlassRound icon={saved ? 'bookmark' : 'bookmark-outline'} onPress={() => void onSave()} label={saved ? t('chefs.saved') : t('chefs.save')} testID="chefs-save" /> : null}
      </View>

      {dish && state === 'ready' && order.length ? (
        <View style={[styles.bar, { bottom: insets.bottom + 12 }]} testID="chefs-cook-bar">
          <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={styles.barHolo}>
            <Image source={HOLO} style={styles.barHoloImg} contentFit="contain" accessibilityIgnoresInvertColors />
          </View>
          <View style={styles.barText}>
            <Text style={styles.barEyebrow}>{t('chefs.cook_with_holo').toUpperCase()}</Text>
            <Text style={styles.barLine} numberOfLines={2}>
              {tab === 'plating' ? t('chefs.cook_line_plating') : t('chefs.cook_line_dish')}
            </Text>
          </View>
          <Pressable onPress={startCooking} style={styles.start} accessibilityRole="button" testID="chefs-start">
            <Text style={styles.startText}>{t('chefs.start')}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG },
  pad: { paddingHorizontal: 24 },
  hero: { height: HERO },
  headText: { marginTop: -58, paddingHorizontal: 24 },
  eyebrow: { fontSize: 11, letterSpacing: 3, fontWeight: '600', color: CHAMPAGNE },
  title: { fontSize: 28, fontWeight: '600', letterSpacing: -0.4, color: INK, marginTop: 6 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  pill: { height: 28, paddingHorizontal: 11, borderRadius: 999, borderWidth: 1, borderColor: '#262828', justifyContent: 'center' },
  pillText: { fontSize: 12, color: SOFT },
  loading: { marginTop: 32 },
  muted: { fontSize: 13, color: MUTED, marginTop: 20 },

  kitchen: {
    marginTop: 18,
    marginHorizontal: 16,
    height: 48,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 6,
    paddingRight: 6,
    gap: 10,
    overflow: 'hidden',
  },
  kitchenDot: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(46,196,182,0.12)', alignItems: 'center', justifyContent: 'center' },
  kitchenText: { flex: 1, fontSize: 13, color: SOFT },
  kitchenAdd: { height: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(46,196,182,0.45)', backgroundColor: 'rgba(46,196,182,0.14)', justifyContent: 'center' },
  kitchenAddText: { fontSize: 13, fontWeight: '600', color: INK },

  tabsAt: { marginTop: 18, paddingHorizontal: 16, marginBottom: 18 },
  tabs: {
    height: 44,
    padding: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    backgroundColor: 'rgba(255,255,255,0.05)',
    flexDirection: 'row',
    gap: 2,
    overflow: 'hidden',
  },
  tab: { flex: 1, borderRadius: 999, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  tabOn: { borderColor: 'rgba(46,196,182,0.45)', shadowColor: TEAL, shadowOpacity: 0.25, shadowRadius: 9, shadowOffset: { width: 0, height: 0 } },
  tabFill: { borderRadius: 999 },
  tabText: { fontSize: 13 },

  partPhotoWrap: { marginHorizontal: 16, marginBottom: 18, borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: '#1C1E1E', backgroundColor: '#121616' },
  partPhoto: { width: '100%', aspectRatio: 16 / 10 },
  partHead: { fontSize: 11, letterSpacing: 2, fontWeight: '600', color: TEAL, marginBottom: 2 },
  startAt: { fontSize: 12, color: MUTED, marginTop: 2, marginBottom: 2 },
  step: { flexDirection: 'row', gap: 14, paddingVertical: 9 },
  stepTight: { paddingVertical: 7 },
  stepNum: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: '#2A2C2B', alignItems: 'center', justifyContent: 'center' },
  stepNumOn: { width: 22, height: 22, borderRadius: 11, borderColor: 'rgba(46,196,182,0.45)', backgroundColor: 'rgba(46,196,182,0.14)' },
  stepNumText: { fontSize: 12, color: SOFT, fontWeight: '500' },
  stepText: { flex: 1, fontSize: 15, lineHeight: 22, color: INK },
  stepTextSm: { fontSize: 14, lineHeight: 20 },
  technique: {
    marginTop: 10,
    marginHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(46,196,182,0.30)',
    backgroundColor: 'rgba(46,196,182,0.06)',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  techName: { fontSize: 11, letterSpacing: 2, fontWeight: '600', color: TEAL_SOFT },
  techText: { fontSize: 13, lineHeight: 19, color: SOFT, marginTop: 4 },

  plateWrap: { alignItems: 'center', justifyContent: 'center', height: 316, marginBottom: 14 },
  plateGlow: { position: 'absolute', width: 380, height: 380, borderRadius: 190, backgroundColor: 'rgba(46,196,182,0.07)' },
  plate: { width: 300, height: 300, borderRadius: 150, borderWidth: 1, borderColor: 'rgba(242,239,232,0.18)' },

  note: { fontSize: 13, color: SOFT, marginTop: 20, lineHeight: 19 },
  needHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 30, marginBottom: 6 },
  section: { fontSize: 11, letterSpacing: 3, fontWeight: '600', color: MUTED },
  needCount: { fontSize: 12, color: MUTED },
  ing: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#262828', gap: 12 },
  ingMark: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: '#3A3C3B', alignItems: 'center', justifyContent: 'center' },
  ingMarkOn: { borderColor: 'rgba(46,196,182,0.45)', backgroundColor: 'rgba(46,196,182,0.14)' },
  ingName: { fontSize: 14, color: SOFT, flex: 1 },
  ingNameGet: { color: INK },
  ingQty: { fontSize: 13, color: MUTED },
  addBtn: {
    marginTop: 16,
    marginHorizontal: 16,
    height: 48,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(255,255,255,0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    overflow: 'hidden',
  },
  addText: { fontSize: 15, fontWeight: '600', color: INK },

  facts: { flexDirection: 'row', gap: 10, marginTop: 26, paddingHorizontal: 16 },
  fact: { flex: 1, borderRadius: 18, borderWidth: 1, borderColor: '#1F3A38', backgroundColor: '#121616', padding: 14 },
  factLabel: { fontSize: 10, letterSpacing: 2, fontWeight: '600', color: TEAL },
  factValue: { fontSize: 20, fontWeight: '600', color: INK, marginTop: 4 },
  factSub: { fontSize: 12, color: MUTED, marginTop: 2, lineHeight: 17 },
  source: { fontSize: 11, color: '#5E5C56', marginTop: 8, lineHeight: 15 },
  safety: { marginTop: 18, marginHorizontal: 16, borderRadius: 16, borderWidth: 1, borderColor: '#262828', padding: 12 },
  safetyText: { fontSize: 13, lineHeight: 19, color: SOFT },
  safetySource: { fontSize: 11, color: MUTED, marginTop: 4, textDecorationLine: 'underline' },

  lock: { marginTop: 24, marginHorizontal: 16, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(217,192,138,0.35)', backgroundColor: '#14120C', padding: 18 },
  lockTitle: { fontSize: 17, fontWeight: '600', color: INK },
  lockText: { fontSize: 13, lineHeight: 19, color: SOFT, marginTop: 6 },
  cta: { marginTop: 14, height: 46, borderRadius: 999, backgroundColor: TEAL, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontSize: 15, fontWeight: '600', color: '#062523' },

  topBar: { position: 'absolute', left: 0, right: 0, top: 0, overflow: 'hidden', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.08)' },
  topBarFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(11,12,12,0.72)' },
  topTitle: { position: 'absolute', left: 72, right: 72, textAlign: 'center', fontSize: 11, letterSpacing: 3, fontWeight: '600', color: '#A9A69D' },
  top: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },

  bar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#1F3A38',
    backgroundColor: 'rgba(20,24,24,0.92)',
    overflow: 'hidden',
  },
  barHolo: { width: 56, height: 56, borderRadius: 14, backgroundColor: '#102423', alignItems: 'center', justifyContent: 'center' },
  barHoloImg: { width: 38, height: 50 },
  barText: { flex: 1, minWidth: 0 },
  barEyebrow: { fontSize: 11, letterSpacing: 2, fontWeight: '600', color: TEAL },
  barLine: { fontSize: 14, fontWeight: '500', color: SOFT, marginTop: 3 },
  start: { height: 44, paddingHorizontal: 18, borderRadius: 999, backgroundColor: TEAL, alignItems: 'center', justifyContent: 'center' },
  startText: { fontSize: 15, fontWeight: '600', color: '#062523' },
});
