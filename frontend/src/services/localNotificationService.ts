/**
 * Local Notification Service
 *
 * Schedules Holo's device-level notifications — the Evening Brief, the
 * good-morning greeting and the Saturday shopping reminder — as OS
 * notifications so they arrive with the app backgrounded, closed or killed.
 * Nothing here talks to a server.
 *
 * There is one notification about food per day, in the evening, when there is
 * still time to act on it: the Brief either names what is about to expire or
 * suggests a dinner, never both and never one after the other. A separate
 * daytime expiry alert used to exist and was removed — two notifications about
 * the same tomato is how an app gets muted.
 *
 * The Brief runs every day, because a product does not stop expiring on a
 * Saturday. The greeting is workday-only and off by default: it is the one
 * notification that says nothing about the user's own food.
 *
 * The Brief is data-driven, but expiry dates are known in advance, so instead
 * of waking up in the background (unreliable on iOS) the whole queue is
 * pre-computed and re-scheduled from local state on launch, on every
 * foreground, and whenever the inventory or the notification settings change.
 * Days with nothing to say get no notification at all.
 *
 * Holo sends at most one of these a day, the most useful one, and none
 * between 21:30 and 08:00: a late-evening time is sent at 21:29, a night or
 * early-morning one at 08:00 that same morning.
 */

import { AppState, Platform } from 'react-native';
import { loadNotifications } from '@/services/expoNotifications';
import i18n from '@/i18n';
import { useUserStore } from '@/store/useUserStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { translateProductNameSegments } from '@/utils/productNameTranslation';
import type { NotificationPrefs } from '@/store/useUserStore';
import { REMINDER_DAYS, REMINDER_HOUR, useAnalyticsPrefs } from '@/analytics/useAnalyticsPrefs';
import { useCheckinStore } from '@/checkin/useCheckinStore';
import { checkDue, checkItems, FRIDGE_CHECK_MIN } from '@/fridgecheck/check';
import { checkinTimeOf, dayKey } from '@/checkin/checkin';
import { STORAGE_KEYS } from '@/config/constants';
import {
  DEFAULT_CHECKIN_TIME,
  DEFAULT_RHYTHM,
  ENDS_TODAY_NOTE_TIME,
  LAST_BEFORE_QUIET,
  QUIET_FROM,
  QUIET_UNTIL,
  rhythmOf,
} from '@/services/holoRhythm';
import { useAcademyStore } from '@/academy/useAcademyStore';
import { planAcademyNotes } from '@/academy/notify';
import { useSavingsStore } from '@/savings/useSavingsStore';
import { formatMoney, weekStart } from '@/savings/savings';
import { currencyFor } from '@/utils/currencyFor';

export type HoloLocalType = 'goodMorning' | 'eveningBrief' | 'shoppingReminder' | 'analyticsTip' | 'eveningCheckin' | 'endsToday' | 'academy' | 'academyGift' | 'weeklySavings';

/**
 * Every type this service has ever scheduled. Cancelling reads from here rather
 * than from the current types, so the first sync after an update also clears
 * whatever the previous version queued — those notifications are already on the
 * device and nothing else would ever remove them.
 */
const CANCELLABLE_TYPES: string[] = [
  'goodMorning',
  'eveningBrief',
  'shoppingReminder',
  'analyticsTip',
  'eveningCheckin',
  'endsToday',
  'academy',
  'academyGift',
  'weeklySavings',
  'expiryAlerts',
  'mealSuggestions',
];

const MORNING_VARIANTS = 12;
const DINNER_VARIANTS = 3;

/**
 * How far ahead each type is queued. iOS silently drops anything past 64
 * pending local notifications, so the horizons stay well under it: at most
 * 9 greetings once weekends are skipped, plus 7 daily Briefs. The cost is that
 * a user who does not open the app for that long stops receiving notifications
 * until they do.
 *
 * The greeting horizon matches the variant pool, so no line is ever repeated
 * inside a single queued window.
 */
const GREETING_HORIZON_DAYS = MORNING_VARIANTS;
const BRIEF_HORIZON_DAYS = 7;
/** Saturdays, not days: the reminder is weekly. */
const SHOPPING_HORIZON_WEEKS = 4;

/** Used when no preference has loaded yet, and when a stored value is unusable. */
const FALLBACK_PREFS: NotificationPrefs = {
  brief: true,
  morning: false,
  shopping: true,
  family: true,
  checkin: true,
  rhythm: DEFAULT_RHYTHM,
  checkinTime: DEFAULT_CHECKIN_TIME,
};
const FALLBACK_BRIEF_TIME = { hour: 17, minute: 30 };
const FALLBACK_MORNING_TIME = { hour: 8, minute: 0 };
const FALLBACK_SHOPPING_TIME = { hour: 10, minute: 0 };

const ANDROID_CHANNEL_ID = 'default';

/** Marks a scheduled notification as ours so we never cancel someone else's. */
const HOLO_LOCAL_FLAG = 'holoLocal';

/* ---------- date helpers ---------- */

function atLocalTime(dayOffset: number, hour: number, minute: number): Date {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date;
}

/**
 * Days since the epoch in local terms. Used to pick copy variants: because it
 * is derived from the calendar day rather than from scheduling order, a given
 * day always gets the same line even when the queue is rebuilt several times.
 */
function localDayNumber(date: Date): number {
  return Math.floor((date.getTime() - date.getTimezoneOffset() * 60_000) / 86_400_000);
}

function startOfLocalDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/** Parses `YYYY-MM-DD` (or a full ISO string) as local midnight, not UTC. */
function parseExpiryDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

function daysApart(from: Date, to: Date): number {
  return Math.round((startOfLocalDay(to).getTime() - startOfLocalDay(from).getTime()) / 86_400_000);
}

/** Monday to Friday. Saturday and Sunday are left quiet. */
function isWorkday(date: Date): boolean {
  const day = date.getDay();
  return day >= 1 && day <= 5;
}

const SATURDAY = 6;

/* ---------- quiet hours and the daily limit ---------- */

/**
 * Nothing is sent between 21:30 and 08:00. A time from 21:30 to midnight is
 * sent at 21:29 that evening; a time after midnight and before 08:00 is sent
 * at 08:00 that same morning, never the evening before.
 */
export function outOfQuietHours(date: Date): Date {
  const minutes = date.getHours() * 60 + date.getMinutes();
  const moved = new Date(date);
  if (minutes >= QUIET_FROM.hour * 60 + QUIET_FROM.minute) moved.setHours(LAST_BEFORE_QUIET.hour, LAST_BEFORE_QUIET.minute, 0, 0);
  else if (minutes < QUIET_UNTIL.hour * 60 + QUIET_UNTIL.minute) moved.setHours(QUIET_UNTIL.hour, QUIET_UNTIL.minute, 0, 0);
  return moved;
}

/**
 * Which notification a day keeps when several want it, lowest first: Close's
 * morning note about an item ending that day, food about to expire, the
 * Academy's lesson or gift line, then the evening check-in, the Saturday list,
 * the report's tip, a dinner idea, and the morning greeting last.
 */
function dailyRank(plan: PlannedNotification): number {
  switch (plan.holoType) {
    case 'endsToday':
      return -1;
    case 'eveningBrief':
      return plan.data?.type === 'expiry' ? 0 : 4;
    case 'academy':
    case 'academyGift':
      return 0.5;
    case 'weeklySavings':
      return 0.8;
    case 'eveningCheckin':
      // A dish picked with "Cook this" that day (14 Dec 2026): the question keeps the fridge true,
      // so it outranks the expiry Brief and the Academy line; Close's morning note still comes first.
      return plan.data?.dish ? -0.5 : 1;
    case 'shoppingReminder':
      return 2;
    case 'analyticsTip':
      return 3;
    default:
      return 5;
  }
}

/** One notification per local day, the best-ranked; days in `spent` get none. */
export function onePerDay(plans: readonly PlannedNotification[], spent: ReadonlySet<string> = new Set()): PlannedNotification[] {
  const best = new Map<string, PlannedNotification>();
  for (const plan of plans) {
    const day = dayKey(plan.date);
    if (spent.has(day)) continue;
    const current = best.get(day);
    const better =
      !current ||
      dailyRank(plan) < dailyRank(current) ||
      (dailyRank(plan) === dailyRank(current) && plan.date.getTime() < current.date.getTime());
    if (better) best.set(day, plan);
  }
  return [...best.values()].sort((a, b) => a.date.getTime() - b.date.getTime());
}

/**
 * When each day's notification is due, kept on the device: the queue only
 * sees what is still ahead, so without it a day whose greeting already went
 * out at 08:00 could get the evening check-in as a second one.
 */
type DueByDay = Record<string, number>;

function deviceStorage() {
  const { getStorage } = require('@/utils/storage');
  return getStorage();
}

async function readDueByDay(): Promise<DueByDay> {
  try {
    const raw = await deviceStorage().getItem(STORAGE_KEYS.HOLO_LOCAL_DUE_BY_DAY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? (parsed as DueByDay) : {};
  } catch {
    return {};
  }
}

async function writeDueByDay(next: DueByDay, previous: DueByDay): Promise<void> {
  if (JSON.stringify(next) === JSON.stringify(previous)) return;
  try {
    await deviceStorage().setItem(STORAGE_KEYS.HOLO_LOCAL_DUE_BY_DAY, JSON.stringify(next));
  } catch {
    // Unwritable storage only loosens the limit for the rest of today.
  }
}

/** Today's entry if it is already due (so it went out); anything still ahead is forgotten. */
function sentSoFar(due: DueByDay, now: number): DueByDay {
  const today = dayKey(new Date(now));
  return due[today] !== undefined && due[today] <= now ? { [today]: due[today] } : {};
}

/* ---------- permissions ---------- */

export type NotificationPermissionStatus = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionStatus> {
  if (Platform.OS === 'web') return 'unsupported';
  const Notifications = loadNotifications();
  if (!Notifications) return 'unsupported';
  try {
    const { status, canAskAgain } = await Notifications.getPermissionsAsync();
    if (status === 'granted') return 'granted';
    if (status === 'undetermined' || canAskAgain) return 'undetermined';
    return 'denied';
  } catch {
    return 'unsupported';
  }
}

/**
 * Resolves the permission we need to schedule anything. Only prompts when the
 * caller asks for it (a user turning a switch on), never on a silent re-sync.
 */
async function ensurePermission(requestIfNeeded: boolean): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const Notifications = loadNotifications();
  if (!Notifications) return false;
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.status === 'granted') return true;
    if (!requestIfNeeded || current.canAskAgain === false) return false;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  const Notifications = loadNotifications();
  if (!Notifications) return;
  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'Default',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#32C0B5',
    });
  } catch {
    // A channel that cannot be created just means no local notifications.
  }
}

/* ---------- scheduling primitives ---------- */

interface PlannedNotification {
  holoType: HoloLocalType;
  title: string;
  body: string;
  date: Date;
  data?: Record<string, unknown>;
}

async function schedule(plan: PlannedNotification): Promise<void> {
  const Notifications = loadNotifications();
  if (!Notifications) return;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: plan.title,
        body: plan.body,
        data: { [HOLO_LOCAL_FLAG]: true, holoType: plan.holoType, ...plan.data },
        ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: plan.date,
        ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
      },
    });
  } catch (error) {
    console.log('[LocalNotifications] Could not schedule:', (error as Error).message);
  }
}

async function cancelTypes(types: string[]): Promise<void> {
  if (types.length === 0) return;
  if (Platform.OS === 'web') return;
  const Notifications = loadNotifications();
  if (!Notifications) return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((entry) => {
          const data = entry.content?.data as Record<string, unknown> | undefined;
          return data?.[HOLO_LOCAL_FLAG] === true && types.includes(data.holoType as string);
        })
        .map((entry) => Notifications.cancelScheduledNotificationAsync(entry.identifier).catch(() => {})),
    );
  } catch {
    // Nothing scheduled, or the module is unavailable — either way, nothing to do.
  }
}

/** Cancels every notification this service owns, leaving push and others alone. */
export async function cancelAllHoloLocalNotifications(): Promise<void> {
  await cancelTypes(CANCELLABLE_TYPES);
}

/* ---------- settings ---------- */

/**
 * Merged over the defaults so a preference stored before a type existed still
 * resolves that type rather than reading undefined and silently going quiet.
 */
function resolvePrefs(raw: Partial<NotificationPrefs> | null | undefined): NotificationPrefs {
  return { ...FALLBACK_PREFS, ...(raw ?? {}) };
}

/**
 * Reads a stored local wall-clock time. Anything unparseable falls back
 * rather than throwing: a bad value in one column should not cost the user
 * every notification.
 */
function parseLocalTime(
  value: string | null | undefined,
  fallback: { hour: number; minute: number },
): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec((value ?? '').trim());
  if (!match) return fallback;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return fallback;
  return { hour, minute };
}

/* ---------- copy ---------- */

/**
 * A product's name in the reader's language, falling back to the name as it was
 * stored. A dictionary miss reads better in the wrong language than not at all,
 * and a lookup that throws must not cost the user the whole queue: everything
 * below this line is planned in one pass.
 */
function productLabel(name: string): string {
  try {
    return translateProductNameSegments(name);
  } catch {
    return name;
  }
}

function variant(
  prefix: string,
  dayNumber: number,
  poolSize: number,
  params?: Record<string, unknown>,
): string {
  const index = ((dayNumber % poolSize) + poolSize) % poolSize;
  return i18n.t(`${prefix}.v${index + 1}`, params);
}

/* ---------- per-type planners ---------- */

function planMorningGreetings(): PlannedNotification[] {
  const prefix = 'notifications.holo.morning';
  const { settings } = useUserStore.getState();
  const { hour, minute } = parseLocalTime(settings?.morningTime, FALLBACK_MORNING_TIME);
  const now = Date.now();

  const plans: PlannedNotification[] = [];
  for (let offset = 0; offset < GREETING_HORIZON_DAYS; offset += 1) {
    const date = atLocalTime(offset, hour, minute);
    if (date.getTime() <= now || !isWorkday(date)) continue;
    plans.push({
      holoType: 'goodMorning',
      title: i18n.t(`${prefix}.title`),
      body: variant(prefix, localDayNumber(date), MORNING_VARIANTS),
      date,
    });
  }
  return plans;
}

/**
 * The one notification Holo sends about food, once a day in the evening. It
 * says whichever of these is most worth saying, and only one of them:
 *
 *   1. something expires today — tonight is the last chance to cook it
 *   2. something expires inside the user's warning window
 *   3. nothing is expiring, but there is food to suggest a dinner from
 *   4. nothing at all — no notification for that day
 *
 * A day with nothing to say is left silent rather than filled.
 */
function planEveningBrief(): PlannedNotification[] {
  const { settings } = useUserStore.getState();
  const windowDays = settings?.daysBeforeExpiry ?? 2;
  const { hour, minute } = parseLocalTime(settings?.briefTime, FALLBACK_BRIEF_TIME);
  const items = useInventoryStore.getState().items ?? [];
  const now = Date.now();

  const named = items.filter((item) => !!item.name?.trim());
  if (named.length === 0) return [];

  const plans: PlannedNotification[] = [];
  for (let offset = 0; offset < BRIEF_HORIZON_DAYS; offset += 1) {
    const date = atLocalTime(offset, hour, minute);
    // Every day, weekends included: food does not keep office hours.
    if (date.getTime() <= now) continue;

    const plan = briefForDay(date, named, windowDays);
    if (plan) plans.push(plan);
  }
  return plans;
}

function briefForDay(
  date: Date,
  named: { id: string; name: string; expiration_date: string | null }[],
  windowDays: number,
): PlannedNotification | null {
  const title = i18n.t('notifications.holo.brief.title');

  // Products inside the warning window on that day, soonest first. Already
  // expired ones are left out — the Brief is about cooking something in time.
  const inWindow = named
    .map((item) => {
      const expiry = parseExpiryDate(item.expiration_date);
      return expiry ? { item, remaining: daysApart(date, expiry) } : null;
    })
    .filter((entry): entry is { item: typeof named[number]; remaining: number } => {
      return entry !== null && entry.remaining >= 0 && entry.remaining <= windowDays;
    })
    .sort((a, b) => a.remaining - b.remaining);

  if (inWindow.length > 0) {
    // The soonest product is the one worth naming; the rest become a count, so
    // the notification stays one readable line however full the fridge is.
    const featured = inWindow[0];
    const product = productLabel(featured.item.name);
    const data = {
      type: 'expiry',
      productIds: inWindow.map((entry) => entry.item.id).filter(Boolean),
    };

    if (featured.remaining === 0) {
      return { holoType: 'eveningBrief', title, body: i18n.t('notifications.holo.brief.today', { product }), date, data };
    }
    if (inWindow.length === 1) {
      return { holoType: 'eveningBrief', title, body: i18n.t('notifications.holo.brief.one', { product }), date, data };
    }
    return {
      holoType: 'eveningBrief',
      title,
      body: i18n.t('notifications.holo.brief.many', { product, count: inWindow.length - 1 }),
      date,
      data,
    };
  }

  // Nothing is expiring, so the Brief becomes a dinner suggestion grounded in
  // something the user actually has.
  const dayNumber = localDayNumber(date);
  const item = named[((dayNumber % named.length) + named.length) % named.length];
  if (!item) return null;

  return {
    holoType: 'eveningBrief',
    title,
    body: variant('notifications.holo.meal.dinner', dayNumber, DINNER_VARIANTS, {
      product: productLabel(item.name),
    }),
    date,
    data: { type: 'dinner' },
  };
}

/**
 * The Saturday nudge to look at the shopping list before the weekend.
 *
 * Queued on the device rather than sent from a server, which is what lets the
 * user pick the hour: one weekly server pass is a single instant worldwide, so
 * it was breakfast for some users and mid-afternoon for others.
 *
 * A list with nothing left to buy earns no reminder. That is read when the
 * queue is built rather than when the reminder fires — the same trade the
 * Brief makes with the fridge — and the queue is rebuilt on every foreground.
 */
function planShoppingReminders(): PlannedNotification[] {
  const { settings } = useUserStore.getState();
  const { hour, minute } = parseLocalTime(settings?.shoppingTime, FALLBACK_SHOPPING_TIME);

  const unchecked = (useShoppingListStore.getState().lists ?? []).reduce(
    (total, list) => total + (list.items ?? []).filter((item) => !item.is_checked).length,
    0,
  );
  if (unchecked === 0) return [];

  const title = i18n.t('notifications.holo.shopping.title');
  const body = i18n.t('notifications.holo.shopping.body');
  const now = Date.now();

  const plans: PlannedNotification[] = [];
  for (let offset = 0; offset <= 7 * SHOPPING_HORIZON_WEEKS; offset += 1) {
    if (plans.length >= SHOPPING_HORIZON_WEEKS) break;
    const date = atLocalTime(offset, hour, minute);
    if (date.getDay() !== SATURDAY || date.getTime() <= now) continue;
    plans.push({
      holoType: 'shoppingReminder',
      title,
      body,
      date,
      data: { uncheckedCount: unchecked },
    });
  }
  return plans;
}

/**
 * The reports' opt-in reminder (12 Oct): its tip at 8:00 each morning for a
 * week from the day it was turned on, then nothing. The tip is stored as an
 * i18n key, and a product it names as the fridge stores it, so every rebuild
 * writes it in the app language of that moment.
 */
function planAnalyticsReminder(): PlannedNotification[] {
  const { on, tip, since, source } = useAnalyticsPrefs.getState().reminder;
  if (!on || !tip || !since) return [];
  const products = Object.fromEntries(Object.entries(tip.products ?? {}).map(([param, name]) => [param, productLabel(name)]));
  const worded = tip.text?.trim() && tip.language && tip.language === i18n.language ? tip.text.trim() : null;
  const body = worded ?? i18n.t(tip.key, { ...tip.params, ...products });
  const [y, m, d] = since.split('-').map(Number);
  const end = new Date(y, (m || 1) - 1, (d || 1) + REMINDER_DAYS, REMINDER_HOUR, 0).getTime();
  const now = Date.now();
  const plans: PlannedNotification[] = [];
  for (let offset = 0; offset <= REMINDER_DAYS; offset += 1) {
    const date = atLocalTime(offset, REMINDER_HOUR, 0);
    if (date.getTime() <= now || date.getTime() > end) continue;
    plans.push({ holoType: 'analyticsTip', title: i18n.t('notifications.holo.analytics.title'), body, date, data: { type: 'analytics', source: source ?? 'analytics' } });
  }
  return plans;
}

/**
 * "How did tonight go?" at the check-in time (19:30 unless the user picked
 * another) every evening for the Brief's horizon, except evenings already
 * answered. The tap opens the check-in sheet for that evening.
 */
/** The title of the dish "Cook this" picked for that evening, if any. Lazy, like the fridge check: no storage in this graph. */
function plannedDishFor(day: string): string | null {
  try {
    const { usePlannedDish } = require('@/recipes/plannedDish') as typeof import('@/recipes/plannedDish');
    const dish = usePlannedDish.getState().dish;
    return dish && dish.day === day ? dish.title : null;
  } catch {
    return null;
  }
}

function planEveningCheckins(prefs: NotificationPrefs): PlannedNotification[] {
  const rows = useCheckinStore.getState().rows ?? [];
  const { hour, minute } = checkinTimeOf(prefs.checkinTime);
  const now = Date.now();
  const plans: PlannedNotification[] = [];
  for (let offset = 0; offset < BRIEF_HORIZON_DAYS; offset += 1) {
    const date = atLocalTime(offset, hour, minute);
    const day = dayKey(date);
    if (date.getTime() <= now || rows.some((r) => r.day === day)) continue;
    // Tonight's dish from Cook now (14 Dec 2026) is named, so the question is about something real.
    const dish = plannedDishFor(day);
    plans.push({
      holoType: 'eveningCheckin',
      title: i18n.t('notifications.holo.checkin.title'),
      body: dish ? i18n.t('checkin.dish.push', { title: dish }) : i18n.t('notifications.holo.checkin.body'),
      date,
      data: dish ? { type: 'checkin', day, dish: true } : { type: 'checkin', day },
    });
  }
  return plans;
}

/**
 * Close's morning note: at 08:00 on a day something in the fridge ends that
 * day, naming the product (and counting the rest). It outranks everything, so
 * it is that day's one notification and the evening says nothing more.
 */
function planEndsTodayNotes(): PlannedNotification[] {
  const items = (useInventoryStore.getState().items ?? []).filter((item) => !!item.name?.trim());
  if (items.length === 0) return [];
  const title = i18n.t('notifications.holo.brief.title');
  const now = Date.now();
  const plans: PlannedNotification[] = [];
  for (let offset = 0; offset < BRIEF_HORIZON_DAYS; offset += 1) {
    const date = atLocalTime(offset, ENDS_TODAY_NOTE_TIME.hour, ENDS_TODAY_NOTE_TIME.minute);
    if (date.getTime() <= now) continue;
    const ending = items.filter((item) => {
      const expiry = parseExpiryDate(item.expiration_date);
      return expiry !== null && daysApart(date, expiry) === 0;
    });
    if (ending.length === 0) continue;
    const product = productLabel(ending[0].name);
    const body =
      ending.length === 1
        ? i18n.t('notifications.holo.endsToday.one', { product })
        : i18n.t('notifications.holo.endsToday.many', { product, count: ending.length - 1 });
    plans.push({
      holoType: 'endsToday',
      title,
      body,
      date,
      data: { type: 'expiry', productIds: ending.map((item) => item.id).filter(Boolean) },
    });
  }
  return plans;
}

/** The Academy's line for each day, at the check-in time; none without Academy access. */
function planAcademy(prefs: NotificationPrefs): PlannedNotification[] {
  const academy = useAcademyStore.getState();
  return planAcademyNotes({
    access: academy.access?.academy === true,
    state: academy.state,
    checkin: checkinTimeOf(prefs.checkinTime),
    horizonDays: BRIEF_HORIZON_DAYS,
    items: useInventoryStore.getState().items ?? [],
    label: productLabel,
    t: (key, params) => i18n.t(key, params),
  });
}

/** Sunday at this local time: the week's savings in one line (Home H3). */
const WEEKLY_SAVINGS_TIME = { hour: 19, minute: 0 };
const SUNDAY = 0;

/** The app currency, as Home's savings use it. */
function savingsCurrency(): string {
  const settings = useUserStore.getState().settings;
  return currencyFor(settings?.currency?.code, settings?.language || i18n.language, settings?.country);
}

/**
 * "9.40€ saved this week. 4 items rescued." on Sunday at 19:00, only when the
 * week so far has a rescue with a value. The figure is the week up to the last
 * rebuild; every rescue in the app rebuilds the queue (savings refresh), so it
 * is current. An estimated figure keeps its "≈". Under the Brief's switch: it
 * is about the same food.
 */
function planWeeklySavings(): PlannedNotification[] {
  const { week, weekOf, status, currency } = useSavingsStore.getState();
  const now = Date.now();
  for (let offset = 0; offset < 7; offset += 1) {
    const date = atLocalTime(offset, WEEKLY_SAVINGS_TIME.hour, WEEKLY_SAVINGS_TIME.minute);
    if (date.getDay() !== SUNDAY || date.getTime() <= now) continue;
    // The fridge check (14 Dec 2026) rides on the same Sunday line: one notification, not two.
    const check = fridgeCheckDueOn(date);
    const data = { type: check ? 'fridge_check' : 'savings' };
    const title = i18n.t('notifications.holo.savings.title');
    const hasSavings = status === 'ready' && !!week && !!currency && week.count > 0 && week.total > 0 && weekStart(date).getTime() === weekOf;
    if (hasSavings) {
      const money = formatMoney(week!.total, currency!, { whole: false });
      const amount = week!.estimated ? i18n.t('common.approx', { amount: money }) : money;
      const body = i18n.t('notifications.holo.savings.body', { amount, count: week!.count });
      return [{ holoType: 'weeklySavings', title, body: check ? `${body} ${i18n.t('notifications.holo.fridgeCheck.after_savings')}` : body, date, data }];
    }
    if (check) return [{ holoType: 'weeklySavings', title, body: i18n.t('notifications.holo.fridgeCheck.body'), date, data }];
    return [];
  }
  return [];
}

/**
 * Reached lazily, like the check-in store's database: an eager import would put
 * the device storage module in this service's graph.
 */
function fridgeCheckStore(): typeof import('@/fridgecheck/useFridgeCheckStore').useFridgeCheckStore {
  return require('@/fridgecheck/useFridgeCheckStore').useFridgeCheckStore;
}

/** Whether Sunday's fridge check is still open for that day, with enough products to check. */
function fridgeCheckDueOn(date: Date): boolean {
  try {
    const { doneWeek, hiddenWeek, lastDoneAt } = fridgeCheckStore().getState();
    // The × hides the card for one day only; it does not silence next Sunday.
    if (!checkDue({ doneWeek, hiddenWeek, lastDoneAt, hiddenUntil: null }, date)) return false;
    return checkItems(useInventoryStore.getState().items ?? [], date).length >= FRIDGE_CHECK_MIN;
  } catch {
    // No device storage (tests, a broken install): the Sunday line stays about savings only.
    return false;
  }
}

/* ---------- orchestration ---------- */

/**
 * Rebuilds run one at a time: a foreground event and a toggle tap can land
 * together, and interleaving cancel/schedule passes would leave duplicates.
 */
let pending: Promise<void> = Promise.resolve();

/** The plans of the last completed pass; in memory only, so a cold start always rebuilds. */
let lastScheduledKey: string | null = null;

function plansKey(plans: PlannedNotification[]): string {
  return JSON.stringify(plans.map((p) => [p.holoType, p.date.getTime(), p.title, p.body, p.data ?? null]));
}

async function pendingHoloCount(): Promise<number> {
  const Notifications = loadNotifications();
  if (!Notifications) return -1;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    return scheduled.filter((entry) => {
      const data = entry.content?.data as Record<string, unknown> | undefined;
      return data?.[HOLO_LOCAL_FLAG] === true && CANCELLABLE_TYPES.includes(data.holoType as string);
    }).length;
  } catch {
    return -1;
  }
}

async function rebuild(requestPermission: boolean): Promise<void> {
  if (Platform.OS === 'web') return;

  const { settings } = useUserStore.getState();

  const due = await readDueByDay();
  const now = Date.now();
  const sent = sentSoFar(due, now);

  if (!settings?.notificationsEnabled) {
    lastScheduledKey = null;
    await cancelAllHoloLocalNotifications();
    await writeDueByDay(sent, due);
    return;
  }

  const granted = await ensurePermission(requestPermission);
  if (!granted) {
    lastScheduledKey = null;
    await cancelAllHoloLocalNotifications();
    await writeDueByDay(sent, due);
    return;
  }

  await ensureAndroidChannel();

  // The week's savings for Sunday's line; a failed read only leaves that line out.
  try {
    await useSavingsStore.getState().load(savingsCurrency());
  } catch {}

  // Each type is gated on its own switch. The master switch above has already
  // decided that notifications happen at all, and the rhythm how many: none on
  // Quiet, and Close adds the morning note (under the Brief's switch, since it
  // is about the same food).
  const prefs = resolvePrefs(settings?.notificationPrefs);
  const rhythm = rhythmOf(prefs);
  const wanted = (
    rhythm === 'quiet'
      ? []
      : [
          ...(prefs.morning ? planMorningGreetings() : []),
          ...(prefs.brief ? planEveningBrief() : []),
          ...(prefs.shopping ? planShoppingReminders() : []),
          ...(prefs.checkin ? planEveningCheckins(prefs) : []),
          ...(rhythm === 'close' && prefs.brief ? planEndsTodayNotes() : []),
          ...(prefs.brief ? planWeeklySavings() : []),
          ...planAcademy(prefs),
          ...planAnalyticsReminder(),
        ]
  )
    .map((plan) => ({ ...plan, date: outOfQuietHours(plan.date) }))
    .filter((plan) => plan.date.getTime() > now);
  const plans = onePerDay(wanted, new Set(Object.keys(sent)));

  const nextDue: DueByDay = { ...sent };
  for (const plan of plans) nextDue[dayKey(plan.date)] = plan.date.getTime();

  // Most foregrounds change nothing: the same plans as the last pass, all still
  // pending on the device. Cancelling and re-queueing them is then pure work.
  const key = plansKey(plans);
  if (key === lastScheduledKey && (await pendingHoloCount()) === plans.length) {
    await writeDueByDay(nextDue, due);
    return;
  }

  lastScheduledKey = null;
  await cancelAllHoloLocalNotifications();
  for (const plan of plans) {
    await schedule(plan);
  }
  lastScheduledKey = key;
  await writeDueByDay(nextDue, due);
}

/**
 * Recomputes the entire local notification queue from current settings and
 * inventory. Safe to call often — it is idempotent and never throws.
 *
 * @param options.requestPermission prompt for permission when it has not been
 * granted yet. Pass true only in response to a user action.
 */
export function syncLocalNotifications(options?: { requestPermission?: boolean }): Promise<void> {
  const requestPermission = options?.requestPermission === true;
  pending = pending
    .catch(() => {})
    .then(() => rebuild(requestPermission))
    .catch((error) => {
      console.log('[LocalNotifications] Sync failed:', (error as Error).message);
    });
  return pending;
}

/** Bulk adds and scans rewrite the inventory several times in a row. */
const INVENTORY_SETTLE_MS = 3000;

/** Identity of the settings the queue is derived from, for change detection. */
function notificationSettingsKey(): string {
  const { settings } = useUserStore.getState();
  const prefs = resolvePrefs(settings?.notificationPrefs);
  return [
    prefs.brief,
    prefs.morning,
    prefs.shopping,
    prefs.checkin,
    prefs.rhythm,
    prefs.checkinTime,
    settings?.briefTime,
    settings?.morningTime,
    settings?.shoppingTime,
    settings?.daysBeforeExpiry,
  ].join('|');
}

/**
 * Keeps the queue in step with the app for as long as it is running: tops it up
 * on every foreground, rebuilds it when the fridge changes (a product added just
 * before the app is killed still gets into the Brief), rebuilds it when a
 * notification switch or the Brief's time changes, and re-renders it when the
 * user switches language.
 *
 * Returns a teardown function.
 */
export function startNotificationScheduling(): () => void {
  syncLocalNotifications();

  const appStateSub = AppState.addEventListener('change', (nextState) => {
    if (nextState === 'active') syncLocalNotifications();
  });

  // Shared by both subscriptions: a bulk add rewrites the inventory several
  // times in a row, and a time picker emits a value per scroll tick, so both
  // want the same "wait until it settles" treatment.
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  const resyncWhenSettled = () => {
    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = setTimeout(() => syncLocalNotifications(), INVENTORY_SETTLE_MS);
  };

  let lastItems = useInventoryStore.getState().items;
  const unsubscribeInventory = useInventoryStore.subscribe((state) => {
    if (state.items === lastItems) return;
    lastItems = state.items;
    resyncWhenSettled();
  });

  let lastSettingsKey = notificationSettingsKey();
  const unsubscribeSettings = useUserStore.subscribe(() => {
    const key = notificationSettingsKey();
    if (key === lastSettingsKey) return;
    lastSettingsKey = key;
    resyncWhenSettled();
  });

  // An evening answered in the app, or on another device, drops its 19:30 question.
  let lastCheckins = useCheckinStore.getState().rows;
  const unsubscribeCheckins = useCheckinStore.subscribe((state) => {
    if (state.rows === lastCheckins) return;
    lastCheckins = state.rows;
    resyncWhenSettled();
  });

  // A node done today drops today's Academy line; a claimed gift adds its line for the day before it ends.
  const academyKey = () => {
    const { access, state } = useAcademyStore.getState();
    return [access?.academy, state?.today.current_day, state?.today.done_today, state?.today.finished, state?.gift?.expires_at].join('|');
  };
  let lastAcademy = academyKey();
  const unsubscribeAcademy = useAcademyStore.subscribe(() => {
    const key = academyKey();
    if (key === lastAcademy) return;
    lastAcademy = key;
    resyncWhenSettled();
  });

  // A rescue changes the week's figure: Sunday's line follows.
  let lastWeek = useSavingsStore.getState().week;
  const unsubscribeSavings = useSavingsStore.subscribe((state) => {
    if (state.week === lastWeek) return;
    lastWeek = state.week;
    resyncWhenSettled();
  });

  // A finished or hidden fridge check takes Sunday's question off the line.
  let unsubscribeFridgeCheck = () => {};
  try {
    const checkStore = fridgeCheckStore();
    let lastCheck = checkStore.getState().lastDoneAt;
    unsubscribeFridgeCheck = checkStore.subscribe((state) => {
      if (state.lastDoneAt === lastCheck) return;
      lastCheck = state.lastDoneAt;
      resyncWhenSettled();
    });
  } catch {
    // No device storage: nothing to follow.
  }

  // "Cook this" names tonight's dish in the 19:30 question.
  let unsubscribePlanned = () => {};
  try {
    const { usePlannedDish } = require('@/recipes/plannedDish') as typeof import('@/recipes/plannedDish');
    let lastDish = usePlannedDish.getState().dish;
    unsubscribePlanned = usePlannedDish.subscribe((state) => {
      if (state.dish === lastDish) return;
      lastDish = state.dish;
      resyncWhenSettled();
    });
  } catch {
    // No device storage: nothing to follow.
  }

  const onLanguageChanged = () => syncLocalNotifications();
  i18n.on('languageChanged', onLanguageChanged);

  return () => {
    appStateSub.remove();
    unsubscribeInventory();
    unsubscribeSettings();
    unsubscribeCheckins();
    unsubscribeAcademy();
    unsubscribeSavings();
    unsubscribeFridgeCheck();
    unsubscribePlanned();
    i18n.off('languageChanged', onLanguageChanged);
    if (settleTimer) clearTimeout(settleTimer);
  };
}
