/**
 * Academy lines for Holo's one-a-day notification slot (spec 13, 19, 25.6).
 * Planned on the device from the cached Academy state, never from the server:
 * - at the check-in time, "Today's lesson is ready", never on a day already
 *   done; on a cook day with a product ending the next day, that product;
 * - on the day before the Chef's gift ends, "Your gift ends tomorrow".
 * The slot ranks them after "ends today" and before Holo's other lines, and
 * applies the quiet hours. No Academy access, no lines.
 */

import type { AcademyState } from './lesson';
import { nodesOfDay } from './path';

export const ACADEMY_LAST_DAY = 21;

export interface AcademyPlan {
  holoType: 'academy' | 'academyGift';
  title: string;
  body: string;
  date: Date;
  data: Record<string, unknown>;
}

export interface AcademyPlanInput {
  access: boolean;
  state: AcademyState | null;
  checkin: { hour: number; minute: number };
  horizonDays: number;
  items: readonly { name?: string | null; expiration_date?: string | null }[];
  label: (name: string) => string;
  t: (key: string, params?: Record<string, unknown>) => string;
  now?: Date;
}

const at = (base: Date, offset: number, hour: number, minute: number) => {
  const d = new Date(base);
  d.setDate(d.getDate() + offset);
  d.setHours(hour, minute, 0, 0);
  return d;
};

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Minutes for a path day: its nodes without the optional test. */
export function dayMinutes(day: number): number {
  return nodesOfDay(day).filter((n) => n.kind !== 'test').reduce((s, n) => s + (n.minutes ?? 0), 0);
}

export function planAcademyNotes(input: AcademyPlanInput): AcademyPlan[] {
  const { access, state, checkin, horizonDays, items, label, t } = input;
  const now = input.now ?? new Date();
  if (!access || !state) return [];
  const plans: AcademyPlan[] = [];
  const today = state.today;

  if (!today.finished) {
    for (let offset = 0; offset < horizonDays; offset += 1) {
      if (offset === 0 && today.done_today) continue;
      const date = at(now, offset, checkin.hour, checkin.minute);
      if (date.getTime() <= now.getTime()) continue;
      const day = offset === 0 || !today.done_today ? today.current_day : today.current_day + 1;
      if (day < 1 || day > ACADEMY_LAST_DAY) continue;
      const nodes = nodesOfDay(day);
      if (nodes.length === 0) continue;
      const tomorrow = ymd(at(date, 1, 0, 0));
      const ending = nodes.some((n) => n.kind === 'cook') ? items.find((i) => i.name?.trim() && i.expiration_date?.slice(0, 10) === tomorrow) : undefined;
      plans.push({
        holoType: 'academy',
        title: t('academy.notify.title'),
        body: ending ? t('academy.notify.ends', { product: label(ending.name!.trim()) }) : t('academy.notify.daily', { min: dayMinutes(day) }),
        date,
        data: { type: 'academy', day },
      });
    }
  }

  const gift = state.gift;
  if (gift?.active) {
    const ends = new Date(gift.expires_at);
    const date = at(ends, -1, checkin.hour, checkin.minute);
    if (date.getTime() > now.getTime() && date.getTime() < at(now, horizonDays, 0, 0).getTime() && date.getTime() < ends.getTime()) {
      plans.push({ holoType: 'academyGift', title: t('academy.notify.gift_title'), body: t('academy.gift.ends_tomorrow'), date, data: { type: 'academy_gift' } });
    }
  }
  return plans;
}
