/**
 * The local scheduler, on Android.
 *
 * Which notification gets planned, and when, is platform-neutral and is covered
 * under the iOS project. The delivery channel is not: Android drops a
 * notification that names no channel, and a channel created after the queue has
 * been scheduled is a channel the queue never used. Both failures are silent —
 * the queue looks full, nothing arrives — so they are asserted here.
 */

const mockScheduled: any[] = [];

jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { HIGH: 4 },
  setNotificationChannelAsync: jest.fn().mockResolvedValue(undefined),
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted', canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted', canAskAgain: true })),
  scheduleNotificationAsync: jest.fn(async (req: any) => {
    const id = `id-${mockScheduled.length}`;
    mockScheduled.push({ identifier: id, ...req });
    return id;
  }),
  getAllScheduledNotificationsAsync: jest.fn(async () => mockScheduled.slice()),
  cancelScheduledNotificationAsync: jest.fn(async (id: string) => {
    const i = mockScheduled.findIndex((n) => n.identifier === id);
    if (i >= 0) mockScheduled.splice(i, 1);
  }),
}));

let mockSettings: any;
let mockItems: any[] = [];
let mockShoppingLists: any[] = [];

jest.mock('@/store/useUserStore', () => ({
  useUserStore: {
    getState: () => ({ settings: mockSettings }),
    subscribe: jest.fn(() => jest.fn()),
  },
}));
jest.mock('@/store/useInventoryStore', () => ({
  useInventoryStore: {
    getState: () => ({ items: mockItems }),
    subscribe: jest.fn(() => jest.fn()),
  },
}));
/** The Analytics report's 8:00 reminder, as the prefs store holds it. */
let mockAnalyticsReminder: any = { on: false, tip: null, since: null };
jest.mock('@/analytics/useAnalyticsPrefs', () => ({
  REMINDER_DAYS: 7,
  REMINDER_HOUR: 8,
  useAnalyticsPrefs: { getState: () => ({ reminder: mockAnalyticsReminder }) },
}));
jest.mock('@/store/useShoppingListStore', () => ({
  useShoppingListStore: {
    getState: () => ({ lists: mockShoppingLists }),
    subscribe: jest.fn(() => jest.fn()),
  },
}));
jest.mock('@/i18n', () => ({
  __esModule: true,
  default: { t: (key: string) => key, on: jest.fn(), off: jest.fn() },
}));
let mockAcademy: { access: any; state: any } = { access: null, state: null };
jest.mock('@/academy/useAcademyStore', () => ({
  useAcademyStore: { getState: () => mockAcademy, subscribe: jest.fn(() => jest.fn()) },
}));
jest.mock('@/utils/productNameTranslation', () => ({
  translateProductName: (n: string) => n,
}));

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { syncLocalNotifications } from '@/services/localNotificationService';

const setChannel = Notifications.setNotificationChannelAsync as jest.Mock;
const scheduleOne = Notifications.scheduleNotificationAsync as jest.Mock;

const iso = (dayOffset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

beforeEach(() => {
  mockAcademy = { access: null, state: null };
  mockScheduled.length = 0;
  setChannel.mockClear();
  scheduleOne.mockClear();
  // Both types on, so the channel expectation covers the greeting as well as
  // the Brief, and an item with a date so the Brief has something to say.
  mockSettings = {
    notificationsEnabled: true,
    daysBeforeExpiry: 2,
    notificationPrefs: { brief: true, morning: true, shopping: true, family: true },
    briefTime: '17:30',
  };
  mockItems = [{ id: 'id-milk', name: 'milk', expiration_date: iso(1) }];
  mockShoppingLists = [{ id: 'list-1', items: [{ id: 'i1', is_checked: false }] }];
});

it('runs these cases against the android platform', () => {
  expect(Platform.OS).toBe('android');
});

describe('the notification channel', () => {
  it('creates the channel at high importance', async () => {
    await syncLocalNotifications();

    expect(setChannel).toHaveBeenCalledWith(
      'default',
      expect.objectContaining({ importance: Notifications.AndroidImportance.HIGH }),
    );
  });

  it('creates it before anything is scheduled into it', async () => {
    await syncLocalNotifications();

    expect(scheduleOne.mock.calls.length).toBeGreaterThan(0);
    expect(setChannel.mock.invocationCallOrder[0]).toBeLessThan(
      scheduleOne.mock.invocationCallOrder[0],
    );
  });
});

describe('every scheduled notification', () => {
  it('names the channel on both the content and the trigger', async () => {
    await syncLocalNotifications();

    expect(mockScheduled.length).toBeGreaterThan(0);
    for (const n of mockScheduled) {
      expect(n.content.channelId).toBe('default');
      expect(n.trigger.channelId).toBe('default');
    }
  });

  it('still carries the payload the tap handler routes on', async () => {
    await syncLocalNotifications();

    // The channel must not come at the cost of what iOS already relies on.
    const briefs = mockScheduled.filter((n) => n.content.data.holoType === 'eveningBrief');
    expect(briefs.length).toBeGreaterThan(0);
    for (const n of briefs) {
      expect(n.content.data.holoLocal).toBe(true);
      expect(['expiry', 'dinner']).toContain(n.content.data.type);
    }
  });

  it('includes the Academy lesson and the gift reminder, in the channel, with their tap payload', async () => {
    const today = { days_completed: 2, unlocked_day: 3, current_day: 3, done_today: false, next_opens_on: null, finished: false };
    mockAcademy = { access: { academy: true }, state: { today, completions: [], gift: null } };
    await syncLocalNotifications();
    const lessons = mockScheduled.filter((n) => n.content.data.holoType === 'academy');

    // The gift comes after day 21, when the path has no more lessons to remind of.
    const ends = new Date();
    ends.setDate(ends.getDate() + 3);
    const finished = { ...today, days_completed: 21, current_day: 21, finished: true };
    mockAcademy = { access: { academy: true }, state: { today: finished, completions: [], gift: { active: true, feature_key: 'scan.barcode', expires_at: ends.toISOString() } } };
    await syncLocalNotifications();
    const gifts = mockScheduled.filter((n) => n.content.data.holoType === 'academyGift');
    expect(lessons.length).toBeGreaterThan(0);
    expect(gifts).toHaveLength(1);
    for (const n of [...lessons, ...gifts]) {
      expect(n.content.channelId).toBe('default');
      expect(n.trigger.channelId).toBe('default');
    }
    expect(lessons[0].content.data).toMatchObject({ type: 'academy' });
    expect(gifts[0].content.data).toMatchObject({ type: 'academy_gift' });
  });
});
