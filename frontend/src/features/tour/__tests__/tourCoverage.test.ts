import { ROUTE_TO_PAGE, TOUR_STEPS } from '../steps';

const LOCALES = ['en', 'ua', 'da', 'de', 'es', 'fi', 'fr', 'it', 'lt', 'nl', 'pl', 'pt', 'ro', 'ru', 'sv'] as const;

describe('guided tour coverage', () => {
  it('every step lives on a page some route opens', () => {
    const pages = new Set(Object.values(ROUTE_TO_PAGE));
    expect(TOUR_STEPS.filter((s) => !pages.has(s.pageId)).map((s) => s.id)).toEqual([]);
  });

  it.each(LOCALES)('every step has a title and text in %s', (locale) => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const steps = require(`../../../i18n/locales/${locale}.json`).tour.steps as Record<string, Record<string, { title?: string; text?: string }>>;
    const missing = TOUR_STEPS.filter((s) => {
      const [page, rest] = [s.id.slice(0, s.id.indexOf('.')), s.id.slice(s.id.indexOf('.') + 1)];
      const copy = steps[page]?.[rest];
      return !copy?.title?.trim() || !copy?.text?.trim();
    }).map((s) => s.id);
    expect(missing).toEqual([]);
  });

  it('step copy follows the Holo voice', () => {
    for (const locale of LOCALES) {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const steps = require(`../../../i18n/locales/${locale}.json`).tour.steps as Record<string, Record<string, { title: string; text: string }>>;
      for (const s of TOUR_STEPS) {
        const [page, rest] = [s.id.slice(0, s.id.indexOf('.')), s.id.slice(s.id.indexOf('.') + 1)];
        const copy = steps[page]?.[rest];
        if (!copy) continue;
        expect(`${locale} ${s.id}: ${copy.title} ${copy.text}`).not.toMatch(/!/);
      }
    }
  });
});
