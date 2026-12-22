/**
 * A follow-up that changes the meal Holo just showed: the change lands on the
 * card's own rows, only a removed part is looked up, the changed meal is a new
 * confirmable preview, the writer gets the app's numbers only, and a change
 * the app cannot place is named rather than guessed.
 */

jest.mock('../../src/config/supabase', () => ({ supabase: {} }));
jest.mock('../../src/services/openaiResponseClient', () => ({ callResponsesAPI: jest.fn() }));

import { respondToMealAdjust, cardRows } from '../../src/services/holoMealAdjustService';
import { memoryPreviewStore } from '../../src/photo/previewStore';
import { estimateTokens, PROMPT_TOKEN_BUDGET } from '../../src/services/holoScopedContext';

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const eggWhite = { db_source: 'fatsecret', db_ref: 'fs-white', name: 'Egg White', brand: null, kcal_100g: 52, protein_100g: 10.9, carbs_100g: 0.7, fat_100g: 0.2, serving_g: 33, serving_label: null, barcode: null };

const card = {
  type: 'photo_meal',
  preview_id: '11111111-1111-4111-8111-111111111111',
  photo_path: `${ME}/p.jpg`,
  items: [
    { idx: 0, name: 'toast', name_en: 'toast', grams: 60, confidence: 'med', db_source: 'fatsecret', db_ref: 'fs-toast', food_name: 'Toast', inventory_item_id: null, kcal: 160, protein_g: 5.4, carbs_g: 29.4, fat_g: 2.1, presets: [45, 60, 75] },
    { idx: 1, name: 'poached eggs', name_en: 'poached egg', grams: 100, confidence: 'high', db_source: 'fatsecret', db_ref: 'fs-egg', food_name: 'Egg, poached', inventory_item_id: null, kcal: 143, protein_g: 12.6, carbs_g: 0.7, fat_g: 9.5, presets: [75, 100, 125] },
    { idx: 2, name: 'avocado', name_en: 'avocado', grams: 70, confidence: 'med', db_source: 'fatsecret', db_ref: 'fs-avo', food_name: 'Avocado', inventory_item_id: null, kcal: 112, protein_g: 1.4, carbs_g: 6, fat_g: 10.3, presets: [53, 70, 88] },
  ],
  totals: { kcal: 415, protein_g: 19.4, carbs_g: 36.1, fat_g: 21.9 },
};

function harness(opts: { matched?: boolean } = {}) {
  const ground = jest.fn(async () => (opts.matched === false ? { status: 'unmatched', reason: 'no_match' } : { status: 'matched', food: eggWhite, via: 'cache' }));
  const write = jest.fn(async (_p: { systemPrompt: string; userContent: string; userId: string }) => 'Without the avocado and the yolks it is 289 kcal with 25.4 g protein.');
  const store = memoryPreviewStore();
  return { deps: { ground: ground as any, previewStore: store, write, now: () => new Date('2026-10-20T08:00:00Z') }, ground, write, store };
}

const base = { userId: ME, userMessage: 'without avocado and no yolks', card, language: 'en', languageName: 'English', conversationTurns: [] };

describe('respondToMealAdjust', () => {
  it('removes and replaces on the card rows, stores a new preview and hands the writer app numbers only', async () => {
    const { deps, ground, write, store } = harness();
    const answer = (await respondToMealAdjust(
      { ...base, ops: [{ name: 'avocado', share: 0 }, { name: 'eggs', replace_en: 'egg white', replace_name: 'egg whites' }] },
      deps,
    ))!;

    expect(ground).toHaveBeenCalledTimes(1);
    expect((ground.mock.calls as any[])[0][0]).toMatchObject({ name: 'egg white', userId: ME });

    const out = answer.data.cards[0];
    expect(out.preview_id).not.toBe(card.preview_id);
    expect(out.photo_path).toBe(card.photo_path);
    expect(out.items.map((i) => [i.name, i.grams, i.kcal])).toEqual([['toast', 60, 160], ['egg whites', 66, 34]]);
    expect(out.items[1]).toMatchObject({ db_ref: 'fs-white', food_name: 'Egg White', protein_g: 7.2 });
    expect(out.totals).toEqual({ kcal: 194, protein_g: 12.6, carbs_g: 29.9, fat_g: 2.2 });
    expect(out.range!.kcal_min).toBeLessThan(194);
    expect(out.range!.kcal_max).toBeGreaterThan(194);
    expect(out.recommended).not.toBeNull();

    const stored = await store.load(ME, out.preview_id);
    expect(stored).toMatchObject({ model: 'adjusted', photo_path: card.photo_path });
    expect(stored!.items).toEqual(out.items);

    const { userContent, systemPrompt } = (write.mock.calls as any[])[0][0];
    expect(userContent).toContain('- avocado · left out');
    expect(userContent).toContain('- poached eggs · part removed');
    expect(userContent).toContain('- egg whites · ~66 g · 34 kcal');
    expect(userContent).toContain('TOTAL: 194 kcal');
    expect(estimateTokens(systemPrompt) + estimateTokens(userContent)).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
    expect(answer.unresolved).toEqual([]);
  });

  it('keeps the whole food and names the change when what is left matches no database', async () => {
    const { deps, write } = harness({ matched: false });
    const answer = (await respondToMealAdjust({ ...base, ops: [{ name: 'eggs', replace_en: 'egg white', replace_name: 'egg whites' }] }, deps))!;
    expect(answer.unresolved).toEqual(['egg whites']);
    expect(answer.data.cards[0].items[1]).toMatchObject({ name: 'poached eggs', grams: 100, kcal: 143 });
    expect((write.mock.calls as any[])[0][0].userContent).toContain('- egg whites · not applied');
  });

  it('shows the share of the dish after "half of each"', async () => {
    const { deps, write } = harness();
    const answer = (await respondToMealAdjust({ ...base, userMessage: 'I ate half of each', ops: [{ name: '*', share: 0.5 }] }, deps))!;
    expect(answer.data.cards[0].totals.kcal).toBe(80 + 72 + 56);
    expect((write.mock.calls as any[])[0][0].userContent).toContain('- toast · ~30 g · 50 % of the dish · 80 kcal');
  });

  it('returns null when the change touches nothing on the card, and for a card without usable rows', async () => {
    const { deps, write } = harness();
    expect(await respondToMealAdjust({ ...base, ops: [{ name: '*', share: 1 }] }, deps)).toBeNull();
    expect(await respondToMealAdjust({ ...base, card: { ...card, items: [] }, ops: [{ name: '*', share: 0.5 }] }, deps)).toBeNull();
    expect(write).not.toHaveBeenCalled();
    expect(cardRows({ items: [{ name: 'x' }] })).toBeNull();
  });

  it('throws on an empty sentence rather than answering without one', async () => {
    const { deps } = harness();
    deps.write.mockResolvedValueOnce('');
    await expect(respondToMealAdjust({ ...base, ops: [{ name: 'avocado', share: 0 }] }, deps)).rejects.toThrow('Empty meal adjust answer');
  });
});
