/**
 * The cook step timer's "done" notification: only with permission, never for
 * a timer at zero, and on Android in the channel every Holo notification uses.
 */

const mockSchedule = jest.fn(async (_req: any) => 'n-1');
const mockCancel = jest.fn(async (_id: string) => undefined);
let mockGranted = true;
jest.mock('@/services/expoNotifications', () => ({
  loadNotifications: () => ({
    SchedulableTriggerInputTypes: { TIME_INTERVAL: 'timeInterval' },
    getPermissionsAsync: async () => ({ granted: mockGranted }),
    scheduleNotificationAsync: mockSchedule,
    cancelScheduledNotificationAsync: mockCancel,
  }),
}));

import { Platform } from 'react-native';
import { cancelTimerDone, scheduleTimerDone } from '../stepTimer';

const os = Platform.OS;

beforeEach(() => {
  mockSchedule.mockClear();
  mockCancel.mockClear();
  mockGranted = true;
});
afterEach(() => {
  Platform.OS = os;
});

it('on Android names the Holo channel on the content and the trigger', async () => {
  Platform.OS = 'android';
  expect(await scheduleTimerDone(Date.now() + 90_000, 'Academy', 'Timer done.')).toBe('n-1');
  const req = mockSchedule.mock.calls[0][0];
  expect(req.content).toMatchObject({ title: 'Academy', body: 'Timer done.', channelId: 'default', data: { holoType: 'academy_timer' } });
  expect(req.trigger).toMatchObject({ type: 'timeInterval', seconds: 90, repeats: false, channelId: 'default' });
});

it('on iOS sends the same notification with no channel', async () => {
  Platform.OS = 'ios';
  await scheduleTimerDone(Date.now() + 90_000, 'Academy', 'Timer done.');
  const req = mockSchedule.mock.calls[0][0];
  expect(req.content.channelId).toBeUndefined();
  expect(req.trigger.channelId).toBeUndefined();
  expect(req.trigger.seconds).toBe(90);
});

it('sets nothing without permission or for a timer already at zero', async () => {
  mockGranted = false;
  expect(await scheduleTimerDone(Date.now() + 90_000, 'a', 'b')).toBeNull();
  mockGranted = true;
  expect(await scheduleTimerDone(Date.now() - 1, 'a', 'b')).toBeNull();
  expect(mockSchedule).not.toHaveBeenCalled();
});

it('cancels by id, and ignores a timer that set nothing', async () => {
  await cancelTimerDone(null);
  expect(mockCancel).not.toHaveBeenCalled();
  await cancelTimerDone('n-1');
  expect(mockCancel).toHaveBeenCalledWith('n-1');
});
