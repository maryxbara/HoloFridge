/**
 * The in-app check-in row: from 19:30 to midnight while the evening is
 * unanswered, always given room among the guide cards, gone once answered.
 */

jest.mock('@/services/supabase', () => ({ supabase: {} }));

import type { Card } from '@/guide/rules';
import { checkinEntryCard, msUntilEntryChange, withCheckinEntry } from '../entry';

const at = (h: number, m = 0, d = 4) => new Date(2026, 10, d, h, m, 0, 0);
const card = (type: string, prio = 5): Card =>
  ({ type, prio, page: 'home', params: {}, widget: null, destination: 'none' }) as unknown as Card;

describe('checkinEntryCard', () => {
  it('appears from 19:30 when tonight has no answer', () => {
    expect(checkinEntryCard({ now: at(19, 29), rows: [], dismissals: {} })).toBeNull();
    const entry = checkinEntryCard({ now: at(19, 30), rows: [], dismissals: {} });
    expect(entry).toMatchObject({ type: 'evening_checkin', params: { copy: 'checkin.entry', day: '2026-11-04' } });
    expect(checkinEntryCard({ now: at(23, 59), rows: [], dismissals: {} })).not.toBeNull();
  });

  it('is gone once tonight is answered, but yesterday does not count', () => {
    expect(checkinEntryCard({ now: at(21), rows: [{ day: '2026-11-04', outcome: 'cooked' }], dismissals: {} })).toBeNull();
    expect(checkinEntryCard({ now: at(21), rows: [{ day: '2026-11-03', outcome: 'cooked' }], dismissals: {} })).not.toBeNull();
  });

  it('is gone after midnight', () => {
    expect(checkinEntryCard({ now: at(0, 5, 5), rows: [], dismissals: {} })).toBeNull();
  });

  it('respects a long-press dismiss', () => {
    const dismissals = { evening_checkin: at(20, 0, 2).toISOString() };
    expect(checkinEntryCard({ now: at(21), rows: [], dismissals })).toBeNull();
  });
});

describe('withCheckinEntry', () => {
  const entry = checkinEntryCard({ now: at(20), rows: [], dismissals: {} })!;

  it('leaves the cards alone when there is no entry', () => {
    const cards = [card('a'), card('b')];
    expect(withCheckinEntry(cards, null)).toEqual(cards);
  });

  it('always has room, even when the page is full', () => {
    const out = withCheckinEntry([card('a', 1), card('b', 2), card('c', 3)], entry, 3);
    expect(out).toHaveLength(3);
    expect(out.map((c) => c.type)).toContain('evening_checkin');
    expect(out.map((c) => c.type)).not.toContain('c');
  });

  it('never shows twice', () => {
    const out = withCheckinEntry([entry, card('a')], entry);
    expect(out.filter((c) => c.type === 'evening_checkin')).toHaveLength(1);
  });
});

describe('msUntilEntryChange', () => {
  it('wakes at 19:30 before the evening and at midnight during it', () => {
    expect(msUntilEntryChange(at(19, 0))).toBe(30 * 60_000 + 1000);
    expect(msUntilEntryChange(at(23, 0))).toBe(60 * 60_000 + 1000);
  });

  it('wakes at the chosen time instead', () => {
    expect(msUntilEntryChange(at(20, 0), { hour: 20, minute: 45 })).toBe(45 * 60_000 + 1000);
  });
});

describe('a chosen check-in time', () => {
  it('moves the start of the entry', () => {
    const start = { hour: 20, minute: 45 };
    expect(checkinEntryCard({ now: at(20, 0), rows: [], dismissals: {}, start })).toBeNull();
    expect(checkinEntryCard({ now: at(20, 45), rows: [], dismissals: {}, start })).not.toBeNull();
  });
});
