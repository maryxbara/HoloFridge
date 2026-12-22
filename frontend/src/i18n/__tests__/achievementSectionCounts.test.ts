/**
 * The achievements section headers are letter-spaced caps, where a word like
 * "з" reads as a digit ("8 3 21"), so every locale writes the count as 8/21.
 */
import i18n from '@/i18n';

const LOCALES = ['en', 'ua', 'ru', 'pl', 'lt', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'sv', 'da', 'fi', 'ro'];

afterAll(async () => {
  await i18n.changeLanguage('en');
});

it.each(LOCALES)('%s: section counts read earned/total', async (lng) => {
  await i18n.changeLanguage(lng);
  expect(i18n.t('achievementsV2.screen.of', { earned: 8, total: 21 })).toBe('8/21');
  expect(i18n.t('achievementsV2.strip.eyebrow', { earned: 8, total: 21 })).toMatch(/ · 8\/21$/);
});

it('Ukrainian Profile strip reads Досягнення · 8/21', async () => {
  await i18n.changeLanguage('ua');
  expect(i18n.t('achievementsV2.strip.eyebrow', { earned: 8, total: 21 })).toBe('Досягнення · 8/21');
});
