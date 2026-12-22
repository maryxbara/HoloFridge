/**
 * Academy counts go through real i18next plural selection in every locale whose
 * forms depend on the number, with Portuguese resolved by pt-PT rules.
 */
import i18n from '@/i18n';

const COUNTS = [0, 1, 2, 4, 5, 10, 11, 20, 21, 22, 31] as const;

const days = (count: number) => i18n.t('academy.card.days', { count });
const rescued = (count: number) => i18n.t('academy.done.title_rescued', { count });
const rescues = (count: number) => i18n.t('academy.cook.rescues', { count, n: count });
const endsIn = (count: number) => i18n.t('academy.cook.ends_in', { n: count, count });

const row = (fn: (n: number) => string) => COUNTS.map((n) => fn(n));

afterAll(async () => {
  await i18n.changeLanguage('en');
});

it('Lithuanian: one 1/21/31, few 2–9 and 22, other 0 and 10–20', async () => {
  await i18n.changeLanguage('lt');
  expect(row(days)).toEqual([
    '0 dienų', '1 diena', '2 dienos', '4 dienos', '5 dienos', '10 dienų',
    '11 dienų', '20 dienų', '21 diena', '22 dienos', '31 diena',
  ]);
  expect(row(rescued)).toEqual([
    '0 produktų išgelbėta.', '1 produktas išgelbėtas.', '2 produktai išgelbėti.', '4 produktai išgelbėti.',
    '5 produktai išgelbėti.', '10 produktų išgelbėta.', '11 produktų išgelbėta.', '20 produktų išgelbėta.',
    '21 produktas išgelbėtas.', '22 produktai išgelbėti.', '31 produktas išgelbėtas.',
  ]);
  expect(endsIn(21)).toBe('liko: 21 d.');
});

it('Polish: one 1 only, few 2–4 and 22, many 0, 5–21 and 31', async () => {
  await i18n.changeLanguage('pl');
  expect(row(days)).toEqual([
    '0 dni', '1 dzień', '2 dni', '4 dni', '5 dni', '10 dni',
    '11 dni', '20 dni', '21 dni', '22 dni', '31 dni',
  ]);
  expect(row(rescued)).toEqual([
    'Uratowano 0 produktów.', 'Uratowano 1 produkt.', 'Uratowano 2 produkty.', 'Uratowano 4 produkty.',
    'Uratowano 5 produktów.', 'Uratowano 10 produktów.', 'Uratowano 11 produktów.', 'Uratowano 20 produktów.',
    'Uratowano 21 produktów.', 'Uratowano 22 produkty.', 'Uratowano 31 produktów.',
  ]);
});

it('Romanian: one 1, few 0 and 2–19, other ("de") from 20', async () => {
  await i18n.changeLanguage('ro');
  expect(row(days)).toEqual([
    '0 zile', '1 zi', '2 zile', '4 zile', '5 zile', '10 zile',
    '11 zile', '20 de zile', '21 de zile', '22 de zile', '31 de zile',
  ]);
  expect(row(endsIn)).toEqual([
    'expiră în 0 zile', 'expiră în 1 zi', 'expiră în 2 zile', 'expiră în 4 zile', 'expiră în 5 zile',
    'expiră în 10 zile', 'expiră în 11 zile', 'expiră în 20 de zile', 'expiră în 21 de zile',
    'expiră în 22 de zile', 'expiră în 31 de zile',
  ]);
});

it('Russian: one 1/21/31, few 2–4 and 22, many 0 and 5–20, with count passed alongside n', async () => {
  await i18n.changeLanguage('ru');
  expect(row(days)).toEqual([
    '0 дней', '1 день', '2 дня', '4 дня', '5 дней', '10 дней',
    '11 дней', '20 дней', '21 день', '22 дня', '31 день',
  ]);
  expect(row(rescues)).toEqual([
    'спасает 0 продуктов', 'спасает 1 продукт', 'спасает 2 продукта', 'спасает 4 продукта',
    'спасает 5 продуктов', 'спасает 10 продуктов', 'спасает 11 продуктов', 'спасает 20 продуктов',
    'спасает 21 продукт', 'спасает 22 продукта', 'спасает 31 продукт',
  ]);
  expect(endsIn(21)).toBe('до конца срока: 21 д.');
});

it('Swedish: one 1 only', async () => {
  await i18n.changeLanguage('sv');
  expect(row(days)).toEqual([
    '0 dagar', '1 dag', '2 dagar', '4 dagar', '5 dagar', '10 dagar',
    '11 dagar', '20 dagar', '21 dagar', '22 dagar', '31 dagar',
  ]);
  expect(row(endsIn)).toEqual([
    'går ut om 0 dagar', 'går ut om 1 dag', 'går ut om 2 dagar', 'går ut om 4 dagar', 'går ut om 5 dagar',
    'går ut om 10 dagar', 'går ut om 11 dagar', 'går ut om 20 dagar', 'går ut om 21 dagar',
    'går ut om 22 dagar', 'går ut om 31 dagar',
  ]);
});

it('Portuguese uses pt-PT rules: one is 1 only, so 0 is plural', async () => {
  await i18n.changeLanguage('pt');
  expect(i18n.language).toBe('pt');
  expect(row(days)).toEqual([
    '0 dias', '1 dia', '2 dias', '4 dias', '5 dias', '10 dias',
    '11 dias', '20 dias', '21 dias', '22 dias', '31 dias',
  ]);
  expect(row(rescued)).toEqual([
    '0 produtos salvos.', '1 produto salvo.', '2 produtos salvos.', '4 produtos salvos.',
    '5 produtos salvos.', '10 produtos salvos.', '11 produtos salvos.', '20 produtos salvos.',
    '21 produtos salvos.', '22 produtos salvos.', '31 produtos salvos.',
  ]);
});
