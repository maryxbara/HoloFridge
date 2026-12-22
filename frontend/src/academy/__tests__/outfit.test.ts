/**
 * Holo's outfit by day (P7): one function picks the art, and each stage has
 * its own file so new art is a file swap.
 */

import fs from 'fs';
import path from 'path';
import { holoOutfit, holoOutfitForDay } from '../outfit';

const ASSETS = path.join(__dirname, '../../assets/holo');
const uri = (src: unknown) => JSON.stringify(src);

it('maps each day to its stage', () => {
  expect([1, 2, 6].map(holoOutfit)).toEqual(['plain', 'plain', 'plain']);
  expect([7, 13].map(holoOutfit)).toEqual(['jacket', 'jacket']);
  expect([14, 20].map(holoOutfit)).toEqual(['jacket_cap', 'jacket_cap']);
  expect([21, 30].map(holoOutfit)).toEqual(['maitre', 'maitre']);
});

it('loads the plain Holo early, the stage files later, and the maître look on day 21', () => {
  expect(uri(holoOutfitForDay(2))).toContain('holo/holo.png');
  expect(uri(holoOutfitForDay(2))).not.toContain('holo_chef');
  expect(uri(holoOutfitForDay(7))).toContain('academy/outfit_d7.png');
  expect(uri(holoOutfitForDay(14))).toContain('academy/outfit_d14.png');
  expect(uri(holoOutfitForDay(21))).toContain('ranks/maitre.png');
});

it('until the jacket art lands, the stage files are today’s art: plain on day 7, the chef hat on day 14', () => {
  const same = (a: string, b: string) => fs.readFileSync(path.join(ASSETS, a)).equals(fs.readFileSync(path.join(ASSETS, b)));
  expect(same('academy/outfit_d7.png', 'holo.png')).toBe(true);
  expect(same('academy/outfit_d14.png', 'holo_chef.png')).toBe(true);
});

it('no Academy screen loads Holo art except through holoOutfitForDay (the HoloLine avatar aside)', () => {
  const SRC = path.join(__dirname, '../..');
  const files = ['screens/academy', 'components/academy'].flatMap((d) =>
    fs.readdirSync(path.join(SRC, d)).filter((f) => f.endsWith('.tsx')).map((f) => path.join(d, f)),
  );
  const direct = files.filter((f) => /assets\/holo\/(holo_chef|ranks\/)/.test(fs.readFileSync(path.join(SRC, f), 'utf8')));
  expect(direct).toEqual([]);
});
