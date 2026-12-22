/**
 * "Almost used" notices from the server, as Holo toasts.
 *
 * A successful response may carry `X-Holo-Limit-Notice` (backend
 * utils/limitNotices.ts): the month's AI limit is almost used, or a daily
 * allowance is almost or fully used. Each is shown once per period — once a
 * month for the AI limit, once a day per feature and level — and remembered
 * across restarts, so a user scanning a full shop is told once, not forty times.
 *
 * The copy names when the allowance renews and never an amount.
 *
 * Shown a moment after the response, so the action's own confirmation toast
 * plays first rather than being replaced by the notice.
 */

import i18n from '@/i18n';
import { holoToast } from '@/store/useHoloToastStore';
import { dailyUsedMessage, getFeatureLabel } from './limitErrorToast';
import { dailyRenewalTime, monthlyRenewalDate } from './limitRenewal';

export const LIMIT_NOTICE_HEADER = 'x-holo-limit-notice';
export const NOTICE_DELAY_MS = 2400;

export type LimitNotice =
  | { kind: 'budget_near' }
  | { kind: 'daily_near' | 'daily_used'; featureKey: string };

const STORAGE_KEY = 'holo.limitNotices.v1';

/** Most urgent first: when one response carries several, only one toast fits. */
const PRIORITY: Record<LimitNotice['kind'], number> = { daily_used: 0, daily_near: 1, budget_near: 2 };

export function parseLimitNotices(header: string | null | undefined): LimitNotice[] {
  if (!header) return [];
  const notices: LimitNotice[] = [];
  for (const raw of header.split(',')) {
    const token = raw.trim();
    if (token === 'budget_near') {
      notices.push({ kind: 'budget_near' });
      continue;
    }
    const match = /^(daily_near|daily_used):([a-z0-9_.]+)$/.exec(token);
    if (match) notices.push({ kind: match[1] as 'daily_near' | 'daily_used', featureKey: match[2] });
  }
  return notices;
}

/** The UTC day or month the notice belongs to, matching the server's counters. */
function noticeKey(notice: LimitNotice, now: Date): string {
  const day = now.toISOString().slice(0, 10);
  return notice.kind === 'budget_near'
    ? `budget_near:${day.slice(0, 7)}`
    : `${notice.kind}:${notice.featureKey}:${day}`;
}

type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

/**
 * Read lazily: the api client imports this module, and loading the native
 * storage module at import time breaks every suite that loads the client.
 * Without storage, notices are still once per period for this session.
 */
function storage(): Storage | null {
  try {
    return require('@react-native-async-storage/async-storage').default as Storage;
  } catch {
    return null;
  }
}

let shownLoad: Promise<Set<string>> | null = null;

function loadShown(now: Date): Promise<Set<string>> {
  if (!shownLoad) {
    const day = now.toISOString().slice(0, 10);
    const month = day.slice(0, 7);
    shownLoad = Promise.resolve()
      .then(() => storage()?.getItem(STORAGE_KEY) ?? null)
      .then((raw) => {
        const keys: unknown = raw ? JSON.parse(raw) : [];
        return new Set(
          (Array.isArray(keys) ? keys : []).filter(
            (key): key is string =>
              typeof key === 'string' && (key.endsWith(`:${day}`) || key.endsWith(`:${month}`)),
          ),
        );
      })
      .catch(() => new Set<string>());
  }
  return shownLoad;
}

function show(notice: LimitNotice): void {
  if (notice.kind === 'budget_near') {
    holoToast.info(
      i18n.t('holoToast.limits.budgetNear', {
        date: monthlyRenewalDate(),
        defaultValue: "This month's AI limit is almost used up and renews on {{date}}.",
      }),
      { title: i18n.t('holoToast.limits.nearTitle', 'Almost at your limit') },
    );
    return;
  }

  const label = getFeatureLabel(notice.featureKey);
  if (notice.kind === 'daily_used') {
    holoToast.info(dailyUsedMessage(label), {
      title: i18n.t('holoToast.limits.usageTitle', 'Limit reached'),
    });
    return;
  }

  const time = dailyRenewalTime();
  holoToast.info(
    label
      ? i18n.t('holoToast.limits.dailyNear', {
          feature: label,
          time,
          defaultValue: "Today's {{feature}} are almost used up and renew at {{time}}.",
        })
      : i18n.t('holoToast.limits.dailyNearGeneric', {
          time,
          defaultValue: "Today's limit is almost used up and renews at {{time}}.",
        }),
    { title: i18n.t('holoToast.limits.nearTitle', 'Almost at your limit') },
  );
}

/**
 * Show the most urgent notice in this header that has not been shown this
 * period. Never throws: a notice is a courtesy, not part of the request.
 */
export async function surfaceLimitNotices(
  header: string | null | undefined,
  now: Date = new Date(),
): Promise<void> {
  const notices = parseLimitNotices(header);
  if (notices.length === 0) return;

  const shown = await loadShown(now);
  const next = notices
    .map((notice) => ({ notice, key: noticeKey(notice, now) }))
    .filter(({ key }) => !shown.has(key))
    .sort((a, b) => PRIORITY[a.notice.kind] - PRIORITY[b.notice.kind])[0];
  if (!next) return;

  shown.add(next.key);
  Promise.resolve()
    .then(() => storage()?.setItem(STORAGE_KEY, JSON.stringify([...shown])))
    .catch(() => {});
  setTimeout(() => show(next.notice), NOTICE_DELAY_MS);
}

/** Test seam — forgets which notices were shown. */
export function resetLimitNotices(): void {
  shownLoad = null;
}
