import { rituals, ritualsStatus, type RitualsInput } from '../rituals';
import type { InventoryItem } from '@/store/useInventoryStore';

const at = (hour: number, minute = 0, day = 5) => new Date(2026, 10, day, hour, minute);
const iso = (offset: number, from = 5) => {
  const d = new Date(2026, 10, from + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const item = (name: string, offset: number | null, extra: Partial<InventoryItem> = {}): InventoryItem =>
  ({ id: `id-${name}`, name, quantity: 1, location: 'fridge', expiration_date: offset === null ? null : iso(offset), ...extra }) as InventoryItem;

const base: RitualsInput = {
  items: [item('milk', 1)],
  now: at(12),
  lookedDay: null,
  rescuedToday: 0,
  checkins: [],
  checkinStart: { hour: 19, minute: 30 },
};
const run = (over: Partial<RitualsInput>) => rituals({ ...base, ...over });

describe('rituals', () => {
  it('nothing done yet: zero of three, the check-in shows its time', () => {
    expect(run({})).toEqual({ look: false, rescue: null, checkin: false, checkinAt: '19:30', done: 0, endsToday: null });
    expect(ritualsStatus(run({}))).toEqual({ key: 'home.rituals.status.none' });
  });

  it('Look inside counts only when the Inventory was opened today', () => {
    expect(run({ lookedDay: iso(0) }).look).toBe(true);
    expect(run({ lookedDay: iso(-1) }).look).toBe(false);
  });

  it('Rescue one item: a rescue outcome since midnight; unknown counts as not yet', () => {
    expect(run({ rescuedToday: 1 }).rescue).toBe('rescued');
    expect(run({ rescuedToday: null }).rescue).toBeNull();
  });

  it('nothing ending within 48 h counts the Rescue ritual as done: "Nothing to rescue"', () => {
    const calm = run({ items: [item('rice', 3), item('salt', null)], rescuedToday: 0 });
    expect(calm.rescue).toBe('nothing');
    expect(calm.done).toBe(1);
    expect(run({ items: [], rescuedToday: null }).rescue).toBe('nothing');
    // Same selection as the Rescue mission: freezer, shared, used-up and past items do not count.
    const skipped = [item('peas', 0, { location: 'freezer' }), item('cheese', 1, { id: 'family_1' }), item('yogurt', 0, { quantity: 0 }), item('ham', -1)];
    expect(run({ items: skipped }).rescue).toBe('nothing');
    expect(run({ items: [item('milk', 2)] }).rescue).toBeNull();
    // A real rescue reads as one even when nothing else ends soon.
    expect(run({ items: [item('rice', 5)], rescuedToday: 2 }).rescue).toBe('rescued');
  });

  it('Evening check-in: tonight answered; earlier days and unloaded rows do not count', () => {
    expect(run({ checkins: [{ day: iso(0), outcome: 'skipped' }] }).checkin).toBe(true);
    expect(run({ checkins: [{ day: iso(-1), outcome: 'cooked' }] }).checkin).toBe(false);
    expect(run({ checkins: null }).checkin).toBe(false);
  });

  it('the check-in time shows until it comes, in the chosen time', () => {
    expect(run({ now: at(19, 29) }).checkinAt).toBe('19:30');
    expect(run({ now: at(19, 30) }).checkinAt).toBeNull();
    expect(run({ checkinStart: { hour: 21, minute: 5 } }).checkinAt).toBe('21:05');
    expect(run({ checkins: [{ day: iso(0), outcome: 'cooked' }] }).checkinAt).toBeNull();
  });

  it('resets at local midnight', () => {
    const done = { lookedDay: iso(0), checkins: [{ day: iso(0), outcome: 'cooked' as const }] };
    expect(run({ ...done, now: at(23, 59) }).done).toBe(2);
    const next = run({ ...done, now: at(0, 1, 6), rescuedToday: null });
    expect([next.look, next.checkin, next.done]).toEqual([false, false, 0]);
  });

  it('status lines: one, two, three, and three with an item ending today', () => {
    expect(ritualsStatus(run({ lookedDay: iso(0) }))).toEqual({ key: 'home.rituals.status.started', params: { count: 1 } });
    expect(ritualsStatus(run({ lookedDay: iso(0), rescuedToday: 1 }))).toEqual({ key: 'home.rituals.status.almost' });
    const all = { lookedDay: iso(0), rescuedToday: 1, checkins: [{ day: iso(0), outcome: 'ate_out' as const }] };
    expect(ritualsStatus(run(all))).toEqual({ key: 'home.rituals.status.all' });
    const watch = run({ ...all, items: [item('spinach', 1), item('milk', 0), item('bread', 0)] });
    expect(watch.endsToday?.name).toBe('bread');
    expect(ritualsStatus(watch)).toEqual({ key: 'home.rituals.status.all_watch', params: { item: 'bread' } });
  });
});
