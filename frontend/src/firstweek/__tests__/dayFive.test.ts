/**
 * First Week Day 5 stays "Your Holo grows" (Phase 3 C): the evening check-in
 * is not a First Week step, and the day keeps its key, copy and place.
 */

import fs from 'node:fs';
import path from 'node:path';
import { QUEST } from '../quest';

const LOCALES = ['en', 'ua', 'da', 'de', 'es', 'fi', 'fr', 'it', 'lt', 'nl', 'pl', 'pt', 'ro', 'ru', 'sv'];
const read = (l: string) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'i18n', 'locales', `${l}.json`), 'utf8'));

it('day 5 is "grow"', () => {
  expect(QUEST.find((d) => d.day === 5)).toEqual({ day: 5, key: 'grow', rewardDay: null });
  expect(QUEST.map((d) => d.key)).not.toContain('checkin');
});

it('reads "Your Holo grows" in EN and UA, and has its own title in every language', () => {
  expect(read('en').firstweek.days.grow.title).toBe('Your Holo grows');
  expect(read('ua').firstweek.days.grow.title).toBe('Ваш Holo росте');
  for (const l of LOCALES) {
    const grow = read(l).firstweek.days.grow;
    expect(grow.title).toContain('Holo');
    expect(grow.title).not.toMatch(/check|tonight/i);
  }
});
