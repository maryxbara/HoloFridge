/**
 * Cook mission (spec 8, screen 12). "From your fridge" lists only what is at
 * home; a step may carry a timer that keeps counting in the background with a
 * local notification at zero. At the end "Did you use these?" takes out what
 * the user confirms, the way the Rescue mission does (consume, then a
 * rescue_outcomes row under the same Idempotency-Key), and only those keys
 * earn the rescue XP. We never claim the user cooked: we record what they tap.
 * The screen stays awake while it is open.
 *
 * From a product card (`productKey`) it cooks the best library suggestion that
 * uses the product, off the path: the fridge and rescue records are the same,
 * no node is completed, and it returns to the card. With no such recipe it
 * opens Recipes filtered by the product.
 */

import { useUserCurrency } from '@/achievements/useSavingsCurrency';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useKeepAwake } from 'expo-keep-awake';
import * as Haptics from 'expo-haptics';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/hooks/useTheme';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import type { RootStackParamList } from '@/navigation/types';
import { useInventoryStore, type InventoryItem } from '@/store/useInventoryStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';
import { useAvoided } from '@/streak/useAvoided';
import { getRecipeLibrarySuggestions, getRecipesByIds } from '@/services/recipeLibraryApi';
import { consumeFromFridge } from '@/kcal/stockApi';
import { makeIdempotencyKey } from '@/kcal/mealsApi';
import { trackInventoryConsumed } from '@/services/insightEventTracker';
import { itemWorth } from '@/rescue/mission';
import { outcomeRow, recordRescueOutcome } from '@/rescue/outcomes';
import { postMatch } from '@/academy/api';
import { localDate } from '@/academy/lesson';
import { nodeById } from '@/academy/path';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { useAnnounce } from '@/academy/useAnnounce';
import { cookLines, cookXp, fridgeRows, handwrittenMission, holoLineForStep, inStock, missionSource, MIN_FRIDGE, rankSuggestions, recipeMission, streakRecipeId, type FridgeRow, type Mission } from '@/academy/missions';
import { cancelTimerDone, clock, scheduleTimerDone, secondsLeft } from '@/academy/stepTimer';
import { fetchStepPhotos } from '@/recipes/stepPhotos';
import { cuisineDishForQuery, fetchSearchPage } from '@/store/useRecipeStore';
import { RecipePhoto } from '@/components/recipes/RecipePhoto';
import { Image } from 'expo-image';
import holoLines from '@/academy/content/holoLines.json';
import { AMBER_BORDER, AMBER_TINT, HoloLine, TURQUOISE_BORDER, TURQUOISE_TINT } from '@/components/academy/lesson/LessonParts';

type Route = RouteProp<RootStackParamList, 'AcademyCook'>;
type Phase = 'loading' | 'empty' | 'none' | 'pick' | 'cook' | 'confirm';

const FRESH_MS = 60_000;
const MATCH_MAX = 40;
const COOK_LINES: readonly string[] = cookLines(holoLines.cook);

export const AcademyCookScreen: React.FC = () => {
  useKeepAwake();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const { params } = useRoute<Route>();
  const focused = useIsFocused();
  const { getTranslatedName } = useProductTranslation([]);
  const avoided = useAvoided();
  const level = useAchievementsV2((s) => s.data?.summary?.level ?? 1);
  const lang = useLanguageStore((s) => s.language) || 'en';
  const userId = useAuthStore((s) => s.user?.id ?? s.session?.user?.id);
  const currency = useUserCurrency();
  const items = useInventoryStore((s) => s.items);

  const node = params.nodeId ? nodeById(params.nodeId) : null;
  const productKey = node ? null : params.productKey ?? null;
  const [date] = useState(() => params.date ?? localDate());
  const [phase, setPhase] = useState<Phase>('loading');
  const [mission, setMission] = useState<Mission | null>(null);
  const [choices, setChoices] = useState<Mission[]>([]);
  // 25 Nov 2026 (Mariia): "Another dish" can be any recipe from the base, found by name.
  const [findText, setFindText] = useState('');
  const [found, setFound] = useState<{ id: string; title: string; image: string | null }[]>([]);
  const [finding, setFinding] = useState(false);
  const findSeq = useRef(0);
  const runFind = useCallback((text: string) => {
    const q = text.trim();
    const seq = ++findSeq.current;
    if (q.length < 2) {
      setFound([]);
      setFinding(false);
      return;
    }
    setFinding(true);
    fetchSearchPage({ kind: 'text', query: q, offset: 0, cuisineDish: cuisineDishForQuery(q) ?? undefined })
      .then((r) => {
        if (seq !== findSeq.current) return;
        setFound(r.recipes.slice(0, 12).map((x: any) => ({ id: String(x.id), title: String(x.title ?? ''), image: x.image_url ?? x.imageUrl ?? x.image ?? null })));
      })
      .catch(() => seq === findSeq.current && setFound([]))
      .finally(() => seq === findSeq.current && setFinding(false));
  }, []);
  useEffect(() => {
    const id = setTimeout(() => runFind(findText), 350);
    return () => clearTimeout(id);
  }, [findText, runFind]);
  const [keyOf, setKeyOf] = useState<ReadonlyMap<string, string | null>>(new Map());
  const [step, setStep] = useState(0);
  const [stepPhotos, setStepPhotos] = useState<Record<number, string>>({});
  const [swapping, setSwapping] = useState(false);

  const name = (item: InventoryItem) => getTranslatedName(item.name) || item.name;

  /** Catalog keys for fridge names and recipe ingredients; offline, nothing matches and nothing is framed as a rescue. */
  const match = useCallback(async (missions: readonly Mission[], stock: readonly InventoryItem[]) => {
    const names = [...new Set([...stock.map((i) => i.name), ...missions.flatMap((m) => m.ingredients.flatMap((i) => (i.text ? [i.text] : [])))])].slice(0, MATCH_MAX * 2);
    const out = new Map<string, string | null>();
    for (let i = 0; i < names.length; i += MATCH_MAX) {
      const chunk = names.slice(i, i + MATCH_MAX);
      const res = await postMatch(chunk);
      if (!res.ok) break;
      chunk.forEach((n, j) => out.set(n, res.data.keys[j] ?? null));
    }
    return out;
  }, []);

  const loadRecipe = useCallback(
    async (recipeId: string) => {
      const rows = await getRecipesByIds([recipeId], useAuthStore.getState().session?.access_token, lang).catch(() => []);
      return rows.length ? recipeMission(rows[0]) : null;
    },
    [lang],
  );

  const load = useCallback(
    async (pantry = false) => {
      if (!node && !productKey) return setPhase('none');
      setPhase('loading');
      if (userId) await useInventoryStore.getState().fetchItems(userId, { maxAgeMs: FRESH_MS }).catch(() => undefined);
      const stock = inStock(useInventoryStore.getState().items);
      if (!node) {
        const res = await getRecipeLibrarySuggestions(8, [], useAuthStore.getState().session?.access_token, lang).catch(() => null);
        const missions = (res?.recipes ?? []).map(recipeMission).filter((m): m is Mission => m !== null);
        const keys = await match(missions, stock);
        const withIt = missions.filter((m) => m.ingredients.some((i) => i.text && keys.get(i.text) === productKey));
        const best = rankSuggestions(withIt, stock, keys)[0];
        if (!best) {
          const names = stock.filter((i) => keys.get(i.name) === productKey).map((i) => i.name);
          return navigation.popTo('Main', { screen: 'Recipes', params: { selectedItems: (names.length ? names : params.productNames ?? []).slice(0, 1) } });
        }
        setKeyOf(keys);
        setMission(best);
        setStep(0);
        return setPhase('cook');
      }
      let rankLevel = level;
      if (!pantry && node.recipe?.kind === 'rank' && !useAchievementsV2.getState().data) {
        await useAchievementsV2.getState().fetch().catch(() => undefined);
        rankLevel = useAchievementsV2.getState().data?.summary?.level ?? 1;
      }
      const source = pantry ? null : missionSource(node, avoided, rankLevel);
      let found: Mission | null = null;
      if (pantry) {
        const id = streakRecipeId(3, avoided);
        found = id ? await loadRecipe(id) : null;
      } else if (source?.kind === 'handwritten') found = handwrittenMission(source.id);
      else if (source?.kind === 'recipe') found = await loadRecipe(source.recipeId);
      else if (source?.kind === 'suggestions') {
        if (stock.length < MIN_FRIDGE) return setPhase('empty');
        const res = await getRecipeLibrarySuggestions(8, [], useAuthStore.getState().session?.access_token, lang).catch(() => null);
        const missions = (res?.recipes ?? []).map(recipeMission).filter((m): m is Mission => m !== null);
        const keys = await match(missions, stock);
        setKeyOf(keys);
        const ranked = rankSuggestions(missions, stock, keys);
        if (!ranked.length) return setPhase('none');
        if (source.pick === 'choose') {
          setChoices(ranked.slice(0, 3));
          return setPhase('pick');
        }
        found = ranked[0];
      }
      if (!found) return setPhase('none');
      if (source?.kind !== 'suggestions') setKeyOf(await match([found], stock));
      setMission(found);
      setStep(0);
      setPhase('cook');
    },
    [node, productKey, userId, avoided, level, lang, loadRecipe, match],
  );

  useEffect(() => {
    void load();
    // Once per visit; Try again and the pantry button reload on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 25 Nov 2026 (Mariia): every step shows its own photo when the library has one.
  useEffect(() => {
    let live = true;
    setStepPhotos({});
    if (mission?.recipeId) void fetchStepPhotos(mission.recipeId).then((p) => live && setStepPhotos(p));
    return () => {
      live = false;
    };
  }, [mission?.recipeId]);

  /** Another dish: three fresh choices from what's at home, without the one on screen. */
  const swapRecipe = useCallback(async () => {
    setSwapping(true);
    const stock = inStock(useInventoryStore.getState().items);
    const res = await getRecipeLibrarySuggestions(12, [], useAuthStore.getState().session?.access_token, lang).catch(() => null);
    const missions = (res?.recipes ?? []).map(recipeMission).filter((m): m is Mission => m !== null && m.id !== mission?.id);
    const keys = await match(missions, stock);
    setKeyOf(keys);
    const ranked = rankSuggestions(missions, stock, keys);
    setSwapping(false);
    if (!ranked.length) return;
    setChoices(ranked.slice(0, 3));
    setPhase('pick');
  }, [lang, match, mission?.id]);

  const rows: FridgeRow[] = useMemo(() => (mission ? fridgeRows(mission, items, keyOf) : []), [mission, items, keyOf]);
  const rescues = rows.filter((r) => r.rescue).length;

  /* ---------- step timer ---------- */
  const current = mission?.steps[step];
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [pausedLeft, setPausedLeft] = useState<number | null>(null);
  const [, tick] = useState(0);
  const notification = useRef<string | null>(null);
  const running = endsAt !== null && secondsLeft(endsAt) > 0;
  const left = endsAt !== null ? secondsLeft(endsAt) : pausedLeft ?? current?.timer_s ?? 0;

  useEffect(() => {
    setEndsAt(null);
    setPausedLeft(null);
  }, [step]);

  useEffect(() => {
    if (!running || !focused) return;
    const id = setInterval(() => {
      tick((n) => n + 1);
      if (endsAt !== null && secondsLeft(endsAt) <= 0) {
        setEndsAt(null);
        setPausedLeft(0);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [running, focused, endsAt]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void cancelTimerDone(notification.current);
        notification.current = null;
        tick((n) => n + 1);
      } else if (endsAt !== null && secondsLeft(endsAt) > 0 && !notification.current) {
        void scheduleTimerDone(endsAt, t('academy.title'), t('academy.cook.timer_done')).then((id) => (notification.current = id));
      }
    });
    return () => sub.remove();
  }, [endsAt, t]);

  useEffect(() => () => void cancelTimerDone(notification.current), []);

  const toggleTimer = () => {
    if (!current?.timer_s) return;
    if (running) {
      setPausedLeft(secondsLeft(endsAt));
      setEndsAt(null);
    } else {
      const from = pausedLeft && pausedLeft > 0 ? pausedLeft : current.timer_s;
      setEndsAt(Date.now() + from * 1000);
      setPausedLeft(null);
    }
  };

  /* ---------- finish ---------- */
  const [used, setUsed] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  useAnnounce(error ? t('academy.cook.error') : null);
  const keys = useRef(new Map<string, string>());
  const done = useRef(new Map<string, { key: string; rescue: boolean; worth: number | null }>());

  const finish = useCallback(async () => {
    if ((!node && !productKey) || saving) return;
    setSaving(true);
    setError(false);
    let failed = false;
    for (const row of rows) {
      const id = row.item.id;
      if (used[id] === false || done.current.has(id)) continue;
      const key = keys.current.get(id) ?? makeIdempotencyKey();
      keys.current.set(id, key);
      const res = await consumeFromFridge({ mode: 'remove', items: [{ inventory_item_id: id, used: Number(row.item.quantity) }] }, key);
      if (!res.ok && res.reason !== 'not_found') {
        failed = true;
        continue;
      }
      if (res.ok) trackInventoryConsumed(row.item, row.item.quantity, 0);
      const outcome = row.rescue ? 'rescued_cooked' : 'used';
      const recorded = userId ? await recordRescueOutcome(outcomeRow(userId, row.item, outcome, currency, key)) : false;
      done.current.set(id, { key, rescue: recorded && row.rescue, worth: itemWorth(row.item) });
    }
    if (userId) await useInventoryStore.getState().fetchItems(userId).catch(() => undefined);
    if (failed) {
      setSaving(false);
      setError(true);
      return;
    }
    if (!node) {
      setSaving(false);
      return navigation.goBack();
    }
    const entries = [...done.current.values()];
    const rescueKeys = entries.filter((e) => e.rescue).map((e) => e.key);
    const priced = entries.filter((e) => e.worth !== null);
    const result = await useAcademyStore.getState().complete(node, date, rescueKeys);
    const cardNames = (result?.new_cards ?? []).map((k) => {
      const item = rows.find((r) => keyOf.get(r.item.name) === k)?.item;
      return item ? name(item) : k;
    });
    setSaving(false);
    navigation.replace('AcademyDone', {
      nodeId: node.id,
      xp: result?.xp ?? cookXp(rescueKeys.length),
      offline: !result,
      rescued: result?.rescued_count ?? rescueKeys.length,
      saved: priced.length ? Math.round(priced.reduce((s, e) => s + (e.worth ?? 0), 0) * 100) / 100 : null,
      currency,
      newCards: cardNames,
      ...(mission?.title ? { dish: mission.title } : {}),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node, productKey, saving, rows, used, userId, currency, date, keyOf, navigation, mission]);

  const next = () => {
    if (!mission) return;
    if (step < mission.steps.length - 1) return setStep((s) => s + 1);
    if (rows.length) return setPhase('confirm');
    void finish();
  };

  /* ---------- render ---------- */
  const close = () => navigation.goBack();
  const title = mission ? (mission.titleKey ? t(mission.titleKey) : mission.title ?? '') : node ? t(node.titleKey) : '';
  const minutes = mission?.minutes || node?.minutes || 0;
  const endsLabel = (r: FridgeRow) => {
    if (!r.endsSoon) return t('academy.cook.fresh');
    if ((r.days ?? 0) <= 0) return t('academy.cook.ends_today');
    if (r.days === 1) return t('academy.cook.ends_tomorrow');
    return t('academy.cook.ends_in', { n: r.days ?? 0, count: r.days ?? 0 });
  };
  const ingredientText = (m: Mission, i: number) => (m.ingredients[i].key ? t(m.ingredients[i].key!) : m.ingredients[i].text ?? '');

  const top = (
    <View style={styles.top}>
      <TouchableOpacity onPress={close} accessibilityRole="button" accessibilityLabel={t('academy.lesson.close')} style={[styles.round, { borderColor: colors.cardBorder }]} testID="academy-cook-close">
        <Ionicons name="close" size={22} color={colors.text} />
      </TouchableOpacity>
      {phase === 'cook' && rescues > 0 ? (
        <View style={[styles.pill, { backgroundColor: AMBER_TINT, borderColor: AMBER_BORDER }]} testID="academy-cook-rescues">
          <Ionicons name="leaf-outline" size={14} color={colors.warning} />
          <Text style={[styles.pillText, { color: colors.warning }]}>{t('academy.cook.rescues', { count: rescues, n: rescues })}</Text>
        </View>
      ) : null}
    </View>
  );

  let body: React.ReactNode = null;
  let footer: React.ReactNode = null;

  if (phase === 'loading') {
    body = <ActivityIndicator color={colors.deepTurquoise} style={styles.center} testID="academy-cook-loading" />;
  } else if (phase === 'none') {
    body = (
      <View style={styles.center}>
        <Text style={[styles.note, { color: colors.textSecondary }]}>{t('academy.cook.no_recipe')}</Text>
      </View>
    );
    footer = <Button title={t('academy.lesson.try_again')} onPress={() => void load()} />;
  } else if (phase === 'empty') {
    body = (
      <View style={styles.center} testID="academy-cook-empty">
        <Text style={[styles.title, { color: colors.text }]}>{t('academy.cook.empty')}</Text>
      </View>
    );
    footer = (
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button title={t('academy.cook.pantry')} variant="secondary" onPress={() => void load(true)} />
        </View>
        <View style={styles.flex}>
          <Button title={t('academy.cook.add_products')} onPress={() => navigation.navigate('AddItem')} />
        </View>
      </View>
    );
  } else if (phase === 'pick') {
    body = (
      <View>
        <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.cook.eyebrow', { min: node?.minutes ?? 5 })}</Text>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          {t('academy.cook.pick_title')}
        </Text>
        <Text style={[styles.note, { color: colors.textSecondary }]}>{t('academy.cook.pick_sub')}</Text>
        {choices.map((m) => {
          const home = fridgeRows(m, items, keyOf);
          const soon = home.some((r) => r.endsSoon);
          return (
            <TouchableOpacity
              key={m.id}
              onPress={() => {
                setMission(m);
                setStep(0);
                setPhase('cook');
              }}
              accessibilityRole="button"
              accessibilityLabel={`${m.title}, ${t('academy.cook.uses', { count: home.length })}`}
              style={[styles.card, styles.pickCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
              testID={`academy-cook-pick-${m.recipeId}`}
            >
              {m.recipeId ? <RecipePhoto id={m.recipeId} url={m.imageUrl ?? null} width={240} style={styles.pickPhoto} /> : null}
              <View style={styles.flex}>
                <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={2}>{m.title}</Text>
                <Text style={[styles.rowEnds, { color: soon ? colors.warning : colors.textTertiary }]}>{t('academy.cook.uses', { count: home.length })}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
        <Text style={[styles.findLabel, { color: colors.textTertiary }]}>{t('academy.cook.find_label').toUpperCase()}</Text>
        <View style={[styles.findBox, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
          <Ionicons name="search" size={18} color={colors.textTertiary} />
          <TextInput
            value={findText}
            onChangeText={setFindText}
            placeholder={t('academy.cook.find_ph')}
            placeholderTextColor={colors.textTertiary}
            style={[styles.findInput, { color: colors.text }]}
            returnKeyType="search"
            onSubmitEditing={() => runFind(findText)}
            autoCorrect={false}
            testID="academy-cook-find"
          />
          {finding ? <ActivityIndicator size="small" color={colors.deepTurquoise} /> : null}
        </View>
        {findText.trim().length >= 2 && !finding && found.length === 0 ? (
          <Text style={[styles.note, { color: colors.textSecondary }]}>{t('academy.cook.find_none')}</Text>
        ) : null}
        {found.map((r) => (
          <TouchableOpacity
            key={`f-${r.id}`}
            onPress={async () => {
              setSwapping(true);
              const m = await loadRecipe(r.id);
              setSwapping(false);
              if (!m) return;
              const stock = inStock(useInventoryStore.getState().items);
              setKeyOf(await match([m], stock));
              setMission(m);
              setStep(0);
              setFindText('');
              setPhase('cook');
            }}
            accessibilityRole="button"
            accessibilityLabel={r.title}
            style={[styles.card, styles.pickCard, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}
            testID={`academy-cook-found-${r.id}`}
          >
            <RecipePhoto id={r.id} url={r.image} width={240} style={styles.pickPhoto} />
            <View style={styles.flex}>
              <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={2}>{r.title}</Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>
    );
  } else if (phase === 'cook' && mission && current) {
    const atHome = new Set(rows.map((r) => r.ingredient));
    const also = mission.ingredients.map((_, i) => i).filter((i) => !atHome.has(i)).map((i) => ingredientText(mission, i));
    const total = mission.steps.length;
    const stepText = current.key ? t(current.key) : current.text ?? '';
    body = (
      <View>
        <Text style={[styles.eyebrow, { color: colors.deepTurquoise }]}>{t('academy.cook.eyebrow', { min: minutes })}</Text>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          {title}
        </Text>
        {mission.recipeId ? (
          <View style={styles.hero} testID="academy-cook-hero">
            <RecipePhoto id={mission.recipeId} url={mission.imageUrl ?? null} width={800} style={styles.heroPhoto} />
            <View style={styles.heroActions}>
              <TouchableOpacity
                onPress={() => navigation.navigate('RecipeDetail', { recipeId: mission.recipeId, source: 'academy_cook' })}
                accessibilityRole="button"
                style={[styles.heroBtn, { backgroundColor: 'rgba(10,12,12,0.62)' }]}
                testID="academy-cook-open-recipe"
              >
                <Ionicons name="book-outline" size={15} color="#FFFFFF" />
                <Text style={styles.heroBtnText}>{t('academy.cook.open_recipe')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void swapRecipe()}
                disabled={swapping}
                accessibilityRole="button"
                style={[styles.heroBtn, { backgroundColor: 'rgba(10,12,12,0.62)' }]}
                testID="academy-cook-swap"
              >
                {swapping ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="shuffle-outline" size={15} color="#FFFFFF" />}
                <Text style={styles.heroBtnText}>{t('academy.cook.swap')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="academy-cook-fridge">
          <Text style={[styles.label, { color: colors.textTertiary }]}>{rows.length ? t('academy.cook.from_fridge') : t('academy.cook.you_need')}</Text>
          {rows.map((r) => (
            <View key={r.item.id} style={styles.row} accessible accessibilityLabel={`${ingredientText(mission, r.ingredient) || name(r.item)}, ${endsLabel(r)}`}>
              <Text style={[styles.rowName, { color: colors.text }]} numberOfLines={1}>
                {mission.ingredients[r.ingredient].key ? ingredientText(mission, r.ingredient) : name(r.item)}
              </Text>
              <Text style={[styles.rowEnds, { color: r.endsSoon ? colors.warning : colors.textTertiary }]}>{endsLabel(r)}</Text>
            </View>
          ))}
          {also.length ? <Text style={[styles.also, { color: colors.textSecondary }]}>{rows.length ? t('academy.cook.also', { list: also.join(', ') }) : also.join(', ')}</Text> : null}
        </View>

        <View style={[styles.card, styles.stepCard, { backgroundColor: colors.card, borderColor: TURQUOISE_BORDER }]} testID="academy-cook-step">
          <View style={styles.stepTop}>
            <Text style={[styles.label, { color: colors.deepTurquoise }]}>{t('academy.cook.step', { n: step + 1, total })}</Text>
            {current.timer_s ? (
              <TouchableOpacity
                onPress={toggleTimer}
                accessibilityRole="button"
                accessibilityLabel={running ? t('academy.cook.timer_running', { time: clock(left) }) : t('academy.cook.timer_idle', { time: clock(left) })}
                style={[styles.timer, { backgroundColor: TURQUOISE_TINT }]}
                testID="academy-cook-timer"
              >
                <Ionicons name={running ? 'pause-outline' : 'timer-outline'} size={14} color={colors.deepTurquoise} />
                <Text style={[styles.timerText, { color: colors.deepTurquoise }]}>{clock(left)}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {stepPhotos[step] ? (
            <Image source={{ uri: stepPhotos[step] }} style={styles.stepPhoto} contentFit="cover" transition={200} accessibilityIgnoresInvertColors testID="academy-cook-step-photo" />
          ) : null}
          <Text style={[styles.stepText, { color: colors.text }]} testID="academy-cook-step-text">
            {stepText}
          </Text>
          {current.source_ref ? <Text style={[styles.source, { color: colors.textTertiary }]}>{t('academy.source.fsis')}</Text> : null}
          <View style={styles.dots} accessible={false}>
            {mission.steps.map((_, i) => (
              <View key={i} style={[styles.dot, { backgroundColor: i <= step ? colors.deepTurquoise : colors.divider }]} />
            ))}
          </View>
        </View>
        <HoloLine text={t(holoLineForStep(mission, step, stepText, Boolean(current.timer_s), COOK_LINES))} />
      </View>
    );
    footer = (
      <View style={styles.buttons}>
        {step > 0 ? (
          <TouchableOpacity onPress={() => setStep((s) => s - 1)} accessibilityRole="button" style={styles.back} testID="academy-cook-back">
            <Text style={[styles.backText, { color: colors.textSecondary }]}>{t('academy.cook.back')}</Text>
          </TouchableOpacity>
        ) : null}
        <View style={styles.flex}>
          <Button title={step < total - 1 ? t('academy.cook.next') : t('academy.cook.finish')} onPress={next} loading={saving} />
        </View>
      </View>
    );
  } else if (phase === 'confirm' && mission) {
    body = (
      <View testID="academy-cook-confirm">
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          {t('academy.cook.used_q')}
        </Text>
        <Text style={[styles.note, { color: colors.textSecondary }]}>{t('academy.cook.used_sub')}</Text>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.cardBorder }]}>
          {rows.map((r) => (
            <View key={r.item.id} style={styles.row}>
              <View style={styles.flex}>
                <Text style={[styles.rowName, { color: colors.text }]}>{name(r.item)}</Text>
                <Text style={[styles.rowEnds, { color: r.endsSoon ? colors.warning : colors.textTertiary }]}>{endsLabel(r)}</Text>
              </View>
              <Switch
                value={used[r.item.id] !== false}
                onValueChange={(v) => setUsed((u) => ({ ...u, [r.item.id]: v }))}
                disabled={saving || done.current.has(r.item.id)}
                trackColor={{ true: colors.deepTurquoise, false: colors.divider }}
                accessibilityLabel={`${t('academy.cook.on')}: ${name(r.item)}`}
                testID={`academy-cook-used-${r.item.id}`}
              />
            </View>
          ))}
        </View>
        {error ? <Text style={[styles.note, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">{t('academy.cook.error')}</Text> : null}
      </View>
    );
    footer = <Button title={t('academy.cook.save')} onPress={() => void finish()} loading={saving} />;
  }

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        {top}
        <ScrollView contentContainerStyle={styles.scroll}>{body}</ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: layout.screenPadding, paddingTop: spacing.sm },
  round: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: borderRadius.round, borderWidth: 1 },
  pillText: { ...textStyles.caption, fontWeight: '600' },
  scroll: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  center: { marginTop: spacing['3xl'], alignItems: 'center' },
  eyebrow: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2 },
  title: { ...textStyles.h1, marginTop: spacing.xs, marginBottom: spacing.base },
  note: { ...textStyles.body, marginBottom: spacing.base },
  card: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.base, marginBottom: spacing.base },
  label: { ...textStyles.micro, fontWeight: '600', letterSpacing: 2, marginBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, paddingVertical: spacing.xs },
  rowName: { ...textStyles.body, flexShrink: 1 },
  rowEnds: { ...textStyles.caption },
  also: { ...textStyles.caption, marginTop: spacing.sm },
  stepCard: { paddingVertical: spacing.lg },
  stepTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: borderRadius.round },
  timerText: { ...textStyles.caption, fontWeight: '600', fontVariant: ['tabular-nums'] },
  stepText: { ...textStyles.h3, marginTop: spacing.sm },
  source: { ...textStyles.micro, marginTop: spacing.sm },
  dots: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.base },
  dot: { flex: 1, height: 4, borderRadius: 2 },
  footer: { paddingHorizontal: layout.screenPadding, paddingBottom: spacing.base, paddingTop: spacing.sm },
  buttons: { flexDirection: 'row', gap: spacing.md },
  back: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  backText: { ...textStyles.body, fontWeight: '600' },
  flex: { flex: 1 },
  hero: { borderRadius: 24, overflow: 'hidden', marginBottom: spacing.base },
  heroPhoto: { width: '100%', aspectRatio: 16 / 10 },
  heroActions: { position: 'absolute', left: spacing.sm, right: spacing.sm, bottom: spacing.sm, flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  heroBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 34, borderRadius: 17 },
  heroBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  stepPhoto: { width: '100%', aspectRatio: 16 / 10, borderRadius: 18, marginTop: spacing.sm },
  pickCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pickPhoto: { width: 72, height: 72, borderRadius: 16 },
  findLabel: { ...textStyles.micro, letterSpacing: 2, fontWeight: '600', marginTop: spacing.lg, marginBottom: spacing.sm },
  findBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderRadius: 999, paddingHorizontal: spacing.base, height: 48, marginBottom: spacing.sm },
  findInput: { flex: 1, fontSize: 16 },
});
