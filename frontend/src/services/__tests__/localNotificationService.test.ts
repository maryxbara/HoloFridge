/**
 * Holo's local notification scheduler.
 *
 * The queue is rebuilt from scratch whenever what it should hold changes (a
 * sync that would queue exactly what is already pending leaves it be), so the things worth pinning
 * down are what lands in it: the right count at the right local time, silence
 * when there is no real data to talk about, and switches that add and remove
 * exactly one type without disturbing the rest.
 *
 * The Evening Brief carries most of that weight, because it has to choose one
 * of four things to say per day — expires today, expires soon, cook this, or
 * nothing at all — from the same inventory.
 */

const mockScheduled: any[] = [];
let mockPermission = { status: 'granted', canAskAgain: true };

jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { HIGH: 4 },
  setNotificationChannelAsync: jest.fn().mockResolvedValue(undefined),
  getPermissionsAsync: jest.fn(async () => mockPermission),
  requestPermissionsAsync: jest.fn(async () => mockPermission),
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
/** Settings listeners the service registers, so a change can be replayed. */
const settingsListeners: Array<() => void> = [];

jest.mock('@/store/useUserStore', () => ({
  useUserStore: {
    getState: () => ({ settings: mockSettings }),
    subscribe: jest.fn((listener: () => void) => {
      settingsListeners.push(listener);
      return () => {
        const i = settingsListeners.indexOf(listener);
        if (i >= 0) settingsListeners.splice(i, 1);
      };
    }),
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
  default: {
    // Renders the key with its interpolation values so a test can assert both
    // which line was chosen and what was passed into it.
    t: (key: string, params?: Record<string, unknown>) => {
      const keys = params ? Object.keys(params).sort() : [];
      if (keys.length === 0) return key;
      return `${key}#${keys.map((k) => `${k}=${params![k]}`).join('&')}`;
    },
    on: jest.fn(),
    off: jest.fn(),
    language: 'en',
  },
}));
jest.mock('@/utils/productNameTranslation', () => ({
  translateProductName: (n: string) => n,
  translateProductNameSegments: (n: string) => (n === 'Kefir' ? 'Кефір' : n),
}));
/** Evenings already answered, as the check-in store holds them. */
let mockCheckinRows: { day: string; outcome: string }[] = [];
jest.mock('@/checkin/useCheckinStore', () => ({
  useCheckinStore: {
    getState: () => ({ rows: mockCheckinRows }),
    subscribe: jest.fn(() => jest.fn()),
  },
}));
/** Academy access and day state, as the Academy store caches them. */
let mockAcademy: { access: any; state: any } = { access: null, state: null };
const academyListeners: Array<() => void> = [];
jest.mock('@/academy/useAcademyStore', () => ({
  useAcademyStore: {
    getState: () => mockAcademy,
    subscribe: jest.fn((listener: () => void) => {
      academyListeners.push(listener);
      return () => {
        const i = academyListeners.indexOf(listener);
        if (i >= 0) academyListeners.splice(i, 1);
      };
    }),
  },
}));
/** Device storage, where the service keeps when each day's notification is due. */
const mockStorage = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  getStorage: () => ({
    getItem: async (k: string) => mockStorage.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockStorage.set(k, v),
    removeItem: async (k: string) => void mockStorage.delete(k),
  }),
}));

import {
  syncLocalNotifications,
  cancelAllHoloLocalNotifications,
  startNotificationScheduling,
  outOfQuietHours,
} from '@/services/localNotificationService';

const iso = (dayOffset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A fridge item, with the id the Brief puts in its payload. */
const item = (name: string, dayOffset: number | null) => ({
  id: `id-${name}`,
  name,
  expiration_date: dayOffset === null ? null : iso(dayOffset),
});

const byType = (t: string) => mockScheduled.filter((n) => n.content.data.holoType === t);

/** The Brief planned for a given day offset, if there is one. */
const briefOn = (dayOffset: number) => {
  const wanted = new Date();
  wanted.setDate(wanted.getDate() + dayOffset);
  return byType('eveningBrief').find(
    (n) => n.trigger.date.toDateString() === wanted.toDateString(),
  );
};

/**
 * How many slots the scheduler can still fill inside a horizon, for the types
 * that skip weekends: today only while its time is still ahead, then each
 * following workday. Derived the same way the service derives it, so the count
 * holds whichever weekday — and whatever time of day — the suite runs on.
 */
const workdaySlots = (horizonDays: number, hour: number, minute: number): number => {
  let count = 0;
  for (let offset = 0; offset < horizonDays; offset += 1) {
    if (isWorkdaySlot(offset, hour, minute)) count += 1;
  }
  return count;
};

const isWorkdaySlot = (offset: number, hour: number, minute: number): boolean => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  date.setHours(hour, minute, 0, 0);
  const day = date.getDay();
  return date.getTime() > Date.now() && day >= 1 && day <= 5;
};

/** The same, for the Brief, which runs every day and so skips nothing. */
const dailySlots = (horizonDays: number, hour: number, minute: number): number => {
  let count = 0;
  for (let offset = 0; offset < horizonDays; offset += 1) {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    date.setHours(hour, minute, 0, 0);
    if (date.getTime() > Date.now()) count += 1;
  }
  return count;
};

/**
 * Day offset of the soonest Brief. Today when its time is still ahead,
 * tomorrow when the suite happens to run after 17:30, so every expectation
 * below holds whatever time of day the suite runs at.
 */
const FIRST_BRIEF = dailySlots(1, 17, 30) === 1 ? 0 : 1;

beforeEach(() => {
  mockScheduled.length = 0;
  mockItems = [];
  mockShoppingLists = [];
  mockAnalyticsReminder = { on: false, tip: null, since: null };
  mockCheckinRows = [];
  mockAcademy = { access: null, state: null };
  academyListeners.length = 0;
  mockStorage.clear();
  settingsListeners.length = 0;
  mockPermission = { status: 'granted', canAskAgain: true };
  // The shipped defaults: the Brief on, the greeting off. The check-in, on by
  // default, takes most evenings, so it is off here and has its own tests below.
  mockSettings = {
    notificationsEnabled: true,
    daysBeforeExpiry: 2,
    notificationPrefs: { brief: true, morning: false, shopping: true, family: true, checkin: false },
    briefTime: '17:30',
  };
});

describe('greetings', () => {
  it('queues one dated notification per workday at 08:00 local', async () => {
    mockSettings.notificationPrefs.morning = true;
    await syncLocalNotifications();

    const morning = byType('goodMorning');
    // The greeting is the daily one, so it is deliberately quiet at the weekend.
    expect(morning.length).toBe(workdaySlots(12, 8, 0));
    expect(morning.length).toBeGreaterThan(0);

    for (const n of morning) {
      expect(n.trigger.date.getHours()).toBe(8);
      expect(n.trigger.date.getMinutes()).toBe(0);
      expect(n.trigger.date.getTime()).toBeGreaterThan(Date.now());
      expect(n.trigger.date.getDay()).toBeGreaterThanOrEqual(1);
      expect(n.trigger.date.getDay()).toBeLessThanOrEqual(5);
    }

    // Consecutive days must not repeat a line.
    const bodies = morning.map((n) => n.content.body);
    expect(new Set(bodies).size).toBe(bodies.length);
  });

  it('keeps the whole queue under the iOS 64-notification limit', async () => {
    mockSettings.notificationPrefs.morning = true;
    mockItems = Array.from({ length: 30 }, (_, i) => item(`p${i}`, 1));
    await syncLocalNotifications();
    expect(mockScheduled.length).toBeLessThan(64);
  });
});

describe('the shopping reminder', () => {
  const list = (unchecked: number, checked = 0) => ({
    id: 'list-1',
    items: [
      ...Array.from({ length: unchecked }, (_, i) => ({ id: `u${i}`, is_checked: false })),
      ...Array.from({ length: checked }, (_, i) => ({ id: `c${i}`, is_checked: true })),
    ],
  });

  it('lands on Saturdays at the configured time', async () => {
    mockSettings.shoppingTime = '10:00';
    mockShoppingLists = [list(3)];
    await syncLocalNotifications();

    const reminders = byType('shoppingReminder');
    expect(reminders.length).toBeGreaterThan(0);
    for (const n of reminders) {
      expect(n.trigger.date.getDay()).toBe(6);
      expect(n.trigger.date.getHours()).toBe(10);
      expect(n.trigger.date.getMinutes()).toBe(0);
      expect(n.trigger.date.getTime()).toBeGreaterThan(Date.now());
    }

    // One per week, never two on the same Saturday.
    const days = new Set(reminders.map((n) => n.trigger.date.toDateString()));
    expect(days.size).toBe(reminders.length);
  });

  it('honours its own time without moving the Brief', async () => {
    mockSettings.shoppingTime = '09:15';
    mockShoppingLists = [list(1)];
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();

    for (const n of byType('shoppingReminder')) {
      expect(`${n.trigger.date.getHours()}:${n.trigger.date.getMinutes()}`).toBe('9:15');
    }
    for (const n of byType('eveningBrief')) {
      expect(`${n.trigger.date.getHours()}:${n.trigger.date.getMinutes()}`).toBe('17:30');
    }
  });

  it('says nothing when everything on the list is already bought', async () => {
    mockShoppingLists = [list(0, 4)];
    await syncLocalNotifications();
    expect(byType('shoppingReminder')).toHaveLength(0);
  });

  it('says nothing when there is no list at all', async () => {
    mockShoppingLists = [];
    await syncLocalNotifications();
    expect(byType('shoppingReminder')).toHaveLength(0);
  });

  it('goes quiet when its own switch is off, leaving the Brief alone', async () => {
    mockSettings.notificationPrefs.shopping = false;
    mockShoppingLists = [list(2)];
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();

    expect(byType('shoppingReminder')).toHaveLength(0);
    expect(byType('eveningBrief').length).toBeGreaterThan(0);
  });
});

describe('the Evening Brief', () => {
  it('lands once a day at the configured time, weekend included', async () => {
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();

    const briefs = byType('eveningBrief');
    expect(briefs.length).toBe(dailySlots(7, 17, 30));
    expect(briefs.length).toBeGreaterThan(0);

    // One per calendar day, and no day is skipped for being a Saturday.
    const days = new Set(briefs.map((n) => n.trigger.date.toDateString()));
    expect(days.size).toBe(briefs.length);
    const times = new Set(briefs.map((n) => `${n.trigger.date.getHours()}:${n.trigger.date.getMinutes()}`));
    expect([...times]).toEqual(['17:30']);
  });

  it('carries the brand title, untranslated, on every variant', async () => {
    mockItems = [item('milk', FIRST_BRIEF + 1), item('bread', null)];
    await syncLocalNotifications();

    const briefs = byType('eveningBrief');
    expect(briefs.length).toBeGreaterThan(0);
    for (const n of briefs) expect(n.content.title).toBe('notifications.holo.brief.title');
  });

  it('says "today" when a product expires that very day', async () => {
    mockItems = [item('milk', FIRST_BRIEF)];
    await syncLocalNotifications();

    const brief = briefOn(FIRST_BRIEF);
    expect(brief.content.body).toBe('notifications.holo.brief.today#product=milk');
    expect(brief.content.data.type).toBe('expiry');
  });

  it('names the single product when only one is inside the window', async () => {
    mockItems = [item('milk', FIRST_BRIEF + 1)];
    await syncLocalNotifications();

    const brief = briefOn(FIRST_BRIEF);
    expect(brief.content.body).toBe('notifications.holo.brief.one#product=milk');
    expect(brief.content.data.type).toBe('expiry');
  });

  it('names the soonest product and counts the rest when several are inside the window', async () => {
    mockItems = [item('cheese', FIRST_BRIEF + 2), item('milk', FIRST_BRIEF + 1)];
    await syncLocalNotifications();

    // One name plus a count, never a list, however full the fridge is.
    const brief = briefOn(FIRST_BRIEF);
    expect(brief.content.body).toBe('notifications.holo.brief.many#count=1&product=milk');
    expect(brief.content.data.type).toBe('expiry');
  });

  it('falls back to a dinner idea when nothing is expiring', async () => {
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();

    const brief = briefOn(FIRST_BRIEF);
    expect(brief.content.body).toContain('notifications.holo.meal.dinner.v');
    expect(brief.content.body).toContain('tomatoes');
    expect(brief.content.data.type).toBe('dinner');
    expect(brief.content.data.productIds).toBeUndefined();
  });

  it('stays silent when there is no named product to talk about', async () => {
    mockItems = [{ id: 'id-blank', name: '   ', expiration_date: iso(1) }];
    await syncLocalNotifications();
    expect(byType('eveningBrief')).toHaveLength(0);
  });

  it('stays silent when the fridge is empty', async () => {
    await syncLocalNotifications();
    expect(byType('eveningBrief')).toHaveLength(0);
  });

  it('suggests a dinner rather than an alert for products that already expired', async () => {
    mockItems = [item('old milk', -5)];
    await syncLocalNotifications();

    const brief = briefOn(FIRST_BRIEF);
    expect(brief.content.data.type).toBe('dinner');
  });

  it('prefers the expiry variant over the dinner one', async () => {
    mockItems = [item('flour', null), item('spinach', FIRST_BRIEF)];
    await syncLocalNotifications();
    expect(briefOn(FIRST_BRIEF).content.data.type).toBe('expiry');
  });
});

describe('a sync with nothing new to say', () => {
  const Notifications = jest.requireMock('expo-notifications');

  it('keeps the queue the device already holds', async () => {
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();
    const queued = mockScheduled.map((n) => n.identifier);
    expect(queued.length).toBeGreaterThan(0);

    Notifications.scheduleNotificationAsync.mockClear();
    Notifications.cancelScheduledNotificationAsync.mockClear();
    await syncLocalNotifications();

    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
    expect(mockScheduled.map((n) => n.identifier)).toEqual(queued);
  });

  it('rebuilds when one of the queued notifications is gone from the device', async () => {
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();
    const count = mockScheduled.length;
    mockScheduled.splice(0, 1);

    await syncLocalNotifications();

    expect(mockScheduled).toHaveLength(count);
  });

  it('rebuilds when the fridge changes what the Brief says', async () => {
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();
    const before = JSON.stringify(byType('eveningBrief').map((n) => n.content));

    mockItems = [item('milk', FIRST_BRIEF)];
    await syncLocalNotifications();

    expect(JSON.stringify(byType('eveningBrief').map((n) => n.content))).not.toBe(before);
  });
});

describe('the Brief payload', () => {
  it('carries exactly the products inside the window for that day', async () => {
    mockItems = [
      item('milk', FIRST_BRIEF + 1),
      item('rice', FIRST_BRIEF + 30),
    ];
    await syncLocalNotifications();

    // Rice is 30 days out, so it belongs to no day in the horizon.
    expect(briefOn(FIRST_BRIEF).content.data.productIds).toEqual(['id-milk']);
  });

  it('recomputes the window per day rather than reusing the first one', async () => {
    mockItems = [
      item('milk', FIRST_BRIEF + 1),
      item('cheese', FIRST_BRIEF + 4),
    ];
    await syncLocalNotifications();

    // Window is 2 days: on the first day only milk qualifies, and two days
    // later milk has gone and cheese has come into range.
    expect(briefOn(FIRST_BRIEF).content.data.productIds).toEqual(['id-milk']);
    expect(briefOn(FIRST_BRIEF + 2).content.data.productIds).toEqual(['id-cheese']);
  });

  it('lists every qualifying product, soonest first', async () => {
    mockItems = [item('cheese', FIRST_BRIEF + 2), item('milk', FIRST_BRIEF + 1)];
    await syncLocalNotifications();
    expect(briefOn(FIRST_BRIEF).content.data.productIds).toEqual(['id-milk', 'id-cheese']);
  });
});

describe('per-type preferences', () => {
  it('leaves the greeting off for a new user', async () => {
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();

    expect(byType('goodMorning')).toHaveLength(0);
    expect(byType('eveningBrief').length).toBeGreaterThan(0);
  });

  it('keeps scheduling the greeting for a user who turned it on, and leaves the value alone', async () => {
    mockSettings.notificationPrefs.morning = true;
    await syncLocalNotifications();

    expect(byType('goodMorning').length).toBeGreaterThan(0);
    // Scheduling reads preferences; it must never write them back.
    expect(mockSettings.notificationPrefs).toEqual({
      brief: true,
      morning: true,
      shopping: true,
      family: true,
      checkin: false,
    });
  });

  it('drops the Brief when its switch is off', async () => {
    mockSettings.notificationPrefs = { brief: false, morning: true, shopping: true, family: true, checkin: false };
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();

    expect(byType('eveningBrief')).toHaveLength(0);
    expect(byType('goodMorning').length).toBeGreaterThan(0);
  });

  it('schedules nothing when every device type is off', async () => {
    mockSettings.notificationPrefs = { brief: false, morning: false, shopping: true, family: true, checkin: false };
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();
    expect(mockScheduled).toHaveLength(0);
  });

  it('treats a preference written before a type existed as on', async () => {
    mockSettings.notificationPrefs = { shopping: true } as any;
    mockItems = [item('tomatoes', FIRST_BRIEF)];
    await syncLocalNotifications();
    expect(byType('eveningBrief').length).toBeGreaterThan(0);
    expect(byType('eveningCheckin').length).toBeGreaterThan(0);
  });
});

describe('the Brief time', () => {
  it('schedules at the configured hour and minute', async () => {
    mockSettings.briefTime = '20:15';
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();

    const briefs = byType('eveningBrief');
    expect(briefs.length).toBeGreaterThan(0);
    for (const n of briefs) {
      expect(n.trigger.date.getHours()).toBe(20);
      expect(n.trigger.date.getMinutes()).toBe(15);
    }
  });

  it('falls back to 17:30 rather than going quiet on an unusable value', async () => {
    mockSettings.briefTime = '99:99';
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();

    const briefs = byType('eveningBrief');
    expect(briefs.length).toBeGreaterThan(0);
    for (const n of briefs) {
      expect(n.trigger.date.getHours()).toBe(17);
      expect(n.trigger.date.getMinutes()).toBe(30);
    }
  });

  it('reschedules the queue when the time changes', async () => {
    jest.useFakeTimers();
    try {
      mockItems = [item('tomatoes', null)];
      const stop = startNotificationScheduling();
      await syncLocalNotifications();
      expect(byType('eveningBrief').every((n) => n.trigger.date.getHours() === 17)).toBe(true);

      mockSettings.briefTime = '20:15';
      expect(settingsListeners.length).toBeGreaterThan(0);
      for (const listener of settingsListeners) listener();

      jest.advanceTimersByTime(3000);
      await syncLocalNotifications();

      const briefs = byType('eveningBrief');
      expect(briefs.length).toBeGreaterThan(0);
      for (const n of briefs) expect(n.trigger.date.getHours()).toBe(20);
      stop();
    } finally {
      jest.useRealTimers();
    }
  });

  it('reschedules the queue when a switch changes', async () => {
    jest.useFakeTimers();
    try {
      mockItems = [item('tomatoes', null)];
      const stop = startNotificationScheduling();
      await syncLocalNotifications();
      expect(byType('goodMorning')).toHaveLength(0);

      mockSettings.notificationPrefs = { brief: false, morning: true, shopping: true, family: true, checkin: false };
      for (const listener of settingsListeners) listener();

      jest.advanceTimersByTime(3000);
      await syncLocalNotifications();

      expect(byType('goodMorning').length).toBeGreaterThan(0);
      stop();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('the master notifications switch', () => {
  it('schedules every enabled type on the days it is the one worth sending', async () => {
    mockSettings.notificationPrefs.checkin = true;
    mockItems = [item('tomatoes', FIRST_BRIEF)];
    await syncLocalNotifications();
    expect(byType('eveningBrief').length).toBeGreaterThan(0);
    expect(byType('eveningCheckin').length).toBeGreaterThan(0);
  });

  it('overrides the per-type switches when off', async () => {
    mockSettings.notificationPrefs = { brief: true, morning: true, shopping: true, family: true };
    mockSettings.notificationsEnabled = false;
    mockItems = [item('tomatoes', 1)];
    await syncLocalNotifications();
    expect(mockScheduled).toHaveLength(0);
  });

  it('cancels everything when off and restores it when back on', async () => {
    mockSettings.notificationPrefs.morning = true;
    mockItems = [item('tomatoes', 1)];
    await syncLocalNotifications();
    const before = mockScheduled.length;
    expect(before).toBeGreaterThan(0);

    mockSettings.notificationsEnabled = false;
    await syncLocalNotifications();
    expect(mockScheduled).toHaveLength(0);

    mockSettings.notificationsEnabled = true;
    await syncLocalNotifications();
    expect(mockScheduled).toHaveLength(before);
  });

  it('never duplicates when synced repeatedly', async () => {
    mockItems = [item('tomatoes', 1)];
    await syncLocalNotifications();
    const once = mockScheduled.length;
    await Promise.all([syncLocalNotifications(), syncLocalNotifications(), syncLocalNotifications()]);
    expect(mockScheduled).toHaveLength(once);
  });

  it('leaves notifications it does not own alone', async () => {
    mockScheduled.push({ identifier: 'push-1', content: { data: { type: 'shopping_reminder' } }, trigger: null });
    await syncLocalNotifications();
    await cancelAllHoloLocalNotifications();
    expect(mockScheduled).toHaveLength(1);
    expect(mockScheduled[0].identifier).toBe('push-1');
  });

  it('clears a queue left behind by an earlier version of the app', async () => {
    // These types no longer exist, but they are already on the device.
    mockScheduled.push(
      { identifier: 'old-1', content: { data: { holoLocal: true, holoType: 'expiryAlerts' } }, trigger: null },
      { identifier: 'old-2', content: { data: { holoLocal: true, holoType: 'mealSuggestions' } }, trigger: null },
    );
    await cancelAllHoloLocalNotifications();
    expect(mockScheduled).toHaveLength(0);
  });
});

describe('lifecycle', () => {
  it('syncs on start and unhooks every listener on teardown', async () => {
    const i18n = require('@/i18n').default;
    const { useInventoryStore } = require('@/store/useInventoryStore');
    const unsubscribeInventory = jest.fn();
    useInventoryStore.subscribe.mockReturnValueOnce(unsubscribeInventory);

    mockItems = [item('tomatoes', null)];
    const stop = startNotificationScheduling();
    await syncLocalNotifications();

    expect(byType('eveningBrief').length).toBeGreaterThan(0);
    expect(i18n.on).toHaveBeenCalledWith('languageChanged', expect.any(Function));
    expect(settingsListeners.length).toBeGreaterThan(0);

    stop();
    expect(unsubscribeInventory).toHaveBeenCalled();
    expect(settingsListeners).toHaveLength(0);
    expect(i18n.off).toHaveBeenCalledWith('languageChanged', expect.any(Function));
  });
});

describe('permissions', () => {
  it('schedules nothing and does not throw when permission is denied', async () => {
    mockPermission = { status: 'denied', canAskAgain: false };
    await expect(syncLocalNotifications({ requestPermission: true })).resolves.toBeUndefined();
    expect(mockScheduled).toHaveLength(0);
  });

  it('does not prompt on a silent re-sync', async () => {
    const Notifications = require('expo-notifications');
    mockPermission = { status: 'undetermined', canAskAgain: true };
    await syncLocalNotifications();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });
});

describe('the Analytics report reminder', () => {
  const tip = { key: 'analytics.report.tip.waste.buyLess', params: { name: 'Bananas' } };

  it('repeats the tip at 08:00 for the seven days after it was turned on, then stops', async () => {
    mockAnalyticsReminder = { on: true, tip, since: iso(0) };
    await syncLocalNotifications();
    const tips = byType('analyticsTip');
    const expected = Array.from({ length: 8 }, (_, offset) => offset).filter((offset) => {
      const date = new Date();
      date.setDate(date.getDate() + offset);
      date.setHours(8, 0, 0, 0);
      return date.getTime() > Date.now();
    }).length;
    expect(tips).toHaveLength(expected);
    for (const n of tips) {
      expect(n.trigger.date.getHours()).toBe(8);
      expect(n.trigger.date.getMinutes()).toBe(0);
      expect(n.content.title).toBe('notifications.holo.analytics.title');
      expect(n.content.body).toBe('analytics.report.tip.waste.buyLess#name=Bananas');
    }
  });

  it('names its product in the language of each rebuild, and says which report it came from', async () => {
    mockAnalyticsReminder = {
      on: true,
      tip: { key: 'analytics.report.tip.cook.named', params: { name: 'Kefir' }, products: { name: 'Kefir' } },
      since: iso(0),
      source: 'activity',
    };
    await syncLocalNotifications();
    const tips = byType('analyticsTip');
    expect(tips.length).toBeGreaterThan(0);
    for (const n of tips) {
      expect(n.content.body).toBe('analytics.report.tip.cook.named#name=Кефір');
      expect(n.content.data).toMatchObject({ type: 'analytics', source: 'activity' });
    }
  });

  it('repeats the Premium wording while the app is in its language, and the standard tip after a switch', async () => {
    mockAnalyticsReminder = {
      on: true,
      tip: { key: 'analytics.report.tip.balanced.protein', params: { pct: 18 }, text: 'Додайте білок до сніданку цього тижня.', language: 'uk' },
      since: iso(0),
      source: 'analytics',
    };
    const i18n = require('@/i18n').default;
    i18n.language = 'uk';
    await syncLocalNotifications();
    expect(byType('analyticsTip').length).toBeGreaterThan(0);
    for (const n of byType('analyticsTip')) expect(n.content.body).toBe('Додайте білок до сніданку цього тижня.');

    i18n.language = 'de';
    await syncLocalNotifications();
    expect(byType('analyticsTip').length).toBeGreaterThan(0);
    for (const n of byType('analyticsTip')) expect(n.content.body).toBe('analytics.report.tip.balanced.protein#pct=18');
    i18n.language = 'en';
  });

  it('says nothing once the seven days are over, when it is off, or with notifications off', async () => {
    mockAnalyticsReminder = { on: true, tip, since: iso(-8) };
    await syncLocalNotifications();
    expect(byType('analyticsTip')).toHaveLength(0);

    mockAnalyticsReminder = { on: false, tip: null, since: null };
    await syncLocalNotifications();
    expect(byType('analyticsTip')).toHaveLength(0);

    mockAnalyticsReminder = { on: true, tip, since: iso(0) };
    mockSettings.notificationsEnabled = false;
    await syncLocalNotifications();
    expect(byType('analyticsTip')).toHaveLength(0);
  });
});

describe('quiet hours', () => {
  const at = (h: number, m: number) => new Date(2026, 10, 4, h, m, 0, 0);
  const hm = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;

  it('moves 07:00 to 08:00 the same morning', () => {
    const moved = outOfQuietHours(at(7, 0));
    expect(hm(moved)).toBe('8:00');
    expect(moved.getDate()).toBe(4);
  });

  it('moves 22:15 to 21:29 the same evening', () => {
    const moved = outOfQuietHours(at(22, 15));
    expect(hm(moved)).toBe('21:29');
    expect(moved.getDate()).toBe(4);
  });

  it('never moves a time after midnight to the evening before', () => {
    const moved = outOfQuietHours(at(0, 30));
    expect(hm(moved)).toBe('8:00');
    expect(moved.getDate()).toBe(4);
  });

  it('leaves 08:00 to 21:29 alone and starts at 21:30', () => {
    expect(hm(outOfQuietHours(at(8, 0)))).toBe('8:00');
    expect(hm(outOfQuietHours(at(21, 29)))).toBe('21:29');
    expect(hm(outOfQuietHours(at(21, 30)))).toBe('21:29');
  });

  it('applies to every type: a 07:00 shopping reminder goes out at 08:00 on that Saturday', async () => {
    mockSettings.shoppingTime = '07:00';
    mockShoppingLists = [{ id: 'l', items: [{ id: 'u', is_checked: false }] }];
    await syncLocalNotifications();
    const reminders = byType('shoppingReminder');
    expect(reminders.length).toBeGreaterThan(0);
    for (const n of reminders) {
      expect(hm(n.trigger.date)).toBe('8:00');
      expect(n.trigger.date.getDay()).toBe(6);
    }
  });

  it('a 22:15 Brief goes out at 21:29 the same evening', async () => {
    mockSettings.briefTime = '22:15';
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();
    const briefs = byType('eveningBrief');
    expect(briefs.length).toBeGreaterThan(0);
    for (const n of briefs) expect(hm(n.trigger.date)).toBe('21:29');
  });
});

describe('the evening check-in', () => {
  beforeEach(() => {
    mockSettings.notificationPrefs.checkin = true;
  });

  it('asks at 19:30 every evening, and the tap knows which evening', async () => {
    await syncLocalNotifications();
    const checkins = byType('eveningCheckin');
    expect(checkins.length).toBe(dailySlots(7, 19, 30));
    for (const n of checkins) {
      expect(`${n.trigger.date.getHours()}:${n.trigger.date.getMinutes()}`).toBe('19:30');
      expect(n.content.title).toBe('notifications.holo.checkin.title');
      expect(n.content.body).toBe('notifications.holo.checkin.body');
      const d = n.trigger.date;
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      expect(n.content.data).toMatchObject({ type: 'checkin', day });
    }
  });

  it('skips an evening already answered', async () => {
    mockCheckinRows = [{ day: iso(1), outcome: 'cooked' }];
    await syncLocalNotifications();
    const days = byType('eveningCheckin').map((n) => n.content.data.day);
    expect(days).not.toContain(iso(1));
    expect(days).toContain(iso(2));
  });

  it('stays silent when its switch is off', async () => {
    mockSettings.notificationPrefs.checkin = false;
    await syncLocalNotifications();
    expect(byType('eveningCheckin')).toHaveLength(0);
  });
});

describe("Holo's rhythm", () => {
  const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  it('Quiet sends nothing, whatever is switched on, and clears what was queued', async () => {
    mockSettings.notificationPrefs = { brief: true, morning: true, shopping: true, family: true, checkin: true };
    mockShoppingLists = [{ id: 'l', items: [{ id: 'u', is_checked: false }] }];
    mockAnalyticsReminder = { on: true, tip: { key: 'analytics.report.tip.waste.buyLess', params: {} }, since: iso(0) };
    mockItems = [item('milk', FIRST_BRIEF)];
    await syncLocalNotifications();
    expect(mockScheduled.length).toBeGreaterThan(0);

    mockSettings.notificationPrefs = { ...mockSettings.notificationPrefs, rhythm: 'quiet' };
    await syncLocalNotifications();
    expect(mockScheduled).toHaveLength(0);
  });

  it('Balanced, and a stored value it does not know, add no morning note', async () => {
    mockItems = [item('milk', 2)];
    await syncLocalNotifications();
    expect(byType('endsToday')).toHaveLength(0);

    mockSettings.notificationPrefs = { ...mockSettings.notificationPrefs, rhythm: 'loud' };
    await syncLocalNotifications();
    expect(byType('endsToday')).toHaveLength(0);
    expect(byType('eveningBrief').length).toBeGreaterThan(0);
  });

  it('Close sends an 08:00 note on the day an item ends, and that day nothing else', async () => {
    mockSettings.notificationPrefs = { ...mockSettings.notificationPrefs, rhythm: 'close', checkin: true };
    mockItems = [item('milk', 2), item('tomatoes', null)];
    await syncLocalNotifications();

    const notes = byType('endsToday');
    expect(notes).toHaveLength(1);
    const note = notes[0];
    expect(dayOf(note.trigger.date)).toBe(iso(2));
    expect(`${note.trigger.date.getHours()}:${note.trigger.date.getMinutes()}`).toBe('8:0');
    expect(note.content.body).toBe('notifications.holo.endsToday.one#product=milk');
    expect(note.content.data).toMatchObject({ type: 'expiry', productIds: ['id-milk'] });
    // It took the day: no Brief and no check-in that evening.
    expect(mockScheduled.filter((n) => dayOf(n.trigger.date) === iso(2))).toHaveLength(1);
  });

  it('Close names the first item and counts the rest', async () => {
    mockSettings.notificationPrefs = { ...mockSettings.notificationPrefs, rhythm: 'close' };
    mockItems = [item('milk', 3), item('cheese', 3)];
    await syncLocalNotifications();
    expect(byType('endsToday')[0].content.body).toBe('notifications.holo.endsToday.many#count=1&product=milk');
  });

  it('Close sends no note when the Brief is switched off', async () => {
    mockSettings.notificationPrefs = { ...mockSettings.notificationPrefs, rhythm: 'close', brief: false };
    mockItems = [item('milk', 2)];
    await syncLocalNotifications();
    expect(byType('endsToday')).toHaveLength(0);
  });

  it('the check-in follows the chosen time, and a time in quiet hours moves to 21:29', async () => {
    mockSettings.notificationPrefs = { ...mockSettings.notificationPrefs, checkin: true, checkinTime: '20:45' };
    await syncLocalNotifications();
    expect(byType('eveningCheckin').length).toBeGreaterThan(0);
    for (const n of byType('eveningCheckin')) expect(`${n.trigger.date.getHours()}:${n.trigger.date.getMinutes()}`).toBe('20:45');

    mockSettings.notificationPrefs = { ...mockSettings.notificationPrefs, checkinTime: '22:00' };
    await syncLocalNotifications();
    expect(byType('eveningCheckin').length).toBeGreaterThan(0);
    for (const n of byType('eveningCheckin')) expect(`${n.trigger.date.getHours()}:${n.trigger.date.getMinutes()}`).toBe('21:29');
  });

  it('reschedules when the rhythm or the check-in time changes', async () => {
    jest.useFakeTimers();
    try {
      mockItems = [item('tomatoes', null)];
      const stop = startNotificationScheduling();
      await syncLocalNotifications();
      expect(mockScheduled.length).toBeGreaterThan(0);

      mockSettings.notificationPrefs = { ...mockSettings.notificationPrefs, rhythm: 'quiet' };
      for (const listener of settingsListeners) listener();
      jest.advanceTimersByTime(3000);
      await syncLocalNotifications();
      expect(mockScheduled).toHaveLength(0);
      stop();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('one Holo notification a day', () => {
  const perDay = () => {
    const days = mockScheduled.map((n) => n.trigger.date.toDateString());
    return { total: days.length, distinct: new Set(days).size };
  };

  it('never queues two for the same day, whatever is switched on', async () => {
    mockSettings.notificationPrefs = { brief: true, morning: true, shopping: true, family: true, checkin: true };
    mockShoppingLists = [{ id: 'l', items: [{ id: 'u', is_checked: false }] }];
    mockAnalyticsReminder = { on: true, tip: { key: 'analytics.report.tip.waste.buyLess', params: {} }, since: iso(0) };
    mockItems = [item('tomatoes', null), item('milk', FIRST_BRIEF + 3)];
    await syncLocalNotifications();
    const { total, distinct } = perDay();
    expect(total).toBeGreaterThan(0);
    expect(total).toBe(distinct);
  });

  it('food about to expire comes first, then the check-in, over a dinner idea', async () => {
    mockSettings.notificationPrefs.checkin = true;
    mockItems = [item('tomatoes', null), item('milk', FIRST_BRIEF)];
    await syncLocalNotifications();
    expect(briefOn(FIRST_BRIEF).content.data.type).toBe('expiry');
    // Every other evening the check-in wins over a dinner idea.
    expect(byType('eveningBrief')).toHaveLength(1);
    expect(byType('eveningCheckin').map((n) => n.content.data.day)).not.toContain(iso(FIRST_BRIEF));
    expect(byType('eveningCheckin').length).toBeGreaterThan(0);
  });

  it('the check-in over the Saturday list, the list over the greeting', async () => {
    mockSettings.notificationPrefs = { brief: false, morning: true, shopping: true, family: true, checkin: true };
    mockShoppingLists = [{ id: 'l', items: [{ id: 'u', is_checked: false }] }];
    await syncLocalNotifications();
    // Past the check-in's seven queued evenings, the list and the greeting come back.
    const checkinDays = new Set(byType('eveningCheckin').map((n) => n.content.data.day));
    expect(checkinDays.size).toBeGreaterThan(0);
    const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    for (const n of [...byType('shoppingReminder'), ...byType('goodMorning')]) {
      expect(checkinDays.has(dayOf(n.trigger.date))).toBe(false);
      expect(n.trigger.date.getTime()).toBeGreaterThan(new Date(`${iso(6)}T23:59:59`).getTime());
    }

    mockSettings.notificationPrefs.checkin = false;
    await syncLocalNotifications();
    expect(byType('shoppingReminder').length).toBeGreaterThan(0);
    for (const n of byType('goodMorning')) expect(n.trigger.date.getDay()).not.toBe(6);
  });

  it('a day whose notification already went out gets no second one later', async () => {
    jest.useFakeTimers();
    try {
      // Monday 2 November 2026, 07:00: the greeting is queued for 08:00.
      jest.setSystemTime(new Date(2026, 10, 2, 7, 0));
      mockSettings.notificationPrefs = { brief: false, morning: true, shopping: false, family: true, checkin: false };
      await syncLocalNotifications();
      expect(byType('goodMorning')[0].trigger.date.getDate()).toBe(2);

      // 09:00, after it went out, the check-in is switched on: not tonight, from tomorrow.
      jest.setSystemTime(new Date(2026, 10, 2, 9, 0));
      mockSettings.notificationPrefs.checkin = true;
      await syncLocalNotifications();
      const days = byType('eveningCheckin').map((n) => n.content.data.day);
      expect(days).not.toContain('2026-11-02');
      expect(days).toContain('2026-11-03');

      // Without that record, tonight would have been asked.
      mockStorage.clear();
      await syncLocalNotifications();
      expect(byType('eveningCheckin').map((n) => n.content.data.day)).toContain('2026-11-02');
    } finally {
      jest.useRealTimers();
    }
  });

  it('a queued notification that was replaced before it was due does not spend the day', async () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date(2026, 10, 2, 7, 0));
      mockSettings.notificationPrefs = { brief: false, morning: true, shopping: false, family: true, checkin: false };
      await syncLocalNotifications();

      // 07:30, before 08:00: the check-in takes the day instead, and still goes out tonight at 19:30.
      jest.setSystemTime(new Date(2026, 10, 2, 7, 30));
      mockSettings.notificationPrefs.checkin = true;
      await syncLocalNotifications();
      jest.setSystemTime(new Date(2026, 10, 2, 9, 0));
      await syncLocalNotifications();
      expect(byType('eveningCheckin').map((n) => n.content.data.day)).toContain('2026-11-02');
      expect(byType('goodMorning').map((n) => n.trigger.date.getDate())).not.toContain(2);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('the Academy', () => {
  const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = (over: Record<string, unknown> = {}) => ({
    days_completed: 2,
    unlocked_day: 3,
    current_day: 3,
    done_today: false,
    next_opens_on: null,
    finished: false,
    ...over,
  });
  const open = (over: Record<string, unknown> = {}, gift: any = null) => {
    mockAcademy = { access: { academy: true }, state: { today: today(over), completions: [], gift } };
  };
  const at = (offset: number, hour: number, minute: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    d.setHours(hour, minute, 0, 0);
    return d;
  };

  it('adds nothing while Academy access is off, so the queue is what it was', async () => {
    mockItems = [item('milk', FIRST_BRIEF)];
    await syncLocalNotifications();
    const before = mockScheduled.map((n) => [n.content.data.holoType, n.trigger.date.getTime()]);
    mockAcademy = { access: { academy: false }, state: { today: today(), completions: [], gift: null } };
    mockScheduled.length = 0;
    mockStorage.clear();
    await syncLocalNotifications();
    expect(byType('academy')).toHaveLength(0);
    expect(mockScheduled.map((n) => [n.content.data.holoType, n.trigger.date.getTime()])).toEqual(before);
  });

  it('sends the lesson at the check-in time and takes the day from the check-in and the dinner idea', async () => {
    open();
    mockSettings.notificationPrefs.checkin = true;
    mockItems = [item('tomatoes', null)];
    await syncLocalNotifications();
    const lessons = byType('academy');
    expect(lessons.length).toBe(dailySlots(7, 19, 30));
    for (const n of lessons) {
      expect(`${n.trigger.date.getHours()}:${n.trigger.date.getMinutes()}`).toBe('19:30');
      expect(n.content.title).toBe('academy.notify.title');
      expect(n.content.data).toMatchObject({ type: 'academy' });
      expect(mockScheduled.filter((m) => dayOf(m.trigger.date) === dayOf(n.trigger.date))).toHaveLength(1);
    }
    expect(byType('eveningCheckin')).toHaveLength(0);
  });

  it('gives the day to food that is about to expire', async () => {
    open();
    mockItems = [item('milk', 2)];
    await syncLocalNotifications();
    const expiryDays = byType('eveningBrief').filter((n) => n.content.data.type === 'expiry').map((n) => dayOf(n.trigger.date));
    expect(expiryDays.length).toBeGreaterThan(0);
    for (const d of expiryDays) expect(byType('academy').some((n) => dayOf(n.trigger.date) === d)).toBe(false);
  });

  it('gives the day to Close\'s morning note about an item ending that day', async () => {
    open();
    mockSettings.notificationPrefs = { ...mockSettings.notificationPrefs, rhythm: 'close' };
    mockItems = [item('milk', 3)];
    await syncLocalNotifications();
    expect(byType('endsToday').map((n) => dayOf(n.trigger.date))).toEqual([iso(3)]);
    expect(byType('academy').some((n) => dayOf(n.trigger.date) === iso(3))).toBe(false);
  });

  it('says nothing in the Quiet rhythm', async () => {
    open();
    mockSettings.notificationPrefs = { ...mockSettings.notificationPrefs, rhythm: 'quiet' };
    await syncLocalNotifications();
    expect(mockScheduled).toHaveLength(0);
  });

  it('skips a day already done and a finished path', async () => {
    open({ done_today: true });
    await syncLocalNotifications();
    expect(byType('academy').some((n) => dayOf(n.trigger.date) === iso(0))).toBe(false);

    open({ finished: true, current_day: 21, days_completed: 21 });
    await syncLocalNotifications();
    expect(byType('academy')).toHaveLength(0);
  });

  it('keeps a check-in time inside the quiet hours out of them', async () => {
    open();
    mockSettings.notificationPrefs = { ...mockSettings.notificationPrefs, checkinTime: '23:00' };
    await syncLocalNotifications();
    expect(byType('academy').length).toBeGreaterThan(0);
    for (const n of byType('academy')) expect(`${n.trigger.date.getHours()}:${n.trigger.date.getMinutes()}`).toBe('21:29');
  });

  it('reminds once the day before the Chef\'s gift ends', async () => {
    const ends = at(3, 12, 0);
    open({ finished: true, current_day: 21, days_completed: 21 }, { active: true, feature_key: 'scan.barcode', expires_at: ends.toISOString() });
    await syncLocalNotifications();
    const notes = byType('academyGift');
    expect(notes).toHaveLength(1);
    expect(dayOf(notes[0].trigger.date)).toBe(iso(2));
    expect(notes[0].content.body).toBe('academy.gift.ends_tomorrow');
    expect(notes[0].content.data).toMatchObject({ type: 'academy_gift' });
  });

  it('resyncs when the day is done, and not on unrelated Academy changes', async () => {
    jest.useFakeTimers();
    try {
      open();
      const stop = startNotificationScheduling();
      expect(academyListeners).toHaveLength(1);
      const Notifications = require('expo-notifications');
      await jest.runOnlyPendingTimersAsync();
      Notifications.getAllScheduledNotificationsAsync.mockClear();

      mockAcademy = { ...mockAcademy, state: { ...mockAcademy.state, completions: [{ node_id: 'x' }] } };
      academyListeners[0]();
      await jest.runOnlyPendingTimersAsync();
      expect(Notifications.getAllScheduledNotificationsAsync).not.toHaveBeenCalled();

      open({ done_today: true });
      academyListeners[0]();
      await jest.runOnlyPendingTimersAsync();
      expect(Notifications.getAllScheduledNotificationsAsync).toHaveBeenCalled();
      stop();
      expect(academyListeners).toHaveLength(0);
    } finally {
      jest.useRealTimers();
    }
  });
});
