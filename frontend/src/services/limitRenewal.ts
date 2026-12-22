/**
 * When a spent allowance comes back, worded for the user.
 *
 * The server files usage under UTC days and months (backend `usagePeriodStart`),
 * so a daily allowance renews at 00:00 UTC and a monthly one on the 1st at
 * 00:00 UTC. Shown in the phone's time zone and the app's language: 03:00 in
 * Kyiv, and for a user west of UTC possibly the evening before.
 */

import i18n from '@/i18n';
import { intlLocale } from '@/i18n/intlLocale';

export function nextDailyRenewal(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

export function nextMonthlyRenewal(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

function locale(): string {
  return intlLocale((i18n as { language?: string }).language);
}

/** "03:00" — always within the next 24 hours, so the time alone is unambiguous. */
export function dailyRenewalTime(now?: Date): string {
  return nextDailyRenewal(now).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
}

/** "1 November", in the app language's own order and case. */
export function monthlyRenewalDate(now?: Date): string {
  return nextMonthlyRenewal(now).toLocaleDateString(locale(), { day: 'numeric', month: 'long' });
}
