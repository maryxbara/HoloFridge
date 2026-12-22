/**
 * S15: the fridge widget and the guide's inventory cards open the Inventory
 * page once Home v2 is on, and the Home tab before that.
 */

const flags: Record<string, boolean> = {};
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => flags[k] !== false }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));

import { WIDGET_LINKS, openInventory } from '../links';

const nav = () => ({ navigate: jest.fn(), popTo: jest.fn() }) as any;

beforeEach(() => {
  for (const k of Object.keys(flags)) delete flags[k];
});

describe('openInventory', () => {
  it('opens the Inventory route when home_v2 is on', () => {
    flags.home_v2 = true;
    const n = nav();
    WIDGET_LINKS.fridge(n);
    expect(n.navigate).toHaveBeenCalledWith('Inventory', undefined);
  });

  it('opens the Home tab when home_v2 is off', () => {
    flags.home_v2 = false;
    const n = nav();
    WIDGET_LINKS.fridge(n);
    expect(n.popTo).toHaveBeenCalledWith('Main', { screen: 'Home', params: undefined });
  });

  it('carries openExpiring to either destination', () => {
    flags.home_v2 = true;
    const a = nav();
    openInventory(a, { openExpiring: true });
    expect(a.navigate).toHaveBeenCalledWith('Inventory', { openExpiring: true });
    flags.home_v2 = false;
    const b = nav();
    openInventory(b, { openExpiring: true });
    expect(b.popTo).toHaveBeenCalledWith('Main', { screen: 'Home', params: { openExpiring: true } });
  });
});
