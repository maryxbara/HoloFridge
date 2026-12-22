import { describe, expect, it } from '@jest/globals';
import { readCheckin } from '../../src/coach/checkin.js';
import { workoutPayload } from '../../src/coach/workoutLogged.js';
import { CheckinCreatedPayload, WorkoutLoggedPayload } from '../../src/bridge/contract.js';

describe('weekly check-in (checkin.created)', () => {
  it('takes 1–5 scores and a note, and matches the contract', () => {
    const b = readCheckin({ week_start: '2026-12-14', energy: 4, sleep: 2, stress: 3, note: '  tired legs ' });
    expect(b).toEqual({ week_start: '2026-12-14', energy: 4, sleep: 2, stress: 3, note: 'tired legs' });
    expect(CheckinCreatedPayload.safeParse(b).success).toBe(true);
  });
  it('refuses scores out of range and an empty check-in', () => {
    expect(readCheckin({ week_start: '2026-12-14', energy: 6 })).toBeNull();
    expect(readCheckin({ week_start: '2026-12-14' })).toBeNull();
    expect(readCheckin({ energy: 3 })).toBeNull();
  });
});

describe('finished day (workout.logged)', () => {
  it('names the trainer exercise and a 1-based set, and matches the contract', () => {
    const day = {
      id: 'day-1', pending_plan_id: 'p', day_index: 0, date: '2026-12-18', title: 'Upper body', status: 'done' as const, done_at: null,
      items: [{ id: 'it-1', kind: 'exercise' as const, ref_id: 'ex_011', snapshot: { title: 'Glute bridge', instructions: null }, prescription: { sets: 3, reps: 10, seconds: null, load_kg: null, rest_sec: 90, tempo: null }, nutrition: { meal: null, grams: null, kcal: null } }],
    };
    const p = workoutPayload(day, [{ item_id: 'it-1', set_index: 0, kg: 40, reps: 10 }, { item_id: 'gone', set_index: 0, kg: 1, reps: 1 }], '2026-12-18T09:00:00.000Z', '2026-12-18');
    expect(p.sets).toEqual([{ exercise_ref: 'ex_011', set_index: 1, reps: 10, seconds: null, load_kg: 40, rpe: null }]);
    expect(WorkoutLoggedPayload.safeParse(p).success).toBe(true);
  });
});

import { isReminderHour } from '../../src/coach/checkinReminder.js';

describe('Sunday check-in reminder hour', () => {
  it('is Sunday 18:00–20:59 in the client\'s own time', () => {
    const sundayUtc19 = new Date('2026-12-20T19:00:00Z');
    expect(isReminderHour(sundayUtc19, 0)).toBe(true);
    expect(isReminderHour(sundayUtc19, 120)).toBe(false); // 21:00 local
    expect(isReminderHour(new Date('2026-12-19T19:00:00Z'), 0)).toBe(false); // Saturday
  });
});
