/**
 * The trial line states the trial's length or nothing. A free trial the store
 * did not give a readable length for must not fall through to the intro-price
 * line, which would read as "€0,00 first, then …".
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
  }),
}));
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const anim: any = { duration: () => anim, delay: () => anim, springify: () => anim, damping: () => anim };
  return { __esModule: true, default: { View }, FadeInDown: anim };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' } }));
jest.mock('@/hooks/useTheme', () => ({
  useTheme: () => ({
    colors: { scheme: 'dark', text: '#fff', textSecondary: '#eee', textTertiary: '#888', deepTurquoise: '#32C0B5' },
    shadows: { level1: {}, level2: {} },
  }),
}));

import { PlanCard } from '../PlanCard';
import { PLAN_DISPLAY } from '@/features/subscription/plans';
import type { StorePrice } from '@/services/purchaseService';

// The trial is switched off in the app (17 Nov 2026); these tests keep its code honest for when it returns.
import { FREE_TRIAL } from '@/features/subscription/trialOffer';
beforeAll(() => {
  FREE_TRIAL.enabled = true;
});
afterAll(() => {
  FREE_TRIAL.enabled = false;
});

const premium = PLAN_DISPLAY.find((p) => p.id === 'premium')!;
const YEARLY: StorePrice = { display: '$59.99', amount: 59.99, currency: 'USD' };

function texts(storePrice: StorePrice): string[] {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <PlanCard plan={premium} billingInterval="yearly" onChoose={() => {}} index={0} storePrice={storePrice} />,
    );
  });
  return renderer.root
    .findAll((n) => typeof n.props.children === 'string')
    .map((n) => n.props.children as string);
}

function render(storePrice: StorePrice) {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <PlanCard plan={premium} billingInterval="yearly" onChoose={() => {}} index={0} storePrice={storePrice} />,
    );
  });
  return renderer;
}

it('a 7-day free trial leads with its length, then the price it renews at', () => {
  const lines = texts({ ...YEARLY, introOffer: { kind: 'free_trial', display: '$0.00', days: 7 } });

  expect(lines.some((s) => s.startsWith('paywall.trial_head:') && s.includes('"count":7'))).toBe(true);
  expect(lines.some((s) => s.startsWith('paywall.trial_then:') && s.includes('"price":"$59.99"'))).toBe(true);
});

it('a screen reader hears the trial as one sentence', () => {
  const r = render({ ...YEARLY, introOffer: { kind: 'free_trial', display: '$0.00', days: 7 } });
  const block = r.root.find((n) => typeof n.type === 'string' && typeof n.props.accessibilityLabel === 'string');

  expect(block.props.accessible).toBe(true);
  expect(block.props.accessibilityLabel.startsWith('paywall.trial:')).toBe(true);
  expect(block.props.accessibilityLabel).toContain('"count":7');
});

it('a free trial of unknown length shows no trial line at all', () => {
  const lines = texts({ ...YEARLY, introOffer: { kind: 'free_trial', display: '$0.00', days: null } });

  expect(lines.some((s) => s.startsWith('paywall.trial') || s.startsWith('paywall.intro_price'))).toBe(false);
});

it('an intro price still shows its own line', () => {
  const lines = texts({ ...YEARLY, introOffer: { kind: 'intro_price', display: '$0.99', days: 90 } });

  expect(lines.some((s) => s.startsWith('paywall.intro_price:'))).toBe(true);
});
