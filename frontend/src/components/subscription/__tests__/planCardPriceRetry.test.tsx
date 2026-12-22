/**
 * A card whose store price did not load says so and offers a retry (2 Nov:
 * "— / рік"); its button buys nothing until the price is back.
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

const premium = PLAN_DISPLAY.find((p) => p.id === 'premium')!;

function render(props: Partial<React.ComponentProps<typeof PlanCard>>) {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<PlanCard plan={premium} billingInterval="yearly" onChoose={() => {}} index={0} {...props} />);
  });
  return r;
}
const strings = (r: TestRenderer.ReactTestRenderer) => r.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);
const byId = (r: TestRenderer.ReactTestRenderer, id: string) => r.root.findAll((n) => n.props.testID === id && typeof n.props.onPress === 'function');

it('shows the unavailable line and a retry instead of a bare dash, and the button is off', () => {
  const onRetryPrice = jest.fn();
  const onChoose = jest.fn();
  const r = render({ priceUnavailable: true, onRetryPrice, onChoose });
  expect(strings(r)).not.toContain('—');
  expect(strings(r)).toEqual(expect.arrayContaining(['pricing.trialSheet.priceUnavailable', 'common.retry']));
  act(() => byId(r, 'plan-card-premium-price-retry')[0].props.onPress());
  expect(onRetryPrice).toHaveBeenCalledTimes(1);
  const choose = byId(r, 'plan-card-premium-choose')[0];
  expect(choose.props.disabled).toBe(true);
  expect(choose.props.accessibilityState).toEqual({ disabled: true });
});

it('with the store price, shows it and the button works', () => {
  const r = render({ storePrice: { display: '$59.99', amount: 59.99, currency: 'USD' }, priceUnavailable: false });
  expect(strings(r)).toContain('$59.99');
  expect(strings(r)).not.toContain('common.retry');
  expect(byId(r, 'plan-card-premium-choose')[0].props.disabled).toBe(false);
});

it('while the store is still answering, keeps the placeholder and no retry', () => {
  const r = render({});
  expect(strings(r)).toContain('—');
  expect(strings(r)).not.toContain('common.retry');
});
