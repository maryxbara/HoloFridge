/**
 * The "subscription belongs to another account" alert has its own copy in every
 * locale the app ships, in the Holo voice: one sentence, no exclamation mark.
 */

const LOCALES = ['en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'da', 'sv', 'fi', 'pl', 'lt', 'ro', 'ru', 'ua'];
const KEYS = ['ownedByOtherAccountTitle', 'ownedByOtherAccountMessage'] as const;

const pricing = (lng: string): Record<string, string> => require(`../locales/${lng}.json`).pricing;

describe.each(LOCALES)('%s', (lng) => {
  it.each(KEYS)('pricing.%s', (key) => {
    const text = pricing(lng)[key];

    expect(typeof text).toBe('string');
    expect(text.trim()).not.toBe('');
    expect(text).not.toContain('!');
    if (lng !== 'en') expect(text).not.toBe(pricing('en')[key]);
  });

  it('the message is one sentence', () => {
    expect(pricing(lng).ownedByOtherAccountMessage.match(/[.?]/g) ?? []).toHaveLength(1);
  });
});
