/**
 * i18n lint (S13): `npm run i18n:lint`.
 *
 * Fails on: UA missing EN keys; another locale missing a key it has not flagged
 * in `_needs_translation`; plural-form gaps or dropped placeholders; Holo-voice
 * violations in upgrade copy (keys listed in `_needs_translation` of the other
 * locales, i.e. the strings added by the Holo upgrade).
 * Reports (does not fail on): exclamation marks and medical words in legacy copy.
 *
 * `--write-flags` rewrites each non-EN/UA locale's `_needs_translation.keys` to
 * the keys it currently lacks, so the gap list stays a decision in the repo.
 */

import fs from 'node:fs';
import path from 'node:path';
import { baseKey, flatten, lintCopy, lintPlurals, missingKeys, unflaggedMissing, UA_FORMS, type NeedsTranslation } from '../src/i18n/lint';

const DIR = path.join(__dirname, '..', 'src', 'i18n', 'locales');
const OTHER = ['da', 'de', 'es', 'fi', 'fr', 'it', 'lt', 'nl', 'pl', 'pt', 'ro', 'ru', 'sv'];
const writeFlags = process.argv.includes('--write-flags');

const read = (l: string) => JSON.parse(fs.readFileSync(path.join(DIR, `${l}.json`), 'utf8')) as Record<string, unknown>;
const en = read('en');
const ua = read('ua');
const enFlat = flatten(en);
const uaFlat = flatten(ua);

let failures = 0;
const fail = (msg: string) => {
  failures += 1;
  console.error(`FAIL ${msg}`);
};

// 1. UA completeness.
const uaMissing = missingKeys(enFlat, uaFlat);
if (uaMissing.length) fail(`ua missing ${uaMissing.length} keys: ${uaMissing.slice(0, 20).join(', ')}${uaMissing.length > 20 ? '…' : ''}`);
else console.log('ok   ua has every EN key');

// 2. Other locales: flagged fallback.
const upgradeKeys = new Set<string>();
for (const l of OTHER) {
  const json = read(l);
  const flat = flatten(json);
  const missing = missingKeys(enFlat, flat);
  if (writeFlags) {
    const flag: NeedsTranslation = { fallback: 'en', keys: [...new Set(missing.map(baseKey))].sort() };
    const next = { _needs_translation: flag, ...Object.fromEntries(Object.entries(json).filter(([k]) => k !== '_needs_translation')) };
    fs.writeFileSync(path.join(DIR, `${l}.json`), `${JSON.stringify(next, null, 2)}\n`);
    console.log(`wrote ${l}: ${flag.keys.length} flagged keys`);
  }
  const flag = (writeFlags ? read(l) : json)._needs_translation as NeedsTranslation | undefined;
  for (const k of flag?.keys ?? []) upgradeKeys.add(k);
  const unflagged = unflaggedMissing(enFlat, flat, flag);
  if (unflagged.length) fail(`${l} missing ${unflagged.length} unflagged keys: ${unflagged.slice(0, 10).join(', ')}${unflagged.length > 10 ? '…' : ''}`);
  else console.log(`ok   ${l}: ${missing.length} keys fall back to EN, all flagged`);
}

// 3. Plurals.
const enPlural = lintPlurals(enFlat, ['_one', '_other']);
const uaPlural = lintPlurals(uaFlat, UA_FORMS);
for (const p of enPlural) fail(`en plural ${p.key}: ${p.problem}`);
for (const p of uaPlural) fail(`ua plural ${p.key}: ${p.problem}`);
if (!enPlural.length && !uaPlural.length) console.log('ok   plural forms complete, placeholders kept');

// 4. Copy lint: upgrade keys fail, legacy keys report.
const upgradeFlatKeys = (flat: Record<string, string>) => Object.keys(flat).filter((k) => upgradeKeys.has(baseKey(k)));
for (const [name, flat] of [['en', enFlat], ['ua', uaFlat]] as const) {
  const up = lintCopy(flat, upgradeFlatKeys(flat));
  for (const i of up) fail(`${name} ${i.rule} ${i.key}: ${JSON.stringify(i.value)}`);
  const legacy = lintCopy(flat, Object.keys(flat).filter((k) => !upgradeKeys.has(baseKey(k))));
  const counts = legacy.reduce<Record<string, number>>((acc, i) => ((acc[i.rule] = (acc[i.rule] ?? 0) + 1), acc), {});
  console.log(`info ${name} legacy copy (report only): ${JSON.stringify(counts)}`);
  if (process.argv.includes('--verbose')) for (const i of legacy) console.log(`     ${name} ${i.rule} ${i.key}: ${JSON.stringify(i.value)}`);
}

if (failures) {
  console.error(`\n${failures} failure(s)`);
  process.exit(1);
}
console.log('\ni18n lint passed');
