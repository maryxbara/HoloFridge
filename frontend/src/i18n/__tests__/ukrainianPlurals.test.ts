/**
 * Ukrainian is stored as 'ua' everywhere the app keeps a language, but i18next
 * chooses plural forms by language code and only knows Ukrainian as 'uk'.
 */
jest.mock('@/utils/storage', () => ({
  LEGACY_CHOICE_TIMESTAMP: 1,
  createLanguageStorage: () => ({
    getItem: async () => ({ state: { language: 'ua', languageChosenAt: 1_700_000_000_000 }, version: 0 }),
    setItem: async () => {},
    removeItem: async () => {},
  }),
}));

import i18n, { toI18nLanguage } from '@/i18n';
import { useLanguageStore } from '@/store/useLanguageStore';

const settle = () => new Promise((resolve) => setImmediate(resolve));

const days = (count: number) => i18n.t('common.daysCount', { count });

function expectUkrainianForms() {
  expect(days(1)).toBe('1 день');
  expect(days(3)).toBe('3 дні');
  expect(days(7)).toBe('7 днів');
  expect(days(21)).toBe('21 день');
}

afterAll(async () => {
  await i18n.changeLanguage('en');
});

it("a stored 'ua' reaches i18next as 'uk' and counts take the Ukrainian forms", async () => {
  await useLanguageStore.persist.rehydrate();
  expect(useLanguageStore.getState().language).toBe('ua');

  useLanguageStore.getState().resolveInitialLanguage();
  await settle();

  expect(i18n.language).toBe('uk');
  expect(useLanguageStore.getState().language).toBe('ua');
  expectUkrainianForms();
});

it("a direct switch to 'ua' is normalised by the i18n layer too", async () => {
  await i18n.changeLanguage('en');
  expect(days(21)).toBe('21 days');
  await i18n.changeLanguage('ua');
  expect(i18n.language).toBe('uk');
  expectUkrainianForms();
});

it('only Ukrainian is renamed', () => {
  expect(toI18nLanguage('ua')).toBe('uk');
  expect(toI18nLanguage('uk')).toBe('uk');
  expect(toI18nLanguage('ru')).toBe('ru');
  expect(toI18nLanguage('en')).toBe('en');
});
