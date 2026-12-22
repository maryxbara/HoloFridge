/**
 * Mockup 7: the mood / rituals / check-in snapshot applies the app's own rules
 * at every moment they can change (check-in time, midnight) for three days,
 * then Holo dozes off; Show details off counts instead of naming.
 */
import type { InventoryItem } from '@/store/useInventoryStore';
import { buildRhythmSnapshot, rhythmMoments, type RhythmSource } from '../rhythm';
import { signedOutSnapshots } from '../build';

// Thursday 5 Nov 2026, local noon.
const NOW = new Date(2026, 10, 5, 12, 0, 0);
const START = { hour: 19, minute: 30 };
const day = (offset: number) => {
  const d = new Date(2026, 10, 5 + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const item = (name: string, offset: number): InventoryItem =>
  ({ id: `id-${name}`, name, quantity: 1, location: 'fridge', expiration_date: day(offset) }) as InventoryItem;

const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}${JSON.stringify(params)}` : key);
const opts = (over: Partial<{ now: Date; showDetails: boolean }> = {}) => ({
  now: NOW,
  locale: 'en',
  showDetails: true,
  owner: 'u1',
  t,
  itemName: (raw: string) => raw.toUpperCase(),
  ...over,
});
const source = (over: Partial<RhythmSource> = {}): RhythmSource => ({
  items: [item('milk', 5)],
  checkins: [],
  checkinStart: START,
  checkinWanted: true,
  dismissals: {},
  lookedDay: null,
  rescued: null,
  ...over,
});
const at = (snap: ReturnType<typeof buildRhythmSnapshot>, date: Date) =>
  [...snap.entries].reverse().find((e) => Date.parse(e.at) <= date.getTime())!;

describe('rhythm moments', () => {
  it('now, then each check-in time and midnight up to the day Holo dozes off', () => {
    const moments = rhythmMoments(NOW, START).map((d) => `${d.getDate()} ${d.getHours()}:${d.getMinutes()}`);
    expect(moments).toEqual(['5 12:0', '5 19:30', '6 0:0', '6 19:30', '7 0:0', '7 19:30', '8 0:0', '8 19:30']);
  });

  it("tonight's check-in time is left out once it has passed", () => {
    const late = new Date(2026, 10, 5, 20, 0);
    expect(rhythmMoments(late, START)[1].getDate()).toBe(6);
    expect(rhythmMoments(late, START)).toHaveLength(7);
  });
});

describe('buildRhythmSnapshot', () => {
  it('carries the account, the copy in the app language and one entry per moment', () => {
    const s = buildRhythmSnapshot(source(), opts());
    expect(s).toMatchObject({ owner: 'u1', locale: 'en', signedOut: false, showDetails: true, updatedAt: NOW.toISOString() });
    expect(s.copy).toEqual({
      title: 'pw.rituals.title',
      question: 'checkin.title',
      cooked: 'pw.checkin.cooked',
      ateOut: 'pw.checkin.ate_out',
      skipped: 'pw.checkin.skipped',
      noted: 'pw.checkin.noted',
    });
    expect(s.entries).toHaveLength(8);
  });

  it('the check-in circle shows its time until then, and is done once tonight is answered', () => {
    const open = buildRhythmSnapshot(source(), opts());
    expect(open.entries[0].state.steps[2]).toEqual({ done: false, label: 'home.rituals.checkin, home.rituals.at{"time":"19:30"}' });
    const answered = buildRhythmSnapshot(source({ checkins: [{ day: day(0), outcome: 'cooked' }] }), opts());
    expect(at(answered, new Date(2026, 10, 5, 19, 30)).state.steps[2]).toEqual({ done: true, label: 'home.rituals.checkin, home.rituals.done' });
    // Nothing ends within the Rescue window, so Rescue counts too: two of three.
    expect(at(answered, new Date(2026, 10, 5, 19, 30)).state.count).toBe('pw.rituals.count{"done":2}');
  });

  it('before the check-in time it waits with the time; from then on it is open with the answered moment ready', () => {
    const s = buildRhythmSnapshot(source(), opts());
    const noon = s.entries[0];
    expect(noon).toMatchObject({ day: day(0), checkin: 'later', checkinAt: 'home.rituals.at{"time":"19:30"}', answered: null });
    expect(noon.state.steps[2]).toEqual({ done: false, label: 'home.rituals.checkin, home.rituals.at{"time":"19:30"}' });

    const evening = at(s, new Date(2026, 10, 5, 19, 30));
    expect(evening).toMatchObject({ checkin: 'open', checkinAt: null });
    expect(evening.state.line).toBe('home.mood.checkin');
    expect(evening.answered!.steps[2].done).toBe(true);
    expect(evening.answered!.done).toBe(evening.state.done + 1);
    expect(evening.answered!.line).toBe('home.mood.glowing');
  });

  it('an evening answered in the app is answered on the widget too, the next one opens again', () => {
    const s = buildRhythmSnapshot(source({ checkins: [{ day: day(0), outcome: 'cooked' }] }), opts());
    expect(at(s, new Date(2026, 10, 5, 19, 30))).toMatchObject({ checkin: 'answered', answered: null });
    expect(at(s, new Date(2026, 10, 6, 19, 30))).toMatchObject({ day: day(1), checkin: 'open' });
  });

  it('check-ins not loaded yet: the evening is offered, the first answer stands on the server', () => {
    const s = buildRhythmSnapshot(source({ checkins: null }), opts());
    expect(at(s, new Date(2026, 10, 5, 19, 30)).checkin).toBe('open');
  });

  it('an item ending tomorrow is watched from midnight, by name', () => {
    const s = buildRhythmSnapshot(source({ items: [item('milk', 1)] }), opts());
    expect(s.entries[0].state).toMatchObject({ mood: 'calm', word: 'pw.mood.calm', line: 'home.mood.soon.single' });
    const tomorrow = at(s, new Date(2026, 10, 6, 0, 0));
    expect(tomorrow.state).toMatchObject({ mood: 'watchful', word: 'pw.mood.watchful', line: 'home.mood.today.single{"item":"MILK"}' });
  });

  it('Show details off counts what ends today instead of naming it', () => {
    const one = buildRhythmSnapshot(source({ items: [item('milk', 0)] }), opts({ showDetails: false }));
    expect(one.entries[0].state.line).toBe('pw.mood.today_count{"count":1}');
    const three = buildRhythmSnapshot(source({ items: [item('milk', 0), item('feta', 0), item('kefir', 0)] }), opts({ showDetails: false }));
    expect(three.entries[0].state.line).toBe('pw.mood.today_count{"count":3}');
    expect(three.showDetails).toBe(false);
  });

  it('all three done: the status names the item only with Show details on', () => {
    const done = source({
      items: [item('milk', 0)],
      lookedDay: day(0),
      rescued: { day: day(0), count: 1 },
      checkins: [{ day: day(0), outcome: 'cooked' }],
    });
    expect(buildRhythmSnapshot(done, opts()).entries[0].state).toMatchObject({
      done: 3,
      count: 'pw.rituals.count{"done":3}',
      status: 'home.rituals.status.all_watch{"item":"MILK"}',
    });
    expect(buildRhythmSnapshot(done, opts({ showDetails: false })).entries[0].state.status).toBe('home.rituals.status.all');
  });

  it("today's Rescue count counts only once known; a day that has not started has none yet", () => {
    const soon = source({ items: [item('milk', 1)] });
    expect(buildRhythmSnapshot(soon, opts()).entries[0].state.steps[1].done).toBe(false);
    expect(buildRhythmSnapshot({ ...soon, rescued: { day: day(0), count: 2 } }, opts()).entries[0].state.steps[1]).toEqual({
      done: true,
      label: 'home.rituals.rescue, home.rituals.done',
    });
    // Nothing ends within the Rescue window on 8 Nov: "Nothing to rescue" counts as done.
    const later = buildRhythmSnapshot(source({ items: [item('milk', 9)] }), opts());
    expect(at(later, new Date(2026, 10, 8, 0, 0)).state.steps[1]).toEqual({ done: true, label: 'home.rituals.rescue, home.rituals.nothing_to_rescue' });
  });

  it('three days after the last write Holo dozes off, as after a three-day gap in the app', () => {
    const s = buildRhythmSnapshot(source(), opts());
    expect(at(s, new Date(2026, 10, 7, 23, 59)).state.mood).not.toBe('sleepy');
    const sleepy = at(s, new Date(2026, 10, 8, 0, 0)).state;
    expect(sleepy).toMatchObject({ mood: 'sleepy', word: 'pw.mood.sleepy', line: 'home.mood.sleepy' });
  });

  it('an empty fridge shows Holo with no word and no line', () => {
    const s = buildRhythmSnapshot(source({ items: [] }), opts());
    expect(s.entries[0].state).toMatchObject({ mood: null, word: null, line: null });
  });

  it('sign-out writes no account and no moments', () => {
    expect(signedOutSnapshots(NOW, 'ua').rhythm).toMatchObject({ owner: '', entries: [], signedOut: true, showDetails: false });
  });
});
