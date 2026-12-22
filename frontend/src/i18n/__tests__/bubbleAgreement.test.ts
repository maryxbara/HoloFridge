/**
 * Holo's shopping bubbles name products that are often plural ("Помідори").
 * Where the verb or pronoun would have to agree with the name, the template
 * puts the name after a colon or a preposition instead.
 */

import fs from 'fs';
import path from 'path';

const dir = path.join(__dirname, '../locales');
const load = (l: string) => JSON.parse(fs.readFileSync(path.join(dir, `${l}.json`), 'utf8'));
const fill = (s: string, item: string) => s.replace('{{item}}', item);
const templates = (l: string) => {
  const d = load(l);
  return { runningLow: d.shoppingV3.bubbles.runningLow as string, favourite: d.shoppingV2.week.favourite as string };
};

// Languages whose verbs or pronouns agree in number with the subject.
const AGREEING = ['ua', 'ru', 'pl', 'en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'ro', 'fi'];
const SINGULAR_AFTER_NAME: Record<string, RegExp> = {
  ua: /^\{\{item\}\} (майже )?закінчується/,
  ru: /^\{\{item\}\} заканчивается/,
  pl: /^Kończy się \{\{item\}\}/,
  en: /^\{\{item\}\} is /,
  de: /^\{\{item\}\} (ist|wird) /,
  fr: /^\{\{item\}\} est /,
  es: /\blo añad/,
  it: /^\{\{item\}\} sta |\blo aggiungo/,
  pt: /^\{\{item\}\} está |adicioná-lo/,
  nl: /^\{\{item\}\} (is|raakt) /,
  ro: /\bîl adaugi/,
  fi: /\b(sitä|se)\?$/,
  da: /\bden\b/,
  sv: /\bdet\?$/,
};

describe('bubble templates agree with plural names', () => {
  it.each(Object.keys(SINGULAR_AFTER_NAME))('%s: no verb or pronoun bound to the name', (l) => {
    const { runningLow, favourite } = templates(l);
    for (const s of [runningLow, favourite]) {
      expect(s).toContain('{{item}}');
      expect(s).not.toMatch(SINGULAR_AFTER_NAME[l]);
      expect(s).not.toMatch(/!/);
    }
  });

  it.each(AGREEING)('%s: the name never opens with a singular verb after it', (l) => {
    const { runningLow } = templates(l);
    expect(runningLow.startsWith('{{item}} ')).toBe(false);
  });

  it('UA reads naturally for plural and singular names alike', () => {
    const { runningLow, favourite } = templates('ua');
    expect(fill(runningLow, 'Помідори')).toBe('Закінчується запас: Помідори, додати?');
    expect(fill(runningLow, 'Молоко')).toBe('Закінчується запас: Молоко, додати?');
    expect(fill(favourite, 'Яйця')).toBe('Майже закінчується запас: Яйця, додати?');
  });
});
