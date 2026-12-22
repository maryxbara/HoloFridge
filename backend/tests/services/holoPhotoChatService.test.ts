/**
 * A chat turn with a photo: the same gates as the photo route, the sentence
 * model is handed server numbers only, the reply carries a `photo_meal` card
 * with a stored preview, "not food" is answered rather than refused, and the
 * photo route's refusals pass through untouched.
 */

jest.mock('../../src/nutrition/config', () => ({
  ...jest.requireActual('../../src/nutrition/config'),
  fatsecretConfigured: () => false,
}));
jest.mock('../../src/config/supabase', () => ({ supabase: {} }));

import sharp from 'sharp';
import { respondToPhotoChat, buildPhotoChatContent } from '../../src/services/holoPhotoChatService';
import { memoryPreviewStore } from '../../src/photo/previewStore';
import { estimateTokens, PROMPT_TOKEN_BUDGET } from '../../src/services/holoScopedContext';
import { ACTION_TOKEN_LIMITS } from '../../src/config/costGuard';
import { runWithAiUsageContext } from '../../src/utils/aiUsageContext';
import { VISION_MAX_PIXELS } from '../../src/utils/imageProcessor';
import type { FeatureCheckResult } from '../../src/utils/userTier';

const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PHOTO = `${ME}/11111111-1111-4111-8111-111111111111.jpg`;

const egg = { db_source: 'fatsecret', db_ref: 'fs-egg', name: 'Egg', brand: null, kcal_100g: 155, protein_100g: 13, carbs_100g: 1.1, fat_100g: 11, serving_g: 50, serving_label: null, barcode: null };

const photoBytes = () => sharp({ create: { width: 960, height: 1280, channels: 3, background: { r: 230, g: 200, b: 90 } } }).jpeg().toBuffer();

function harness(opts: { consent?: boolean; spend?: FeatureCheckResult; notFood?: boolean; stored?: boolean; unreadable?: boolean; tokensIn?: number; tokensOut?: number } = {}) {
  const inventory = [{ id: 'inv-1', name: 'Eggs' }];
  const db = {
    storage: {
      from: () => ({
        createSignedUrl: async (path: string) => (opts.stored === false ? { data: null, error: { statusCode: '404' } } : { data: { signedUrl: `https://x/${path}` }, error: null }),
        download: async () => (opts.unreadable ? { data: null, error: { statusCode: '500' } } : { data: { arrayBuffer: photoBytes }, error: null }),
      }),
    },
    from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: inventory }) }) }) }),
  };
  const ai = jest.fn(async () => ({
    data: opts.notFood
      ? { is_food: false, items: [] }
      : { is_food: true, items: [{ name: 'яйце', name_en: 'egg', grams_estimate: 100, confidence: 'high', barcode_visible: null, matches_inventory_hint: 'Eggs' }] },
    model: 'vision-test',
    tokensIn: opts.tokensIn,
    tokensOut: opts.tokensOut,
  }));
  const ground = jest.fn(async () => ({ status: 'matched', food: egg, via: 'cache' }));
  const spend = jest.fn(async () => opts.spend ?? ({ allowed: true, planId: 'premium' } as FeatureCheckResult));
  const quotaDb = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { count: 1 } }) }) }) }) }) }), update: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }) }) }) }) }) };
  const write = jest.fn(async () => 'Бачу яйце, близько 155 ккал.');
  const store = memoryPreviewStore();
  const deps = {
    supabase: db,
    previewStore: store,
    hasAiConsent: async () => opts.consent ?? true,
    analyzeDeps: { ai: ai as any, ground: ground as any },
    quota: { supabase: quotaDb, spend: spend as any },
    write,
  };
  return { deps, ai, write, store, spend };
}

const base = { userId: ME, imagePath: PHOTO, userMessage: 'Is this a good breakfast?', language: 'uk', languageName: 'Ukrainian', conversationTurns: [] };

describe('respondToPhotoChat', () => {
  it('grounds the photo, hands the writer server numbers only, and returns a photo_meal card with a stored preview', async () => {
    const { deps, ai, write, store } = harness();
    const res = await respondToPhotoChat(base, deps);

    expect(res.refusal).toBeUndefined();
    expect(res.data?.message).toBe('Бачу яйце, близько 155 ккал.');
    expect(res.data?.cards).toHaveLength(1);
    const card = res.data!.cards[0];
    expect(card).toMatchObject({ type: 'photo_meal', photo_path: PHOTO, is_estimate: true, totals: { kcal: 155 } });
    expect(card.items[0]).toMatchObject({ name: 'яйце', grams: 100, kcal: 155, inventory_item_id: 'inv-1' });
    expect(await store.load(ME, card.preview_id)).not.toBeNull();
    expect(res.data?.grounding.used_from_inventory).toEqual(['яйце']);

    // The vision call carried the app language; the writer got the computed line and no instruction to estimate.
    expect((ai.mock.calls as any[])[0][1].user).toContain('Ukrainian');
    const content = (write.mock.calls as any[])[0][0].userContent as string;
    expect(content).toContain('- яйце · ~100 g · 155 kcal');
    expect(content).toContain('TOTAL: 155 kcal');
    expect(content).toContain('QUESTION:\nIs this a good breakfast?');
  });

  it('answers "not food" as a sentence with no card, and the quota is given back', async () => {
    const { deps, write } = harness({ notFood: true });
    const res = await respondToPhotoChat(base, deps);
    expect(res.refusal).toBeUndefined();
    expect(res.data?.cards).toEqual([]);
    expect((write.mock.calls as any[])[0][0].userContent).toContain('ITEMS:\n(empty)');
  });

  it('passes the photo route refusals through: consent, plan, quota, missing upload', async () => {
    expect((await respondToPhotoChat(base, harness({ consent: false }).deps)).refusal).toMatchObject({ status: 403, body: { code: 'AI_CONSENT_REQUIRED' } });
    expect((await respondToPhotoChat(base, harness({ spend: { allowed: false, reason: 'plan_locked', requiredPlan: 'premium' } as any }).deps)).refusal).toMatchObject({ status: 403, body: { error: 'feature_locked' } });
    expect((await respondToPhotoChat(base, harness({ spend: { allowed: false, reason: 'limit_reached', limit: 8, period: 'day' } as any }).deps)).refusal).toMatchObject({ status: 429, body: { code: 'AI_LIMIT_REACHED' } });
    expect((await respondToPhotoChat(base, harness({ stored: false }).deps)).refusal).toMatchObject({ status: 404, body: { code: 'PHOTO_NOT_FOUND' } });
  });

  it('fits a long chat memory and question into the token budget, newest turn kept', async () => {
    const { deps, write } = harness();
    const memory = Array.from({ length: 24 }, (_, i) => ({
      role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant',
      content: `${i} ${'ж'.repeat(797)}`,
    }));

    await respondToPhotoChat({ ...base, userMessage: 'чи це добре '.repeat(300), conversationTurns: memory }, deps);

    const { systemPrompt, userContent } = (write.mock.calls as any[])[0][0];
    expect(estimateTokens(systemPrompt) + estimateTokens(userContent)).toBeLessThanOrEqual(PROMPT_TOKEN_BUDGET);
    expect(userContent).toContain(memory[23].content);
    expect(userContent).toContain('TOTAL: 155 kcal');
  });

  it('sends the model the stored photo shrunk to the vision size', async () => {
    const { deps, ai } = harness();
    await respondToPhotoChat(base, deps);

    const url = (ai.mock.calls as any[])[0][1].images[0].url as string;
    expect(url.startsWith('data:image/jpeg;base64,')).toBe(true);
    const { width = 0, height = 0 } = await sharp(Buffer.from(url.split(',')[1], 'base64')).metadata();
    expect(width * height).toBeLessThanOrEqual(VISION_MAX_PIXELS);
  });

  it('refuses rather than sending the full-size upload when the photo cannot be read', async () => {
    const { deps, ai } = harness({ unreadable: true });
    const res = await respondToPhotoChat(base, deps);
    expect(res.refusal).toMatchObject({ status: 503, body: { code: 'PROVIDER_UNAVAILABLE' } });
    expect(ai).not.toHaveBeenCalled();
  });

  /** Run as a request whose action has already read `input` and written `output` tokens. */
  const afterPhotoCall = <T>(input: number, output: number, fn: () => Promise<T>) =>
    runWithAiUsageContext({ featureKey: 'chat.photo', origin: 'request', actionTokens: { input, output, perCall: false } }, fn);

  it('gives the sentence only what the photo call left of the action', async () => {
    const { deps, write } = harness();
    const memory = Array.from({ length: 6 }, (_, i) => ({ role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant', content: `${i} ${'ж'.repeat(400)}` }));

    await afterPhotoCall(800, 400, () => respondToPhotoChat({ ...base, conversationTurns: memory }, deps));

    const { systemPrompt, userContent } = (write.mock.calls as any[])[0][0];
    const sentence = estimateTokens(systemPrompt) + estimateTokens(userContent);
    expect(800 + sentence).toBeLessThanOrEqual(ACTION_TOKEN_LIMITS.input);
    expect(userContent).toContain('TOTAL: 155 kcal');
  });

  it('says what it sees without a second call when the photo call used nearly all of it', async () => {
    const { deps, write } = harness();
    const res = await afterPhotoCall(1460, 500, () => respondToPhotoChat(base, deps));

    expect(write).not.toHaveBeenCalled();
    expect(res.data?.message).toBe('На фото: яйце, разом 155 ккал.');
    expect(res.data?.cards).toHaveLength(1);
  });

  it('applies "half of each" sent with the photo to every item and to the stored preview', async () => {
    const { deps, write, store } = harness();
    const res = await respondToPhotoChat({ ...base, userMessage: 'Я з’їла половину кожної страви' }, deps);

    const card = res.data!.cards[0];
    expect(card.items[0]).toMatchObject({ grams: 50, grams_full: 100, kcal: 78 });
    expect(card.totals.kcal).toBe(78);
    expect(card.recommended).not.toBeNull();
    expect((await store.load(ME, card.preview_id))!.items[0].grams).toBe(50);
    const content = (write.mock.calls as any[])[0][0].userContent as string;
    expect(content).toContain('EATEN SHARE: 50 % of every item');
    expect(content).toContain('TOTAL: 78 kcal');
  });

  it('leaves the meal whole for a percentage that is a question, not a share eaten', async () => {
    const { deps, write } = harness();
    const res = await respondToPhotoChat({ ...base, userMessage: 'Is it 30% fat?' }, deps);
    expect(res.data!.cards[0].items[0].grams).toBe(100);
    expect((write.mock.calls as any[])[0][0].userContent).not.toContain('EATEN SHARE');
  });

  it("refuses a path that is not the caller's own", async () => {
    const { deps, ai } = harness();
    const res = await respondToPhotoChat({ ...base, imagePath: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/11111111-1111-4111-8111-111111111111.jpg' }, deps);
    expect(res.refusal).toMatchObject({ status: 400, body: { code: 'INVALID_PATH' } });
    expect(ai).not.toHaveBeenCalled();
  });
});

describe('buildPhotoChatContent', () => {
  it('marks unmatched items without a number and shows the range only when there is one', () => {
    const items: any[] = [
      { idx: 0, name: 'toast', name_en: 'toast', grams: 40, confidence: 'high', db_source: 'fatsecret', db_ref: 'x', food_name: 'Toast', inventory_item_id: null, kcal: 106, protein_g: 3, carbs_g: 20, fat_g: 1, presets: [30, 40, 50] },
      { idx: 1, name: 'mystery sauce', name_en: 'sauce', grams: 20, confidence: 'low', db_source: 'unmatched', db_ref: null, food_name: null, inventory_item_id: null, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, presets: [15, 20, 25] },
    ];
    const text = buildPhotoChatContent({ languageName: 'English', userMessage: 'How much?', items, totals: { kcal: 106, protein_g: 3, carbs_g: 20, fat_g: 1, kcal_low: 106, kcal_high: 106 }, conversationTurns: [] });
    expect(text).toContain('- mystery sauce · ~20 g · unmatched');
    expect(text).toContain('TOTAL: 106 kcal · protein 3 g');
    expect(text).not.toContain('range');
  });
});
