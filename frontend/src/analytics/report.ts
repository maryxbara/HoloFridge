/**
 * Holo's analytics words (12 Oct), all rule-based: the one-line Holo note per
 * widget tab, the page summary, the details tips, and the report — headline,
 * "compared with" rows and one tip with an action. Every number comes from
 * `computeAnalytics`; every sentence is an i18n key with those numbers as
 * params, one sentence each, no exclamation marks.
 *
 * `reportNumbers` is the exact set of numbers the report shows; Premium sends
 * it (and nothing else from the user) to the server, which lets the model word
 * the headline and tip around it (routes/analyticsRoutes.ts).
 */

import { areaBars, type Analytics, type AnalyticsArea, type AreaNumbers } from './summary';
import type { ReportAnswers, ReportGoal } from './useAnalyticsPrefs';

export interface Line {
  key: string;
  params?: Record<string, string | number>;
  /** The params that name a product, as stored, so a line kept for later can name it in that day's language. */
  products?: Record<string, string>;
}

export interface LineFormat {
  money: (base: number | null) => string;
  name: (raw: string) => string;
  kcal: (n: number) => string;
}

/* ------------------------------------------------------------ Holo notes */

export function widgetNote(area: AnalyticsArea, a: Analytics, fmt: LineFormat): Line {
  const cur = a.current;
  const prev = a.previous;
  switch (area) {
    case 'fridge': {
      const worst = cur.fridge.wastedItems[0];
      if (worst) return { key: 'analytics.holo.fridge.wasted', params: { name: fmt.name(worst.name) } };
      if (cur.fridge.used > 0) return { key: 'analytics.holo.fridge.noWaste' };
      return { key: 'analytics.holo.fridge.empty' };
    }
    case 'kcal': {
      const k = cur.kcal;
      if (k.status === 'locked') return { key: 'analytics.holo.kcal.locked' };
      if (k.status !== 'ready') return { key: 'analytics.holo.kcal.unavailable' };
      if (k.loggedDays === 0) return { key: 'analytics.holo.kcal.empty' };
      const today = k.days[k.days.length - 1];
      if (today && today.meals === 0) return { key: 'analytics.holo.kcal.logToday' };
      if (k.target && k.average != null && k.average > k.target * 1.1) return { key: 'analytics.holo.kcal.above' };
      return { key: 'analytics.holo.kcal.steady' };
    }
    case 'shopping': {
      if (cur.shopping.bought === 0) return { key: 'analytics.holo.shopping.empty' };
      const top = cur.shopping.products[0];
      if (top && top.count > 1) return { key: 'analytics.holo.shopping.top', params: { name: fmt.name(top.name), count: top.count } };
      if (cur.shopping.spentBase == null) return { key: 'analytics.holo.shopping.noPrices' };
      return { key: 'analytics.holo.shopping.spent', params: { money: fmt.money(cur.shopping.spentBase) } };
    }
    case 'recipes': {
      if (cur.recipes.cooked === 0) return { key: 'analytics.holo.recipes.empty' };
      if (cur.recipes.cooked < prev.recipes.cooked) return { key: 'analytics.holo.recipes.oneMore' };
      if (cur.recipes.cooked > prev.recipes.cooked && prev.recipes.cooked > 0) return { key: 'analytics.holo.recipes.more', params: { count: cur.recipes.cooked } };
      return { key: 'analytics.holo.recipes.keep' };
    }
  }
}

/** The page's Holo summary: how this period compares with the one before. */
export function pageSummary(a: Analytics): Line {
  const cur = a.current;
  const prev = a.previous;
  if (!cur.hasData) return { key: 'analytics.holo.summary.empty' };
  if (cur.fridge.usedPct == null || prev.fridge.usedPct == null) {
    return cur.recipes.cooked > 0 ? { key: 'analytics.holo.summary.cooked', params: { count: cur.recipes.cooked } } : { key: 'analytics.holo.summary.first' };
  }
  const diff = cur.fridge.usedPct - prev.fridge.usedPct;
  if (diff >= 5) return { key: 'analytics.holo.summary.better', params: { pct: cur.fridge.usedPct, change: diff } };
  if (diff <= -5) return { key: 'analytics.holo.summary.worse', params: { pct: cur.fridge.usedPct, change: Math.abs(diff) } };
  return { key: 'analytics.holo.summary.same', params: { pct: cur.fridge.usedPct } };
}

/** One pattern tip per details page. */
export function detailsTip(area: AnalyticsArea, cur: AreaNumbers, fmt: LineFormat): Line {
  switch (area) {
    case 'fridge': {
      const repeat = cur.fridge.wastedItems.find((p) => p.count > 1);
      if (repeat) return { key: 'analytics.tips.fridge.repeat', params: { name: fmt.name(repeat.name), count: repeat.count } };
      const one = cur.fridge.wastedItems[0];
      if (one) return { key: 'analytics.tips.fridge.once', params: { name: fmt.name(one.name) } };
      return { key: 'analytics.tips.fridge.none' };
    }
    case 'kcal': {
      const k = cur.kcal;
      if (k.status === 'locked') return { key: 'analytics.tips.kcal.locked' };
      if (k.status !== 'ready') return { key: 'analytics.holo.kcal.unavailable' };
      if (k.loggedDays === 0) return { key: 'analytics.tips.kcal.empty' };
      if (!k.target) return { key: 'analytics.tips.kcal.noTarget' };
      return { key: 'analytics.tips.kcal.onTrack', params: { n: k.daysOnTrack, total: k.loggedDays } };
    }
    case 'shopping': {
      const top = cur.shopping.products[0];
      if (top && top.count > 1) return { key: 'analytics.tips.shopping.repeat', params: { name: fmt.name(top.name), count: top.count } };
      if (cur.shopping.bought === 0) return { key: 'analytics.tips.shopping.empty' };
      return { key: 'analytics.tips.shopping.prices' };
    }
    case 'recipes': {
      if (cur.recipes.cooked === 0) return { key: 'analytics.tips.recipes.empty' };
      if (cur.recipes.fromFridge != null) return { key: 'analytics.tips.recipes.fromFridge', params: { n: cur.recipes.fromFridge, total: cur.recipes.cooked } };
      return { key: 'analytics.tips.recipes.keep' };
    }
  }
}

/* ---------------------------------------------------------------- report */

export type RowKey = 'kcal' | 'used' | 'cooked' | 'bought';

export interface CompareRow {
  key: RowKey;
  /** The number as shown ("1 380", "82%", "2"). */
  value: string;
  /** Signed change against the period before, in the row's own unit; null when there is nothing to compare. */
  change: number | null;
  current: number[];
  previous: number[];
}

export type TipAction =
  | { kind: 'buyLess'; names: string[] }
  | { kind: 'fridgeDetails' }
  | { kind: 'shopping' }
  | { kind: 'recipes'; product?: string }
  | { kind: 'seePlans' };

export interface Report {
  headline: Line;
  rows: CompareRow[];
  tip: { goal: ReportGoal; line: Line; action: TipAction; actionLabel: string };
  numbers: Record<string, number>;
}

const GOAL_ROWS: Record<ReportGoal, RowKey> = { balanced: 'kcal', waste: 'used', cook: 'cooked', spend: 'bought' };

function headlineFor(goal: ReportGoal, cur: AreaNumbers, fmt: LineFormat): Line {
  switch (goal) {
    case 'waste':
      if (cur.fridge.used === 0 && cur.fridge.wasted === 0) return { key: 'analytics.report.headline.waste.empty' };
      if (cur.fridge.wasted === 0) return { key: 'analytics.report.headline.waste.none', params: { count: cur.fridge.used } };
      return { key: 'analytics.report.headline.waste.some', params: { used: cur.fridge.used, wasted: cur.fridge.wasted } };
    case 'spend':
      if (cur.shopping.spentBase == null) return { key: 'analytics.report.headline.spend.noPrices', params: { count: cur.shopping.bought } };
      return { key: 'analytics.report.headline.spend.some', params: { money: fmt.money(cur.shopping.spentBase), count: cur.shopping.bought } };
    case 'balanced': {
      const k = cur.kcal;
      if (k.status === 'locked') return { key: 'analytics.report.headline.balanced.locked' };
      if (k.status !== 'ready') return { key: 'analytics.report.headline.balanced.unavailable' };
      if (k.loggedDays === 0) return { key: 'analytics.report.headline.balanced.empty' };
      if (!k.target) return { key: 'analytics.report.headline.balanced.noTarget', params: { count: k.loggedDays, kcal: fmt.kcal(k.average ?? 0) } };
      return { key: 'analytics.report.headline.balanced.onTrack', params: { n: k.daysOnTrack, total: k.loggedDays } };
    }
    case 'cook':
      if (cur.recipes.cooked === 0) return { key: 'analytics.report.headline.cook.empty' };
      return { key: 'analytics.report.headline.cook.some', params: { count: cur.recipes.cooked } };
  }
}

function tipFor(goal: ReportGoal, cur: AreaNumbers, fmt: LineFormat): Report['tip'] {
  switch (goal) {
    case 'waste': {
      const worst = cur.fridge.wastedItems[0];
      if (worst) return { goal, line: { key: 'analytics.report.tip.waste.named', params: { name: fmt.name(worst.name) }, products: { name: worst.name } }, action: { kind: 'buyLess', names: cur.fridge.wastedItems.slice(0, 3).map((p) => p.name) }, actionLabel: 'analytics.actions.buyLess' };
      return { goal, line: { key: 'analytics.report.tip.waste.none' }, action: { kind: 'fridgeDetails' }, actionLabel: 'analytics.actions.openFridge' };
    }
    case 'spend':
      if (cur.shopping.spentBase == null) return { goal, line: { key: 'analytics.report.tip.spend.prices' }, action: { kind: 'shopping' }, actionLabel: 'analytics.actions.openShopping' };
      return { goal, line: { key: 'analytics.report.tip.spend.list' }, action: { kind: 'shopping' }, actionLabel: 'analytics.actions.openShopping' };
    case 'balanced': {
      const k = cur.kcal;
      if (k.status === 'locked') return { goal, line: { key: 'analytics.report.tip.balanced.locked' }, action: { kind: 'seePlans' }, actionLabel: 'widgets.see_plans' };
      if (k.status === 'ready' && k.macros && k.macros.protein < 20) return { goal, line: { key: 'analytics.report.tip.balanced.protein', params: { pct: k.macros.protein } }, action: { kind: 'recipes' }, actionLabel: 'analytics.actions.breakfastIdeas' };
      return { goal, line: { key: 'analytics.report.tip.balanced.keep' }, action: { kind: 'recipes' }, actionLabel: 'analytics.actions.recipeIdeas' };
    }
    case 'cook': {
      const top = cur.fridge.usedItems[0];
      if (top) return { goal, line: { key: 'analytics.report.tip.cook.named', params: { name: fmt.name(top.name) }, products: { name: top.name } }, action: { kind: 'recipes', product: top.name }, actionLabel: 'analytics.actions.recipeIdeas' };
      return { goal, line: { key: 'analytics.report.tip.cook.plain' }, action: { kind: 'recipes' }, actionLabel: 'analytics.actions.recipeIdeas' };
    }
  }
}

/** The numbers the report shows, by name — what Premium may send, and nothing more. */
export function reportNumbers(a: Analytics, answers: ReportAnswers): Record<string, number> {
  const out: Record<string, number> = {};
  const put = (k: string, v: number | null | undefined) => {
    if (v != null && Number.isFinite(v)) out[k] = v;
  };
  const add = (prefix: '' | 'prev_', n: AreaNumbers) => {
    put(`${prefix}used`, n.fridge.used);
    put(`${prefix}wasted`, n.fridge.wasted);
    put(`${prefix}used_pct`, n.fridge.usedPct);
    put(`${prefix}bought`, n.shopping.bought);
    put(`${prefix}from_list`, n.shopping.fromList);
    put(`${prefix}cooked`, n.recipes.cooked);
    put(`${prefix}servings`, n.recipes.servings);
    put(`${prefix}from_fridge`, n.recipes.fromFridge);
    if (n.kcal.status === 'ready') {
      put(`${prefix}kcal_avg`, n.kcal.average);
      put(`${prefix}kcal_target`, n.kcal.target);
      put(`${prefix}days_on_track`, n.kcal.daysOnTrack);
      put(`${prefix}logged_days`, n.kcal.loggedDays);
      if (n.kcal.macros) put(`${prefix}protein_pct`, n.kcal.macros.protein);
    }
  };
  add('', a.current);
  if (answers.compare) {
    add('prev_', a.previous);
    for (const row of compareRows(a, { money: () => '', name: (s) => s, kcal: String })) if (row.change != null) put(`${row.key}_change`, row.change);
  }
  return out;
}

export function compareRows(a: Analytics, fmt: LineFormat): CompareRow[] {
  const cur = a.current;
  const prev = a.previous;
  const series = (area: AnalyticsArea, n: AreaNumbers, range: Analytics['range']) => areaBars(area, n, range).map((b) => b.value);
  const rows: CompareRow[] = [];
  if (cur.kcal.status === 'ready' && cur.kcal.average != null) {
    const before = prev.kcal.status === 'ready' ? prev.kcal.average : null;
    rows.push({ key: 'kcal', value: fmt.kcal(cur.kcal.average), change: before != null ? cur.kcal.average - before : null, current: series('kcal', cur, a.range), previous: series('kcal', prev, a.previousRange) });
  }
  if (cur.fridge.usedPct != null) {
    rows.push({ key: 'used', value: `${cur.fridge.usedPct}%`, change: prev.fridge.usedPct != null ? cur.fridge.usedPct - prev.fridge.usedPct : null, current: series('fridge', cur, a.range), previous: series('fridge', prev, a.previousRange) });
  }
  rows.push({ key: 'cooked', value: String(cur.recipes.cooked), change: cur.recipes.cooked - prev.recipes.cooked, current: series('recipes', cur, a.range), previous: series('recipes', prev, a.previousRange) });
  rows.push({ key: 'bought', value: String(cur.shopping.bought), change: cur.shopping.bought - prev.shopping.bought, current: series('shopping', cur, a.range), previous: series('shopping', prev, a.previousRange) });
  return rows;
}

export function buildReport(answers: ReportAnswers, a: Analytics, fmt: LineFormat): Report {
  const goals: ReportGoal[] = answers.goals.length ? answers.goals : ['waste'];
  const cur = a.current;
  const order = goals.map((g) => GOAL_ROWS[g]);
  const rows = compareRows(a, fmt)
    .map((r) => (answers.compare ? r : { ...r, change: null }))
    .sort((x, y) => (order.indexOf(x.key) === -1 ? 9 : order.indexOf(x.key)) - (order.indexOf(y.key) === -1 ? 9 : order.indexOf(y.key)));
  return {
    headline: cur.hasData ? headlineFor(goals[0], cur, fmt) : { key: 'analytics.report.headline.empty' },
    rows,
    tip: tipFor(goals[0], cur, fmt),
    numbers: reportNumbers(a, answers),
  };
}

