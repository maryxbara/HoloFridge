/**
 * Bars for an area as the widget, the page and the details draw them: at most
 * seven, labelled by weekday for a week and by date for longer periods; the
 * kcal tooltip reads "Thu · 1 250 kcal · 2 meals".
 */

import { areaBars, type AnalyticsArea, type AnalyticsPeriod, type AreaNumbers, type PeriodRange } from './summary';
import type { ChartBar } from './AnalyticsParts';

export interface ChartFormat {
  weekday: (date: string) => string;
  weekdayLetter: (date: string) => string;
  dayMonth: (date: string) => string;
  range: (from: string, to: string) => string;
  kcal: (n: number) => string;
}

type T = (key: string, opts?: Record<string, unknown>) => string;

export interface AreaChart {
  bars: ChartBar[];
  tooltip: (i: number) => string;
}

export function areaChart(area: AnalyticsArea, n: AreaNumbers, range: PeriodRange, period: AnalyticsPeriod, fmt: ChartFormat, t: T): AreaChart {
  const raw = areaBars(area, n, range);
  const single = raw.every((b) => b.from === b.to);
  const bars: ChartBar[] = raw.map((b) => ({
    value: b.value,
    label: period === 'week' ? fmt.weekdayLetter(b.from) : fmt.dayMonth(b.from),
    present: area === 'kcal' ? (b.meals ?? 0) > 0 : true,
  }));
  const when = (i: number) => (single ? fmt.weekday(raw[i].from) : fmt.range(raw[i].from, raw[i].to));
  const tooltip = (i: number) =>
    area === 'kcal'
      ? t('analytics.chart.dayTip', { day: when(i), kcal: fmt.kcal(raw[i].value), count: raw[i].meals ?? 0 })
      : t(`analytics.chart.countTip.${area}`, { day: when(i), count: raw[i].value });
  return { bars, tooltip };
}
