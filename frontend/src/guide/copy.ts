/**
 * Card copy (S14): one place that turns a card into its sentence and its
 * action label, so the guide card, the bubbles and the sheet read the same.
 * Slot and product names are localised here (`kcal.slot.*`, the product
 * dictionary) instead of leaking English into the UA body.
 */

import type { TFunction } from 'i18next';
import type { Card } from './rules';
import type { FallbackLine } from './fallback';
import type { TapLine } from './tapLines';
import type { RememberLine } from './remember';
import { translateProductName } from '@/utils/productNameTranslation';
import { formatPrice } from '@/utils/currencyConversion';

export function cardParams(t: TFunction, card: Card): Record<string, unknown> {
  const p: Record<string, unknown> = { ...card.params };
  if (typeof p.slot === 'string') p.slot = t(`kcal.slot.${p.slot}`, { defaultValue: p.slot }).toLowerCase();
  // Product names come from the server in English; show the user's language (8 Oct).
  if (typeof p.item === 'string') p.item = translateProductName(p.item);
  if (typeof p.days === 'number') {
    p.when = p.days <= 0 ? t('guide.expiring_soon.today') : p.days === 1 ? t('guide.expiring_soon.tomorrow') : t('guide.expiring_soon.in_days', { count: p.days });
  }
  return p;
}

/**
 * `params.variant` picks a sub-key, so one type can say one product or several without a count.
 * `params.copy` names a key outside `guide.*` for a card that belongs to its own feature.
 */
function copyKey(card: Card): string {
  if (typeof card.params.copy === 'string') return card.params.copy;
  const variant = card.params.variant;
  return typeof variant === 'string' ? `guide.${card.type}.${variant}` : `guide.${card.type}`;
}

export function cardBody(t: TFunction, card: Card): string {
  return t(`${copyKey(card)}.body`, { ...cardParams(t, card), defaultValue: '' });
}

export function cardAction(t: TFunction, card: Card): string {
  return t(`${copyKey(card)}.action`, { ...cardParams(t, card), defaultValue: '' });
}

/** Holo's fallback line (`fallback.ts`) in the user's language: product names, the recipe's own title, the user's money format. */
export function fallbackText(t: TFunction, line: Pick<FallbackLine, 'key' | 'params' | 'target'>, lang: string): string {
  const p: Record<string, unknown> = { ...line.params };
  if (typeof p.item === 'string') p.item = translateProductName(p.item);
  if (line.target?.kind === 'recipe') {
    // Lazy: the title cache sits on the recipe services, which bubble hosts' tests do not load.
    const { cachedLocalizedTitle } = require('@/widgets/data/recipes') as typeof import('@/widgets/data/recipes');
    p.recipe = cachedLocalizedTitle(line.target.recipeId, lang) ?? p.recipe;
  }
  if (typeof p.amount === 'number' && typeof p.currency === 'string') p.amount = formatPrice(p.amount, p.currency);
  return t(line.key, p);
}

/** Holo remembers (`remember.ts`): yesterday's line, then today's next item on its own line. */
export function rememberText(t: TFunction, line: RememberLine, lang: string): string {
  const said = fallbackText(t, line.yesterday, lang);
  return line.next ? `${said}\n${t('guide.remember.next', { item: translateProductName(line.next.name) })}` : said;
}

/** A header Holo line (`tapLines.ts`): the fallback wording plus "today", "tomorrow" or "in N days". */
export function tapText(t: TFunction, line: TapLine, lang: string): string {
  const days = line.params?.days;
  const when = typeof days === 'number' ? (days <= 0 ? t('guide.expiring_soon.today') : days === 1 ? t('guide.expiring_soon.tomorrow') : t('guide.expiring_soon.in_days', { count: days })) : undefined;
  return fallbackText(t, { key: line.key, params: when ? { ...line.params, when } : line.params, target: line.target }, lang);
}
