/**
 * photo/analyze.ts — the draft prompt and call shape.
 *
 * Item names must come back in the app language (the same plate used to be
 * labelled in Ukrainian on one tap and English on the next), the portion
 * instruction must ask for the most likely weight with a range (never padded),
 * and the call must be deterministic.
 */

import { analyzePhoto, buildPrompt, INVENTORY_NAMES_TOKEN_BUDGET, photoLanguage, plausiblePer100, PHOTO_TEMPERATURE } from '../../src/photo/analyze';
import { estimateTokens } from '../../src/services/holoScopedContext';

const egg = { db_source: 'fatsecret', db_ref: 'fs-egg', name: 'Egg', brand: null, kcal_100g: 155, protein_100g: 13, carbs_100g: 1.1, fat_100g: 11, serving_g: 50, serving_label: null, barcode: null };

describe('photoLanguage', () => {
  it('maps app codes, the uk alias and region tags; unknown → en', () => {
    expect(photoLanguage('ua')).toBe('ua');
    expect(photoLanguage('uk')).toBe('ua');
    expect(photoLanguage('pl-PL')).toBe('pl');
    expect(photoLanguage('DE')).toBe('de');
    expect(photoLanguage('xx')).toBe('en');
    expect(photoLanguage(null)).toBe('en');
    expect(photoLanguage(undefined)).toBe('en');
  });
});

describe('buildPrompt', () => {
  it('names the app language for `name` and keeps name_en English', () => {
    const { user } = buildPrompt([], 'ua');
    expect(user).toContain("The user's app language is Ukrainian");
    expect(user).toContain('Write every name in Ukrainian only');
    expect(user).toContain('name_en: plain English name with cooking state');
  });

  it('asks for every edible component and the most likely portion with a range, never padded', () => {
    const { system } = buildPrompt([]);
    expect(system).toContain('sauces, dressings, cheese, nuts and toppings included; skip decoration');
    expect(system).toContain('Cooking oil or butter only when visible or the dish is normally cooked in it');
    expect(system).toContain('not plate size');
    expect(system).toContain('grams_estimate: most likely edible weight, never padded');
    expect(system).toContain('grams_min/grams_max: realistic range');
    expect(system).not.toContain('larger');
    expect(system).not.toContain('overstate');
    expect(system).toContain('used only without a database match; no nutrients elsewhere');
  });

  it('is no longer than the prompt it replaced, so the photo still fits the 1,500-token action', () => {
    const { system, user } = buildPrompt([], 'en');
    // 20 Oct: the old prompt was 1,450 characters; the schema grew by grams_min / grams_max.
    expect(system.length + user.length).toBeLessThanOrEqual(1320);
  });

  it('still lists fridge names only', () => {
    const { user } = buildPrompt([{ id: '1', name: 'Kefir' }], 'en');
    expect(user).toContain('- Kefir');
    expect(user).not.toContain('"1"');
  });

  it('keeps the fridge names inside their token budget, however long they are', () => {
    const inventory = Array.from({ length: 60 }, (_, i) => ({ id: String(i), name: `Молоко Галичина ультрапастеризоване 2,5% 900 мл ${i}` }));
    const { user } = buildPrompt(inventory, 'ua');
    const names = user.split('\n').filter((line) => line.startsWith('- '));
    expect(names.length).toBeGreaterThan(0);
    expect(names.length).toBeLessThan(60);
    expect(estimateTokens(names.join('\n'))).toBeLessThanOrEqual(INVENTORY_NAMES_TOKEN_BUDGET);
  });
});

describe('analyzePhoto', () => {
  it('calls meal_photo at temperature 0 with the prompt in the app language', async () => {
    const ai = jest.fn(async () => ({ data: { is_food: true, items: [{ name: 'яйце', name_en: 'egg', grams_estimate: 50, confidence: 'high', barcode_visible: null, matches_inventory_hint: null }] }, model: 'test' }));
    const groundFn = jest.fn(async () => ({ status: 'matched', food: egg, via: 'cache' }));

    const out = await analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [], language: 'uk' }, { ai: ai as any, ground: groundFn as any });

    expect(ai).toHaveBeenCalledTimes(1);
    const [task, payload] = (ai.mock.calls as any[])[0];
    expect(task).toBe('meal_photo');
    expect(payload.temperature).toBe(PHOTO_TEMPERATURE);
    expect(PHOTO_TEMPERATURE).toBe(0);
    expect(payload.user).toContain('Ukrainian');
    expect(payload.images).toEqual([{ url: 'https://x/y.jpg' }]);
    expect(out.status).toBe('ok');
    if (out.status === 'ok') {
      expect(out.items[0]).toMatchObject({ name: 'яйце', name_en: 'egg', grams: 50, kcal: 78 });
      expect(groundFn).toHaveBeenCalledWith(expect.objectContaining({ name: 'egg', language: 'uk' }), expect.anything());
    }
  });

  it('matches a fridge item by the dish name when its name did not fit the prompt', async () => {
    const ai = jest.fn(async () => ({ data: { is_food: true, items: [{ name: 'Kefir', name_en: 'kefir', grams_estimate: 200, confidence: 'high', barcode_visible: null, matches_inventory_hint: null }] }, model: 'test' }));
    const groundFn = jest.fn(async () => ({ status: 'matched', food: egg, via: 'cache' }));

    const out = await analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [{ id: 'inv-kefir', name: 'Kefir' }], language: 'en' }, { ai: ai as any, ground: groundFn as any });

    expect(out.status).toBe('ok');
    if (out.status === 'ok') expect(out.items[0].inventory_item_id).toBe('inv-kefir');
  });

  it('falls back to English when no language is given', async () => {
    const ai = jest.fn(async () => ({ data: { is_food: false, items: [] }, model: 'test' }));
    await analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [] }, { ai: ai as any });
    expect((ai.mock.calls as any[])[0][1].user).toContain("The user's app language is English");
  });

  it('counts a dish the database lacks as the closest everyday food, marked as a low-confidence estimate', async () => {
    const pickled = { ...egg, db_ref: 'fs-pickled', name: 'Pickled Vegetables', kcal_100g: 30, protein_100g: 1, carbs_100g: 6, fat_100g: 0.2, serving_g: null };
    const ai = jest.fn(async () => ({
      data: {
        is_food: true,
        items: [{ name: 'Pink pickled turnip', name_en: 'pink pickled turnip', name_generic: 'pickled vegetables', grams_estimate: 60, confidence: 'high', barcode_visible: null, matches_inventory_hint: null }],
      },
      model: 'test',
    }));
    const groundFn = jest.fn(async (req: { name: string }) =>
      req.name === 'pickled vegetables' ? { status: 'matched', food: pickled, via: 'fatsecret' } : { status: 'unmatched', reason: 'no_match' },
    );

    const out = await analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [] }, { ai: ai as any, ground: groundFn as any, catalogMatch: (async () => null) as any });

    expect(out.status).toBe('ok');
    if (out.status === 'ok') {
      expect(out.items[0]).toMatchObject({ name: 'Pink pickled turnip', db_source: 'fatsecret', db_ref: 'fs-pickled', food_name: 'Pickled Vegetables', kcal: 18, confidence: 'low', estimate: true });
      expect(out.totals.kcal).toBeGreaterThan(0);
    }
  });

  it('leaves the row unmatched when the everyday food finds nothing either, and does not look the same name up twice', async () => {
    const ai = jest.fn(async () => ({
      data: { is_food: true, items: [{ name: 'Mystery', name_en: 'mystery stew', name_generic: 'Mystery Stew', grams_estimate: 100, confidence: 'med', barcode_visible: null, matches_inventory_hint: null }] },
      model: 'test',
    }));
    const groundFn = jest.fn(async () => ({ status: 'unmatched', reason: 'no_match' }));

    const out = await analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [] }, { ai: ai as any, ground: groundFn as any, catalogMatch: (async () => null) as any });

    expect(groundFn).toHaveBeenCalledTimes(1);
    if (out.status === 'ok') expect(out.items[0]).toMatchObject({ db_source: 'unmatched', kcal: 0 });
    expect(out.status === 'ok' && out.items[0].estimate).toBeFalsy();
  });

  it('asks the model for the everyday food name and a per-100 g estimate for unmatched items only', () => {
    const { user, system } = buildPrompt([]);
    expect(user).toContain('name_generic');
    expect(system).toContain('per_100g');
    expect(system).toContain('used only without a database match');
  });

  it('counts an item no database has from the model\'s checked per-100 g estimate, as Holo\'s low-confidence estimate', async () => {
    const chili = { kcal: 40, protein_g: 1.9, carbs_g: 8.8, fat_g: 0.4 };
    const ai = jest.fn(async () => ({
      data: { is_food: true, items: [{ name: 'Red chili', name_en: 'red chili', name_generic: 'chili pepper', grams_estimate: 10, confidence: 'high', barcode_visible: null, matches_inventory_hint: null, per_100g: chili }] },
      model: 'test',
    }));
    const groundFn = jest.fn(async () => ({ status: 'unmatched', reason: 'no_match' }));

    const out = await analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [] }, { ai: ai as any, ground: groundFn as any, catalogMatch: (async () => null) as any });

    expect(out.status).toBe('ok');
    if (out.status === 'ok') {
      expect(out.items[0]).toMatchObject({ db_source: 'ai', db_ref: null, food_name: null, confidence: 'low', estimate: true, kcal: 4, per_100g: { kcal_100g: 40, protein_100g: 1.9, carbs_100g: 8.8, fat_100g: 0.4 } });
      expect(out.totals.kcal).toBe(4);
    }
  });

  it('never uses a database-matched item\'s model numbers', async () => {
    const ai = jest.fn(async () => ({
      data: { is_food: true, items: [{ name: 'Egg', name_en: 'egg', grams_estimate: 100, confidence: 'high', barcode_visible: null, matches_inventory_hint: null, per_100g: { kcal: 300, protein_g: 20, carbs_g: 10, fat_g: 20 } }] },
      model: 'test',
    }));
    const groundFn = jest.fn(async () => ({ status: 'matched', food: egg, via: 'cache' }));
    const out = await analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [] }, { ai: ai as any, ground: groundFn as any, catalogMatch: (async () => null) as any });
    if (out.status === 'ok') expect(out.items[0]).toMatchObject({ db_source: 'fatsecret', kcal: 155 });
    expect(out.status === 'ok' && out.items[0].per_100g).toBeFalsy();
  });

  describe('which database food stands for the plate item', () => {
    const apple = { kcal: 52, protein_g: 0.3, carbs_g: 13.8, fat_g: 0.2 };
    const juvo = { ...egg, db_source: 'off', db_ref: '0898938001332', name: 'Juvo, Organic Raw Meal, Green Apple', brand: 'Erom Inc.', kcal_100g: 392, protein_100g: 17.5, carbs_100g: 75, fat_100g: 2.5, serving_g: null };
    const catalogApple = { ...egg, db_source: 'catalog', db_ref: 'greenapple', name: 'Žalias obuolys', kcal_100g: 58, protein_100g: 0.44, carbs_100g: 13.61, fat_100g: 0.19, serving_g: null };
    const draft = (over: Record<string, unknown> = {}) => ({
      data: { is_food: true, items: [{ name: 'Žalias obuolys', name_en: 'raw green apple', name_generic: 'apple', grams_estimate: 170, confidence: 'high', barcode_visible: null, matches_inventory_hint: null, per_100g: apple, ...over }] },
      model: 'test',
    });

    it('counts "raw green apple" as the catalog green apple, not a protein meal powder that shares the words (31 Oct)', async () => {
      const ai = jest.fn(async () => draft());
      const groundFn = jest.fn(async () => ({ status: 'matched', food: juvo, via: 'holo_db' }));
      const catalogMatch = jest.fn(async (name: string) => (name === 'green apple' ? catalogApple : null));

      const out = await analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [], language: 'lt' }, { ai: ai as any, ground: groundFn as any, catalogMatch: catalogMatch as any });

      expect(out.status).toBe('ok');
      if (out.status === 'ok') {
        expect(out.items[0]).toMatchObject({ db_source: 'catalog', db_ref: 'greenapple', kcal: 99, confidence: 'high' });
        expect(out.items[0].estimate).toBeFalsy();
      }
      expect(catalogMatch).toHaveBeenCalledWith('green apple', expect.objectContaining({ language: 'lt' }));
    });

    it('never counts a branded pack the model\'s own figure rules out, even when nothing else is found', async () => {
      const ai = jest.fn(async () => draft({ name_generic: 'raw green apple' }));
      const groundFn = jest.fn(async () => ({ status: 'matched', food: juvo, via: 'holo_db' }));

      const out = await analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [] }, { ai: ai as any, ground: groundFn as any, catalogMatch: (async () => null) as any });

      if (out.status === 'ok') {
        expect(out.items[0]).toMatchObject({ db_source: 'ai', estimate: true, confidence: 'low' });
        expect(out.items[0].kcal).toBeLessThan(100);
      }
    });

    it('keeps a branded pack that agrees with the food, once no other source has it', async () => {
      const cloudy = { ...juvo, db_ref: '5060406461886', name: 'Raw Cloudy Apple', brand: null, kcal_100g: 50, protein_100g: 0.3, carbs_100g: 11, fat_100g: 0.1 };
      const ai = jest.fn(async () => draft({ name_generic: 'raw green apple' }));
      const groundFn = jest.fn(async () => ({ status: 'matched', food: cloudy, via: 'holo_db' }));

      const out = await analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [] }, { ai: ai as any, ground: groundFn as any, catalogMatch: (async () => null) as any });

      if (out.status === 'ok') expect(out.items[0]).toMatchObject({ db_source: 'off', db_ref: '5060406461886', kcal: 85 });
    });

    it('prefers the everyday food from FatSecret over a branded pack for the dish name', async () => {
      const fsApple = { ...egg, db_ref: 'fs-apple', name: 'Apple', kcal_100g: 52, protein_100g: 0.26, carbs_100g: 13.81, fat_100g: 0.17 };
      const cloudy = { ...juvo, name: 'Raw Cloudy Apple', kcal_100g: 50, protein_100g: 0.3, carbs_100g: 11, fat_100g: 0.1 };
      const ai = jest.fn(async () => draft());
      const groundFn = jest.fn(async (req: { name: string }) => (req.name === 'apple' ? { status: 'matched', food: fsApple, via: 'fatsecret' } : { status: 'matched', food: cloudy, via: 'holo_db' }));

      const out = await analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [] }, { ai: ai as any, ground: groundFn as any, catalogMatch: (async () => null) as any });

      if (out.status === 'ok') expect(out.items[0]).toMatchObject({ db_source: 'fatsecret', db_ref: 'fs-apple', estimate: true });
    });

    it('skips a database food several times off the model\'s figure, such as dry rice for cooked rice', async () => {
      const dry = { ...egg, db_ref: 'fs-rice-dry', name: 'Rice', kcal_100g: 365, protein_100g: 7.1, carbs_100g: 80, fat_100g: 0.7 };
      const cooked = { ...egg, db_ref: 'fs-rice-cooked', name: 'Cooked White Rice', kcal_100g: 130, protein_100g: 2.7, carbs_100g: 28, fat_100g: 0.3 };
      const ai = jest.fn(async () => ({
        data: { is_food: true, items: [{ name: 'Rice', name_en: 'rice', name_generic: 'cooked white rice', grams_estimate: 150, confidence: 'high', barcode_visible: null, matches_inventory_hint: null, per_100g: { kcal: 130, protein_g: 2.7, carbs_g: 28, fat_g: 0.3 } }] },
        model: 'test',
      }));
      const groundFn = jest.fn(async (req: { name: string }) => ({ status: 'matched', food: req.name === 'rice' ? dry : cooked, via: 'fatsecret' }));

      const out = await analyzePhoto({ userId: 'u', imageUrl: 'https://x/y.jpg', inventory: [] }, { ai: ai as any, ground: groundFn as any, catalogMatch: (async () => null) as any });

      if (out.status === 'ok') expect(out.items[0]).toMatchObject({ db_ref: 'fs-rice-cooked', kcal: 195 });
    });
  });

  describe('fridge links', () => {
    const groundFn = jest.fn(async () => ({ status: 'matched', food: egg, via: 'cache' }));
    const run = (item: Record<string, unknown>, inventory: { id: string; name: string; family?: boolean }[], language = 'lt') =>
      analyzePhoto(
        { userId: 'u', imageUrl: 'https://x/y.jpg', inventory, language },
        {
          ai: (async () => ({ data: { is_food: true, items: [{ name_generic: '', grams_estimate: 100, confidence: 'high', barcode_visible: null, matches_inventory_hint: null, ...item }] }, model: 'test' })) as any,
          ground: groundFn as any,
          catalogMatch: (async () => null) as any,
        },
      );
    const linked = async (p: ReturnType<typeof run>) => {
      const out = await p;
      return out.status === 'ok' ? out.items[0].inventory_item_id : undefined;
    };

    it('finds the fridge\'s English "Apples" for a green apple named in Lithuanian', async () => {
      expect(await linked(run({ name: 'Žalias obuolys', name_en: 'raw green apple' }, [{ id: 'inv-milk', name: 'Milk' }, { id: 'inv-apples', name: 'Apples' }]))).toBe('inv-apples');
    });

    it('finds a fridge item stored in another language by its product key', async () => {
      expect(await linked(run({ name: 'Kiaušiniai', name_en: 'boiled eggs' }, [{ id: 'inv-eggs', name: 'Яйця' }]))).toBe('inv-eggs');
    });

    it('does not take apple juice or pineapple for apples', async () => {
      expect(await linked(run({ name: 'Obuolių sultys', name_en: 'apple juice' }, [{ id: 'inv-apples', name: 'Apples' }]))).toBeNull();
      expect(await linked(run({ name: 'Ananasas', name_en: 'pineapple' }, [{ id: 'inv-apples', name: 'Apples' }]))).toBeNull();
    });

    it('links a family member\'s item, the user\'s own first, and never names family items to the model', async () => {
      const inventory = [{ id: 'own-kefir', name: 'Kefir' }, { id: 'fam-apples', name: 'Obuoliai', family: true }, { id: 'fam-kefir', name: 'Кефір', family: true }];
      expect(await linked(run({ name: 'Obuolys', name_en: 'apple' }, inventory))).toBe('fam-apples');
      expect(await linked(run({ name: 'Kefyras', name_en: 'kefir' }, inventory))).toBe('own-kefir');
      const { user } = buildPrompt(inventory, 'lt');
      expect(user).toContain('- Kefir');
      expect(user).not.toContain('Obuoliai');
      expect(user).not.toContain('Кефір');
    });
  });

  it('rejects an implausible estimate: macros over 100 g or kcal that disagree with them', () => {
    expect(plausiblePer100({ kcal: 40, protein_g: 1.9, carbs_g: 8.8, fat_g: 0.4 })).not.toBeNull();
    expect(plausiblePer100({ kcal: 884, protein_g: 0, carbs_g: 0, fat_g: 100 })).not.toBeNull();
    expect(plausiblePer100({ kcal: 500, protein_g: 60, carbs_g: 30, fat_g: 20 })).toBeNull();
    expect(plausiblePer100({ kcal: 10, protein_g: 20, carbs_g: 20, fat_g: 10 })).toBeNull();
    expect(plausiblePer100(undefined)).toBeNull();
  });
});
