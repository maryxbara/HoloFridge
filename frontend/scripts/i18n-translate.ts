/**
 * i18n translate: `npm run i18n:translate [-- --locales=de,fr] [--dry]`.
 *
 * Fills the keys a locale lacks (the ones `i18n-lint` flags as falling back to
 * EN) with translations of the EN copy, written straight into that locale's
 * JSON at the same path. Afterwards run `npm run i18n:lint -- --write-flags`
 * so `_needs_translation` shrinks to whatever is still missing.
 *
 * Rules it enforces on every string it accepts:
 * - `{{placeholders}}` come back exactly as in EN (a dropped `{{count}}` is
 *   rejected and the batch retried);
 * - plural forms follow the target language's CLDR categories, generated from
 *   EN `_one`/`_other` (ru, pl, lt: one/few/many/other; ro: one/few/other;
 *   the rest: one/other), and every form keeps the `_one` placeholders;
 * - Holo voice: no exclamation marks, the brand stays "Holo".
 *
 * Model: OpenAI chat completions through plain `fetch` (no new dependency),
 * `OPENAI_API_KEY` from the environment; the key is never printed.
 */

import fs from 'node:fs';
import path from 'node:path';
import { baseKey, flatten, missingKeys, type Flat } from '../src/i18n/lint';

const DIR = path.join(__dirname, '..', 'src', 'i18n', 'locales');
const ALL = ['da', 'de', 'es', 'fi', 'fr', 'it', 'lt', 'nl', 'pl', 'pt', 'ro', 'ru', 'sv'];
const NAMES: Record<string, string> = {
  da: 'Danish', de: 'German', es: 'Spanish', fi: 'Finnish', fr: 'French', it: 'Italian', lt: 'Lithuanian',
  nl: 'Dutch', pl: 'Polish', pt: 'European Portuguese', ro: 'Romanian', ru: 'Russian', sv: 'Swedish',
};
/** i18next / CLDR cardinal categories per language. */
const FORMS: Record<string, readonly string[]> = {
  ru: ['_one', '_few', '_many', '_other'],
  pl: ['_one', '_few', '_many', '_other'],
  lt: ['_one', '_few', '_many', '_other'],
  ro: ['_one', '_few', '_other'],
};
const defaultForms = ['_one', '_other'] as const;
const formsFor = (l: string) => FORMS[l] ?? defaultForms;

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const onlyArg = args.find((a) => a.startsWith('--locales='));
const locales = onlyArg ? onlyArg.slice('--locales='.length).split(',') : ALL;
const BATCH = 40;
const PARALLEL = 4;
const MODEL = process.env.I18N_TRANSLATE_MODEL ?? 'gpt-6-luna';
const FALLBACK_MODEL = 'gpt-4o-mini';

const read = (l: string) => JSON.parse(fs.readFileSync(path.join(DIR, `${l}.json`), 'utf8')) as Record<string, unknown>;
const placeholders = (s: string) => (s.match(/\{\{[^}]+\}\}/g) ?? []).sort().join('|');

type Item = { id: string; en: string; forms?: string[]; note?: string };

/** One request's worth of strings, as the model sees them. */
const buildItems = (enFlat: Flat, missing: string[], locale: string, empty: string[]): Item[] => {
  const items: Item[] = [];
  const pluralDone = new Set<string>();
  for (const key of missing) {
    const base = baseKey(key);
    if (base !== key) {
      if (pluralDone.has(base)) continue;
      pluralDone.add(base);
      const one = enFlat[`${base}_one`];
      const other = enFlat[`${base}_other`];
      if (other === undefined) continue; // a lone _zero / _two: leave it flagged
      items.push({
        id: base,
        en: one !== undefined && one !== other ? `[one] ${one}\n[other] ${other}` : other,
        forms: formsFor(locale).map((f) => f.slice(1)),
        note: `plural: give ${formsFor(locale).map((f) => f.slice(1)).join(', ')} for ${NAMES[locale]}; "one" also covers 21, 31, 41… so keep {{count}} in every form`,
      });
    } else if (enFlat[key].trim() === '') {
      empty.push(key); // nothing to translate; written as-is
    } else {
      items.push({ id: key, en: enFlat[key] });
    }
  }
  return items;
};

const SYSTEM = (locale: string) => `You translate the user interface of Holo Fridge, a kitchen app (fridge inventory, recipes, shopping list, meal plan, calories, activity). Translate the English strings into ${NAMES[locale]} the way a native speaker would phrase app copy: short, natural, informal-polite, consistent terminology.
Rules:
- Keep every {{placeholder}} exactly as written (same name, same braces). Never translate inside braces.
- Keep "Holo" as the brand name, untranslated. "kcal" stays "kcal".
- No exclamation marks. Keep the sentence count of the source.
- Keep leading/trailing punctuation such as "…" or ":" when present.
- Strings are UI labels: keep them as short as the English. Buttons stay imperative.
- Words like "Fridge", "Shopping", "Plan" are nouns for app sections unless the English is clearly a verb.
- For items with "forms", return an object with exactly those form names as keys (plural categories of ${NAMES[locale]}).
Return a single JSON object: {"<id>": "<translation>" | {"<form>": "<translation>", ...}}. Include every id, nothing else.`;

interface ChatResponse { choices?: { message?: { content?: string } }[]; error?: { message?: string } }

async function callModel(model: string, system: string, user: string): Promise<string> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY is not set in the environment');
  const res = await fetch(`${process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1'}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  const json = (await res.json()) as ChatResponse;
  if (!res.ok) throw new Error(`${model} ${res.status}: ${json.error?.message ?? 'request failed'}`);
  const content = json.choices?.[0]?.message?.content;
  if (!content) throw new Error(`${model}: empty answer`);
  return content;
}

/** Translate a batch; returns flat key → string for every form, or throws when the answer is unusable. */
async function translateBatch(locale: string, items: Item[], attempt = 0): Promise<Flat> {
  const model = attempt >= 2 ? FALLBACK_MODEL : MODEL;
  const user = JSON.stringify(items.map(({ id, en, forms, note }) => (forms ? { id, en, forms, note } : { id, en })));
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(await callModel(model, SYSTEM(locale), user)) as Record<string, unknown>;
  } catch (e) {
    if (attempt < 3) return translateBatch(locale, items, attempt + 1);
    throw e;
  }
  const out: Flat = {};
  const bad: string[] = [];
  for (const item of items) {
    const got = parsed[item.id];
    if (item.forms) {
      const obj = got && typeof got === 'object' ? (got as Record<string, unknown>) : null;
      // "one" keeps the EN _one placeholders, every other form the EN _other ones
      // ("One needs you soon." / "{{count}} need you soon.").
      const [enOne, enOther] = item.en.startsWith('[one] ') ? item.en.split('\n[other] ').map((p) => p.replace(/^\[one\] /, '')) : [item.en, item.en];
      for (const f of item.forms) {
        const v = obj?.[f];
        const want = placeholders(f === 'one' ? enOne : enOther);
        if (typeof v !== 'string' || !v.trim() || placeholders(v) !== want || v.includes('!')) { bad.push(`${item.id}_${f}`); continue; }
        out[`${item.id}_${f}`] = v.trim();
      }
    } else {
      if (typeof got !== 'string' || !got.trim() || placeholders(got) !== placeholders(item.en) || (got.includes('!') && !item.en.includes('!'))) { bad.push(item.id); continue; }
      out[item.id] = got.trim();
    }
  }
  if (bad.length) {
    if (attempt < 3) {
      // Keep what passed, retry only the rest.
      const retry = items.filter((i) => bad.some((b) => b === i.id || b.startsWith(`${i.id}_`)));
      for (const i of retry) for (const k of Object.keys(out)) if (k === i.id || k.startsWith(`${i.id}_`)) delete out[k];
      Object.assign(out, await translateBatch(locale, retry, attempt + 1));
    } else {
      console.warn(`  ${locale}: gave up on ${bad.length} strings: ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? '…' : ''}`);
    }
  }
  return out;
}

const setPath = (obj: Record<string, unknown>, flatKey: string, value: string) => {
  const parts = flatKey.split('.');
  let cur = obj;
  for (const p of parts.slice(0, -1)) {
    if (!cur[p] || typeof cur[p] !== 'object') cur[p] = {};
    cur = cur[p] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
};

async function run() {
  const en = read('en');
  const enFlat = flatten(en);
  for (const locale of locales) {
    const json = read(locale);
    const missing = missingKeys(enFlat, flatten(json));
    const empty: string[] = [];
    const items = buildItems(enFlat, missing, locale, empty);
    console.log(`${locale}: ${missing.length} keys missing → ${items.length} strings to translate${dry ? ' (dry)' : ''}`);
    if (dry || items.length === 0) continue;
    const batches: Item[][] = [];
    for (let i = 0; i < items.length; i += BATCH) batches.push(items.slice(i, i + BATCH));
    const results: Flat = Object.fromEntries(empty.map((k) => [k, '']));
    let done = 0;
    for (let i = 0; i < batches.length; i += PARALLEL) {
      const group = batches.slice(i, i + PARALLEL);
      const outs = await Promise.all(group.map((b) => translateBatch(locale, b).catch((e) => { console.warn(`  ${locale}: batch failed: ${(e as Error).message}`); return {} as Flat; })));
      for (const o of outs) Object.assign(results, o);
      done += group.reduce((n, b) => n + b.length, 0);
      process.stdout.write(`  ${locale}: ${done}/${items.length}\r`);
    }
    // Only write flat keys EN actually has (plural forms EN lacks, like _few, are fine: they are the locale's own).
    let written = 0;
    for (const [k, v] of Object.entries(results)) {
      const base = baseKey(k);
      if (!(k in enFlat) && !(`${base}_other` in enFlat)) continue;
      setPath(json, k, v);
      written += 1;
    }
    // New keys land at the end of their parent object: the diff is additions only.
    fs.writeFileSync(path.join(DIR, `${locale}.json`), `${JSON.stringify(json, null, 2)}\n`);
    console.log(`  ${locale}: wrote ${written} strings`);
  }
}

run().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
