/**
 * The Fridge widget's "about to expire" Holo message (8 Oct): built on the
 * device, names the day for one product and the count for several, and a tap
 * opens that product or the Expiring Soon list.
 */

jest.mock('@/recipes/rotation', () => ({ cachedForYouRecipes: () => [], markSeen: jest.fn() }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));
jest.mock('@/widgets/links', () => ({ openInventory: jest.fn() }));
jest.mock('@/utils/productNameTranslation', () => ({ translateProductName: (name: string) => name }));

import i18next from 'i18next';
import en from '@/i18n/locales/en.json';
import ua from '@/i18n/locales/ua.json';
import { openInventory } from '@/widgets/links';
import { daysUntil, expiringSoonCard, rescueCard } from '../expiringSoon';
import { cardAction, cardBody } from '../copy';
import { runCardAction } from '../navigate';

const i18n = i18next.createInstance();
void i18n.init({ resources: { en: { translation: en }, uk: { translation: ua } }, lng: 'en', fallbackLng: 'en', interpolation: { escapeValue: false } });
const tEn = i18n.getFixedT('en');
const tUa = i18n.getFixedT('uk');

const now = new Date(2026, 9, 8, 10, 0);
const item = (id: string, name: string, date: string) => ({ id, name, expiration_date: date });

describe('expiringSoonCard', () => {
  it('is null when nothing is expiring', () => {
    expect(expiringSoonCard([], now)).toBeNull();
  });

  it('names the day for one product', () => {
    const card = expiringSoonCard([item('m', 'Milk', '2026-10-09')], now)!;
    expect(card).toMatchObject({ type: 'expiring_soon', widget: 'fridge', itemIds: ['m'], params: { variant: 'single', item: 'Milk', days: 1 } });
    expect(cardBody(tEn, card)).toBe('Milk goes off tomorrow, so take a look.');
    expect(cardAction(tEn, card)).toBe('Open');
    expect(cardBody(tUa, card)).toBe('Milk: термін придатності спливає завтра, тож поглянь.');
  });

  it('says today and in N days', () => {
    expect(cardBody(tEn, expiringSoonCard([item('m', 'Milk', '2026-10-08')], now)!)).toBe('Milk goes off today, so take a look.');
    expect(cardBody(tEn, expiringSoonCard([item('m', 'Milk', '2026-10-11')], now)!)).toBe('Milk goes off in 3 days, so take a look.');
    expect(cardBody(tUa, expiringSoonCard([item('m', 'Milk', '2026-10-10')], now)!)).toBe('Milk: термін придатності спливає через 2 дні, тож поглянь.');
  });

  it('counts several products, Slavic plural forms included', () => {
    const three = expiringSoonCard([item('a', 'Milk', '2026-10-08'), item('b', 'Yogurt', '2026-10-09'), item('c', 'Spinach', '2026-10-10')], now)!;
    expect(three.itemIds).toEqual(['a', 'b', 'c']);
    expect(cardBody(tEn, three)).toBe('3 products go off within three days, starting with Milk.');
    expect(cardAction(tEn, three)).toBe('See them');
    expect(cardBody(tUa, three)).toBe('У 3 продуктів скоро спливає термін, перший — Milk.');
    const many = Array.from({ length: 21 }, (_, i) => item(String(i), i === 0 ? 'Milk' : `P${i}`, '2026-10-09'));
    expect(cardBody(tUa, expiringSoonCard(many, now)!)).toBe('У 21 продукту скоро спливає термін, перший — Milk.');
  });
});

describe('daysUntil', () => {
  it('counts local calendar days and never goes below today', () => {
    expect(daysUntil('2026-10-08', now)).toBe(0);
    expect(daysUntil('2026-10-09', now)).toBe(1);
    expect(daysUntil('2026-10-07', now)).toBe(0);
    expect(daysUntil(new Date(2026, 9, 10, 23, 30).toISOString(), now)).toBe(2);
  });
});

describe('tapping the message', () => {
  it('opens the product when there is one', () => {
    const navigate = jest.fn();
    expect(runCardAction(expiringSoonCard([item('m', 'Milk', '2026-10-09')], now)!, { navigate })).toBe(true);
    expect(navigate).toHaveBeenCalledWith('ItemDetail', { itemId: 'm' });
  });

  it('opens the Expiring Soon list when there are several', () => {
    const navigate = jest.fn();
    runCardAction(expiringSoonCard([item('a', 'Milk', '2026-10-08'), item('b', 'Yogurt', '2026-10-09')], now)!, { navigate });
    expect(navigate).not.toHaveBeenCalled();
    expect(openInventory).toHaveBeenCalledWith({ navigate }, { openExpiring: true });
  });
});

describe('rescueCard', () => {
  it('is null when nothing ends within two days', () => {
    expect(rescueCard([])).toBeNull();
  });

  it('counts what ends within two days under rescue.home and opens the Rescue mission', () => {
    const one = rescueCard([item('m', 'Milk', '2026-10-08')])!;
    expect(one).toMatchObject({ type: 'expiring_soon', widget: 'fridge', itemIds: ['m'] });
    expect(cardBody(tEn, one)).toBe('1 product ends within two days, starting with Milk.');
    expect(cardAction(tEn, one)).toBe('Start rescue');
    const two = rescueCard([item('a', 'Milk', '2026-10-08'), item('b', 'Yogurt', '2026-10-09')])!;
    expect(cardBody(tEn, two)).toBe('2 products end within two days, starting with Milk.');
    const navigate = jest.fn();
    expect(runCardAction(one, { navigate })).toBe(true);
    expect(navigate).toHaveBeenCalledWith('RescueMission');
  });
});
