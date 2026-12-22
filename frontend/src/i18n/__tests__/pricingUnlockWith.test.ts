/**
 * The Pricing banner for a locked feature (2 Nov): "Доступно зі Standard", not
 * "Розблокуйте з Стандарт". Ukrainian, Russian, Polish and Lithuanian say it
 * per plan with the Latin name; the other locales keep their sentence.
 */
import i18n from '@/i18n';

const banner = (plan: 'standard' | 'premium') => i18n.t('pricing.unlockWith', { context: plan, plan: i18n.t(`pricing.plans.${plan}.name`) });

afterAll(async () => {
  await i18n.changeLanguage('en');
});

it.each([
  ['ua', 'Доступно зі Standard', 'Доступно з Premium'],
  ['ru', 'Доступно в Standard', 'Доступно в Premium'],
  ['pl', 'Dostępne w planie Standard', 'Dostępne w planie Premium'],
  ['lt', 'Įtraukta į Standard', 'Įtraukta į Premium'],
])('%s names the plan in Latin', async (lng, standard, premium) => {
  await i18n.changeLanguage(lng);
  expect(banner('standard')).toBe(standard);
  expect(banner('premium')).toBe(premium);
});

it.each([
  ['en', 'Unlock this with Standard'],
  ['de', 'Schalte dies mit Standard frei'],
])('%s keeps its sentence', async (lng, standard) => {
  await i18n.changeLanguage(lng);
  expect(banner('standard')).toBe(standard);
});
