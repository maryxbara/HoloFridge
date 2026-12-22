/**
 * Every way back to the tabs ends with one Main in the stack. In React
 * Navigation 7 `navigate` reuses a screen only when it is on top, so
 * navigate('Main') from a screen above the tabs stacked a second tab bar;
 * popTo('Main') goes back to the one there is.
 */

import fs from 'fs';
import path from 'path';
import { CommonActions, StackActions, StackRouter, type StackNavigationState, type ParamListBase } from '@react-navigation/routers';

jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));
jest.mock('@/services/api', () => ({ apiClient: { get: jest.fn(async () => ({ success: false })), post: jest.fn(async () => ({ success: true })) } }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: { access_token: 't' } }) } }));
jest.mock('@/store/useFamilyStore', () => ({ useFamilyStore: { getState: () => ({ myGroups: [] }) } }));
jest.mock('i18next', () => ({ __esModule: true, default: { t: (key: string) => key } }));
jest.mock('@/store/useSubscriptionStore', () => ({ useSubscriptionStore: { getState: () => ({ planId: 'premium' }) } }));
jest.mock('@/store/useHealthConsentStore', () => ({ useHealthConsentStore: { getState: () => ({ accepted: true, connected: true }) } }));
jest.mock('@/health', () => ({ useActivityCache: { getState: () => ({ today: null }) } }));
jest.mock('@/recipes/rotation', () => ({ cachedForYouRecipes: () => [], markSeen: jest.fn() }));
jest.mock('@/store/useHoloToastStore', () => ({ holoToast: { info: jest.fn() } }));
const mockFlags: Record<string, boolean> = {};
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => mockFlags[k] !== false }));

import { WIDGET_ACTIONS, WIDGET_LINKS, openInventory } from '@/widgets/links';
import { runQuickAction } from '@/guide/navigate';
import { ALL_QUICK_ACTIONS } from '@/guide/quickActions';
import { openHealthConnection } from '@/health/flow';
import { getStateFromPath } from '@react-navigation/native';
import { navigationRef, flushWhenInApp } from '@/navigation/navigationRef';
import { deliverLink, setupDeepLinks } from '@/navigation/deepLinks';
import { LINKING_CONFIG } from '@/navigation/linkingConfig';
import { WIDGET_DEEP_LINKS } from '@/widgets/phone/types';
import { Linking } from 'react-native';

const SRC = path.join(__dirname, '..', '..');
const ROUTES = [...fs.readFileSync(path.join(SRC, 'navigation', 'RootNavigator.tsx'), 'utf8').matchAll(/<Stack\.Screen\s+name="(\w+)"/g)].map((m) => m[1]);

/** A navigation object driven by the real stack router, starting from `stack`. */
function stackNav(stack: string[]) {
  const router = StackRouter({ initialRouteName: stack[0] });
  const opts = { routeNames: ROUTES, routeParamList: {}, routeGetIdList: {} };
  let state = router.getInitialState(opts) as StackNavigationState<ParamListBase>;
  for (const name of stack.slice(1)) state = router.getStateForAction(state, CommonActions.navigate(name), opts) as StackNavigationState<ParamListBase>;
  const dispatch = (action: Parameters<typeof router.getStateForAction>[1]) => {
    state = (router.getStateForAction(state, action, opts) as StackNavigationState<ParamListBase> | null) ?? state;
  };
  return {
    navigate: (name: string, params?: object) => dispatch(CommonActions.navigate(name, params)),
    popTo: (name: string, params?: object) => dispatch(StackActions.popTo(name, params)),
    replace: (name: string, params?: object) => dispatch(StackActions.replace(name, params)),
    // A reset hands the router a partial state; the navigator rehydrates it before the next action.
    reset: (next: { index: number; routes: { name: string }[] }) => {
      dispatch(CommonActions.reset(next));
      state = router.getRehydratedState(state as never, opts) as StackNavigationState<ParamListBase>;
    },
    dispatch,
    mains: () => state.routes.filter((r) => r.name === 'Main').length,
    names: () => state.routes.map((r) => r.name),
    routes: () => state.routes,
  };
}

const ABOVE_TABS = [['Main', 'FirstWeek'], ['Main', 'Inventory', 'RescueMission'], ['Main', 'RecipeDetail'], ['Main']];

beforeEach(() => {
  for (const k of Object.keys(mockFlags)) delete mockFlags[k];
});

it('reads the root stack', () => {
  expect(ROUTES.length).toBeGreaterThan(60);
  expect(ROUTES[0]).not.toBe(undefined);
  expect(ROUTES).toContain('Main');
});

it('the reason: navigate(Main) from above the tabs makes a second Main, popTo does not', () => {
  const a = stackNav(['Main', 'FirstWeek']);
  a.navigate('Main', { screen: 'Recipes' });
  expect(a.names()).toEqual(['Main', 'FirstWeek', 'Main']);
  const b = stackNav(['Main', 'FirstWeek']);
  b.popTo('Main', { screen: 'Recipes' });
  expect(b.names()).toEqual(['Main']);
});

it('from Login (no Main yet), popTo puts Main in its place', () => {
  const n = stackNav(['Login']);
  n.popTo('Main');
  expect(n.names()).toEqual(['Main']);
});

it('signing in after a sign-out: one fresh Main, not the last session\'s', () => {
  const n = stackNav(['Main', 'Login']);
  n.reset({ index: 0, routes: [{ name: 'Main' }] });
  expect(n.names()).toEqual(['Main']);
});

describe.each(ABOVE_TABS)('from %s', (...stack: string[]) => {
  it.each(Object.keys(WIDGET_LINKS))('widget link %s: one Main', (key) => {
    for (const homeV2 of [true, false]) {
      mockFlags.home_v2 = homeV2;
      const n = stackNav(stack);
      WIDGET_LINKS[key as keyof typeof WIDGET_LINKS](n as never);
      expect(n.mains()).toBe(1);
    }
  });

  it.each(['planWeek', 'fridgeUseThem'] as const)('widget action %s: one Main', (key) => {
    for (const plan of [true, false]) {
      mockFlags.meal_plan_v2 = plan;
      const n = stackNav(stack);
      WIDGET_ACTIONS[key](n as never);
      expect(n.mains()).toBe(1);
    }
  });

  it('the fridge, with and without Home v2: one Main', () => {
    for (const homeV2 of [true, false]) {
      mockFlags.home_v2 = homeV2;
      const n = stackNav(stack);
      openInventory(n as never, { openExpiring: true });
      expect(n.mains()).toBe(1);
    }
  });

  it.each(ALL_QUICK_ACTIONS)('quick action %s: one Main', (key) => {
    const n = stackNav(stack);
    runQuickAction(key, n, 'premium');
    expect(n.mains()).toBe(1);
  });

  it('connect health: one Main', () => {
    const n = stackNav(stack);
    openHealthConnection(n);
    expect(n.mains()).toBe(1);
  });
});

it('no screen, sheet or helper goes to Main with navigate', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== '__tests__' && e.name !== 'node_modules') walk(p);
      } else if (/\.(ts|tsx)$/.test(e.name)) files.push(p);
    }
  };
  walk(SRC);
  const offenders = files.flatMap((f) => {
    const s = fs.readFileSync(f, 'utf8');
    return [...s.matchAll(/\bnavigate\(\s*(['"])Main\1|\bnavigate\(\s*\{\s*name:\s*(['"])Main\2/g)].map((m) => `${path.relative(SRC, f)}:${s.slice(0, m.index).split('\n').length}`);
  });
  expect(offenders).toEqual([]);
  // The 60 ways back: popTo('Main'), and a reset to one Main after signing in.
  const ways = files.reduce((n, f) => n + [...fs.readFileSync(f, 'utf8').matchAll(/\bpopTo\(\s*(['"])Main\1|routes: \[\{ name: 'Main' as never \}\]/g)].length, 0);
  expect(ways).toBeGreaterThanOrEqual(60);
});

describe('a holo-fridge:// link that cold-starts the app', () => {
  /** Where each link lands, over Main: a tab name, or the page pushed on top. */
  const LANDS: [string, string][] = [
    ...Object.values(WIDGET_DEEP_LINKS).map((url): [string, string] => [url, { inventory: 'Home', shopping: 'ShoppingList', kcal: 'KcalDay', scan: 'Scan', 'meal-plan': 'MealPlanWeek', analytics: 'Analytics', pricing: 'Pricing', 'cook-now': 'CookNow', 'quick-fridge': 'QuickFridge' }[url.replace('holo-fridge://', '')]!]),
    ['holo-fridge://recipe/r-1', 'RecipeDetail'],
  ];
  const TABS = ['Home', 'ShoppingList'];

  /** The root ref, driven by a stack-router navigation `n`. */
  function attach(n: ReturnType<typeof stackNav>, ready = true) {
    jest.spyOn(navigationRef, 'isReady').mockImplementation(() => ready);
    jest.spyOn(navigationRef, 'getRootState').mockImplementation(() => ({ routes: n.routes() }) as never);
    jest.spyOn(navigationRef, 'navigate').mockImplementation(((name: string, params?: object) => n.navigate(name, params)) as never);
    jest.spyOn(navigationRef, 'dispatch').mockImplementation(((action: never) => n.dispatch(action)) as never);
    return { setReady: (v: boolean) => { ready = v; } };
  }

  /** Main once at the bottom, and the link's page on top (or its tab selected). */
  function expectLanded(n: ReturnType<typeof stackNav>, lands: string) {
    expect(n.mains()).toBe(1);
    expect(n.names()[0]).toBe('Main');
    const routes = n.routes();
    if (TABS.includes(lands)) {
      expect(n.names()).toEqual(['Main']);
      expect(routes[0].params).toMatchObject({ screen: lands });
    } else {
      expect(n.names()).toEqual(['Main', lands]);
    }
  }

  afterEach(() => jest.restoreAllMocks());

  it('the reason: built from the URL, the first screen had nothing under it', () => {
    expect(getStateFromPath('kcal', LINKING_CONFIG as never)?.routes.map((r) => r.name)).toEqual(['KcalDay']);
  });

  describe.each([['LanguageSelection'], ['PrivacyConsent'], ['Onboarding'], ['Login']])('on %s', (first) => {
    it.each(LANDS)('%s waits, then opens over Main once the tabs are on screen', (url, lands) => {
      const n = stackNav([first]);
      const ref = attach(n, false);
      deliverLink(url);
      ref.setReady(true);
      flushWhenInApp();
      expect(n.names()).toEqual([first]);

      n.reset({ index: 0, routes: [{ name: 'Main' }] });
      flushWhenInApp();
      expectLanded(n, lands);
      flushWhenInApp();
      expectLanded(n, lands);
    });
  });

  it.each(LANDS)('signed in, %s opens over Main as soon as the navigator is ready', (url, lands) => {
    const n = stackNav(['Main']);
    const ref = attach(n, false);
    deliverLink(url);
    expect(n.names()).toEqual(['Main']);
    ref.setReady(true);
    flushWhenInApp();
    expectLanded(n, lands);
  });

  it.each(LANDS)('while the app is open above the tabs, %s keeps one Main', (url) => {
    const n = stackNav(['Main', 'RecipeDetail']);
    attach(n);
    deliverLink(url);
    expect(n.mains()).toBe(1);
    expect(n.names()[0]).toBe('Main');
  });

  it('auth links are left to the Login screen', () => {
    const n = stackNav(['Login']);
    attach(n);
    deliverLink('holo-fridge://auth/callback#access_token=x');
    n.reset({ index: 0, routes: [{ name: 'Main' }] });
    flushWhenInApp();
    expect(n.names()).toEqual(['Main']);
  });

  it('reads the launch link once and listens for the rest', async () => {
    const n = stackNav(['Login']);
    attach(n);
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue('holo-fridge://kcal');
    const remove = jest.fn();
    let onUrl: ((e: { url: string }) => void) | undefined;
    jest.spyOn(Linking, 'addEventListener').mockImplementation(((_type: string, fn: (e: { url: string }) => void) => {
      onUrl = fn;
      return { remove };
    }) as never);

    const teardown = setupDeepLinks();
    await Promise.resolve();
    await Promise.resolve();
    expect(n.names()).toEqual(['Login']);
    n.reset({ index: 0, routes: [{ name: 'Main' }] });
    flushWhenInApp();
    expect(n.names()).toEqual(['Main', 'KcalDay']);

    onUrl!({ url: 'holo-fridge://shopping' });
    expect(n.names()).toEqual(['Main']);
    teardown();
    expect(remove).toHaveBeenCalled();

    setupDeepLinks()();
    expect(Linking.getInitialURL).toHaveBeenCalledTimes(1);
  });
});
