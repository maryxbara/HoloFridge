/**
 * Shopping, top of the page (boards N1, N2 — 7 Dec 2026, Mariia):
 * "What do you want to cook?" One quiet field; Holo matches the dish against
 * its own recipe library (no AI, every plan) and shows up to three matches.
 * Choosing one opens the sheet: what to buy, what is already at home, scaled
 * to the servings asked for, and "Add N to list". When the library has nothing,
 * Premium can ask Holo AI for the ingredients (consent and limits apply);
 * everyone else sees a calm empty state with suggestions.
 */

import React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import { LineIcon } from '@/components/lux/LineIcon';
import { HoloEmoji } from '@/components/ui/HoloEmoji';
import { getProductIcon } from '@/utils/productIcons';
import { Eyebrow, LuxSheet, Pill, useLux } from '@/components/lux/kit';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { assertShoppingRoomFor, useShoppingListStore } from '@/store/useShoppingListStore';
import { useRecipeStore, type Recipe } from '@/store/useRecipeStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { canUseFeature } from '@/features/subscription/entitlements';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { useVoiceInput } from '@/hooks/useVoiceInput';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { holoToast } from '@/store/useHoloToastStore';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { getShoppingCategoryFromIngredient } from '@/utils/shoppingCategory';
import { toShoppingQuantity } from '@/utils/recipeShoppingQuantity';
import {
  DISH_MAX_SERVINGS,
  buildDishPlan,
  fetchDishIngredients,
  parseDishQuery,
  searchDishRecipes,
  type AiDishResult,
  type DishLine,
} from '@/shopping/dishPlanner';

const LIBRARY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SUGGESTION_KEYS = ['s1', 's2', 's3', 's4', 's5'] as const;
const MIN_CHARS = 3;
const DEBOUNCE_MS = 650;

type Status = 'idle' | 'searching' | 'results' | 'none' | 'asking' | 'error';

/** What the sheet is showing: a library recipe or Holo AI's list for the dish. */
type Choice =
  | { kind: 'recipe'; recipe: Recipe }
  | { kind: 'ai'; result: AiDishResult };

function minutesOf(recipe: Recipe): number {
  const cook = Number(recipe.cook_time ?? recipe.cookTime ?? 0) || 0;
  const prep = Number(recipe.prep_time ?? recipe.prepTime ?? 0) || 0;
  return cook || prep ? cook + prep : 0;
}

export const DishPlanner: React.FC<{ testID?: string }> = ({ testID = 'dish-planner' }) => {
  const { t } = useTranslation();
  const p = useLux();
  const navigation = useNavigation<any>();
  const token = useAuthStore((s) => s.session?.access_token) || undefined;
  const userId = useAuthStore((s) => s.user?.id);
  const inventory = useInventoryStore((s) => s.items);
  const lists = useShoppingListStore((s) => s.lists);
  const currentListId = useShoppingListStore((s) => s.currentListId);
  const createList = useShoppingListStore((s) => s.createList);
  const addItems = useShoppingListStore((s) => s.addItems);
  const planId = useSubscriptionStore((s) => s.planId);
  const canAskAi = canUseFeature(planId, 'shopping.ai_suggestions').allowed;
  const canDictate = canUseFeature(planId, 'voice.transcribe').allowed;
  const handleShoppingLimit = useShoppingLimitGate();
  const { formatWithUnit } = useMeasurementSystem();

  const [query, setQuery] = React.useState('');
  const [focused, setFocused] = React.useState(false);
  const [status, setStatus] = React.useState<Status>('idle');
  const [matches, setMatches] = React.useState<Recipe[]>([]);
  const [choice, setChoice] = React.useState<Choice | null>(null);
  const [servings, setServings] = React.useState(4);
  const [adding, setAdding] = React.useState(false);
  const seq = React.useRef(0);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = React.useRef<TextInput>(null);

  const parsed = React.useMemo(() => parseDishQuery(query), [query]);
  const listItems = React.useMemo(() => lists.find((l) => l.id === currentListId)?.items ?? [], [lists, currentListId]);

  const runSearch = React.useCallback(
    async (text: string) => {
      const { dish } = parseDishQuery(text);
      const mine = ++seq.current;
      if (dish.length < MIN_CHARS) {
        setStatus('idle');
        setMatches([]);
        return;
      }
      setStatus('searching');
      try {
        const found = await searchDishRecipes(dish, token);
        if (mine !== seq.current) return;
        setMatches(found);
        setStatus(found.length ? 'results' : 'none');
      } catch {
        if (mine !== seq.current) return;
        setMatches([]);
        setStatus('error');
      }
    },
    [token],
  );

  React.useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const onChange = (text: string) => {
    setQuery(text);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => runSearch(text), DEBOUNCE_MS);
  };

  const submit = () => {
    if (timer.current) clearTimeout(timer.current);
    runSearch(query);
  };

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    seq.current += 1;
    setQuery('');
    setMatches([]);
    setStatus('idle');
  };

  const voice = useVoiceInput({
    onTranscript: (text) => {
      const clean = String(text ?? '').trim();
      if (!clean) return;
      setQuery(clean);
      runSearch(clean);
    },
  });
  const onMic = () => {
    if (voice.isRecording) voice.stopRecording();
    else if (!voice.isProcessing) voice.startRecording();
  };

  const useSuggestion = (text: string) => {
    setQuery(text);
    runSearch(text);
  };

  const openRecipe = (recipe: Recipe) => {
    setServings(Math.min(DISH_MAX_SERVINGS, parsed.servings ?? (Number(recipe.servings) || 4)));
    setChoice({ kind: 'recipe', recipe });
  };

  const askHolo = async () => {
    const dish = parsed.dish;
    if (dish.length < 2) return;
    const want = parsed.servings ?? 4;
    setStatus('asking');
    const outcome = await fetchDishIngredients(dish, want, token);
    if (outcome.kind === 'ok') {
      setStatus('none');
      setServings(outcome.result.servings || want);
      setChoice({ kind: 'ai', result: outcome.result });
      return;
    }
    setStatus('none');
    if (outcome.kind === 'refused') return;
    if (outcome.kind === 'none') {
      holoToast.info(t('dishPlanner.unknownTitle'));
      return;
    }
    holoToast.error(t('dishPlanner.aiFailed'));
  };

  // ---- sheet data ----
  const plan = React.useMemo(() => {
    if (!choice) return null;
    if (choice.kind === 'recipe') {
      return buildDishPlan(choice.recipe.ingredients as any[], {
        baseServings: Number(choice.recipe.servings) || 4,
        servings,
        inventory,
        listItems,
      });
    }
    return buildDishPlan(choice.result.ingredients, {
      baseServings: choice.result.servings,
      servings,
      inventory,
      listItems,
    });
  }, [choice, servings, inventory, listItems]);

  const toAdd = plan ? plan.toBuy.filter((l) => !l.onList) : [];
  const sheetTitle = !plan
    ? ''
    : plan.toBuy.length === 0
      ? t('dishPlanner.haveAll')
      : t('dishPlanner.need', { count: plan.toBuy.length });
  const dishTitle = choice ? (choice.kind === 'recipe' ? choice.recipe.title : choice.result.title) : '';

  const addToList = async () => {
    if (!choice || !toAdd.length || adding) return;
    setAdding(true);
    const toastId = holoToast.loading(t('holoToast.shopping.adding', 'Holo is adding to your shopping list'));
    try {
      assertShoppingRoomFor(currentListId, toAdd.map((l) => l.name));
      let listId = currentListId;
      if (!listId) listId = await createList('Shopping List', userId);
      const recipeId = choice.kind === 'recipe' && LIBRARY_ID.test(String(choice.recipe.id)) ? String(choice.recipe.id) : null;
      const label = dishTitle.length > 22 ? `${dishTitle.slice(0, 20).trimEnd()}…` : dishTitle;
      await addItems(
        listId,
        toAdd.map((line) => {
          const aisle = getShoppingCategoryFromIngredient(line.name);
          const amount = toShoppingQuantity(line.name, line.quantity, line.unit, aisle);
          return {
            name: line.name,
            quantity: amount.quantity,
            unit: amount.unit,
            aisle_category: aisle,
            is_checked: false,
            source: 'recipe' as const,
            recipe_id: recipeId,
            recipe_name: label || null,
          };
        }),
      );
      holoToast.success(t('dishPlanner.added', { count: toAdd.length }), { id: toastId });
      setChoice(null);
    } catch (error) {
      // The sheet closes first: the plans page (and its film) must not open under it.
      if (handleShoppingLimit(error, { toastId, returnRoute: 'Main', returnParams: { screen: 'ShoppingList' } })) setChoice(null);
      else {
        holoToast.error(t('holoToast.shopping.failed', "Holo couldn't add to your shopping list"), { id: toastId });
      }
    } finally {
      setAdding(false);
    }
  };

  const openFullRecipe = () => {
    if (!choice || choice.kind !== 'recipe') return;
    const recipe = choice.recipe;
    setChoice(null);
    useRecipeStore.getState().setCurrentRecipe(recipe);
    navigation.navigate('RecipeDetail', { recipeId: recipe.id, source: 'shopping', targetServings: servings });
  };

  // ---- render ----
  const glassBg = p.dark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.72)';
  const glow = focused ? { borderColor: 'rgba(63,201,186,0.55)', shadowOpacity: p.dark ? 0.35 : 0.18 } : { borderColor: p.glassBorder, shadowOpacity: 0 };
  const showBody = parsed.dish.length >= MIN_CHARS && status !== 'idle';

  const amountText = (line: DishLine) =>
    line.quantity != null && line.unit ? formatWithUnit(line.quantity, line.unit) : line.quantity != null ? String(line.quantity) : '';

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={[styles.field, { backgroundColor: glassBg, shadowColor: '#3FC9BA' }, glow]}>
        <LineIcon name="recipes" size={18} color={focused ? p.tealSoft : p.muted} />
        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={onChange}
          onSubmitEditing={submit}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={t('dishPlanner.placeholder')}
          placeholderTextColor={p.faint}
          returnKeyType="search"
          autoCorrect={false}
          style={[styles.input, { color: p.ink }]}
          accessibilityLabel={t('dishPlanner.placeholder')}
          testID={`${testID}-input`}
          maxLength={120}
        />
        {status === 'searching' ? <ActivityIndicator size="small" color={p.tealSoft} /> : null}
        {query ? (
          <TouchableOpacity onPress={clear} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('dishPlanner.clear')} testID={`${testID}-clear`}>
            <LineIcon name="close" size={16} color={p.muted} />
          </TouchableOpacity>
        ) : canDictate ? (
          <TouchableOpacity
            onPress={onMic}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('dishPlanner.dictate')}
            accessibilityState={{ busy: voice.isProcessing, selected: voice.isRecording }}
            testID={`${testID}-mic`}
            style={[styles.mic, voice.isRecording && { backgroundColor: 'rgba(63,201,186,0.16)' }]}
          >
            {voice.isProcessing ? <ActivityIndicator size="small" color={p.tealSoft} /> : <LineIcon name="mic" size={18} color={voice.isRecording ? p.tealSoft : p.muted} />}
          </TouchableOpacity>
        ) : null}
      </View>

      {focused && !query ? <Text style={[styles.hint, { color: p.faint }]}>{t('dishPlanner.example')}</Text> : null}

      {showBody && status === 'results' ? (
        <View style={styles.results} testID={`${testID}-results`}>
          {matches.map((recipe) => {
            const counted = buildDishPlan(recipe.ingredients as any[], { servings: Number(recipe.servings) || 4, baseServings: Number(recipe.servings) || 4, inventory });
            const have = counted.atHome.length;
            const mins = minutesOf(recipe);
            const serv = parsed.servings ?? (Number(recipe.servings) || 4);
            const meta = [mins ? t('dishPlanner.minutes', { count: mins }) : null, t('dishPlanner.servings', { count: serv })].filter(Boolean).join(' · ');
            return (
              <TouchableOpacity
                key={recipe.id}
                onPress={() => openRecipe(recipe)}
                activeOpacity={0.8}
                accessibilityRole="button"
                testID={`${testID}-match-${recipe.id}`}
                style={[styles.match, { borderColor: p.cardBorder, backgroundColor: p.card }]}
              >
                <Image
                  source={recipe.image_url ? { uri: recipe.image_url } : getHoloChefImage(String(recipe.id))}
                  style={styles.photo}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={80}
                />
                <View style={styles.matchText}>
                  <Text style={[styles.matchTitle, { color: p.ink }]} numberOfLines={2}>
                    {recipe.title}
                  </Text>
                  <Text style={[styles.matchMeta, { color: p.muted }]} numberOfLines={1}>
                    {meta}
                  </Text>
                  <Text style={[styles.matchHave, { color: have > 0 ? p.tealSoft : p.faint }]} numberOfLines={1}>
                    {t('dishPlanner.have', { have, total: counted.total })}
                  </Text>
                </View>
                <LineIcon name="chev" size={16} color={p.faint} />
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {showBody && (status === 'none' || status === 'asking' || status === 'error') ? (
        <View style={[styles.empty, { borderColor: p.cardBorder, backgroundColor: p.card }]} testID={`${testID}-none`}>
          <Text style={[styles.emptyTitle, { color: p.ink }]}>{status === 'error' ? t('dishPlanner.offline') : t('dishPlanner.unknownTitle')}</Text>
          {status !== 'error' ? (
            <Text style={[styles.emptyBody, { color: p.muted }]}>{canAskAi ? t('dishPlanner.unknownBodyPremium') : t('dishPlanner.unknownBody')}</Text>
          ) : null}
          {canAskAi && status !== 'error' ? (
            <Pill
              label={status === 'asking' ? t('dishPlanner.asking') : t('dishPlanner.askHolo')}
              icon="chat"
              kind="primary"
              small
              disabled={status === 'asking'}
              onPress={askHolo}
              style={styles.askPill}
              testID={`${testID}-ask-ai`}
            />
          ) : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {SUGGESTION_KEYS.map((key) => {
              const label = t(`dishPlanner.suggestions.${key}`);
              return (
                <TouchableOpacity
                  key={key}
                  onPress={() => useSuggestion(label)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  testID={`${testID}-chip-${key}`}
                  style={[styles.chip, { borderColor: p.ring, backgroundColor: p.dark ? 'rgba(255,255,255,0.03)' : p.glass }]}
                >
                  <Text style={[styles.chipText, { color: p.soft }]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <LuxSheet visible={!!choice} onClose={() => setChoice(null)} title={sheetTitle} subtitle={dishTitle} testID={`${testID}-sheet`}>
        {plan ? (
          <>
            <View style={[styles.stepper, { borderColor: p.cardBorder }]}>
              <TouchableOpacity
                onPress={() => setServings((s) => Math.max(1, s - 1))}
                disabled={servings <= 1}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('dishPlanner.fewer')}
                testID={`${testID}-servings-minus`}
                style={styles.stepBtn}
              >
                <Ionicons name="remove" size={18} color={servings <= 1 ? p.dim : p.ink} />
              </TouchableOpacity>
              <Text style={[styles.stepText, { color: p.ink }]}>{t('dishPlanner.servings', { count: servings })}</Text>
              <TouchableOpacity
                onPress={() => setServings((s) => Math.min(DISH_MAX_SERVINGS, s + 1))}
                disabled={servings >= DISH_MAX_SERVINGS}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('dishPlanner.more')}
                testID={`${testID}-servings-plus`}
                style={styles.stepBtn}
              >
                <Ionicons name="add" size={18} color={servings >= DISH_MAX_SERVINGS ? p.dim : p.ink} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.sheetScroll} showsVerticalScrollIndicator={false}>
              {plan.toBuy.length ? (
                <>
                  <Eyebrow text={t('dishPlanner.toBuy')} color={p.tealSoft} style={styles.sectionLabel} />
                  {plan.toBuy.map((line) => (
                    <View key={`b-${line.name}`} style={[styles.row, { borderBottomColor: p.line }]}>
                      <View style={[styles.dot, { borderColor: p.tealSoft }]} />
                      <View style={[styles.rowEmoji, { backgroundColor: p.dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)' }]}>
                        <HoloEmoji emoji={getProductIcon(line.name)} name={line.name} size={24} />
                      </View>
                      <View style={styles.rowMain}>
                        <Text style={[styles.rowName, { color: p.ink }]} numberOfLines={1}>{line.name}</Text>
                        {line.onList ? <Text style={[styles.rowNote, { color: p.muted }]}>{t('dishPlanner.onList')}</Text> : null}
                      </View>
                      <Text style={[styles.rowAmount, { color: p.soft }]}>{amountText(line)}</Text>
                    </View>
                  ))}
                </>
              ) : null}
              {plan.atHome.length ? (
                <>
                  <Eyebrow text={t('dishPlanner.atHome')} style={styles.sectionLabel} />
                  {plan.atHome.map((line) => (
                    <View key={`h-${line.name}`} style={[styles.row, { borderBottomColor: p.line, opacity: 0.55 }]}>
                      <LineIcon name="check" size={16} color={p.tealSoft} />
                      <View style={[styles.rowEmoji, { backgroundColor: p.dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)' }]}>
                        <HoloEmoji emoji={getProductIcon(line.name)} name={line.name} size={24} />
                      </View>
                      <View style={styles.rowMain}>
                        <Text style={[styles.rowName, { color: p.muted }]} numberOfLines={1}>{line.name}</Text>
                      </View>
                      <Text style={[styles.rowAmount, { color: p.faint }]}>{amountText(line)}</Text>
                    </View>
                  ))}
                </>
              ) : null}
              {choice?.kind === 'ai' ? <Text style={[styles.aiNote, { color: p.faint }]}>{t('dishPlanner.aiNote')}</Text> : null}
            </ScrollView>

            <View style={styles.actions}>
              {choice?.kind === 'recipe' ? (
                <Pill label={t('dishPlanner.recipe')} kind="ghost" onPress={openFullRecipe} style={styles.actionGhost} testID={`${testID}-open-recipe`} />
              ) : null}
              <Pill
                label={toAdd.length ? t('dishPlanner.add', { count: toAdd.length }) : plan.toBuy.length ? t('dishPlanner.allOnList') : t('dishPlanner.haveAllShort')}
                kind="primary"
                disabled={!toAdd.length || adding}
                onPress={addToList}
                style={styles.actionMain}
                testID={`${testID}-add`}
              />
            </View>
          </>
        ) : null}
      </LuxSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginBottom: 16 },
  field: {
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    paddingLeft: 18,
    paddingRight: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 18,
  },
  input: { flex: 1, fontSize: 16, letterSpacing: 0.1, paddingVertical: 0 },
  mic: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 12, marginTop: 8, marginLeft: 20, letterSpacing: 0.2 },
  results: { marginTop: 12, gap: 10 },
  match: { flexDirection: 'row', alignItems: 'center', gap: 14, borderWidth: 1, borderRadius: 22, padding: 10, paddingRight: 14 },
  photo: { width: 64, height: 64, borderRadius: 16 },
  matchText: { flex: 1 },
  matchTitle: { fontSize: 15, fontWeight: '600', letterSpacing: -0.1 },
  matchMeta: { fontSize: 12, marginTop: 3 },
  matchHave: { fontSize: 12, marginTop: 3, fontWeight: '500' },
  empty: { marginTop: 12, borderWidth: 1, borderRadius: 22, paddingVertical: 18, paddingHorizontal: 18 },
  emptyTitle: { fontSize: 15, fontWeight: '600' },
  emptyBody: { fontSize: 13, marginTop: 4, lineHeight: 18 },
  askPill: { alignSelf: 'flex-start', marginTop: 14 },
  chips: { gap: 8, paddingTop: 14 },
  chip: { height: 32, borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 13, fontWeight: '500' },
  stepper: { marginHorizontal: 24, marginTop: 14, height: 44, borderRadius: 22, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 8 },
  stepBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 14, fontWeight: '500' },
  sheetScroll: { maxHeight: 360, marginTop: 8, paddingHorizontal: 24 },
  sectionLabel: { marginTop: 18, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.4 },
  rowMain: { flex: 1 },
  rowName: { fontSize: 15 },
  rowEmoji: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowNote: { fontSize: 11, marginTop: 2 },
  rowAmount: { fontSize: 13 },
  aiNote: { fontSize: 12, marginTop: 14, lineHeight: 17 },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 24, marginTop: 18 },
  actionGhost: { flex: 1 },
  actionMain: { flex: 2 },
});
