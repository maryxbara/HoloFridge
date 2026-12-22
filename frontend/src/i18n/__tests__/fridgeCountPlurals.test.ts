/**
 * Fridge sections and the expiring sheet render a count and its noun from one
 * plural key, so "2 днів" / "22 продуктів" cannot come back.
 */
import i18n from '@/i18n';

const items = (count: number) => i18n.t('home.items', { count });
const daysLeft = (count: number) => i18n.t('home.daysLeft', { count });
const expiredAgo = (count: number) => i18n.t('home.expiredDaysAgo', { count });

afterAll(async () => {
  await i18n.changeLanguage('en');
});

it('Ukrainian: one covers 21, few 2–4 and 22–24, many 5–20', async () => {
  await i18n.changeLanguage('ua');
  expect(items(1)).toBe('1 продукт');
  expect(items(21)).toBe('21 продукт');
  expect(items(2)).toBe('2 продукти');
  expect(items(22)).toBe('22 продукти');
  expect(items(11)).toBe('11 продуктів');
  expect(items(65)).toBe('65 продуктів');
  expect(daysLeft(2)).toBe('2 дні залишилось');
  expect(daysLeft(5)).toBe('5 днів залишилось');
  expect(daysLeft(21)).toBe('21 день залишився');
  expect(expiredAgo(3)).toBe('Прострочено 3 дні тому');
  expect(expiredAgo(12)).toBe('Прострочено 12 днів тому');
});

it('Russian, Polish, Lithuanian and Romanian pick their own forms', async () => {
  await i18n.changeLanguage('ru');
  expect(items(22)).toBe('22 продукта');
  expect(daysLeft(2)).toBe('Осталось 2 дня');
  await i18n.changeLanguage('pl');
  expect(items(22)).toBe('22 produkty');
  expect(items(25)).toBe('25 produktów');
  await i18n.changeLanguage('lt');
  expect(items(21)).toBe('21 produktas');
  expect(items(15)).toBe('15 produktų');
  expect(daysLeft(2)).toBe('Liko 2 dienos');
  await i18n.changeLanguage('ro');
  expect(items(2)).toBe('2 articole');
  expect(items(22)).toBe('22 de articole');
});

it('English keeps one/other', async () => {
  await i18n.changeLanguage('en');
  expect(items(1)).toBe('1 item');
  expect(items(65)).toBe('65 items');
  expect(daysLeft(2)).toBe('2 days left');
  expect(expiredAgo(1)).toBe('Expired 1 day ago');
});
