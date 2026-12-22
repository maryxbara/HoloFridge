/**
 * Family lines in Shopping name the person without guessing their gender:
 * rows read "від Bara09", the week card reads "Bara09 · 40".
 */

import fs from 'fs';
import path from 'path';

const dir = path.join(__dirname, '../locales');
const locales = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => [f.replace('.json', ''), JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))] as const);
const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k]));
const GENDERED = /\((?:-?ла|а|a)\)/;

describe('family "from" copy', () => {
  it.each(locales)('%s: no gendered brackets on shopping family lines', (_l, d) => {
    const week = d.shoppingV3.week as Record<string, string>;
    const lines = [d.shoppingV3.reason.addedBy, d.shopping.source.addedBy, ...Object.keys(week).filter((k) => k.startsWith('familyAdded_')).map((k) => week[k])];
    for (const s of lines) expect(s).not.toMatch(GENDERED);
  });

  it.each(locales)('%s: the week card reads "<name> · <count>" in every plural form', (_l, d) => {
    const week = d.shoppingV3.week as Record<string, string>;
    const forms = Object.keys(week).filter((k) => k.startsWith('familyAdded_'));
    expect(forms.length).toBeGreaterThan(0);
    for (const k of forms) expect(fill(week[k], { name: 'Bara09', count: 40 })).toBe('Bara09 · 40');
  });

  it('UA and EN rows read "від Bara09" / "from Bara09"', () => {
    const d = Object.fromEntries(locales);
    expect(fill(d.ua.shoppingV3.reason.addedBy, { name: 'Bara09' })).toBe('від Bara09');
    expect(fill(d.en.shoppingV3.reason.addedBy, { name: 'Bara09' })).toBe('from Bara09');
    expect(`${d.ua.shopping.source.addedBy} Bara09`).toBe('Від Bara09');
  });

  it.each(locales)('%s: the product-added card reads like the shopping rows', (_l, d) => {
    expect(d.justAdded.addedBy).not.toMatch(GENDERED);
    expect(d.justAdded.addedBy).toBe(d.shoppingV3.reason.addedBy);
  });

  it('UA and RU product-added card: "від Bara09" / "от Bara09"', () => {
    const d = Object.fromEntries(locales);
    expect(fill(d.ua.justAdded.addedBy, { name: 'Bara09' })).toBe('від Bara09');
    expect(fill(d.ru.justAdded.addedBy, { name: 'Bara09' })).toBe('от Bara09');
  });
});
