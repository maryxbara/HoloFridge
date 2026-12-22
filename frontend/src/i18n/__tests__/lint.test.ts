/**
 * S13 acceptance in CI: no missing keys (UA complete, other locales flagged),
 * plural forms complete, Holo voice on upgrade copy, B5.14 keys present.
 */
import { baseKey, flatten, lintCopy, lintPlurals, missingKeys, unflaggedMissing, UA_FORMS, type NeedsTranslation } from '../lint';
import en from '../locales/en.json';
import ua from '../locales/ua.json';
import loc_da from '../locales/da.json';
import loc_de from '../locales/de.json';
import loc_es from '../locales/es.json';
import loc_fi from '../locales/fi.json';
import loc_fr from '../locales/fr.json';
import loc_it from '../locales/it.json';
import loc_lt from '../locales/lt.json';
import loc_nl from '../locales/nl.json';
import loc_pl from '../locales/pl.json';
import loc_pt from '../locales/pt.json';
import loc_ro from '../locales/ro.json';
import loc_ru from '../locales/ru.json';
import loc_sv from '../locales/sv.json';

const OTHER: Record<string, any> = { da: loc_da, de: loc_de, es: loc_es, fi: loc_fi, fr: loc_fr, it: loc_it, lt: loc_lt, nl: loc_nl, pl: loc_pl, pt: loc_pt, ro: loc_ro, ru: loc_ru, sv: loc_sv };
const enFlat = flatten(en as any);
const uaFlat = flatten(ua as any);

const B514 = [
  'kcal.title', 'kcal.remaining', 'kcal.log', 'kcal.from_recipe', 'kcal.from_product', 'kcal.from_photo', 'kcal.estimate', 'kcal.range',
  'meal.preview_title', 'meal.pick_match', 'meal.not_food', 'fridge.update_title', 'common.save', 'common.skip',
  'widgets.edit', 'widgets.on_home', 'widgets.more', 'lock.tier', 'activity.empty', 'health.consent_title', 'health.consent_body',
  'guide.expiring', 'guide.dinner_kcal', 'guide.cook_anyway', 'guide.not_now', 'guide.next',
  'swap.cta', 'swap.missing', 'swap.main', 'swap.optional', 'swap.cook', 'swap.diff',
  'paywall.billed', 'paywall.trial', 'paywall.restore', 'error.provider', 'pw.fridge.empty', 'pw.fridge.count', 'settings.widget_details',
];
const has = (flat: Record<string, string>, k: string) => k in flat || `${k}_one` in flat || `${k}_other` in flat;

describe('i18n (S13)', () => {
  it('EN and UA carry every B5.14 key', () => {
    expect(B514.filter((k) => !has(enFlat, k))).toEqual([]);
    expect(B514.filter((k) => !has(uaFlat, k))).toEqual([]);
  });

  it('UA has every EN key', () => {
    expect(missingKeys(enFlat, uaFlat)).toEqual([]);
  });

  it('every other locale flags what falls back to EN', () => {
    for (const [name, json] of Object.entries(OTHER)) {
      const flag = json._needs_translation as NeedsTranslation | undefined;
      expect(flag?.fallback).toBe('en');
      expect({ locale: name, unflagged: unflaggedMissing(enFlat, flatten(json), flag) }).toEqual({ locale: name, unflagged: [] });
    }
  });

  it('plural forms are complete and keep their placeholders', () => {
    expect(lintPlurals(enFlat, ['_one', '_other'])).toEqual([]);
    expect(lintPlurals(uaFlat, UA_FORMS)).toEqual([]);
  });

  it('upgrade copy keeps the Holo voice: no "!", one sentence, no medical words', () => {
    const upgrade = new Set<string>((OTHER.de._needs_translation as NeedsTranslation).keys);
    const keys = (flat: Record<string, string>) => Object.keys(flat).filter((k) => upgrade.has(baseKey(k)));
    expect(lintCopy(enFlat, keys(enFlat))).toEqual([]);
    expect(lintCopy(uaFlat, keys(uaFlat))).toEqual([]);
  });
});
