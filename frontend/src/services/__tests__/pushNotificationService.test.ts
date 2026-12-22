/**
 * Where a tapped notification lands.
 *
 * Routing is the whole point of a notification: the Brief's expiry variants open
 * the Rescue mission, the screen that cooks, freezes or bins the products it
 * just named one by one. Everything else falls back to the notification centre
 * rather than dropping the tap.
 */

let responseHandler: ((response: any) => void) | undefined;
let mockLaunchResponse: any = null;
let receivedHandler: ((notification: any) => void) | undefined;

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: jest.fn((fn: any) => {
    receivedHandler = fn;
    return { remove: jest.fn() };
  }),
  addNotificationResponseReceivedListener: jest.fn((fn: any) => {
    responseHandler = fn;
    return { remove: jest.fn() };
  }),
  getLastNotificationResponseAsync: jest.fn(async () => mockLaunchResponse),
}));

jest.mock('@/services/api', () => ({ apiClient: { post: jest.fn() } }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => k === 'home_v2' }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ session: null }) },
}));

const mockAddLocal = jest.fn();
jest.mock('@/store/useNotificationStore', () => ({
  useNotificationStore: { getState: () => ({ addLocal: mockAddLocal }) },
}));

const mockOpenSheet = jest.fn();
jest.mock('@/checkin/useCheckinStore', () => ({
  useCheckinStore: { getState: () => ({ openSheet: mockOpenSheet }) },
}));

import { CommonActions, StackActions, StackRouter, type StackNavigationState, type ParamListBase } from '@react-navigation/routers';
import { setupNotificationListeners } from '@/services/pushNotificationService';

const navigate = jest.fn();
const popTo = jest.fn();

/** Delivers a tap carrying the given notification payload. */
const tap = (data: Record<string, unknown> | undefined) => {
  responseHandler!({ notification: { request: { content: { data } } } });
};

let teardown: () => void;

beforeEach(() => {
  navigate.mockClear();
  popTo.mockClear();
  mockAddLocal.mockClear();
  mockOpenSheet.mockClear();
  teardown = setupNotificationListeners({ navigate, popTo });
});

afterEach(() => teardown());

describe('the Evening Brief', () => {
  it('opens the Rescue mission for an expiry Brief', () => {
    tap({ type: 'expiry', productIds: ['a', 'b'] });
    expect(navigate).toHaveBeenCalledWith('RescueMission');
  });

  it('opens recipes for a dinner Brief, through Main', () => {
    tap({ type: 'dinner' });
    expect(popTo).toHaveBeenCalledWith('Main', { screen: 'Recipes' });
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('the evening check-in', () => {
  it('opens the check-in sheet for the evening it asked about, without navigating', () => {
    tap({ type: 'checkin', day: '2026-11-04', holoType: 'eveningCheckin' });
    expect(mockOpenSheet).toHaveBeenCalledWith('2026-11-04');
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('the Academy', () => {
  it('opens the path for the lesson line and the gift screen for the gift line', () => {
    tap({ type: 'academy', day: 3, holoType: 'academy' });
    expect(navigate).toHaveBeenLastCalledWith('AcademyPath');
    tap({ type: 'academy_gift', holoType: 'academyGift' });
    expect(navigate).toHaveBeenLastCalledWith('AcademyGift');
    expect(popTo).not.toHaveBeenCalled();
  });
});

describe('the notifications the server sends', () => {
  it('still routes the older expiry types to the same screen', () => {
    tap({ type: 'expiry_warning' });
    expect(navigate).toHaveBeenCalledWith('RescueMission');

    navigate.mockClear();
    tap({ type: 'expiry_today' });
    expect(navigate).toHaveBeenCalledWith('RescueMission');
  });

  it('opens a named recipe directly', () => {
    tap({ type: 'recipe_suggestion', recipeId: 'r-1' });
    expect(navigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: 'r-1' });
  });

  it('opens recipe ideas for the product Holo named, through Main', () => {
    tap({ type: 'recipe_suggestion', productNames: ['Milk'] });
    expect(popTo).toHaveBeenCalledWith('Main', { screen: 'Recipes', params: { selectedItems: ['Milk'] } });
  });

  it('opens Profile for an achievement and Home for good morning, through Main', () => {
    tap({ type: 'achievement_unlocked' });
    expect(popTo).toHaveBeenLastCalledWith('Main', { screen: 'Profile' });
    tap({ holoType: 'goodMorning' });
    expect(popTo).toHaveBeenLastCalledWith('Main', { screen: 'Home' });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the trainer thread for a trainer message', () => {
    tap({ type: 'trainer_message', threadId: 'th-1' });
    expect(navigate).toHaveBeenCalledWith('TrainerThread');
  });

  it('falls back to the notification centre for anything else', () => {
    tap({ type: 'family_shopping_deleted' });
    expect(navigate).toHaveBeenCalledWith('Notifications');
  });

  it('ignores a tap with no payload at all', () => {
    tap(undefined);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('a tap while a screen above the tabs is open', () => {
  /** The real stack router over a few root routes, starting from `stack`. */
  function stack(names: string[]) {
    const routeNames = ['Main', 'RecipeDetail', 'RescueMission', 'Notifications'];
    const opts = { routeNames, routeParamList: {}, routeGetIdList: {} };
    const router = StackRouter({ initialRouteName: names[0] });
    let state = router.getInitialState(opts) as StackNavigationState<ParamListBase>;
    const run = (action: Parameters<typeof router.getStateForAction>[1]) => {
      state = (router.getStateForAction(state, action, opts) as StackNavigationState<ParamListBase> | null) ?? state;
    };
    for (const name of names.slice(1)) run(CommonActions.navigate(name));
    return {
      nav: {
        navigate: (name: string, params?: object) => run(CommonActions.navigate(name, params)),
        popTo: (name: string, params?: object) => run(StackActions.popTo(name, params)),
      },
      names: () => state.routes.map((r) => r.name),
    };
  }

  it.each([['dinner'], ['achievement_unlocked']])('%s ends with one Main', (type) => {
    teardown();
    const s = stack(['Main', 'RecipeDetail', 'RescueMission']);
    teardown = setupNotificationListeners(s.nav);
    tap({ type });
    expect(s.names()).toEqual(['Main']);
  });
});

describe('a tap that launched the app', () => {
  const response = (identifier: string, data: Record<string, unknown>) => ({ notification: { request: { identifier, content: { data } } } });
  const settle = () => new Promise((r) => setImmediate(r));

  afterEach(() => {
    mockLaunchResponse = null;
  });

  it('is read on start and opened once, even when the listener delivers it too', async () => {
    teardown();
    mockLaunchResponse = response('launch-1', { type: 'expiry' });
    teardown = setupNotificationListeners({ navigate, popTo });
    responseHandler!(mockLaunchResponse);
    await settle();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('RescueMission');
  });

  it('waits for the app when the navigator is not ready yet', async () => {
    teardown();
    mockLaunchResponse = response('launch-2', { type: 'dinner' });
    const queued: (() => void)[] = [];
    teardown = setupNotificationListeners({ navigate, popTo }, (go) => queued.push(go));
    await settle();
    expect(popTo).not.toHaveBeenCalled();
    queued.forEach((go) => go());
    expect(popTo).toHaveBeenCalledWith('Main', { screen: 'Recipes' });
  });
});

describe('arriving while the app is open', () => {
  it('files the notification without navigating anywhere', () => {
    receivedHandler!({
      request: {
        identifier: 'n-1',
        content: { title: '✨ Holo', body: 'Your milk expires today.', data: { type: 'expiry' } },
      },
    });

    expect(mockAddLocal).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'n-1', type: 'expiry', title: '✨ Holo' }),
    );
    expect(navigate).not.toHaveBeenCalled();
  });
});
