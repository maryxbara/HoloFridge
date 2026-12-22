/**
 * services/productNameLocalizer.ts — a family member's stored names in the
 * reader's language: dictionary, then catalog, then the shared cache, then the
 * model (paid plan with consent only), every model answer cached.
 */

import { memoryKV } from '../../src/nutrition/kv';
import { buildPrompt, cacheKey, localizeLanguage, localizeProductNames } from '../../src/services/productNameLocalizer';

const noCatalog = async () => null;

describe('localizeProductNames', () => {
  it('answers dictionary products without the model', async () => {
    const ai = jest.fn();
    const out = await localizeProductNames('u', ['Яйця', 'Apples'], 'lt', { ai: ai as any, kv: memoryKV(), catalogMatch: noCatalog, canUseModel: async () => true });
    expect(out).toEqual({ 'Яйця': 'Kiaušiniai', Apples: 'Obuoliai' });
    expect(ai).not.toHaveBeenCalled();
  });

  it('uses the catalog name in the reader\'s language next', async () => {
    const catalogMatch = jest.fn(async (name: string) => (name === 'Домашній борщ' ? ({ name: 'Naminiai barščiai' } as any) : null));
    const out = await localizeProductNames('u', ['Домашній борщ'], 'lt', { ai: jest.fn() as any, kv: memoryKV(), catalogMatch, canUseModel: async () => false });
    expect(out).toEqual({ 'Домашній борщ': 'Naminiai barščiai' });
    expect(catalogMatch).toHaveBeenCalledWith('Домашній борщ', expect.objectContaining({ language: 'lt' }));
  });

  it('asks the model once for the rest and serves the answer from the cache afterwards, to anyone', async () => {
    const store = memoryKV();
    const ai = jest.fn(async () => ({ data: { items: [{ idx: 0, name: 'Pienas „Žemaitijos“ 2,5 %' }, { idx: 1, name: 'Rockstar' }] } }));
    const names = ['Молоко Галичина 2,5%', 'Rockstar'];

    const first = await localizeProductNames('u1', names, 'lt', { ai: ai as any, kv: store, catalogMatch: noCatalog, canUseModel: async () => true });
    expect(first).toEqual({ 'Молоко Галичина 2,5%': 'Pienas „Žemaitijos“ 2,5 %', Rockstar: 'Rockstar' });
    expect(ai).toHaveBeenCalledTimes(1);
    const [task, payload] = (ai.mock.calls as any[])[0];
    expect(task).toBe('product_names');
    expect(payload.user).toBe('0: Молоко Галичина 2,5%\n1: Rockstar');
    expect(payload.attribution).toEqual({ userId: 'u1', featureKey: 'products.names' });

    const second = await localizeProductNames('free-user', names, 'lt', { ai: ai as any, kv: store, catalogMatch: noCatalog, canUseModel: async () => false });
    expect(second).toEqual(first);
    expect(ai).toHaveBeenCalledTimes(1);
  });

  it('leaves a name out when the model may not be used, so the app keeps it as stored', async () => {
    const ai = jest.fn();
    const out = await localizeProductNames('u', ['Домашній борщ'], 'en', { ai: ai as any, kv: memoryKV(), catalogMatch: noCatalog, canUseModel: async () => false });
    expect(out).toEqual({});
    expect(ai).not.toHaveBeenCalled();
  });

  it('drops empty, multi-line or unknown-index answers and survives a failed call', async () => {
    const store = memoryKV();
    const ai = jest.fn(async () => ({ data: { items: [{ idx: 0, name: '  ' }, { idx: 1, name: 'a\nb' }, { idx: 7, name: 'x' }] } }));
    const out = await localizeProductNames('u', ['Щось', 'Інше'], 'en', { ai: ai as any, kv: store, catalogMatch: noCatalog, canUseModel: async () => true });
    expect(out).toEqual({});
    expect(await store.get(cacheKey('en', 'Щось'))).toBeNull();

    const failing = jest.fn(async () => {
      throw Object.assign(new Error('down'), { code: 'PROVIDER_UNAVAILABLE' });
    });
    await expect(localizeProductNames('u', ['Щось'], 'en', { ai: failing as any, kv: store, catalogMatch: noCatalog, canUseModel: async () => true })).resolves.toEqual({});
  });

  it('ignores an unknown language and caps the list', async () => {
    expect(await localizeProductNames('u', ['Milk'], 'xx', { kv: memoryKV(), catalogMatch: noCatalog })).toEqual({});
    expect(localizeLanguage('uk')).toBe('ua');
    expect(localizeLanguage('pt-BR')).toBe('pt');
  });

  it('names the target language and asks to keep brands and numbers', () => {
    const { system } = buildPrompt(['x'], 'ua');
    expect(system).toContain('written in Ukrainian only');
    expect(system).toContain('Keep brands, numbers, percentages and pack sizes as written');
  });
});
