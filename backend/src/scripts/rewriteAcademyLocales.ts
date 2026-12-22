/**
 * Native rewrite of the Academy UI copy in the app's 13 other languages (24 Nov 2026).
 *
 * Mariia: the academy.* strings in DE/FR/LT/… read as formal, literal drafts
 * ("Wischen Sie…", "Perbraukite…"). EN is the source; UA (rewritten by hand) is
 * the tone reference. This drafts every academy.* string again, by meaning,
 * informal "you", short and calm — and writes the locale files. Review with
 * `git diff frontend/src/i18n/locales` before shipping; nothing is published here.
 *
 *   cd backend && npx tsx src/scripts/rewriteAcademyLocales.ts --lang=de,fr,es,it,pt,pl,lt,nl,sv,da,fi,ro,ru
 *   (--prefix=academy.sort to try one area first)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import OpenAI from 'openai';
import { env } from '../config/env.js';

const NAMES: Record<string, string> = {
  ru: 'Russian', de: 'German', fr: 'French', es: 'Spanish (Spain)', it: 'Italian', pt: 'Portuguese (Portugal)',
  pl: 'Polish', lt: 'Lithuanian', nl: 'Dutch', sv: 'Swedish', da: 'Danish', fi: 'Finnish', ro: 'Romanian',
};
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
const langs = (arg('lang') || Object.keys(NAMES).join(',')).split(',').filter((l) => NAMES[l]);
const prefix = arg('prefix') || 'academy';
const MODEL = process.env.ACADEMY_TRANSLATE_MODEL || 'gpt-4o';
const DIR = resolve(process.cwd(), '../frontend/src/i18n/locales');
const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });

type Tree = { [k: string]: string | Tree };
const read = (l: string) => JSON.parse(readFileSync(`${DIR}/${l}.json`, 'utf8')) as Tree;
function flat(o: Tree, p = '', out: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(o)) {
    const key = p ? `${p}.${k}` : k;
    if (typeof v === 'string') out[key] = v;
    else flat(v, key, out);
  }
  return out;
}
function set(o: Tree, key: string, v: string) {
  const ps = key.split('.');
  let cur = o;
  for (const p of ps.slice(0, -1)) cur = (cur[p] ??= {}) as Tree;
  cur[ps[ps.length - 1]] = v;
}

const SYSTEM = (lang: string) => `You are the native ${NAMES[lang]} copywriter of Holo Fridge, a premium, calm, minimal food & kitchen app (Apple/Dior tone).
You get UI strings of the app's Academy (lessons, a 21-day cooking challenge, quizzes, certificates).
For each item you see the English source, the Ukrainian version (tone reference, written by a native) and the current ${NAMES[lang]} text.
Rewrite the ${NAMES[lang]} text the way a native app copywriter would: by meaning, not word by word; informal "you" (singular, never formal);
short, warm, elegant; natural question and answer grammar; plural forms must fit the key suffix (_one/_few/_many/_other).
Keep EXACTLY every {{placeholder}}, number, unit, °C, %, XP and the brand names Holo, Holo Academy, Holo Chef, Premium, Legram.
"Counter" in fridge-vs-counter means storing at room temperature (pantry/cupboard), not a table.
UPPERCASE stays uppercase. If the current text is already natural and informal, return it unchanged.
Return JSON {"items": {"<key>": "<text>", ...}} with every key you received.`;

async function rewrite(lang: string, batch: [string, string, string, string][]) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await openai.chat.completions.create({
        model: MODEL,
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM(lang) },
          { role: 'user', content: JSON.stringify(batch.map(([key, en, ua, cur]) => ({ key, en, ua, current: cur }))) },
        ],
      });
      const raw = (JSON.parse(r.choices[0]?.message?.content || '{}').items || {}) as Record<string, string>;
      // Check each key on its own (25 Nov 2026): one bad line no longer throws away the whole batch.
      const ph = (s: string) => (s.match(/\{\{\w+\}\}/g) || []).sort().join();
      const out: Record<string, string> = {};
      const bad: string[] = [];
      for (const [key, en] of batch) {
        const v = raw[key];
        if (typeof v !== 'string' || !v.trim() || ph(v) !== ph(en)) bad.push(key);
        else out[key] = v;
      }
      if (bad.length) console.warn(`  ${lang}: kept current for ${bad.length} (${bad.slice(0, 3).join(', ')}${bad.length > 3 ? '…' : ''})`);
      if (Object.keys(out).length) return out;
      throw new Error('nothing usable');
    } catch (e) {
      console.warn(`  retry ${attempt}: ${(e as Error).message}`);
    }
  }
  return null;
}

async function main() {
  const en = flat(read('en'));
  const ua = flat(read('ua'));
  // Plural forms stay as they are: each language has its own forms (Lithuanian _other ≠ _few).
  const PLURAL = /_(zero|one|two|few|many|other)$/;
  const keys = Object.keys(en).filter((k) => k.startsWith(prefix) && !k.startsWith('academy.preview.') && !PLURAL.test(k));
  for (const lang of langs) {
    const tree = read(lang);
    const cur = flat(tree);
    let changed = 0;
    for (let i = 0; i < keys.length; i += 60) {
      const batch = keys.slice(i, i + 60).map((k) => [k, en[k], ua[k] ?? '', cur[k] ?? en[k]] as [string, string, string, string]);
      const out = await rewrite(lang, batch);
      if (!out) {
        console.warn(`  ${lang}: batch ${i} skipped`);
        continue;
      }
      for (const [k] of batch) if (out[k] !== undefined && out[k] !== cur[k]) (set(tree, k, out[k]), changed++);
      process.stdout.write(`\r${lang}: ${Math.min(i + 60, keys.length)}/${keys.length}`);
    }
    writeFileSync(`${DIR}/${lang}.json`, JSON.stringify(tree, null, 2) + '\n');
    console.log(`\n${lang}: ${changed} strings rewritten`);
  }
  console.log('Done. Review: git diff frontend/src/i18n/locales');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
