import { groupMessages, GROUP_GAP_MS } from '../trainerThreadFormat';
import type { ThreadMessage } from '@/services/trainerApi';

jest.mock('@/i18n/intlLocale', () => ({ intlLocale: () => 'en-GB' }));

const base = new Date(2026, 10, 14, 14, 49).getTime();
const m = (id: string, sender: 'trainer' | 'client', offsetMs: number) =>
  ({ id, sender, createdAt: new Date(base + offsetMs).toISOString() }) as unknown as ThreadMessage;

describe('groupMessages', () => {
  it('groups one sender under 5 min apart', () => {
    const groups = groupMessages([m('a', 'trainer', 0), m('b', 'trainer', 60_000), m('c', 'trainer', 120_000)]);
    expect(groups.map((g) => g.messages.map((x) => x.id))).toEqual([['a', 'b', 'c']]);
    expect(groups[0]!.firstOfDay).toBe(true);
    expect(groups[0]!.startedAt).toBe(new Date(base).toISOString());
  });

  it('starts a new group on a sender change or a 5 min gap', () => {
    const groups = groupMessages([
      m('a', 'trainer', 0),
      m('b', 'client', 60_000),
      m('c', 'client', 60_000 + GROUP_GAP_MS),
    ]);
    expect(groups.map((g) => g.id)).toEqual(['a', 'b', 'c']);
    expect(groups.map((g) => g.firstOfDay)).toEqual([true, false, false]);
  });

  it('starts a new day with the day on its first group', () => {
    const groups = groupMessages([m('a', 'trainer', 0), m('b', 'trainer', 10 * 3_600_000)]);
    expect(groups.map((g) => g.firstOfDay)).toEqual([true, true]);
  });

  it('returns nothing for an empty thread', () => {
    expect(groupMessages([])).toEqual([]);
  });
});
