import type { ThreadMessage } from '@/services/trainerApi';
import { intlLocale } from '@/i18n/intlLocale';

export type CardBody = {
  text?: string | null;
  title?: string | null;
  minutes?: number | null;
  protein_g?: number | null;
  kcal?: number | null;
  image_url?: string | null;
  recipe_id?: string | null;
  holo_recipe_id?: string | null;
  plan_id?: string | null;
  /** The day the trainer picked for a recipe, YYYY-MM-DD; absent when none was picked. */
  day?: string | null;
  days?: number | null;
  meals?: number | null;
  fridge_meals?: number | null;
  items?: Array<{ name?: string; quantity?: number | null; unit?: string | null }> | null;
  note?: string | null;
};

export function parseBody(message: ThreadMessage): CardBody {
  return (message.body ?? {}) as CardBody;
}

/** "12 November" for a card's day, in the app language; null when the card has no valid day. */
export function cardDayLabel(day: string | null | undefined, language: string | null | undefined): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(intlLocale(language), { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

export function trainerInitials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function dayBucket(iso: string, now = new Date()): 'today' | 'yesterday' | 'other' {
  const d = new Date(iso);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (day === start) return 'today';
  if (day === start - 86_400_000) return 'yesterday';
  return 'other';
}

/** Messages further apart than this start a new group, each with its own time. */
export const GROUP_GAP_MS = 5 * 60_000;

export type MessageGroup = {
  id: string;
  /** The first group of its day: its time carries the day ("TODAY · 14:49"). */
  firstOfDay: boolean;
  startedAt: string;
  messages: ThreadMessage[];
};

/** Consecutive messages from one sender, under 5 min apart and on the same day. */
export function groupMessages(messages: ThreadMessage[]): MessageGroup[] {
  const out: MessageGroup[] = [];
  let prev: ThreadMessage | null = null;
  let current: MessageGroup | null = null;
  for (const m of messages) {
    const sameDay = prev != null && localDay(prev.createdAt) === localDay(m.createdAt);
    const gap = prev != null ? new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() : Infinity;
    if (current && prev && sameDay && prev.sender === m.sender && gap >= 0 && gap < GROUP_GAP_MS) {
      current.messages.push(m);
    } else {
      current = { id: m.id, firstOfDay: !sameDay, startedAt: m.createdAt, messages: [m] };
      out.push(current);
    }
    prev = m;
  }
  return out;
}

function localDay(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function mondayOfWeek(ref = new Date()): Date {
  const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

export function weekDayOptions(ref = new Date()): Array<{ key: string; iso: string }> {
  const mon = mondayOfWeek(ref);
  const keys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
  return keys.map((key, i) => {
    const d = new Date(mon);
    d.setDate(mon.getDate() + i);
    const iso = d.toISOString().slice(0, 10);
    return { key, iso };
  });
}

export function latestUnreadCard(messages: ThreadMessage[]): ThreadMessage | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (!m) continue;
    if (m.sender === 'trainer' && m.kind === 'card' && !m.readAt) return m;
  }
  return null;
}
