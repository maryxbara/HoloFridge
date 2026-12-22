/**
 * Academy 1.3 copy in every locale: the brief, guide, answer and done strings
 * and the milestone captions exist in all 15 locales with EN's placeholders,
 * every plural form each language needs, and Holo's periods (never "!").
 */

import fs from 'fs';
import path from 'path';
import { BRIEFS } from '../guide';

const DIR = path.join(__dirname, '../../i18n/locales');
const LOCALES = ['en', 'ua', 'da', 'de', 'es', 'fi', 'fr', 'it', 'lt', 'nl', 'pl', 'pt', 'ro', 'ru', 'sv'];
const INTL: Record<string, string> = { ua: 'uk' };
const PLURAL = /_(zero|one|two|few|many|other)$/;

type Tree = { [k: string]: string | Tree };
const flat = (t: Tree, p = ''): Record<string, string> =>
  Object.entries(t).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = p ? `${p}.${k}` : k;
    return typeof v === 'string' ? { ...acc, [key]: v } : { ...acc, ...flat(v, key) };
  }, {});
const read = (l: string) => flat((JSON.parse(fs.readFileSync(path.join(DIR, `${l}.json`), 'utf8')) as { academy: Tree }).academy, 'academy');
const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();

const en = read('en');
// Academy v2 task copy (task.photo, task.spot, task.spot_pan, …) is EN + UA only for now; the other locales flag it in _needs_translation.
const NEW = /^academy\.(task\.(?!(photo|spot|match|build|mission|watch)(_\w+)?\.)|guide\.|answer\.)|^academy\.done\.(node|sub_task|line_|xp_split|accuracy_best|skill|rank_to|tricked|tomorrow|next|path_done)|^academy\.video\.d\d+\.(title|line)$/;
const keys = Object.keys(en).filter((k) => NEW.test(k));
const bases = [...new Set(keys.map((k) => k.replace(PLURAL, '')))];

it('covers every brief the registry opens', () => {
  expect(bases.length).toBeGreaterThan(90);
  for (const id of Object.keys(BRIEFS)) {
    const k = `academy.task.${id.replace(/\./g, '_')}`;
    for (const part of ['why', 'step1', 'step2', 'step3']) expect(en[`${k}.${part}`]).toEqual(expect.any(String));
  }
});

describe.each(LOCALES)('%s', (l) => {
  const loc = read(l);
  const forms = new Intl.PluralRules(INTL[l] ?? l).resolvedOptions().pluralCategories;

  it('has every Academy 1.3 string, with every plural form it needs', () => {
    const missing: string[] = [];
    for (const b of bases) {
      const plural = `${b}_other` in en;
      const want = plural ? forms.map((f) => `${b}_${f}`).filter((k) => l === 'en' || !k.endsWith('_zero') || k in loc) : [b];
      for (const k of want) if (typeof loc[k] !== 'string') missing.push(k);
    }
    expect(missing).toEqual([]);
  });

  it('keeps EN placeholders, a Slavic or Baltic "one" keeps its count, and no "!"', () => {
    const bad: string[] = [];
    for (const b of bases) {
      const plural = `${b}_other` in en;
      for (const k of Object.keys(loc).filter((x) => x === b || (plural && x.replace(PLURAL, '') === b))) {
        const ref = plural ? en[`${b}_other`] : en[b];
        const lone = k.endsWith('_one') && ['en', 'de', 'es', 'fr', 'it', 'pt', 'nl', 'da', 'sv', 'fi', 'ro', 'pl'].includes(l);
        if (!lone && placeholders(loc[k]).join() !== placeholders(ref).join()) bad.push(`${k}: ${loc[k]}`);
        if (loc[k].includes('!')) bad.push(`${k}: !`);
      }
    }
    expect(bad).toEqual([]);
  });
});

it('has the milestone captions in EN and UA, title and line', () => {
  const ua = read('ua');
  expect(['d7', 'd11', 'd14', 'd21'].map((d) => [en[`academy.video.${d}.title`], en[`academy.video.${d}.line`]])).toEqual([
    ['Week one. Done.', 'You started something real.'],
    ['Halfway.', 'I believe in you. Your gift is waiting.'],
    ['Two weeks.', 'Your kitchen knows you now.'],
    ['21 days. You cook now.', "Choose one gift. In Premium, I'm always with you."],
  ]);
  expect(ua['academy.video.d7.title']).toBe('Перший тиждень. Готово.');
  expect(ua['academy.video.d21.line']).toBe('Обери один подарунок. У Premium я завжди поруч.');
  for (const l of LOCALES) expect(Object.keys(read(l)).filter((k) => /^academy\.video\.d\d+\.(a|b)$/.test(k))).toEqual([]);
});
