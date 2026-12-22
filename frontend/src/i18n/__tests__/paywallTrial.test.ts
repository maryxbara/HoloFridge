/**
 * The PlanCard trial line resolves to real copy in every language the app
 * runs in, in the CLDR plural form for that count. Ukrainian runs as 'uk'
 * (useLanguageStore maps the stored 'ua'), which is what selects its plurals.
 */
import i18n from '@/i18n';

const LOCALES = ['en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'da', 'sv', 'fi', 'pl', 'lt', 'ro', 'ru', 'uk'];
const OPTIONS = { price: '€59.99', period: '/ year' };

describe('paywall.trial', () => {
  describe.each(LOCALES)('%s', (lng) => {
    const t = i18n.getFixedT(lng);

    it.each([7, 3])('count %i', (count) => {
      const text = t('paywall.trial', { count, ...OPTIONS });

      expect(text).toContain(String(count));
      expect(text).not.toContain('paywall.trial');

      const form = new Intl.PluralRules(lng).select(count);
      const template = i18n.getResource(lng, 'translation', `paywall.trial_${form}`) as string;
      expect(template).toBeDefined();
      expect(text).toBe(
        template
          .replace('{{count}}', String(count))
          .replace('{{price}}', OPTIONS.price)
          .replace('{{period}}', OPTIONS.period),
      );
    });

    it.each([7, 3, 21])('the card headline for count %i, in that form', (count) => {
      const form = new Intl.PluralRules(lng).select(count);
      const template = i18n.getResource(lng, 'translation', `paywall.trial_head_${form}`) as string;
      expect(template).toBeDefined();
      expect(t('paywall.trial_head', { count })).toBe(template.replace('{{count}}', String(count)));
    });

    it('the line under the headline carries the price and period', () => {
      const text = t('paywall.trial_then', OPTIONS);
      expect(text).toContain(OPTIONS.price);
      expect(text).toContain(OPTIONS.period);
      expect(text).not.toContain('paywall.');
    });
  });
});
