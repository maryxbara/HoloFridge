/**
 * The Used Ingredients preview as its own route, for everything that is not a
 * recipe: Update inventory (Manually / Voice / Photo) and a logged meal. The
 * rows come in as drafts and are matched to the fridge here; nothing changes
 * until "Keep rest in Just Used" or "Remove completely" is confirmed, and then
 * it is one POST /api/stock/consume with one Idempotency-Key. "Add more" →
 * Voice / Photo hands its rows back here (`addDrafts`) to join the open list.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { UsedIngredientsPreview, type UsedIngredientRow } from '@/components/inventory/UsedIngredientsPreview';
import { useUsedIngredientsAddMore } from '@/components/inventory/useUsedIngredientsAddMore';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { consumeFromFridge } from '@/kcal/stockApi';
import { makeIdempotencyKey } from '@/kcal/mealsApi';
import { mergeFamilyAwareInventory } from '@/utils/familyAwareInventory';
import { buildConsumeRows } from '@/utils/usedIngredientsConsume';
import { matchDraftsToInventory } from '@/utils/usedIngredientDrafts';
import { toRealProductId } from '@/utils/productPermissions';
import { trackInventoryConsumed } from '@/services/insightEventTracker';
import { ingredientList } from '@/utils/ingredientList';
import type { RootStackParamList } from '@/navigation/types';

export const UsedIngredientsScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const { params } = useRoute<RouteProp<RootStackParamList, 'UsedIngredients'>>();
  const mealId = params?.mealId;
  const doneRoute = params?.doneRoute;
  const { getTranslatedName } = useProductTranslation([]);

  const ownItems = useInventoryStore((s) => s.items);
  const fetchItems = useInventoryStore((s) => s.fetchItems);
  const showFamilyItems = useFamilyStore((s) => s.showFamilyItems);
  const familyItems = useFamilyStore((s) => s.familyItems);
  const fetchFamilyInventory = useFamilyStore((s) => s.fetchFamilyInventory);
  const userId = useAuthStore((s) => s.user?.id);
  // The preview is a native modal above every screen; it steps aside while Voice, Photo or Pricing is open.
  const focused = useIsFocused();

  const candidates = useMemo(
    () => mergeFamilyAwareInventory(ownItems, familyItems, showFamilyItems),
    [ownItems, familyItems, showFamilyItems],
  );

  const [initial] = useState(() => matchDraftsToInventory(params?.drafts ?? [], candidates));
  const [rows, setRows] = useState<UsedIngredientRow[]>(initial.rows);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial.rows.map((r) => r.id)));
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(true);
  const busyRef = useRef(false);

  const finish = useCallback(() => {
    setVisible(false);
    // popTo: the day is already in the stack under the photo screen; navigate would push a second one.
    if (doneRoute) navigation.popTo(doneRoute.name, doneRoute.params);
    else navigation.goBack();
  }, [doneRoute, navigation]);

  useEffect(() => {
    if (initial.missing.length === 0) return;
    const names = ingredientList(initial.missing.map((n) => getTranslatedName(n)), { start: false });
    if (initial.rows.length === 0 && !params?.openPicker) {
      holoAlert(t('updateInventory.title'), t('updateInventory.noneInFridge', { names }), [{ text: t('common.done'), onPress: finish }]);
    } else {
      holoAlert(t('updateInventory.title'), t('updateInventory.notInFridge', { names }));
    }
    // Once, for what the screen was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addMore = useUsedIngredientsAddMore({
    target: 'UsedIngredients',
    addDrafts: params?.addDrafts,
    addKey: params?.addKey,
    setRows,
    setSelected,
  });

  const apply = useCallback(
    async (mode: 'keep' | 'remove') => {
      if (busyRef.current) return;
      const stored = mergeFamilyAwareInventory(useInventoryStore.getState().items, useFamilyStore.getState().familyItems, showFamilyItems);
      const { items, skipped } = buildConsumeRows(rows, selected, stored);
      const skippedNames = ingredientList(skipped.map((n) => getTranslatedName(n)), { start: false });
      if (items.length === 0) {
        holoAlert(t('updateInventory.title'), t('updateInventory.noAmount', { names: skippedNames }));
        return;
      }
      busyRef.current = true;
      setBusy(true);
      const res = await consumeFromFridge({ mode, ...(mealId ? { meal_id: mealId } : {}), items }, makeIdempotencyKey());
      if (userId) await fetchItems(userId).catch(() => undefined);
      if (showFamilyItems) void fetchFamilyInventory();
      busyRef.current = false;
      setBusy(false);

      if (res.ok) {
        for (const used of items) {
          const item = stored.find((i) => toRealProductId(i.id) === used.inventory_item_id);
          if (item) trackInventoryConsumed(item, item.quantity, Math.max(0, item.quantity - used.used));
        }
        const skippedIds = new Set(rows.filter((r) => skipped.includes(r.inventoryItem.name)).map((r) => r.id));
        const removed = ingredientList(
          rows.filter((r) => selected.has(r.id) && !skippedIds.has(r.id)).map((r) => getTranslatedName(r.inventoryItem.name)),
          { start: false },
        );
        const notes = [
          `${t('recipeDetailScreen.alerts.removedLabel')}: ${removed}`,
          skipped.length > 0 ? t('updateInventory.noAmount', { names: skippedNames }) : null,
          res.data.shelf_moved ? null : t('updateInventory.restNotMoved'),
        ].filter(Boolean);
        holoAlert(t('recipeDetailScreen.alerts.successTitle'), notes.join('\n'), [{ text: t('common.done'), onPress: finish }]);
        return;
      }
      const message =
        res.reason === 'conflict' || res.reason === 'negative'
          ? t('fridge.conflict')
          : res.reason === 'permission'
            ? t('fridge.permission')
            : res.reason === 'provider'
              ? t('error.provider')
              : t('recipeDetailScreen.alerts.updateFailedMessage');
      holoAlert(t('recipeDetailScreen.alerts.updateFailedTitle'), message);
    },
    [rows, selected, mealId, userId, fetchItems, showFamilyItems, fetchFamilyInventory, getTranslatedName, finish, t],
  );

  const confirm = useCallback(
    (mode: 'keep' | 'remove') => {
      if (selected.size === 0) {
        finish();
        return;
      }
      holoAlert(t('recipeDetailScreen.alerts.confirmRemoveTitle'), t('recipeDetailScreen.alerts.confirmRemoveMessage'), [
        { text: t('common.no'), style: 'cancel' },
        { text: t('common.yes'), onPress: () => void apply(mode) },
      ]);
    },
    [selected.size, finish, apply, t],
  );

  return (
    <View style={styles.root}>
      <UsedIngredientsPreview
        visible={visible && focused}
        onClose={finish}
        items={rows}
        setItems={setRows}
        selected={selected}
        setSelected={setSelected}
        candidates={candidates}
        busy={busy}
        onKeep={() => confirm('keep')}
        onRemove={() => confirm('remove')}
        neededLabel={t('updateInventory.usedLabel')}
        openPickerOnShow={params?.openPicker}
        servingControls
        onAddMore={addMore}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
});
