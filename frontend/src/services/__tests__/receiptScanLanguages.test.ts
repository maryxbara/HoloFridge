/**
 * Both receipt doors send the user's language and show the names the server
 * cleaned in it. The client used to run them through an English abbreviation
 * list and drop every word of two letters or fewer ("med" → "Medium",
 * "Pan de molde" → "Pan Molde"), and the Scan screen's Receipt mode posted to
 * `/api/scan`, which reads any image as a photo of food, in English.
 */

const mockPost = jest.fn();
const mockLanguage = { language: 'en' };

jest.mock('@/services/api', () => ({ apiClient: { post: (...args: unknown[]) => mockPost(...args) } }));
jest.mock('@/services/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'signed-in' } } }) } },
}));
jest.mock('@/store/useLanguageStore', () => ({ useLanguageStore: { getState: () => mockLanguage } }));
jest.mock('@/store/useUserStore', () => ({ useUserStore: { getState: () => ({ settings: { units: 'metric' } }) } }));

import { productDetectionService } from '@/services/productDetectionService';

const IMAGE = 'data:image/jpeg;base64,AAAA';

const NAMES: Record<string, string[]> = {
  en: ['Organic Milk 2%', 'Peanut Butter'],
  ua: ['Молоко 2,5%', 'Йогурт з полуницею'],
  ru: ['Творог 5%', 'Свёкла'],
  lt: ['Sūris Džiugas', 'Grietinė 30%'],
  pl: ['Sok z jabłek', 'Śmietana 18%'],
  de: ['Käse Gouda', 'Butter mit Meersalz'],
  fr: ['Pâte à tartiner', 'Jambon de Paris'],
  es: ['Pan de molde', 'Piña'],
  it: ['Pane di grano duro', 'Uova fresche'],
  pt: ['Pão de forma', 'Fiambre de peru'],
  ro: ['Smântână 20%', 'Ouă'],
  nl: ['Filet van kip', 'Jonge kaas'],
  da: ['Smør', 'Kyllingebryst med skind'],
  sv: ['Yoghurt med jordgubb', 'Smör'],
  fi: ['Voi', 'Ruisleipä'],
};

beforeEach(() => mockPost.mockReset());

describe('Add Item → Scan Receipt', () => {
  it.each(Object.entries(NAMES))('%s: sends the language and keeps the names', async (lang, names) => {
    mockLanguage.language = lang;
    mockPost.mockResolvedValue({
      success: true,
      data: { products: names.map((name) => ({ name, quantity: 1, unit: 'pieces', category: 'dairy_eggs', location: 'fridge' })) },
    });

    const items = await productDetectionService.scanReceipt(IMAGE);

    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost.mock.calls[0][0]).toBe('/api/ocr/receipt');
    expect(mockPost.mock.calls[0][1]).toMatchObject({ language: lang });
    expect(items.map((i) => i.name)).toEqual(names);
  });
});

describe('Scan screen → Receipt', () => {
  it.each(Object.entries(NAMES))('%s: reads the receipt pipeline, not the food-photo scan', async (lang, names) => {
    mockLanguage.language = lang;
    mockPost.mockResolvedValue({
      success: true,
      data: { data: { status: 'ok', drafts: names.map((name) => ({ name, quantity: 1, unit: 'pcs', location: 'Fridge', category: 'Dairy & Eggs', price_per_unit: 1.99 })) } },
    });

    const result = await productDetectionService.scanItems(IMAGE, 'receipt');

    expect(mockPost).toHaveBeenCalledTimes(1);
    expect(mockPost.mock.calls[0][0]).toBe('/api/scan/item/receipt');
    expect(mockPost.mock.calls[0][1]).toMatchObject({ language: lang, units: 'metric' });
    expect(result.items.map((i) => i.name)).toEqual(names);
    expect(result.items.every((i) => i.nutrition === null)).toBe(true);
  });

  it('surfaces a refused receipt scan instead of falling back to the photo scan', async () => {
    mockPost.mockResolvedValue({ success: false, message: 'Receipt scanning is not available.' });
    await expect(productDetectionService.scanItems(IMAGE, 'receipt')).rejects.toBeTruthy();
    expect(mockPost).toHaveBeenCalledTimes(1);
  });
});
