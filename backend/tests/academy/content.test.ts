/**
 * Storage-note i18n keys match the FoodKeeper tips on mapped products.
 * A locale without the key must not show the note (checked by the generators
 * later); all 15 locales have every key today (13 of them as drafts for the
 * native check).
 */
import fs from 'node:fs';
import path from 'node:path';
import { FOODKEEPER_MAP } from '../../src/academy/facts/foodkeeperMap';
import { foodkeeperFacts, parseFoodKeeper, type Place } from '../../src/academy/facts/foodkeeper';

const root = path.join(__dirname, '../../..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
const flatten = (obj: Record<string, unknown>, prefix = '', out: Record<string, string> = {}): Record<string, string> => {
  for (const [k, v] of Object.entries(obj)) {
    if (k === '_needs_translation') continue;
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flatten(v as Record<string, unknown>, key, out);
    else if (typeof v === 'string') out[key] = v;
  }
  return out;
};

/** Published typos and °F shown corrected; the fact keeps the published text and its source_ref. */
const DISPLAY_FIX: Record<string, string> = { 'Nnot necessary.': 'Not necessary.', 'below 75 °F': 'below 24 °C' };

const LOCALES = ['en', 'ua', 'da', 'de', 'es', 'fi', 'fr', 'it', 'lt', 'nl', 'pl', 'pt', 'ro', 'ru', 'sv'];
const FK = parseFoodKeeper(JSON.parse(read('backend/src/data/foodkeeper-v128.json')));
const locale = Object.fromEntries(
  LOCALES.map((l) => [l, flatten(JSON.parse(read(`frontend/src/i18n/locales/${l}.json`)))]),
);

describe('FoodKeeper storage notes as i18n keys', () => {
  const notes: { key: string; en: string }[] = [];
  const seen = new Set<string>();
  for (const [product, id] of Object.entries(FOODKEEPER_MAP)) {
    const row = foodkeeperFacts(product, FK.products.get(id)!).find((r) => r.fact_key === 'storage_note');
    if (!row) continue;
    for (const place of ['pantry', 'fridge', 'freezer'] as Place[]) {
      const text = row.value_json[place];
      if (typeof text !== 'string' || !text) continue;
      const key = `academy.note.fk_${id}_${place}`;
      if (seen.has(key)) continue;
      seen.add(key);
      notes.push({ key, en: DISPLAY_FIX[text] ?? text });
    }
  }

  it('writes one EN key per FoodKeeper tip, as published', () => {
    expect(notes.length).toBeGreaterThanOrEqual(70);
    for (const n of notes) expect(locale.en[n.key]).toBe(n.en);
  });

  it('shows the FoodKeeper typo on 503 corrected, and °C only', () => {
    expect(locale.en['academy.note.fk_503_freezer']).toBe('Not necessary.');
    for (const l of LOCALES) {
      for (const n of notes) expect(locale[l][n.key]).not.toMatch(/°F/);
    }
  });

  it('has every note in all 15 locales', () => {
    for (const l of LOCALES) {
      for (const n of notes) {
        expect(typeof locale[l][n.key]).toBe('string');
        expect(locale[l][n.key].length).toBeGreaterThan(0);
      }
    }
  });
});
