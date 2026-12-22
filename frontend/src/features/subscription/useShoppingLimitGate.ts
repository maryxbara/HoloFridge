/**
 * useShoppingLimitGate Hook
 * Returns a handler that, when given an error from adding shopping list items,
 * detects a `ShoppingLimitError`, closes the caller's loading toast and opens
 * the plan upgrade (Pricing) page.
 *
 * Returns `true` when the error was a limit error (and was handled), so callers
 * can skip their generic success/failure feedback.
 */

import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { RootStackParamList } from '@/navigation/types';
import { holoToast } from '@/store/useHoloToastStore';
import { isShoppingLimitError } from './shoppingLimit';

type Nav = StackNavigationProp<RootStackParamList>;

export function useShoppingLimitGate() {
  const navigation = useNavigation<Nav>();

  return useCallback(
    (
      error: unknown,
      opts?: { toastId?: string; returnRoute?: string; returnParams?: Record<string, any> },
    ): boolean => {
      if (!isShoppingLimitError(error)) return false;

      if (opts?.toastId) holoToast.hide(opts.toastId);

      navigation.navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: 'shopping.manual_add',
        requiredPlan: error.requiredPlan ?? 'standard',
        ...(opts?.returnRoute ? { returnRoute: opts.returnRoute, returnParams: opts.returnParams } : {}),
      });

      return true;
    },
    [navigation],
  );
}
