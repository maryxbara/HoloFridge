/**
 * Every certificate on the wall has its own name in EN and UA (16 Nov, Mariia):
 * 5 subjects × 4 levels, none left to the "Fridge. Pro" fallback, and no two alike.
 */

import en from '@/i18n/locales/en.json';
import ua from '@/i18n/locales/ua.json';
import { CERT_LEVELS, CERT_SUBJECTS, WALL_SIZE } from '@/academy/exam';

describe.each([
  ['en', en],
  ['ua', ua],
])('certificate names (%s)', (_lang, locale) => {
  const titles = (locale as { academy: { cert: { title: Record<string, string> } } }).academy.cert.title;
  const keys = CERT_SUBJECTS.flatMap((s) => CERT_LEVELS.map((l) => `${s}_${l}`));

  it('names all 20, each one different', () => {
    expect(keys).toHaveLength(WALL_SIZE);
    for (const k of keys) expect([k, typeof titles[k] === 'string' && titles[k].length > 0]).toEqual([k, true]);
    expect(new Set(keys.map((k) => titles[k])).size).toBe(WALL_SIZE);
  });

  it('keeps the house style: no "!", never "unlimited"', () => {
    for (const k of keys) expect(titles[k]).not.toMatch(/!|unlimited|безлім/i);
  });
});
