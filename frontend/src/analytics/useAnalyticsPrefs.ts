/**
 * What Analytics keeps on the device only (12 Oct): the Home widget's last tab,
 * the report answers for "Same as last time", the report's optional morning
 * reminder, and the "buy less" hints set from Analytics, which the shopping
 * list shows on the matching row. Nothing here reaches the server. Cleared on
 * sign-out with the other user stores, and kept on the phone for that account's
 * next sign-in (store/accountPrefsStash).
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { zustandStorage } from '@/utils/storage';
import type { AnalyticsArea, AnalyticsPeriod } from './summary';
import type { ActivityReportAnswers } from '@/health/report';

/** The Home widget's tab: the four areas, or the Activity pane (13 Oct). */
export type AnalyticsWidgetTab = AnalyticsArea | 'activity';

export type ReportGoal = 'waste' | 'spend' | 'balanced' | 'cook';
export const REPORT_GOALS: readonly ReportGoal[] = ['waste', 'spend', 'balanced', 'cook'];

export interface ReportAnswers {
  period: AnalyticsPeriod;
  /** Empty when the user skipped the question. */
  goals: ReportGoal[];
  compare: boolean;
}

/** The tip the reminder repeats, as an i18n key so it follows the app language. */
export interface ReminderTip {
  key: string;
  params?: Record<string, string | number>;
  /** Params that name a product, kept as the fridge stores them and named in the app language when the reminder is queued. */
  products?: Record<string, string>;
  /** Premium: the tip as the report worded it, used only while the app is still in `language`; otherwise `key` is. */
  text?: string;
  language?: string;
}

/** The report the reminder was turned on from; one reminder at a time. */
export type ReminderSource = 'analytics' | 'activity';

/** The report reminder repeats each morning for this many days, then stops. */
export const REMINDER_DAYS = 7;
export const REMINDER_HOUR = 8;

/** Hints older than this are dropped; a habit is judged on recent weeks. */
export const BUY_LESS_DAYS = 60;

interface PrefsState {
  widgetTab: AnalyticsWidgetTab;
  lastAnswers: ReportAnswers | null;
  /** The activity report's answers (13 Oct), kept apart from the Analytics ones. */
  lastActivityAnswers: ActivityReportAnswers | null;
  /** `since`: the day it was turned on; it repeats for REMINDER_DAYS from then. Absent `source`: set before there were two reports. */
  reminder: { on: boolean; tip: ReminderTip | null; since: string | null; source?: ReminderSource | null };
  /** Normalised product name → the day the hint was set (YYYY-MM-DD). */
  buyLess: Record<string, string>;
  setWidgetTab: (tab: AnalyticsWidgetTab) => void;
  setLastAnswers: (a: ReportAnswers) => void;
  setLastActivityAnswers: (a: ActivityReportAnswers) => void;
  setReminder: (on: boolean, tip: ReminderTip | null, source?: ReminderSource) => void;
  addBuyLess: (names: readonly string[], today?: string) => void;
  removeBuyLess: (name: string) => void;
  reset: () => void;
}

export const buyLessKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** True when the product has a live "buy less" hint. */
export function hasBuyLessHint(buyLess: Record<string, string>, name: string, now: Date = new Date()): boolean {
  const since = buyLess[buyLessKey(name)];
  if (!since) return false;
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - BUY_LESS_DAYS);
  return since >= isoDay(cutoff);
}

/**
 * Whether the reminder a report's switch stands for is still running: on,
 * turned on from that report, and inside its REMINDER_DAYS (the last one ends
 * at REMINDER_HOUR, as the queue does).
 */
export function reminderActive(reminder: PrefsState['reminder'], source: ReminderSource, now: Date = new Date()): boolean {
  if (!reminder.on || !reminder.since) return false;
  if (reminder.source && reminder.source !== source) return false;
  const [y, m, d] = reminder.since.split('-').map(Number);
  return now.getTime() <= new Date(y, (m || 1) - 1, (d || 1) + REMINDER_DAYS, REMINDER_HOUR, 0).getTime();
}

const EMPTY = { widgetTab: 'fridge' as AnalyticsWidgetTab, lastAnswers: null, lastActivityAnswers: null, reminder: { on: false, tip: null, since: null, source: null }, buyLess: {} };

export const useAnalyticsPrefs = create<PrefsState>()(
  persist(
    (set) => ({
      ...EMPTY,
      setWidgetTab: (widgetTab) => set({ widgetTab }),
      setLastAnswers: (lastAnswers) => set({ lastAnswers }),
      setLastActivityAnswers: (lastActivityAnswers) => set({ lastActivityAnswers }),
      setReminder: (on, tip, source) => set({ reminder: { on, tip: on ? tip : null, since: on ? isoDay(new Date()) : null, source: on ? source ?? null : null } }),
      addBuyLess: (names, today = isoDay(new Date())) =>
        set((s) => ({ buyLess: { ...s.buyLess, ...Object.fromEntries(names.filter((n) => n.trim()).map((n) => [buyLessKey(n), today])) } })),
      removeBuyLess: (name) =>
        set((s) => {
          const next = { ...s.buyLess };
          delete next[buyLessKey(name)];
          return { buyLess: next };
        }),
      reset: () => set({ ...EMPTY }),
    }),
    {
      name: 'holo-analytics-prefs',
      storage: zustandStorage,
      partialize: (s) => ({ widgetTab: s.widgetTab, lastAnswers: s.lastAnswers, lastActivityAnswers: s.lastActivityAnswers, reminder: s.reminder, buyLess: s.buyLess }),
    },
  ),
);
