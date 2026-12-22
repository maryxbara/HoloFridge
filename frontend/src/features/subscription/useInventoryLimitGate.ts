/**
 * useInventoryLimitGate Hook
 * Returns a handler that, when given an error from adding inventory items,
 * detects an `InventoryLimitError`, shows a Holo notification telling the user
 * they reached their plan limit, and opens the plan upgrade (Pricing) page.
 *
 * Returns `true` when the error was a limit error (and was handled), so callers
 * can skip their generic success/failure feedback.
 */

import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { useTranslation } from 'react-i18next';
import type { RootStackParamList } from '@/navigation/types';
import { holoToast } from '@/store/useHoloToastStore';
import { isInventoryLimitError } from './inventoryLimit';

type Nav = StackNavigationProp<RootStackParamList>;

export function useInventoryLimitGate() {
  const navigation = useNavigation<Nav>();
  const { t } = useTranslation();

  return useCallback(
    (error: unknown, opts?: { toastId?: string }): boolean => {
      if (!isInventoryLimitError(error)) return false;

      holoToast.error(
        t('holoToast.inventory.limitReached', {
          limit: error.limit,
          defaultValue: "You've reached your fridge limit of {{limit}} products. Upgrade your plan to add more.",
        }),
        {
          id: opts?.toastId,
          title: t('holoToast.inventory.limitTitle', 'Fridge limit reached'),
        },
      );

      navigation.navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'inventory.manual_add',
        requiredPlan: error.requiredPlan,
      });

      return true;
    },
    [navigation, t],
  );
}
