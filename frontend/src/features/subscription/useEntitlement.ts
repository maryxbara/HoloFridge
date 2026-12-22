/**
 * useEntitlement Hook
 * Reads the user's plan from the subscription store and checks feature access.
 * Provides a convenience `openPricing` callback for gated features.
 */

import { useCallback, useEffect, useMemo, useReducer, useSyncExternalStore } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { RootStackParamList } from '@/navigation/types';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { canUseFeature, type FeatureCheckResult } from './entitlements';
import { filmBonusVersion, subscribeFilmBonus } from '@/features/films/filmBonus';
import { featureGiftEndsAt, giftOpens, subscribeFeatureGift, type FeatureKey, type PlanId } from './plans';

type Nav = StackNavigationProp<RootStackParamList>;

export interface UseEntitlementResult extends FeatureCheckResult {
  openPricing: (returnRoute?: string, returnParams?: Record<string, any>) => void;
}

/**
 * Whether the Day 21 gift opens `featureKey` now. Re-renders when the gift is
 * claimed, refreshed or cleared, and once more the moment it ends.
 */
export function useGiftOpens(featureKey: FeatureKey): boolean {
  const endsAt = useSyncExternalStore(subscribeFeatureGift, featureGiftEndsAt, featureGiftEndsAt);
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (endsAt == null) return;
    const ms = endsAt - Date.now();
    if (ms <= 0) return;
    const timer = setTimeout(tick, Math.min(ms + 1000, 2_147_000_000));
    return () => clearTimeout(timer);
  }, [endsAt]);
  return giftOpens(featureKey);
}

export function useEntitlement(featureKey: FeatureKey): UseEntitlementResult {
  const planId = useSubscriptionStore((s) => s.planId);
  const usageCounters = useSubscriptionStore((s) => s.usageCounters);
  const navigation = useNavigation<Nav>();
  const gifted = useGiftOpens(featureKey);
  const film = useSyncExternalStore(subscribeFilmBonus, filmBonusVersion, filmBonusVersion);

  const result = useMemo(
    () => canUseFeature(planId, featureKey, usageCounters),
    [planId, featureKey, usageCounters, gifted, film],
  );

  const openPricing = useCallback(
    (returnRoute?: string, returnParams?: Record<string, any>) => {
      navigation.navigate('Pricing', {
        source: 'locked_feature',
        sourceFeature: featureKey,
        requiredPlan: result.requiredPlan,
        returnRoute,
        returnParams,
      });
    },
    [navigation, featureKey, result.requiredPlan],
  );

  return { ...result, openPricing };
}
