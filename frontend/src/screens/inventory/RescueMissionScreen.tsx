/**
 * Rescue mission (reference `9 · Rescue mission · save food`): the items that
 * end within two days, soonest first, one card at a time. Each card offers
 * Cook it · Freeze it · Already used · It's gone. Rules only, no AI, every
 * plan. The list is taken once when the screen opens, so a card never moves
 * under the user's finger while the fridge refreshes.
 *
 * Each tap changes the fridge first and only then records the outcome:
 * Already used is one POST /api/stock/consume (stock events, with an
 * Idempotency-Key), Freeze it moves the item to the freezer the way Item
 * Detail does, It's gone is the usual delete (Recently Deleted keeps an undo).
 * Cook it, like a tap on the recipe row, opens Holo's recipe first: cooking it
 * there changes the fridge, and back here the item counts as cooked once it
 * has left the fridge. With no recipe, Cook it opens Recipes for the item.
 */

import { useUserCurrency } from '@/achievements/useSavingsCurrency';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { Button } from '@/components/ui/Button';
import { FitText } from '@/components/ui/FitText';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { useTheme } from '@/hooks/useTheme';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useInventoryStore, type InventoryItem } from '@/store/useInventoryStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useUserStore } from '@/store/useUserStore';
import { holoAlert } from '@/store/useHoloPromptStore';
import { borderRadius, layout, spacing, textStyles } from '@/theme';
import { cachedForYouRecipes } from '@/recipes/rotation';
import { recipeTitle } from '@/utils/recipeTitle';
import { getHoloChefImage } from '@/utils/holoChefImages';
import { getCoverThumbnailImageUrl } from '@/services/api';
import { formatPrice } from '@/utils/currencyConversion';
import { estimateExpiryDate, resolveDisplayCategory } from '@/utils/productDetection';
import { classifyStorage } from '@/utils/storageClassifier';
import { openInventory } from '@/widgets/links';
import { consumeFromFridge } from '@/kcal/stockApi';
import { makeIdempotencyKey } from '@/kcal/mealsApi';
import { trackInventoryConsumed } from '@/services/insightEventTracker';
import { daysLeft, itemWorth, rescueIdea, rescueItems, type RescueOutcome } from '@/rescue/mission';
import { fetchKeptToday, keepsValue, outcomeRow, recordRescueOutcome } from '@/rescue/outcomes';
import { onSavingMoment } from '@/savings/moment';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { TourScrollHost } from '@/features/tour/TourScrollHost';

/** The `warning` amber at the strengths the streak pill already uses. */
const AMBER_TINT = 'rgba(245, 193, 86, 0.14)';
const AMBER_BORDER = 'rgba(245, 193, 86, 0.4)';

const FRESH_MS = 60_000;
/** The recipe photo fills the height of the title and time lines beside it (22 + 2 + 18). */
const IDEA_PHOTO = 42;

type TapResult = 'ok' | 'failed' | 'in_freezer';

export const RescueMissionScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const colors = useTheme().colors;
  const { formatWithUnit } = useMeasurementSystem();
  const { getTranslatedName } = useProductTranslation([]);
  const items = useInventoryStore((s) => s.items);
  const fetchItems = useInventoryStore((s) => s.fetchItems);
  const updateItem = useInventoryStore((s) => s.updateItem);
  const deleteItem = useInventoryStore((s) => s.deleteItem);
  const userId = useAuthStore((s) => s.user?.id);
  const currencyCode = useUserCurrency();

  // Opened from a notification on a cold start the fridge is not loaded yet.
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
    if (queue === null && loaded) setQueue(rescueItems(useInventoryStore.getState().items));
  }, [queue, loaded]);

  const [index, setIndex] = useState(0);
  const total = queue?.length ?? 0;
  const snapshot = queue && index < total ? queue[index] : null;
  // The live row, so a quantity changed elsewhere is what the card says.
  const current = snapshot ? items.find((i) => i.id === snapshot.id) ?? snapshot : null;

  const idea = useMemo(() => (current ? rescueIdea(current, cachedForYouRecipes()) : null), [current]);

  // Kept today = what was recorded before this screen opened + this session's taps.
  const [openedAt] = useState(() => new Date());
  const [keptBefore, setKeptBefore] = useState(0);
  const [keptNow, setKeptNow] = useState(0);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    void fetchKeptToday(userId, currencyCode, openedAt).then((v) => {
      if (live && v !== null) setKeptBefore(v);
    });
    return () => {
      live = false;
    };
  }, [userId, currencyCode, openedAt]);
  const kept = Math.round((keptBefore + keptNow) * 100) / 100;

  const [wasted, setWasted] = useState(0);
  const [busy, setBusy] = useState<RescueOutcome | null>(null);
  // One key per item and button, reused when the same tap is retried.
  const keys = useRef(new Map<string, string>());
  const scrollRef = useRef<ScrollView>(null);

  const apply = useCallback(
    async (item: InventoryItem, outcome: RescueOutcome, key: string): Promise<TapResult> => {
      if (outcome === 'rescued_cooked' || outcome === 'used') {
        const res = await consumeFromFridge({ mode: 'remove', items: [{ inventory_item_id: item.id, used: Number(item.quantity) }] }, key);
        if (userId) await fetchItems(userId).catch(() => undefined);
        if (!res.ok) return 'failed';
        trackInventoryConsumed(item, item.quantity, 0);
        return 'ok';
      }
      try {
        if (outcome === 'rescued_frozen') {
          const settings = useUserStore.getState().settings;
          // An open remainder leaves the Just Used shelf: in the freezer it is stock again.
          const category = item.category === 'just_used' ? resolveDisplayCategory(item.name, undefined) : item.category;
          await updateItem(item.id, {
            location: 'freezer',
            category,
            location_source: 'user',
            suggested_location: classifyStorage({ name: item.name, category, userLocation: 'freezer', isOpen: item.is_open, quantity: item.quantity, unit: item.unit }).suggestedLocation,
            expiration_date: (settings?.expiryEstimatesEnabled ?? true) ? estimateExpiryDate(item.name, category, 'freezer', settings?.expiryEstimateAdjustment ?? 0) : null,
          });
        } else {
          await deleteItem(item.id);
        }
        return 'ok';
      } catch (error) {
        return (error as { code?: string })?.code === '23505' ? 'in_freezer' : 'failed';
      }
    },
    [userId, fetchItems, updateItem, deleteItem],
  );

  // The fridge has changed: record the outcome and show the next card.
  const settle = useCallback(
    (item: InventoryItem, outcome: RescueOutcome, key: string) => {
      if (userId) void recordRescueOutcome(outcomeRow(userId, item, outcome, currencyCode, key));
      // Frozen in time is a saving too; cooked and used are noted where the fridge is consumed.
      if (outcome === 'rescued_frozen') onSavingMoment();
      const value = itemWorth(item);
      if (keepsValue(outcome) && value !== null) setKeptNow((v) => v + value);
      if (!keepsValue(outcome)) setWasted((n) => n + 1);
      setIndex((i) => (queue?.[i]?.id === item.id ? i + 1 : i));
    },
    [userId, currencyCode, queue],
  );

  const act = useCallback(
    async (outcome: RescueOutcome) => {
      if (!current || busy) return;
      const item = current;
      const keyId = `${item.id}:${outcome}`;
      const key = keys.current.get(keyId) ?? makeIdempotencyKey();
      keys.current.set(keyId, key);
      setBusy(outcome);
      const result = await apply(item, outcome, key);
      setBusy(null);
      if (result !== 'ok') {
        const name = getTranslatedName(item.name) || item.name;
        holoAlert(t('rescue.errors.title'), result === 'in_freezer' ? t('rescue.errors.in_freezer', { item: name }) : t('rescue.errors.body'));
        return;
      }
      settle(item, outcome, key);
    },
    [current, busy, apply, getTranslatedName, t, settle],
  );

  // Cook it: the recipe first. Back here, the card moves on only if cooking took the item out of the fridge.
  const cooking = useRef<InventoryItem | null>(null);
  const openIdea = useCallback(() => {
    if (!current || !idea || busy) return;
    cooking.current = current;
    navigation.navigate('RecipeDetail', { recipeId: idea.id });
  }, [current, idea, busy, navigation]);
  const cook = useCallback(() => {
    if (!current || busy) return;
    if (idea) return openIdea();
    navigation.popTo('Main', { screen: 'Recipes', params: { selectedItems: [current.name] } });
  }, [current, busy, idea, openIdea, navigation]);
  useEffect(
    () =>
      navigation.addListener('focus', () => {
        const item = cooking.current;
        cooking.current = null;
        if (!item || !userId) return;
        void fetchItems(userId)
          .catch(() => undefined)
          .then(() => {
            if (useInventoryStore.getState().items.some((i) => i.id === item.id)) return;
            const keyId = `${item.id}:rescued_cooked`;
            const key = keys.current.get(keyId) ?? makeIdempotencyKey();
            keys.current.set(keyId, key);
            settle(item, 'rescued_cooked', key);
          });
      }),
    [navigation, userId, fetchItems, settle],
  );

  const done = queue !== null && total > 0 && index >= total;

  const endsLabel = (item: InventoryItem) => {
    const days = daysLeft(item.expiration_date) ?? 0;
    if (days <= 0) return t('rescue.ends.today');
    if (days === 1) return t('rescue.ends.tomorrow');
    return t('rescue.ends.in_days', { count: days });
  };

  const worth = current ? itemWorth(current) : null;
  const ideaMeta = idea
    ? [
        idea.minutes ? t('rescue.idea.minutes', { count: idea.minutes }) : null,
        idea.missing.length === 0 ? t('rescue.idea.all_in_fridge') : t('rescue.idea.to_get', { count: idea.missing.length }),
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  const pocket = (
    <>
      <View style={[styles.pocket, { backgroundColor: colors.card, borderColor: colors.cardBorder }]} testID="rescue-pocket">
        <Text style={[styles.pocketLabel, { color: colors.textSecondary }]}>{t('rescue.pocket.label')}</Text>
        <Text style={[styles.pocketValue, { color: colors.deepTurquoise }]}>{formatPrice(kept, currencyCode)}</Text>
        <TourAnchor id="rescue.pocket" />
      </View>
      <Text style={[styles.note, { color: colors.textTertiary }]}>{t('rescue.pocket.note')}</Text>
    </>
  );

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} testID="rescue-back">
            <Ionicons name="chevron-back" size={26} color={colors.textSecondary} />
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={[styles.eyebrow, { color: colors.warning }]}>{t('rescue.eyebrow')}</Text>
            {total > 0 && !done ? (
              <FitText style={[styles.title, { color: colors.text }]} numberOfLines={1} adjustsFontSizeToFit>
                {t('rescue.title', { count: total })}
              </FitText>
            ) : null}
          </View>
        </View>

        <ScrollView ref={scrollRef} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} testID="rescue-mission">
          <TourScrollHost pageId="rescue" scrollRef={scrollRef} />
          {total > 0 ? (
            <View style={styles.progress}>
              {queue!.map((item, i) => (
                <View
                  key={item.id}
                  style={[styles.segment, { backgroundColor: i < index ? colors.deepTurquoise : i === index ? colors.warning : colors.divider }]}
                />
              ))}
            </View>
          ) : null}

          {current ? (
            <>
              <View style={[styles.card, { backgroundColor: colors.card, borderColor: AMBER_BORDER }]} testID={`rescue-card-${current.id}`}>
                <View style={styles.cardTop}>
                  <View style={[styles.badge, { backgroundColor: AMBER_TINT }]}>
                    <Text style={[styles.badgeText, { color: colors.warning }]}>{endsLabel(current)}</Text>
                  </View>
                  <Text style={[styles.quantity, { color: colors.textSecondary }]}>{formatWithUnit(current.quantity, current.unit)}</Text>
                </View>
                <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
                  {getTranslatedName(current.name) || current.name}
                </Text>
                {worth !== null ? (
                  <Text style={[styles.worth, { color: colors.textSecondary }]} testID="rescue-worth">
                    {t('rescue.worth', { value: formatPrice(worth, currencyCode) })}
                  </Text>
                ) : null}
                {idea ? (
                  <TouchableOpacity
                    style={[styles.idea, { borderColor: colors.cardBorder }]}
                    onPress={openIdea}
                    disabled={busy !== null}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={recipeTitle(idea.title)}
                    testID="rescue-idea"
                  >
                    <Image
                      source={idea.image_url ? { uri: getCoverThumbnailImageUrl(idea.image_url, IDEA_PHOTO) } : getHoloChefImage(idea.id)}
                      style={[styles.ideaPhoto, { backgroundColor: colors.surface }]}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      accessibilityIgnoresInvertColors
                      testID="rescue-idea-photo"
                    />
                    <View style={styles.ideaText}>
                      <Text style={[styles.ideaTitle, { color: colors.text }]} numberOfLines={1}>
                        {recipeTitle(idea.title)}
                      </Text>
                      {ideaMeta ? <Text style={[styles.ideaMeta, { color: colors.textTertiary }]}>{ideaMeta}</Text> : null}
                    </View>
                  </TouchableOpacity>
                ) : null}
                <TourAnchor id="rescue.card" />
              </View>

              <View style={styles.actions}>
                <View style={styles.actionRow}>
                  <View style={styles.action}>
                    <Button title={t('rescue.actions.cook')} onPress={cook} disabled={busy !== null} />
                  </View>
                  <View style={styles.action}>
                    <Button title={t('rescue.actions.freeze')} variant="secondary" onPress={() => act('rescued_frozen')} loading={busy === 'rescued_frozen'} disabled={busy !== null} />
                  </View>
                </View>
                <View style={styles.actionRow}>
                  <View style={styles.action}>
                    <Button title={t('rescue.actions.used')} variant="secondary" onPress={() => act('used')} loading={busy === 'used'} disabled={busy !== null} />
                  </View>
                  <View style={styles.action}>
                    <Button title={t('rescue.actions.gone')} variant="secondary" onPress={() => act('wasted')} loading={busy === 'wasted'} disabled={busy !== null} />
                  </View>
                </View>
                <TourAnchor id="rescue.actions" />
              </View>

              {pocket}
            </>
          ) : done ? (
            <View style={styles.done} testID="rescue-done">
              <HoloHologram size={120} intensity={0.9} interactive={false} animationState="idle" />
              <Text style={[styles.doneTitle, { color: colors.text }]}>
                {wasted === 0 ? t('rescue.done.all', { count: total }) : t('rescue.done.partial', { kept: total - wasted, total })}
              </Text>
              <View style={styles.doneBody}>{pocket}</View>
              <View style={styles.doneAction}>
                <Button title={t('common.done')} onPress={() => navigation.goBack()} />
              </View>
            </View>
          ) : queue !== null && total === 0 ? (
            <View style={styles.empty} testID="rescue-empty">
              <Text style={[styles.emptyTitle, { color: colors.text }]}>{t('rescue.empty.title')}</Text>
              <Button title={t('rescue.empty.action')} variant="secondary" onPress={() => openInventory(navigation, { openExpiring: true })} />
            </View>
          ) : null}
        </ScrollView>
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
  content: { paddingHorizontal: layout.screenPadding, paddingTop: spacing.base, paddingBottom: 140 },
  progress: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.base },
  segment: { flex: 1, height: 4, borderRadius: borderRadius.round },
  card: { borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.lg },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badge: { borderRadius: borderRadius.round, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  badgeText: { ...textStyles.caption, fontWeight: '600' },
  quantity: { ...textStyles.caption },
  name: { ...textStyles.h2, marginTop: spacing.base },
  worth: { ...textStyles.body, marginTop: spacing.xs },
  idea: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: borderRadius.medium, padding: spacing.md, marginTop: spacing.base },
  ideaPhoto: { width: IDEA_PHOTO, height: IDEA_PHOTO, borderRadius: borderRadius.small },
  ideaText: { flex: 1, marginLeft: spacing.md },
  ideaTitle: { ...textStyles.body, fontWeight: '600' },
  ideaMeta: { ...textStyles.caption, marginTop: 2 },
  actions: { marginTop: spacing.base, gap: spacing.md },
  actionRow: { flexDirection: 'row', gap: spacing.md },
  action: { flex: 1 },
  pocket: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: borderRadius.large, borderWidth: 1, padding: spacing.lg, marginTop: spacing.base },
  pocketLabel: { ...textStyles.body, flex: 1, marginRight: spacing.md },
  pocketValue: { ...textStyles.h3, fontWeight: '700' },
  note: { ...textStyles.caption, textAlign: 'center', marginTop: spacing.md },
  done: { alignItems: 'center', paddingTop: spacing.xl },
  doneTitle: { ...textStyles.h3, textAlign: 'center', marginTop: spacing.lg },
  doneBody: { alignSelf: 'stretch' },
  doneAction: { alignSelf: 'stretch', marginTop: spacing.lg },
  empty: { alignItems: 'center', paddingTop: spacing['3xl'], gap: spacing.base },
  emptyTitle: { ...textStyles.body, textAlign: 'center' },
});
