/**
 * Badge copy with the user's currency. The three Savings badges are measured
 * in the currency the user chose (existing setting), so their name and
 * sentences carry that symbol: "50€ Saved", "£50 Saved". Everything else is
 * a plain i18n key per badge.
 */

import { useTranslation } from 'react-i18next';
import { CURRENCIES } from '@/utils/currencyConversion';
import type { Badge } from './catalog';

type T = (key: string, options?: Record<string, unknown>) => string;

/**
 * A whole number grouped the way the app language groups thousands — 2 000
 * (uk), 2,000 (en), 2.000 (de) — where a space separator is always the narrow
 * no-break space.
 */
export function groupThousands(n: number, language = 'en'): string {
  const locale = language === 'ua' ? 'uk' : language;
  let s: string;
  try {
    s = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.round(n));
  } catch {
    s = String(Math.round(n));
  }
  return s.replace(/[ \u00A0\u202F]/g, '\u202F');
}

/** A whole-number amount with the currency's symbol in its usual place: 50€ · £50 · 50 zł · 2 000₴. */
export function formatThreshold(amount: number, currencyCode: string, language?: string): string {
  const c = CURRENCIES[currencyCode] ?? CURRENCIES.USD;
  const n = groupThousands(amount, language);
  const space = c.symbolSpace ? ' ' : '';
  return c.symbolPosition === 'before' ? `${c.symbol}${space}${n}` : `${n}${space}${c.symbol}`;
}

export function badgeCopy(t: T, badge: Badge, currencyCode: string, part: 'title' | 'how' | 'earned', language?: string): string {
  if (badge.unit === 'money') return t(`achievementsV2.badges.saved.${part}`, { amount: formatThreshold(badge.target, currencyCode, language) });
  return t(`achievementsV2.badges.${badge.key}.${part}`);
}

/** Hook form for components: `const copy = useBadgeCopy(currency); copy(badge, 'title')`. */
export function useBadgeCopy(currencyCode: string): (badge: Badge, part: 'title' | 'how' | 'earned') => string {
  const { t, i18n } = useTranslation();
  return (badge, part) => badgeCopy(t as T, badge, currencyCode, part, i18n?.language);
}
