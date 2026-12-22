/**
 * Home tab entry (S15). Behind `home_v2` the tab renders the widgets-only
 * Home; with the flag off it renders the fridge body exactly as before (the
 * old `HomeScreen`, now `InventoryScreen` with `variant="home"`), so nothing
 * changes until Mariia flips the flag.
 */

import React, { useEffect } from 'react';
import { isFeatureEnabled } from '@/services/featureFlags';
import { InventoryScreen } from '@/screens/inventory/InventoryScreen';
import { HomeV2Screen } from './HomeV2Screen';
import { useOnboardingHandoff } from '@/onboarding/useOnboardingHandoff';
import { useSoftPaywall } from '@/onboarding/useSoftPaywall';
import { useWowReturn } from '@/onboarding/wow';
import { useDailyPaywall } from '@/onboarding/useDailyPaywall';
import { askTrackingOnce } from '@/analytics/attribution';

export const HomeScreen: React.FC = () => {
  // First-run setup answers to settings, and the ready screen's tap carried
  // over the plan page and Login to here.
  useOnboardingHandoff();
  // "I'll do it later" on the ready screen: the plan page, once, after sign-in.
  useSoftPaywall();
  // "Scan your fridge": the plan page once the first run is over.
  useWowReturn();
  // Free accounts: the plan page once a day, from the day after setup.
  useDailyPaywall();
  // Users onboarded before ATT existed are asked once here; for everyone
  // else iOS already has an answer and this does nothing.
  useEffect(() => {
    askTrackingOnce();
  }, []);
  return isFeatureEnabled('home_v2') ? <HomeV2Screen /> : <InventoryScreen variant="home" />;
};
