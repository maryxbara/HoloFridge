/**
 * A full Free list opens Pricing on Standard, from wherever the add was made,
 * and closes the "adding…" toast it would otherwise leave spinning.
 */
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: mockNavigate }) }));
const mockHide = jest.fn();
jest.mock('@/store/useHoloToastStore', () => ({ holoToast: { hide: (id?: string) => mockHide(id) } }));

import { useShoppingLimitGate } from '../useShoppingLimitGate';
import { ShoppingLimitError } from '../shoppingLimit';

let gate: ReturnType<typeof useShoppingLimitGate> | null = null;
function Harness() {
  gate = useShoppingLimitGate();
  return null;
}

beforeEach(() => {
  mockNavigate.mockClear();
  mockHide.mockClear();
  act(() => {
    TestRenderer.create(<Harness />);
  });
});

describe('useShoppingLimitGate', () => {
  it('opens Pricing for shopping.manual_add on Standard', () => {
    expect(gate!(new ShoppingLimitError(10, 'standard'), { toastId: 't1' })).toBe(true);
    expect(mockHide).toHaveBeenCalledWith('t1');
    expect(mockNavigate).toHaveBeenCalledWith('Pricing', {
      source: 'locked_feature',
      sourceFeature: 'shopping.manual_add',
      requiredPlan: 'standard',
    });
  });

  it('passes the return route through', () => {
    gate!(new ShoppingLimitError(10, 'standard'), { returnRoute: 'Main', returnParams: { screen: 'Holo' } });
    expect(mockNavigate).toHaveBeenCalledWith('Pricing', {
      source: 'locked_feature',
      sourceFeature: 'shopping.manual_add',
      requiredPlan: 'standard',
      returnRoute: 'Main',
      returnParams: { screen: 'Holo' },
    });
  });

  it('leaves every other error to the caller', () => {
    expect(gate!(new Error('network'))).toBe(false);
    expect(mockNavigate).not.toHaveBeenCalled();
    expect(mockHide).not.toHaveBeenCalled();
  });
});
