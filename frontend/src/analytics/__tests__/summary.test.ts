/**
 * The one Analytics computation (12 Oct) for the fixture user: every area for
 * the period and the one before, unknown kept as null, the tiles every surface
 * draws, the bars, Holo's rule-based lines and the report built from the same
 * numbers — and the numbers Premium may send, which carry no names.
 */

import { areaBars, computeAnalytics, groupProducts, periodRange, toBars } from '../summary';
import { productKeyer } from '../productKey';
import { areaTiles } from '../tiles';
import { buildReport, compareRows, detailsTip, pageSummary, reportNumbers, widgetNote } from '../report';
import { EVENTS, NOW, ROLLUPS, fixtureAnalytics } from './fixtureUser';

const fmt = { money: (b: number | null) => (b == null ? '—' : `€${b}`), saved: (b: number | null, r: unknown[]) => (b == null && r.length === 0 ? '—' : `≈€${b ?? 0}+${r.length}`), count: (n: number | null) => (n == null ? '—' : String(n)), kcal: (n: number) => String(n), name: (s: string) => s };
const t = (key: string, opts?: Record<string, unknown>) => (opts ? `${key}(${Object.entries(opts).map(([k, v]) => `${k}=${v}`).join(',')})` : key);

describe('computeAnalytics — fixture user', () => {
  const a = fixtureAnalytics();

  it('this week: products counted once each, never grams', () => {
    expect(a.range.fromDate).toBe('2026-10-06');
    expect(a.range.toDate).toBe('2026-10-12');
    expect(a.current.fridge).toMatchObject({ used: 4, wasted: 2, usedPct: 67, savedBase: 4.5 });
    expect(a.current.fridge.usedItems[0]).toMatchObject({ name: 'Eggs', count: 2, qty: 10, unit: 'pcs' });
    expect(a.current.fridge.wastedItems.map((p) => [p.name, p.expired, p.lastDate])).toEqual([
      ['Bananas', false, '2026-10-11'],
      ['Lemons', true, '2026-10-08'],
    ]);
    expect(a.current.shopping).toMatchObject({ bought: 4, fromList: 3, spentBase: null });
    expect(a.current.shopping.products[0]).toMatchObject({ name: 'Bananas', count: 2 });
    expect(a.current.recipes).toMatchObject({ cooked: 2, servings: 4, fromFridge: 1 });
    expect(a.current.recipes.cooks.map((c) => c.name)).toEqual(['Chickpea bowl', 'Salmon & veg']);
  });

  it('kcal: average from the server, target, days on track within 10%', () => {
    const k = a.current.kcal;
    expect(k.status).toBe('ready');
    if (k.status !== 'ready') return;
    expect(k).toMatchObject({ average: 1380, target: 1400, daysOnTrack: 4, loggedDays: 6 });
    expect(k.days).toHaveLength(7);
    expect(k.macros).toEqual({ protein: 18, carbs: 52, fat: 30 });
  });

  it('the week before, with unknown kept as null rather than zero', () => {
    expect(a.previousRange.fromDate).toBe('2026-09-29');
    expect(a.previous.fridge).toMatchObject({ used: 2, wasted: 3, usedPct: 40 });
    expect(a.previous.shopping).toMatchObject({ bought: 1, fromList: null, spentBase: null });
    expect(a.previous.recipes).toMatchObject({ cooked: 1, fromFridge: null });
  });

  it('saved tile: the jar estimate for the period (cooking + rescued) and only this period\'s Rescue taps', () => {
    const rescues = [
      { outcome: 'rescued_cooked' as const, value: 3, currency: 'EUR', created_at: '2026-10-10T12:00:00Z' },
      { outcome: 'rescued_frozen' as const, value: 2, currency: 'EUR', created_at: '2026-09-01T12:00:00Z' },
    ];
    const withRescues = computeAnalytics({ period: 'week', now: NOW, events: EVENTS, rollups: ROLLUPS, kcal: { status: 'locked' }, rescues });
    expect(withRescues.current.fridge.estimateBase).toBe(24.5);
    expect(withRescues.current.fridge.rescues).toEqual([rescues[0]]);
    expect(withRescues.current.fridge.savedBase).toBe(4.5);
  });

  it('nothing used → nothing saved, even with a rollup (no "0 used" next to "€10 saved")', () => {
    const empty = computeAnalytics({ period: 'week', now: NOW, events: [], rollups: ROLLUPS, kcal: { status: 'locked' } });
    expect(empty.current.fridge).toMatchObject({ used: 0, wasted: 0, usedPct: null, savedBase: null });
    expect(empty.current.hasData).toBe(false);
    expect(empty.current.kcal).toEqual({ status: 'locked' });
    expect(areaTiles('fridge', empty.current, fmt, t).map((x) => x.value)).toEqual(['—', '—', '—']);
  });

  it('periods are rolling windows; bars never exceed seven', () => {
    expect(periodRange('month', NOW).days).toBe(30);
    expect(periodRange('quarter', NOW).dates).toHaveLength(90);
    expect(toBars(Array(30).fill(1), periodRange('month', NOW).dates, 'sum').length).toBeLessThanOrEqual(7);
    expect(toBars([1, 2, 3, 4, 5, 6, 7], periodRange('week', NOW).dates, 'sum').map((b) => b.value)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(areaBars('fridge', a.current, a.range).map((b) => b.value)).toEqual([0, 0, 1, 1, 1, 1, 1]);
    expect(areaBars('kcal', a.current, a.range).map((b) => b.meals)).toEqual([2, 3, 3, 2, 3, 2, 0]);
    const month = computeAnalytics({ period: 'month', now: NOW, events: EVENTS, rollups: ROLLUPS, kcal: { status: 'locked' } });
    expect(month.current.fridge.used).toBe(5);
  });
});

describe('one product per name', () => {
  // [singular, plural] per app language, both orders.
  const PAIRS: Record<string, [string, string][]> = {
    en: [['Banana', 'Bananas'], ['Apple', 'apples'], ['Egg', 'EGGS'], ['Tomato', 'Tomatoes'], ['Berry', 'Berries'], ['Cookie', 'Cookies'], ['Cheese', 'Cheeses'], ['Peach', 'Peaches'], ['Green  apple', 'green apples']],
    ua: [['Банан', 'Банани'], ['Яблуко', 'Яблука'], ['Яйце', 'Яйця'], ['Помідор', 'Помідори'], ['Огірок', 'Огірки'], ['Груша', 'Груші'], ['Перець', 'Перці']],
    ru: [['Банан', 'Бананы'], ['Яблоко', 'Яблоки'], ['Яйцо', 'Яйца'], ['Огурец', 'Огурцы'], ['Слива', 'Сливы'], ['Груша', 'Груши']],
    pl: [['Banan', 'Banany'], ['Jabłko', 'Jabłka'], ['Jajko', 'Jajka'], ['Ogórek', 'Ogórki'], ['Cytryna', 'Cytryny'], ['Truskawka', 'Truskawki']],
    lt: [['Bananas', 'Bananai'], ['Obuolys', 'Obuoliai'], ['Kiaušinis', 'Kiaušiniai'], ['Morka', 'Morkos'], ['Bulvė', 'Bulvės']],
    de: [['Banane', 'Bananen'], ['Apfel', 'Äpfel'], ['Tomate', 'Tomaten'], ['Kartoffel', 'Kartoffeln'], ['Pilz', 'Pilze']],
    fr: [['Pomme', 'Pommes'], ['Poireau', 'Poireaux'], ['Œuf', 'Œufs']],
    es: [['Manzana', 'Manzanas'], ['Limón', 'Limones'], ['Huevo', 'Huevos']],
    it: [['Mela', 'Mele'], ['Pomodoro', 'Pomodori'], ['Limone', 'Limoni'], ['Uovo', 'Uova']],
    pt: [['Maçã', 'Maçãs'], ['Limão', 'Limões'], ['Ovo', 'Ovos']],
    nl: [['Banaan', 'Bananen'], ['Tomaat', 'Tomaten'], ['Appel', 'Appels']],
    da: [['Banan', 'Bananer'], ['Æble', 'Æbler'], ['Tomat', 'Tomater']],
    sv: [['Banan', 'Bananer'], ['Äpple', 'Äpplen'], ['Gurka', 'Gurkor']],
    fi: [['Banaani', 'Banaanit'], ['Omena', 'Omenat'], ['Muna', 'Munat']],
    ro: [['Banană', 'Banane'], ['Roșie', 'Roșii'], ['Morcov', 'Morcovi']],
  };

  it.each(Object.keys(PAIRS))('%s: singular and plural are one product, in either order', (lang) => {
    for (const [one, many] of PAIRS[lang]) {
      const a = productKeyer();
      expect([lang, a(one)]).toEqual([lang, a(many)]);
      const b = productKeyer();
      expect([lang, b(many)]).toEqual([lang, b(one)]);
    }
  });

  it('different products stay apart', () => {
    const apart: [string, string][] = [
      ['Apple', 'Apple juice'],
      ['Egg', 'Eggplant'],
      ['Pea', 'Pear'],
      ['Peas', 'Pears'],
      ['Milk', 'Milka'],
      ['Corn', 'Cornflakes'],
      ['Сир', 'Сироп'],
      ['Чай', 'Час'],
      ['Oat', 'Oat milk'],
    ];
    for (const [x, y] of apart) {
      const k = productKeyer();
      expect([x, k(x)]).not.toEqual([x, k(y)]);
    }
  });

  it('Banana and Bananas are one line, Used counts them as one product; the shorter spelling is shown', () => {
    const at = '2026-10-09T10:00:00.000Z';
    const added = [
      { event_type: 'inventory_added', occurred_at: at, product_id: 'p1', product_name: 'Bananas' },
      { event_type: 'inventory_added', occurred_at: at, product_id: 'p2', product_name: 'Banana' },
      { event_type: 'inventory_added', occurred_at: at, product_id: 'p3', product_name: 'Apple' },
      { event_type: 'inventory_added', occurred_at: at, product_id: 'p4', product_name: 'apples' },
    ];
    expect(groupProducts(added).map((p) => [p.name, p.count])).toEqual([
      ['Banana', 2],
      ['Apple', 2],
    ]);
    const a = computeAnalytics({ period: 'week', now: NOW, events: added, rollups: [], kcal: { status: 'locked' } });
    expect(a.current.shopping.bought).toBe(4);
    const used = computeAnalytics({ period: 'week', now: NOW, events: added.map((e) => ({ ...e, event_type: 'inventory_consumed' })), rollups: [], kcal: { status: 'locked' } });
    expect(used.current.fridge.used).toBe(2);
    expect(used.current.fridge.usedItems.map((p) => p.name).sort()).toEqual(['Apple', 'Banana']);
    expect(a.current.shopping.products.map((p) => [p.name, p.count])).toEqual([
      ['Apple', 2],
      ['Banana', 2],
    ]);
  });
});

describe('tiles — what every surface draws', () => {
  const a = fixtureAnalytics();
  const values = (area: Parameters<typeof areaTiles>[0]) => areaTiles(area, a.current, fmt, t).map((x) => x.value);

  it('one set of values per area', () => {
    expect(values('fridge')).toEqual(['4', '2', '≈€24.5+0']);
    expect(values('kcal')).toEqual(['1380', '1400', '4/6']);
    expect(values('shopping')).toEqual(['4', '3', '—']);
    expect(values('recipes')).toEqual(['2', '4', '1']);
  });
});

describe("Holo's rule-based lines", () => {
  const a = fixtureAnalytics();

  it('widget notes per tab', () => {
    expect(widgetNote('fridge', a, fmt)).toEqual({ key: 'analytics.holo.fridge.wasted', params: { name: 'Bananas' } });
    expect(widgetNote('kcal', a, fmt)).toEqual({ key: 'analytics.holo.kcal.logToday' });
    expect(widgetNote('shopping', a, fmt)).toEqual({ key: 'analytics.holo.shopping.top', params: { name: 'Bananas', count: 2 } });
    expect(widgetNote('recipes', a, fmt)).toEqual({ key: 'analytics.holo.recipes.more', params: { count: 2 } });
  });

  it('page summary compares with the period before; details tips read the pattern', () => {
    expect(pageSummary(a)).toEqual({ key: 'analytics.holo.summary.better', params: { pct: 67, change: 27 } });
    expect(detailsTip('fridge', a.current, fmt)).toEqual({ key: 'analytics.tips.fridge.once', params: { name: 'Bananas' } });
    expect(detailsTip('kcal', a.current, fmt)).toEqual({ key: 'analytics.tips.kcal.onTrack', params: { n: 4, total: 6 } });
    expect(detailsTip('recipes', a.current, fmt)).toEqual({ key: 'analytics.tips.recipes.fromFridge', params: { n: 1, total: 2 } });
  });

  it('the kcal tip says "comes with Standard" only when kcal is locked, not when totals failed to load', () => {
    const kcal = (status: 'locked' | 'unavailable') => ({ ...a.current, kcal: { ...a.current.kcal, status } });
    expect(detailsTip('kcal', kcal('locked'), fmt)).toEqual({ key: 'analytics.tips.kcal.locked' });
    expect(detailsTip('kcal', kcal('unavailable'), fmt)).toEqual({ key: 'analytics.holo.kcal.unavailable' });
  });
});

describe('report', () => {
  const a = fixtureAnalytics();

  it('the headline follows the first goal; no goal reads as waste', () => {
    expect(buildReport({ period: 'week', goals: ['balanced', 'cook'], compare: true }, a, fmt).headline).toEqual({ key: 'analytics.report.headline.balanced.onTrack', params: { n: 4, total: 6 } });
    expect(buildReport({ period: 'week', goals: ['cook'], compare: true }, a, fmt).headline).toEqual({ key: 'analytics.report.headline.cook.some', params: { count: 2 } });
    expect(buildReport({ period: 'week', goals: ['spend'], compare: true }, a, fmt).headline).toEqual({ key: 'analytics.report.headline.spend.noPrices', params: { count: 4 } });
    expect(buildReport({ period: 'week', goals: [], compare: false }, a, fmt).headline).toEqual({ key: 'analytics.report.headline.waste.some', params: { used: 4, wasted: 2 } });
  });

  it('rows carry the same numbers as the tiles, ordered by the goals, ▲▼ only when comparing', () => {
    const r = buildReport({ period: 'week', goals: ['balanced'], compare: true }, a, fmt);
    expect(r.rows.map((x) => [x.key, x.value, x.change])).toEqual([
      ['kcal', '1380', -120],
      ['used', '67%', 27],
      ['cooked', '2', 1],
      ['bought', '4', 3],
    ]);
    expect(r.rows[0].current).toHaveLength(7);
    const plain = buildReport({ period: 'week', goals: ['cook'], compare: false }, a, fmt);
    expect(plain.rows[0].key).toBe('cooked');
    expect(plain.rows.every((x) => x.change == null)).toBe(true);
  });

  it('one tip with an action for the goal', () => {
    expect(buildReport({ period: 'week', goals: ['waste'], compare: true }, a, fmt).tip).toMatchObject({ goal: 'waste', action: { kind: 'buyLess', names: ['Bananas', 'Lemons'] } });
    expect(buildReport({ period: 'week', goals: ['balanced'], compare: true }, a, fmt).tip).toMatchObject({ line: { key: 'analytics.report.tip.balanced.protein', params: { pct: 18 } }, action: { kind: 'recipes' } });
    const free = fixtureAnalytics({ status: 'locked' });
    expect(buildReport({ period: 'week', goals: ['balanced'], compare: true }, free, fmt).tip.action).toEqual({ kind: 'seePlans' });
  });

  it('the numbers Premium may send: numbers only, no names, previous only when comparing', () => {
    const n = reportNumbers(a, { period: 'week', goals: ['waste'], compare: true });
    expect(n).toMatchObject({ used: 4, wasted: 2, used_pct: 67, bought: 4, from_list: 3, cooked: 2, servings: 4, from_fridge: 1, kcal_avg: 1380, kcal_target: 1400, days_on_track: 4, logged_days: 6, prev_used: 2, prev_wasted: 3, kcal_change: -120, used_change: 27 });
    expect(Object.values(n).every((v) => typeof v === 'number' && Number.isFinite(v))).toBe(true);
    expect(JSON.stringify(n)).not.toMatch(/Bananas|Lemons|Salmon|Milk/);
    const solo = reportNumbers(a, { period: 'week', goals: [], compare: false });
    expect(Object.keys(solo).some((k) => k.startsWith('prev_') || k.endsWith('_change'))).toBe(false);
    expect('from_list' in reportNumbers(computeAnalytics({ period: 'week', now: NOW, events: [], rollups: [], kcal: { status: 'locked' } }), { period: 'week', goals: [], compare: false })).toBe(false);
  });

  it('compareRows leaves kcal out when it is locked', () => {
    expect(compareRows(fixtureAnalytics({ status: 'locked' }), fmt).map((r) => r.key)).toEqual(['used', 'cooked', 'bought']);
  });
});
