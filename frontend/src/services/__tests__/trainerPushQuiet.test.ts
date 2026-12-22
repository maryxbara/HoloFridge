/**
 * Coach Line (coach_line): a trainer message that arrives while the app is
 * open shows as the in-app banner, so the system banner, sound and badge stay
 * off for it, and the bubble snapshot refreshes at once. Every other
 * notification type, and everything with coach_line off, is unchanged.
 */

let mockHandler: ((n: unknown) => Promise<Record<string, boolean>>) | undefined;
let receivedHandler: ((notification: unknown) => void) | undefined;
let mockLine = true;
const mockRefresh = jest.fn(async () => undefined);

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn((h: { handleNotification: typeof mockHandler }) => {
    mockHandler = h.handleNotification;
  }),
  addNotificationReceivedListener: jest.fn((fn: (n: unknown) => void) => {
    receivedHandler = fn;
    return { remove: jest.fn() };
  }),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(async () => null),
}));
jest.mock('@/services/api', () => ({ apiClient: { post: jest.fn() } }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => k === 'coach_line' && mockLine }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: null }) } }));
jest.mock('@/store/useNotificationStore', () => ({ useNotificationStore: { getState: () => ({ addLocal: jest.fn() }) } }));
jest.mock('@/checkin/useCheckinStore', () => ({ useCheckinStore: { getState: () => ({ openSheet: jest.fn() }) } }));
jest.mock('@/store/useTrainerBubbleStore', () => ({ useTrainerBubbleStore: { getState: () => ({ refresh: mockRefresh }) } }));

import { setupNotificationListeners } from '@/services/pushNotificationService';

const note = (type: string) => ({ request: { identifier: `id-${type}`, content: { title: 't', body: 'b', data: { type } } } });

let teardown: () => void;
beforeEach(() => {
  mockLine = true;
  mockRefresh.mockClear();
  teardown = setupNotificationListeners({ navigate: jest.fn(), popTo: jest.fn() });
});
afterEach(() => teardown());

it('keeps a foreground trainer message out of the system banner, sound and badge', async () => {
  expect(await mockHandler!(note('trainer_message'))).toEqual({
    shouldShowAlert: false,
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: false,
    shouldShowList: true,
  });
});

it('shows every other type as before', async () => {
  expect(await mockHandler!(note('expiry'))).toEqual({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  });
});

it('shows trainer messages as before with coach_line off', async () => {
  mockLine = false;
  expect((await mockHandler!(note('trainer_message'))).shouldShowBanner).toBe(true);
  receivedHandler!(note('trainer_message'));
  expect(mockRefresh).not.toHaveBeenCalled();
});

it('refreshes the bubble snapshot for a foreground trainer message only', () => {
  receivedHandler!(note('expiry'));
  expect(mockRefresh).not.toHaveBeenCalled();
  receivedHandler!(note('trainer_message'));
  expect(mockRefresh).toHaveBeenCalledWith(true);
});
