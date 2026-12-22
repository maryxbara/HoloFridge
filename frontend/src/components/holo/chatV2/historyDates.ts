/**
 * Chat v2 "Your chats" (mockup `00-chatref-2`, right): the list sits in date
 * buckets — Today, This week, Earlier — and each row carries a short time.
 * Pure helpers, kept apart from the panel so they can be tested on their own.
 */

export type HistoryBucket = 'today' | 'week' | 'earlier';

export function bucketOf(iso: string, now = new Date()): HistoryBucket {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'earlier';
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const daysApart = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (daysApart <= 0) return 'today';
  if (daysApart < 7) return 'week';
  return 'earlier';
}

/** The short time on a v2 row: "18:40" today, "Wed" this week, "3 Oct" before that. */
export function shortConversationTime(iso: string, locale: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  switch (bucketOf(iso, now)) {
    case 'today':
      return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(date);
    case 'week':
      return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date);
    default:
      return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(date);
  }
}

export function groupConversationsByDate<T extends { lastMessageAt: string }>(
  conversations: T[],
  now = new Date()
): Array<{ key: HistoryBucket; conversations: T[] }> {
  const order: HistoryBucket[] = ['today', 'week', 'earlier'];
  return order
    .map((key) => ({ key, conversations: conversations.filter((c) => bucketOf(c.lastMessageAt, now) === key) }))
    .filter((s) => s.conversations.length > 0);
}
