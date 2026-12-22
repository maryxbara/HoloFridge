/**
 * The trial offer sheet's copy resolves to real text in every language the app
 * runs in, in the CLDR plural form for the store's trial length, with the
 * store's price kept. Ukrainian runs as 'uk'.
 */
import i18n from '@/i18n';

const LOCALES = ['en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'da', 'sv', 'fi', 'pl', 'lt', 'ro', 'ru', 'uk'];
const PRICE = { price: '€59.99', period: '/ year' };

describe('pricing.trialSheet', () => {
  describe.each(LOCALES)('%s', (lng) => {
    const t = i18n.getFixedT(lng);

    it.each([7, 3, 14, 21])('headline and start button for %i days, in that form', (count) => {
      const form = new Intl.PluralRules(lng).select(count);
      for (const key of ['pricing.trialSheet.headlineTrial', 'pricing.trialSheet.startTrial']) {
        const template = i18n.getResource(lng, 'translation', `${key}_${form}`) as string;
        expect(template).toBeDefined();
        expect(t(key, { count })).toBe(template.replace('{{count}}', String(count)));
      }
    });

    it('every line carries the price where it should, and nothing is a raw key', () => {
      for (const key of ['thenPrice', 'billedPrice', 'startBilled']) {
        const text = t(`pricing.trialSheet.${key}`, PRICE);
        expect(text).toContain(PRICE.price);
        expect(text).toContain(PRICE.period);
      }
      for (const key of ['headline', 'headlineFreeTrial', 'startFreeTrial', 'priceLoading', 'priceUnavailable', 'seeAll', 'otherPlans',
        'checks.fridgeRecipes', 'checks.photoMeal', 'checks.shoppingBudget', 'checks.familyFridge']) {
        const text = t(`pricing.trialSheet.${key}`);
        expect(text).not.toContain('pricing.');
        expect(text).not.toContain('!');
      }
    });

    it('the wording for a trial of unknown length names no number', () => {
      for (const key of ['headlineFreeTrial', 'startFreeTrial']) {
        expect(t(`pricing.trialSheet.${key}`)).not.toMatch(/\d/);
      }
    });
  });
});
