/**
 * How Analytics writes its numbers: money from the USD base into the user's
 * currency (Profile's choice, else the one Profile derives from the app
 * language — never a bare "$"), product amounts in the product's own unit,
 * product names and dates in the app language.
 */

import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useUserStore } from '@/store/useUserStore';
import { convertPrice, formatPrice } from '@/utils/currencyConversion';
import { normalizeUnit } from '@/utils/amountSystem';
import type { ProductLine } from './summary';
import type { OutcomeTally } from '@/rescue/outcomes';
import { tally } from '@/jar/jar';

/** Profile's language → currency fallback (ProfileScreen CURRENCY_MAP), codes only. */
import { currencyFor } from '@/utils/currencyFor';
export { currencyFor, currencyForCountry } from '@/utils/currencyFor';

export interface AnalyticsFormat {
  /** USD base → "€10", or "—" for null. */
  money: (base: number | null) => string;
  /** Holo's jar total for a period: the estimate (USD base) plus the user's Rescue prices; "≈" when any part is an estimate, "—" at 0. */
  saved: (estimateBase: number | null, rescues: readonly OutcomeTally[]) => string;
  /** A count or "—" for null. */
  count: (n: number | null) => string;
  /** "200 g", "3 pcs"; empty when the amount is not known in one unit. */
  amount: (p: Pick<ProductLine, 'qty' | 'unit'>) => string;
  name: (raw: string) => string;
  /** "Wed, 8 Oct". */
  day: (date: string) => string;
  /** "W" — the weekday's first letter. */
  weekdayLetter: (date: string) => string;
  /** "Thu". */
  weekday: (date: string) => string;
  /** "6 Oct". */
  dayMonth: (date: string) => string;
  /** "6 – 12 Oct". */
  range: (from: string, to: string) => string;
  kcal: (n: number) => string;
}

function parseDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function useAnalyticsFormat(): AnalyticsFormat {
  const { t, i18n } = useTranslation();
  const { formatWithUnit, translateUnit } = useMeasurementSystem();
  const { getTranslatedName } = useProductTranslation([]);
  const settingsCode = useUserStore((s) => s.settings?.currency?.code);
  const language = useUserStore((s) => s.settings?.language) || i18n?.language;
  const country = useUserStore((s) => s.settings?.country);
  const currencyCode = currencyFor(settingsCode, language, country);
  const locale = (i18n?.language === 'ua' ? 'uk' : i18n?.language) || 'en';

  const money = useCallback((base: number | null) => (base == null ? '—' : formatPrice(convertPrice(base, currencyCode), currencyCode)), [currencyCode]);
  const saved = useCallback(
    (estimateBase: number | null, rescues: readonly OutcomeTally[]) => {
      const estimate = estimateBase != null && estimateBase > 0 ? convertPrice(estimateBase, currencyCode) : 0;
      const total = Math.round((estimate + tally(rescues, currencyCode).kept) * 100) / 100;
      if (!(total > 0)) return '—';
      const amount = formatPrice(total, currencyCode);
      return estimate > 0 ? t('common.approx', { amount }) : amount;
    },
    [currencyCode, t],
  );
  const count = useCallback((n: number | null) => (n == null ? '—' : new Intl.NumberFormat(locale).format(n)), [locale]);
  const amount = useCallback(
    (p: Pick<ProductLine, 'qty' | 'unit'>) => {
      if (p.qty == null || !p.unit) return '';
      if (normalizeUnit(p.unit) === 'pcs') return `${Math.round(p.qty)} ${translateUnit('pcs')}`;
      return formatWithUnit(p.qty, p.unit);
    },
    [formatWithUnit, translateUnit],
  );
  const name = useCallback((raw: string) => getTranslatedName(raw) || raw, [getTranslatedName]);
  const fmt = useCallback((date: string, opts: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat(locale, opts).format(parseDate(date));
    } catch {
      return date;
    }
  }, [locale]);
  const day = useCallback((date: string) => fmt(date, { weekday: 'short', day: 'numeric', month: 'short' }), [fmt]);
  const weekday = useCallback((date: string) => fmt(date, { weekday: 'short' }), [fmt]);
  const weekdayLetter = useCallback((date: string) => weekday(date).slice(0, 1).toUpperCase(), [weekday]);
  const dayMonth = useCallback((date: string) => fmt(date, { day: 'numeric', month: 'short' }), [fmt]);
  const range = useCallback((from: string, to: string) => `${dayMonth(from)} – ${dayMonth(to)}`, [dayMonth]);
  const kcal = useCallback((n: number) => new Intl.NumberFormat(locale).format(Math.round(n)), [locale]);

  return useMemo(() => ({ money, saved, count, amount, name, day, weekday, weekdayLetter, dayMonth, range, kcal }), [money, saved, count, amount, name, day, weekday, weekdayLetter, dayMonth, range, kcal]);
}
