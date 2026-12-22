import { dayPart, greetingPart, holoMood, homeMood, msUntilDayPartChange, sleepyGap, type MoodInput } from '../holoMood';
import type { InventoryItem } from '@/store/useInventoryStore';

const at = (hour: number, minute = 0, day = 4) => new Date(2026, 10, day, hour, minute);
const iso = (offset: number, from = 4) => {
  const d = new Date(2026, 10, from + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const item = (name: string, offset: number | null, extra: Partial<InventoryItem> = {}): InventoryItem =>
  ({ id: `id-${name}`, name, quantity: 1, location: 'fridge', expiration_date: offset === null ? null : iso(offset), ...extra }) as InventoryItem;

const base: MoodInput = {
  items: [item('rice', 30)],
  now: at(18),
  checkins: [],
  checkinStart: { hour: 19, minute: 30 },
  checkinWanted: true,
  dismissals: {},
  sleepy: false,
};
const mood = (over: Partial<MoodInput>) => holoMood({ ...base, ...over });

describe('holoMood', () => {
  it('glowing: nothing ends within two days and it is before the check-in time', () => {
    expect(mood({})).toEqual({ mood: 'glowing', line: { key: 'home.mood.glowing', action: 'sheet' } });
  });

  it('glowing after the check-in time once tonight is answered, or the entry was put away', () => {
    expect(mood({ now: at(20), checkins: [{ day: iso(0), outcome: 'cooked' }] })?.mood).toBe('glowing');
    expect(mood({ now: at(20), dismissals: { evening_checkin: at(19, 45).toISOString() } })?.mood).toBe('glowing');
  });

  it('calm after the check-in time with tonight open; the line opens the check-in', () => {
    expect(mood({ now: at(19, 30) })).toEqual({ mood: 'calm', line: { key: 'home.mood.checkin', action: 'checkin' } });
  });

  it('follows the chosen check-in time', () => {
    const start = { hour: 21, minute: 0 };
    expect(mood({ now: at(20), checkinStart: start })?.mood).toBe('glowing');
    expect(mood({ now: at(21), checkinStart: start })?.line?.key).toBe('home.mood.checkin');
  });

  it('with the check-in switched off the evening stays glowing', () => {
    expect(mood({ now: at(20), checkinWanted: false })?.mood).toBe('glowing');
  });

  it('inside the window with check-ins not loaded: calm and no line (nothing true to say yet)', () => {
    expect(mood({ now: at(20), checkins: null })).toEqual({ mood: 'calm', line: null });
    // Before the window the check-ins do not matter.
    expect(mood({ checkins: null })?.mood).toBe('glowing');
  });

  it('calm: one, two, or a count of items ending within two days', () => {
    expect(mood({ items: [item('milk', 2)] })?.line).toEqual({ key: 'home.mood.soon.single', action: 'sheet' });
    expect(mood({ items: [item('milk', 1), item('eggs', 2)] })?.line).toEqual({ key: 'home.mood.soon.pair', action: 'sheet' });
    expect(mood({ items: [item('milk', 1), item('eggs', 2), item('ham', 1)] })?.line).toEqual({ key: 'home.mood.soon.count', params: { count: 3 }, action: 'sheet' });
    expect(mood({ items: [item('milk', 1)] })?.mood).toBe('calm');
  });

  it('watchful: an item ends today, named; more are counted', () => {
    expect(mood({ items: [item('Milk', 0), item('eggs', 2)] })).toEqual({ mood: 'watchful', line: { key: 'home.mood.today.single', params: { item: 'Milk' }, action: 'sheet' } });
    expect(mood({ items: [item('Milk', 0), item('Bread', 0), item('Ham', 0)] })?.line).toEqual({ key: 'home.mood.today.more', params: { item: 'Bread', count: 2 }, action: 'sheet' });
  });

  it('priority: watchful over calm over glowing, whatever the check-in', () => {
    expect(mood({ now: at(20), items: [item('milk', 0)] })?.mood).toBe('watchful');
    expect(mood({ now: at(20), items: [item('milk', 1)] })?.line?.key).toBe('home.mood.soon.single');
  });

  it('uses the Rescue selection: freezer, shared, used-up, undated and past items do not count', () => {
    const items = [
      item('peas', 0, { location: 'freezer' }),
      item('cheese', 0, { id: 'family_1' }),
      item('yogurt', 0, { quantity: 0 }),
      item('salt', null),
      item('ham', -1),
    ];
    expect(mood({ items })?.mood).toBe('glowing');
  });

  it('sleepy overrides everything, an empty fridge included', () => {
    expect(mood({ sleepy: true, items: [item('milk', 0)] })).toEqual({ mood: 'sleepy', line: { key: 'home.mood.sleepy', action: 'sheet' } });
    expect(mood({ sleepy: true, items: [] })?.mood).toBe('sleepy');
  });

  it('an empty fridge has no mood (the Quick fridge card speaks)', () => {
    expect(mood({ items: [] })).toBeNull();
  });

  describe('all three rituals done', () => {
    it('glowing for the rest of the day, the line still saying what ends soon', () => {
      expect(mood({ ritualsDone: true, items: [item('milk', 1)] })).toEqual({ mood: 'glowing', line: { key: 'home.mood.soon.single', action: 'sheet' } });
      expect(mood({ ritualsDone: true, items: [item('a', 1), item('b', 2), item('c', 2)] })?.mood).toBe('glowing');
      expect(mood({ ritualsDone: true, now: at(23), checkins: null })).toEqual({ mood: 'glowing', line: { key: 'home.mood.glowing', action: 'sheet' } });
    });

    it('an item ending today keeps Holo watchful, and sleepy still comes first', () => {
      expect(mood({ ritualsDone: true, items: [item('milk', 0)] })?.mood).toBe('watchful');
      expect(mood({ ritualsDone: true, sleepy: true })?.mood).toBe('sleepy');
    });

    it('an empty fridge glows with no line', () => {
      expect(mood({ ritualsDone: true, items: [] })).toEqual({ mood: 'glowing', line: null });
    });
  });
});

describe("homeMood: Holo's day", () => {
  const home = (over: Partial<MoodInput> & { awake?: boolean }) => homeMood({ ...base, ...over });

  it('day parts: night 23:00–05:59, morning 06:00–11:59, then day', () => {
    expect([22, 23, 0, 5, 6, 11, 12, 18].map((h) => dayPart(at(h)))).toEqual(['day', 'night', 'night', 'night', 'morning', 'morning', 'day', 'day']);
    expect(dayPart(at(5, 59))).toBe('night');
  });

  it('the clock is read again at 06:00, 12:00 and 23:00', () => {
    expect(msUntilDayPartChange(at(5, 30))).toBe(30 * 60_000);
    expect(msUntilDayPartChange(at(11))).toBe(60 * 60_000);
    expect(msUntilDayPartChange(at(22, 59))).toBe(60_000);
    expect(msUntilDayPartChange(at(23))).toBe(7 * 3_600_000);
  });

  it('asleep at night: the fridge is safe till morning; the check-in and a sleepy gap do not wake him', () => {
    expect(home({ now: at(23, 30) })).toEqual({ mood: 'asleep', line: { key: 'home.mood.asleep', action: 'sheet' } });
    expect(home({ now: at(2), items: [item('milk', 1)] })).toEqual({ mood: 'asleep', line: { key: 'home.mood.asleep', action: 'sheet' } });
    expect(home({ now: at(23, 30), checkinStart: { hour: 23, minute: 0 } })?.line?.key).toBe('home.mood.asleep');
    expect(home({ now: at(3), sleepy: true })?.mood).toBe('asleep');
  });

  it('asleep, but something ending today keeps its line; an empty fridge has none', () => {
    expect(home({ now: at(23, 30), items: [item('Milk', 0)] })).toEqual({ mood: 'asleep', line: { key: 'home.mood.today.single', params: { item: 'Milk' }, action: 'sheet' } });
    expect(home({ now: at(1), items: [] })).toEqual({ mood: 'asleep', line: null });
  });

  it('woken at night: the mood as by day', () => {
    expect(home({ now: at(23, 30), awake: true })).toEqual(mood({ now: at(23, 30) }));
    expect(home({ now: at(23, 30), awake: true, items: [item('milk', 1)] })?.mood).toBe('calm');
  });

  it('morning: the calm line is the morning greeting; what ends soon still comes first', () => {
    expect(home({ now: at(8) })).toEqual({ mood: 'glowing', line: { key: 'guide.fallback.morning', action: 'sheet' } });
    expect(home({ now: at(8), items: [item('milk', 1)] })?.line?.key).toBe('home.mood.soon.single');
    expect(home({ now: at(8), items: [item('milk', 0)] })?.mood).toBe('watchful');
    expect(home({ now: at(8), sleepy: true })?.line?.key).toBe('home.mood.sleepy');
    expect(home({ now: at(12) })?.line?.key).toBe('home.mood.glowing');
  });
});

describe('sleepyGap', () => {
  it('3+ calendar days between opens (Monday → Thursday) is a gap', () => {
    expect(sleepyGap(['2026-11-02', '2026-11-05'], '2026-11-05')).toBe('2026-11-02>2026-11-05');
    expect(sleepyGap(['2026-10-01', '2026-11-05'], '2026-11-05')).toBe('2026-10-01>2026-11-05');
  });

  it('two days apart, a first open ever, or today not counted yet is no gap', () => {
    expect(sleepyGap(['2026-11-03', '2026-11-05'], '2026-11-05')).toBeNull();
    expect(sleepyGap(['2026-11-05'], '2026-11-05')).toBeNull();
    expect(sleepyGap(['2026-11-01', '2026-11-02'], '2026-11-05')).toBeNull();
    expect(sleepyGap([], '2026-11-05')).toBeNull();
  });

  it('crosses month ends and the clock change by calendar day', () => {
    expect(sleepyGap(['2026-10-23', '2026-10-26'], '2026-10-26')).toBe('2026-10-23>2026-10-26');
    expect(sleepyGap(['2026-10-31', '2026-11-02'], '2026-11-02')).toBeNull();
  });
});

describe('greetingPart', () => {
  it('says good night 00:00–05:59, as Home does, then morning, afternoon, evening', () => {
    expect([0, 3, 5].map(greetingPart)).toEqual(['night', 'night', 'night']);
    expect([6, 11].map(greetingPart)).toEqual(['morning', 'morning']);
    expect([12, 17].map(greetingPart)).toEqual(['afternoon', 'afternoon']);
    expect([18, 23].map(greetingPart)).toEqual(['evening', 'evening']);
  });
});
