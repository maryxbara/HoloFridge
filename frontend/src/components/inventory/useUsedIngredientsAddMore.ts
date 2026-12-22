/**
 * "Add more" on the Used Ingredients preview — Voice, Photo, Manually — for
 * every screen that shows it: the Update inventory route and a recipe's
 * "I cooked this". Each source hands its rows back to the screen it was opened
 * from (`addDrafts` + `addKey`), where they join the open list; nothing is
 * replaced and rows already there keep their amounts.
 */

import { useCallback, useEffect, type Dispatch, type SetStateAction } from 'react';
import { Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import type { UsedIngredientRow } from '@/components/inventory/UsedIngredientsPreview';
import { holoAlert } from '@/store/useHoloPromptStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import { useUserStore } from '@/store/useUserStore';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { mergeFamilyAwareInventory } from '@/utils/familyAwareInventory';
import { appendUsedRows, matchDraftsToInventory, type UsedIngredientDraft } from '@/utils/usedIngredientDrafts';

/** The screens a Voice / Photo / Manually hand-back can return to. */
export type UsedDraftsTarget = 'UsedIngredients' | 'RecipeDetail';

/** Back to the open preview with what the source recognised; `merge` keeps the screen's own params. */
export function handBackUsedDrafts(
  navigation: { popTo: (...args: any[]) => void },
  target: UsedDraftsTarget | undefined,
  drafts: UsedIngredientDraft[],
): void {
  navigation.popTo(target ?? 'UsedIngredients', { addDrafts: drafts, addKey: Date.now() }, { merge: true });
}

export function useUsedIngredientsAddMore({
  target,
  addDrafts,
  addKey,
  setRows,
  setSelected,
}: {
  target: UsedDraftsTarget;
  addDrafts?: UsedIngredientDraft[];
  addKey?: number;
  setRows: Dispatch<SetStateAction<UsedIngredientRow[]>>;
  setSelected: Dispatch<SetStateAction<Set<string>>>;
}): { voice: () => void; photo: () => void; manual: () => void } {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { isPremium } = useUserStore();
  const { getTranslatedName } = useProductTranslation([]);
  const showFamilyItems = useFamilyStore((s) => s.showFamilyItems);
  const appendTo = target === 'UsedIngredients' ? {} : { appendTo: target };

  useEffect(() => {
    if (!addKey || !addDrafts || addDrafts.length === 0) return;
    const live = mergeFamilyAwareInventory(useInventoryStore.getState().items, useFamilyStore.getState().familyItems, showFamilyItems);
    const found = matchDraftsToInventory(addDrafts, live);
    setRows((prev) => appendUsedRows(prev, found.rows));
    setSelected((prev) => new Set([...prev, ...found.rows.map((r) => r.id)]));
    if (found.missing.length > 0) {
      const names = found.missing.map((n) => getTranslatedName(n)).join(', ');
      holoAlert(t('updateInventory.title'), t('updateInventory.notInFridge', { names }));
    }
    // Once per hand-back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addKey]);

  const gatePremium = useCallback(
    (feature: 'voice.add_items' | 'scan.multi_scan') => {
      if (isPremium) return true;
      navigation.navigate('Pricing', { source: 'locked_feature', sourceFeature: feature, requiredPlan: 'premium' });
      return false;
    },
    [isPremium, navigation],
  );

  // The same Add Item product list as Update inventory → Manually.
  const manual = useCallback(() => {
    navigation.navigate('AddManualSelect', { mode: 'consume', append: true, ...appendTo });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, target]);

  const voice = useCallback(() => {
    if (gatePremium('voice.add_items')) navigation.navigate('HoloVoice', { mode: 'consume', append: true, ...appendTo });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gatePremium, navigation, target]);

  const photo = useCallback(async () => {
    if (!gatePremium('scan.multi_scan')) return;
    if (Platform.OS === 'web') {
      holoAlert(t('inventory.camera.notAvailableTitle', 'Not Available'), t('inventory.camera.photoOnlyMobile', 'Multi-scanning is only available on mobile devices'));
      return;
    }
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      holoAlert(t('inventory.camera.permissionTitle', 'Permission Required'), t('inventory.camera.photoPermission', 'Please grant camera access to scan photos'));
      return;
    }
    navigation.navigate('Scan', { mode: 'multi', target: 'consume', append: true, ...appendTo });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gatePremium, navigation, t, target]);

  return { voice, photo: () => void photo(), manual };
}
