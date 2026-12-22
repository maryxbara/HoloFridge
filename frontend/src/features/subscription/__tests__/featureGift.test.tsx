/**
 * The Day 21 gift in the app's gates (plans.ts, canUseFeature, useGiftOpens).
 * Without a gift every plan answers exactly as its matrix row; an active gift
 * opens only the gifted feature (and the meal plan gift its plan counters)
 * with Premium's limits; an expired gift closes it again, live.
 */

import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: jest.fn() }), createNavigationContainerRef: () => ({ isReady: () => false }) }));
jest.mock('@/services/supabase', () => ({ supabase: { auth: { onAuthStateChange: jest.fn() } } }));
jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (k: string) => k, language: 'en' } }));

import { GIFT_COVERS, PLAN_ENTITLEMENTS, PREMIUM_WEEK, giftOpens, setFeatureGift, type FeatureKey, type PlanId } from '../plans';
import { canUseFeature } from '../entitlements';
import { useGiftOpens } from '../useEntitlement';
import { ACADEMY_GIFT_FEATURES } from '@/academy/types';

const PLANS: PlanId[] = ['free', 'standard', 'premium'];
const KEYS = Object.keys(PLAN_ENTITLEMENTS.premium) as FeatureKey[];
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

afterEach(() => {
  setFeatureGift(null);
  jest.useRealTimers();
});

describe('without a gift', () => {
  it.each(PLANS)('%s answers every key from its own row', (plan) => {
    for (const key of KEYS) expect(canUseFeature(plan, key).allowed).toBe(PLAN_ENTITLEMENTS[plan]?.[key]?.allowed === true);
  });
});

describe('with an active gift', () => {
  it('covers the four gift features the server allows', () => {
    expect(Object.keys(GIFT_COVERS).sort()).toEqual([...ACADEMY_GIFT_FEATURES].sort());
  });

  it.each(ACADEMY_GIFT_FEATURES.flatMap((f) => (['free', 'standard'] as PlanId[]).map((p) => [f, p] as const)))('a %s gift opens only its keys for %s', (feature, plan) => {
    setFeatureGift({ feature_key: feature, expires_at: inDays(3) });
    const covered = new Set<string>(GIFT_COVERS[feature]);
    for (const key of KEYS) {
      const own = PLAN_ENTITLEMENTS[plan]?.[key]?.allowed === true;
      expect([key, canUseFeature(plan, key).allowed]).toEqual([key, own || covered.has(key)]);
    }
  });

  it.each(['free', 'standard'] as PlanId[])('the Premium week opens every key for %s while it lasts, and none after', (plan) => {
    setFeatureGift({ feature_key: PREMIUM_WEEK, expires_at: inDays(3) });
    for (const key of KEYS) expect([key, canUseFeature(plan, key).allowed]).toEqual([key, true]);
    setFeatureGift({ feature_key: PREMIUM_WEEK, expires_at: inDays(-1) });
    expect(KEYS.every((key) => giftOpens(key) === false)).toBe(true);
  });

  it('applies Premium limits inside the gift', () => {
    setFeatureGift({ feature_key: 'scan.barcode', expires_at: inDays(3) });
    expect(canUseFeature('free', 'scan.barcode', { 'scan.barcode': 249 }).allowed).toBe(true);
    expect(canUseFeature('free', 'scan.barcode', { 'scan.barcode': 250 })).toMatchObject({ allowed: false, reason: 'limit_reached', limit: 250 });
  });

  it('leaves Premium unchanged', () => {
    setFeatureGift({ feature_key: 'scan.barcode', expires_at: inDays(3) });
    for (const key of KEYS) expect(canUseFeature('premium', key).allowed).toBe(PLAN_ENTITLEMENTS.premium[key]?.allowed === true);
  });
});

describe('when the gift ends', () => {
  it('closes an expired gift', () => {
    setFeatureGift({ feature_key: 'chat.premium_holo', expires_at: inDays(-1) });
    expect(giftOpens('chat.premium_holo')).toBe(false);
    expect(canUseFeature('free', 'chat.premium_holo')).toMatchObject({ allowed: false, reason: 'plan_locked' });
  });

  it('useGiftOpens re-renders on a claim and again the moment the gift ends', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-11-09T12:00:00Z'));
    const Probe = () => <Text>{String(useGiftOpens('recipes.ai_generate_from_products'))}</Text>;
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<Probe />);
    });
    const shown = () => tree.root.findByType(Text).props.children;
    expect(shown()).toBe('false');
    act(() => setFeatureGift({ feature_key: 'recipes.ai_generate_from_products', expires_at: '2026-11-09T12:00:10Z' }));
    expect(shown()).toBe('true');
    act(() => {
      jest.advanceTimersByTime(11_000);
    });
    expect(shown()).toBe('false');
    act(() => tree.unmount());
  });
});

describe('Academy store mirror', () => {
  it('follows the gift in the Academy state, and clears on reset', () => {
    jest.isolateModules(() => {
      const plans = require('../plans');
      const { useAcademyStore } = require('@/academy/useAcademyStore');
      useAcademyStore.setState({ state: { gift: { feature_key: 'scan.barcode', granted_at: inDays(-1), expires_at: inDays(6), active: true } } });
      expect(plans.giftOpens('scan.barcode')).toBe(true);
      useAcademyStore.getState().reset();
      expect(plans.giftOpens('scan.barcode')).toBe(false);
    });
  });
});
