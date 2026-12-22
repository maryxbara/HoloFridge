/**
 * What launch is allowed to do about notification permission: read it.
 *
 * This runs from App.tsx on every start, so a request here reaches the user
 * before the app has done anything that needs a notification — the objection in
 * App Review 5.1.1. Registration still has to happen for someone who granted
 * permission earlier, so the two behaviours are pinned together: register when
 * granted, ask never.
 */

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted', canAskAgain: false })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted', canAskAgain: false })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[test]' })),
  setNotificationChannelAsync: jest.fn(async () => {}),
  AndroidImportance: { HIGH: 4 },
}));

const mockPost = jest.fn(async () => ({ success: true }));
jest.mock('@/services/api', () => ({
  apiClient: { post: (...args: unknown[]) => mockPost(...(args as [])) },
}));

jest.mock('@/store/useAuthStore', () => ({
  useAuthStore: { getState: () => ({ session: { access_token: 'token' } }) },
}));
jest.mock('@/store/useNotificationStore', () => ({
  useNotificationStore: { getState: () => ({ addLocal: jest.fn() }) },
}));
jest.mock('@/widgets/links', () => ({ openInventory: jest.fn() }));

import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { registerForPushNotifications } from '@/services/pushNotificationService';

const getPermissions = Notifications.getPermissionsAsync as unknown as jest.Mock;
const request = Notifications.requestPermissionsAsync as unknown as jest.Mock;
const setChannel = Notifications.setNotificationChannelAsync as unknown as jest.Mock;

beforeEach(() => {
  (Platform as { OS: string }).OS = 'ios';
  mockPost.mockClear();
  getPermissions.mockReset().mockResolvedValue({ status: 'granted', canAskAgain: false });
  request.mockReset().mockResolvedValue({ status: 'granted', canAskAgain: false });
  setChannel.mockReset().mockResolvedValue(undefined);
});

describe('launch', () => {
  it('never asks for notification permission', async () => {
    await registerForPushNotifications();

    expect(request).not.toHaveBeenCalled();
  });

  it('never asks even when the permission has never been requested', async () => {
    getPermissions.mockResolvedValue({ status: 'undetermined', canAskAgain: true });

    await registerForPushNotifications();

    expect(request).not.toHaveBeenCalled();
  });

  it('never asks after a refusal, however many times the app is opened', async () => {
    getPermissions.mockResolvedValue({ status: 'denied', canAskAgain: true });

    await registerForPushNotifications();
    await registerForPushNotifications();
    await registerForPushNotifications();

    expect(request).not.toHaveBeenCalled();
  });

  it('reads the stored status instead', async () => {
    await registerForPushNotifications();

    expect(getPermissions).toHaveBeenCalledTimes(1);
  });
});

/**
 * The gate, watched from the far side of it.
 *
 * The token itself cannot be reached here: the service loads expo-constants with
 * a dynamic `import()`, which jest's CommonJS VM refuses, and the service turns
 * that into a null config and stops before asking for a token. The Android
 * channel is set up just after the permission gate and before that lookup, so it
 * is the first thing that only happens when the gate lets a caller through.
 */
describe('what launch does with an existing grant', () => {
  it('carries on with registration when permission was already granted', async () => {
    (Platform as { OS: string }).OS = 'android';

    await registerForPushNotifications();

    expect(setChannel).toHaveBeenCalled();
  });

  it('stops before registering anything when permission was not granted', async () => {
    (Platform as { OS: string }).OS = 'android';
    getPermissions.mockResolvedValue({ status: 'undetermined', canAskAgain: true });

    await registerForPushNotifications();

    expect(setChannel).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it('registers no token with the backend when permission was not granted', async () => {
    getPermissions.mockResolvedValue({ status: 'undetermined', canAskAgain: true });

    expect(await registerForPushNotifications()).toBeNull();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('registers no token with the backend when permission was refused', async () => {
    getPermissions.mockResolvedValue({ status: 'denied', canAskAgain: false });

    expect(await registerForPushNotifications()).toBeNull();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('does nothing at all on web', async () => {
    (Platform as { OS: string }).OS = 'web';

    expect(await registerForPushNotifications()).toBeNull();
    expect(getPermissions).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });
});
