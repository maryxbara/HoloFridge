/**
 * Tests for the deterministic inventory-state pre-router.
 *
 * The behaviour that matters here is the split between asking ABOUT the fridge
 * ("what expired?") and asking for something to be cooked ("what can I cook
 * with what's expiring?"). The first must be intercepted so it is answered from
 * the DB; the second must be left alone for the AI path.
 *
 * The suggestion chips are asserted against the real frontend locale files, so
 * changing a chip's wording without teaching the detector about it fails here.
 */

import fs from 'fs';
import path from 'path';

import { detectInventoryStateQuery, hasCookingIntent } from '../../src/services/holoInventoryQueryDetector';

const LOCALES_DIR = path.resolve(process.cwd(), '../frontend/src/i18n/locales');

function readChips(locale: string): Record<string, string> {
  const raw = fs.readFileSync(path.join(LOCALES_DIR, `${locale}.json`), 'utf8');
  return JSON.parse(raw).holo.prompts as Record<string, string>;
}

describe('detectInventoryStateQuery', () => {
  it('classifies already-expired questions as expired', () => {
    expect(detectInventoryStateQuery('Which products already expired?')).toEqual({
      kind: 'expired',
      intentKey: 'show_expired',
    });
    expect(detectInventoryStateQuery('anything spoiled in there?')?.kind).toBe('expired');
  });

  it('classifies expiring-soon questions as expiring', () => {
    expect(detectInventoryStateQuery('Which products expiring soon?')).toEqual({
      kind: 'expiring',
      intentKey: 'show_expiring',
    });
    expect(detectInventoryStateQuery('What ingredients are going bad?')).toEqual({
      kind: 'expiring',
      intentKey: 'show_expiring',
    });
  });

  it('classifies inventory-listing questions as inventory', () => {
    expect(detectInventoryStateQuery("What's in my fridge?")).toEqual({
      kind: 'inventory',
      intentKey: 'show_inventory',
    });
    expect(detectInventoryStateQuery('what do I have')?.kind).toBe('inventory');
  });

  it('keeps "expired" and "expires soon" apart', () => {
    // "expires" must not be swallowed by the completed-form "expired" list.
    expect(detectInventoryStateQuery('What expires soon?')?.kind).toBe('expiring');
    expect(detectInventoryStateQuery('What has expired?')?.kind).toBe('expired');
  });

  it('does not intercept questions that carry cooking intent', () => {
    expect(detectInventoryStateQuery("What can I cook with what's expiring?")).toBeNull();
    expect(detectInventoryStateQuery('What can I cook with expiring products?')).toBeNull();
    expect(detectInventoryStateQuery('Give me a recipe using what expires soon')).toBeNull();
    expect(detectInventoryStateQuery('dinner from my fridge')).toBeNull();
    expect(detectInventoryStateQuery('приготуй щось з того, що скоро закінчується')).toBeNull();
  });

  it('does not intercept unrelated messages', () => {
    expect(detectInventoryStateQuery('How should I store tomatoes?')).toBeNull();
    expect(detectInventoryStateQuery('hello')).toBeNull();
    expect(detectInventoryStateQuery('')).toBeNull();
  });

  it('leaves quick replies to their explicit intent id', () => {
    expect(detectInventoryStateQuery('__qr=show_expiring')).toBeNull();
  });

  it('matches keywords at word starts only', () => {
    // "meal" inside "oatmeal" and "dish" inside "radish" must not read as cooking intent.
    expect(hasCookingIntent('how much oatmeal do I have')).toBe(false);
    expect(hasCookingIntent('do my radishes look expired')).toBe(false);
    expect(hasCookingIntent('what should I cook')).toBe(true);
  });

  it('tolerates missing diacritics', () => {
    expect(detectInventoryStateQuery('Co wkrotce sie przeterminuje?')?.kind).toBe('expiring');
    expect(detectInventoryStateQuery('Was lauft bald ab?')?.kind).toBe('expiring');
  });
});

describe('suggestion chips in every supported language', () => {
  const locales = fs
    .readdirSync(LOCALES_DIR)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.replace(/\.json$/, ''));

  it('covers all 15 shipped locales', () => {
    expect(locales).toHaveLength(15);
  });

  describe.each(locales)('%s', (locale) => {
    const chips = readChips(locale);

    it('routes the "what expires soon" chip to the expiring list', () => {
      expect(detectInventoryStateQuery(chips.expiresSoon)).toEqual({
        kind: 'expiring',
        intentKey: 'show_expiring',
      });
    });

    it.each(['recipesFromFridge', 'storageAdvice', 'mealPlan'])(
      'leaves the "%s" chip on the AI path',
      (chipKey) => {
        expect(detectInventoryStateQuery(chips[chipKey])).toBeNull();
      }
    );
  });
});
