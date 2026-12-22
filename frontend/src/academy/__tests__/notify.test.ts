import { dayMinutes, planAcademyNotes, type AcademyPlanInput } from '../notify';
import { nodesOfDay } from '../path';
import type { AcademyState } from '../lesson';

const NOW = new Date(2026, 10, 9, 10, 0, 0);
const t = (key: string, params?: Record<string, unknown>) => (params ? `${key}|${JSON.stringify(params)}` : key);
const ymd = (offset: number) => {
  const d = new Date(NOW);
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const state = (today: Partial<AcademyState['today']> = {}, gift: AcademyState['gift'] = null): AcademyState => ({
  progress: { days_completed: 0, started_at: null, finished_at: null },
  today: { days_completed: 0, unlocked_day: 1, current_day: 1, done_today: false, next_opens_on: null, finished: false, ...today },
  completions: [],
  xp: 0,
  atlas: { learned: 0, total: 0, cards: [] },
  gift,
  gift_available: false,
  plan: 'free',
});

const plan = (over: Partial<AcademyPlanInput> = {}) =>
  planAcademyNotes({ access: true, state: state(), checkin: { hour: 19, minute: 30 }, horizonDays: 7, items: [], label: (n) => n.toUpperCase(), t, now: NOW, ...over });

describe('planAcademyNotes', () => {
  it('plans nothing without access or without a state', () => {
    expect(plan({ access: false })).toEqual([]);
    expect(plan({ state: null })).toEqual([]);
  });

  it('plans one lesson line a day at the check-in time across the horizon', () => {
    const out = plan();
    expect(out).toHaveLength(7);
    out.forEach((p, i) => {
      expect(p.holoType).toBe('academy');
      expect(p.title).toBe('academy.notify.title');
      expect([p.date.getHours(), p.date.getMinutes()]).toEqual([19, 30]);
      expect(p.date.getDate()).toBe(new Date(2026, 10, 9 + i).getDate());
      expect(p.data).toEqual({ type: 'academy', day: 1 });
    });
  });

  it('says the minutes of the day, without the optional test', () => {
    expect(plan()[0].body).toBe(`academy.notify.daily|{"min":${dayMinutes(1)}}`);
    const day2 = nodesOfDay(2).filter((n) => n.kind !== 'test').reduce((s, n) => s + (n.minutes ?? 0), 0);
    expect(dayMinutes(2)).toBe(day2);
    expect(day2).toBeGreaterThan(0);
  });

  it('skips today once it is done and points the later days at the next one', () => {
    const out = plan({ state: state({ current_day: 4, done_today: true, days_completed: 4 }) });
    expect(out).toHaveLength(6);
    expect(out[0].date.getDate()).toBe(10);
    expect(out.every((p) => p.data.day === 5)).toBe(true);
  });

  it('skips today once the check-in time has passed', () => {
    const out = plan({ now: new Date(2026, 10, 9, 20, 0) });
    expect(out[0].date.getDate()).toBe(10);
  });

  it('plans nothing after the path is finished or past day 21', () => {
    expect(plan({ state: state({ finished: true, current_day: 21 }) })).toEqual([]);
    expect(plan({ state: state({ current_day: 21, done_today: true }) }).filter((p) => p.holoType === 'academy')).toEqual([]);
  });

  it('names a product ending the next day on a cook day only', () => {
    const items = [{ name: ' milk ', expiration_date: ymd(1) }];
    const cookDay = plan({ items, state: state({ current_day: 1 }) });
    expect(cookDay[0].body).toBe('academy.notify.ends|{"product":"MILK"}');
    expect(cookDay[1].body).toContain('academy.notify.daily');

    expect(nodesOfDay(2).some((n) => n.kind === 'cook')).toBe(false);
    expect(plan({ items, state: state({ current_day: 2 }) })[0].body).toContain('academy.notify.daily');
  });

  it('never names an item with no name', () => {
    expect(plan({ items: [{ name: '  ', expiration_date: ymd(1) }] })[0].body).toContain('academy.notify.daily');
  });

  it('plans the gift line on the day before the gift ends', () => {
    const gift = { feature_key: 'scan.barcode', granted_at: new Date(2026, 10, 8, 12).toISOString(), expires_at: new Date(2026, 10, 15, 12).toISOString(), active: true } as any;
    const out = plan({ state: state({ finished: true, current_day: 21 }, gift) });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ holoType: 'academyGift', title: 'academy.notify.gift_title', body: 'academy.gift.ends_tomorrow', data: { type: 'academy_gift' } });
    expect([out[0].date.getDate(), out[0].date.getHours(), out[0].date.getMinutes()]).toEqual([14, 19, 30]);
  });

  it('plans no gift line for an ended gift, one whose eve has passed, or one past the horizon', () => {
    const g = (expires: Date, active = true) => ({ feature_key: 'scan.barcode', granted_at: NOW.toISOString(), expires_at: expires.toISOString(), active }) as any;
    const gifts = (x: any) => plan({ state: state({ finished: true }, x) });
    expect(gifts(g(new Date(2026, 10, 12), false))).toEqual([]);
    expect(gifts(g(new Date(2026, 10, 9, 23)))).toEqual([]);
    expect(gifts(g(new Date(2026, 10, 30)))).toEqual([]);
  });
});
