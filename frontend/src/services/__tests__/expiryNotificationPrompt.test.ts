/**
 * The one-time notification prompt behind the first expiry date a user saves.
 *
 * The whole value of this path is that it asks *once*, at a moment that explains
 * itself. So the flag has to survive the things that are easy to forget: a
 * refusal, a request that never reached the OS, and a second save in the same
 * session. Asking twice for something the user already declined is the behaviour
 * App Review 5.1.1 calls out, and it is invisible in manual testing because the
 * simulator has usually granted the permission already.
 */

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ status: 'undetermined', canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted', canAskAgain: false })),
}));

/** A device store that behaves like AsyncStorage and starts empty every test. */
const mockStore = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  getStorage: () => ({
    getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockStore.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockStore.delete(key);
    }),
  }),
}));

let mockNotificationsEnabled: boolean | undefined = true;
jest.mock('@/store/useUserStore', () => ({
  useUserStore: { getState: () => ({ settings: { notificationsEnabled: mockNotificationsEnabled } }) },
}));

import * as Notifications from 'expo-notifications';

import { STORAGE_KEYS } from '@/config/constants';
import { requestNotificationsForFirstExpiry } from '@/services/expiryNotificationPrompt';

const getPermissions = Notifications.getPermissionsAsync as unknown as jest.Mock;
const request = Notifications.requestPermissionsAsync as unknown as jest.Mock;

/** Saving an item that carries an expiry date. */
const saveItemWithExpiry = () => requestNotificationsForFirstExpiry();

beforeEach(() => {
  mockStore.clear();
  mockNotificationsEnabled = true;
  getPermissions.mockReset().mockResolvedValue({ status: 'undetermined', canAskAgain: true });
  request.mockReset().mockResolvedValue({ status: 'granted', canAskAgain: false });
});

describe('the first expiry date a user saves', () => {
  it('asks for notifications', async () => {
    await saveItemWithExpiry();

    expect(request).toHaveBeenCalledTimes(1);
  });

  it('shows the system dialog and nothing before it', async () => {
    await saveItemWithExpiry();

    // Only the read and the ask. Anything else on this path would be a prompt
    // in front of the prompt.
    expect(getPermissions).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('records that it asked, so the answer is not sought again', async () => {
    await saveItemWithExpiry();

    expect(mockStore.get(STORAGE_KEYS.EXPIRY_NOTIFICATION_ASK)).toBeTruthy();
  });
});

describe('every expiry date after the first', () => {
  it('asks nothing on the second save', async () => {
    await saveItemWithExpiry();
    request.mockClear();

    await saveItemWithExpiry();

    expect(request).not.toHaveBeenCalled();
  });

  it('asks nothing after a refusal — a no is an answer', async () => {
    request.mockResolvedValue({ status: 'denied', canAskAgain: false });
    await saveItemWithExpiry();
    request.mockClear();

    await saveItemWithExpiry();

    expect(request).not.toHaveBeenCalled();
  });

  it('asks nothing after a request that never reached the OS', async () => {
    request.mockRejectedValueOnce(new Error('no native module'));

    // The failure is swallowed: a save must not fail over a permission prompt.
    await expect(saveItemWithExpiry()).resolves.toBeUndefined();

    request.mockClear();
    await saveItemWithExpiry();

    expect(request).not.toHaveBeenCalled();
  });

  it('stays quiet across a relaunch, since the flag is on the device', async () => {
    await saveItemWithExpiry();
    request.mockClear();

    // A new launch reads the same store; nothing else is remembered in memory.
    jest.resetModules();
    const { requestNotificationsForFirstExpiry: afterRelaunch } = require('@/services/expiryNotificationPrompt');
    await afterRelaunch();

    expect(request).not.toHaveBeenCalled();
  });
});

describe('when there is nothing to ask', () => {
  it('does not prompt when permission is already granted', async () => {
    getPermissions.mockResolvedValue({ status: 'granted', canAskAgain: false });

    await saveItemWithExpiry();

    expect(request).not.toHaveBeenCalled();
  });

  it('does not prompt when the OS has finished asking', async () => {
    getPermissions.mockResolvedValue({ status: 'denied', canAskAgain: false });

    await saveItemWithExpiry();

    expect(request).not.toHaveBeenCalled();
  });

  it('keeps its one prompt in reserve when the OS had nothing to offer', async () => {
    getPermissions.mockResolvedValue({ status: 'granted', canAskAgain: false });
    await saveItemWithExpiry();

    // Granted today, revoked in Settings tomorrow: the flag was never spent, so
    // the next expiry save may still ask.
    getPermissions.mockResolvedValue({ status: 'undetermined', canAskAgain: true });
    await saveItemWithExpiry();

    expect(request).toHaveBeenCalledTimes(1);
  });

  it('does not prompt someone who has turned notifications off', async () => {
    mockNotificationsEnabled = false;

    await saveItemWithExpiry();

    expect(getPermissions).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
});
