/**
 * Receipt product names arrive from the model already cleaned in the user's
 * language, and both receipt parsers show them as they are. The English
 * abbreviation map and the knowledge base used to rewrite them on the way out:
 * "Smør" became "Smallør", "Voi" (Finnish butter) became "Oats", "Æg" became
 * "Frozen Berries", and Ukrainian "Молоко" became English "Milk".
 */

const mockOcr = jest.fn();
const mockAiCall = jest.fn();

jest.mock('../../src/config/env', () => ({
  env: { OPENAI_API_KEY: 'test-key', NODE_ENV: 'test', SUPABASE_URL: 'https://test.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test-key' },
}));
jest.mock('openai', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({ chat: { completions: { create: jest.fn() } } })),
  toFile: jest.fn(),
}));
jest.mock('../../src/utils/aiBilling.js', () => ({ installAiBilling: (client: unknown) => client, billSpend: jest.fn() }));
jest.mock('../../src/services/visionService.js', () => ({
  analyzeImageWithVision: jest.fn(),
  parseVisionJSON: (t: string) => JSON.parse(t),
}));
jest.mock('../../src/services/ocrService', () => ({ ocrService: { ocrImage: (...a: unknown[]) => mockOcr(...a) } }));
jest.mock('../../src/ai/aiCall.js', () => ({ aiCall: (...a: unknown[]) => mockAiCall(...a) }));
jest.mock('../../src/utils/imageProcessor', () => ({
  validateImage: () => ({ valid: true }),
  optimizeForOCR: async (image: string) => image,
}));
jest.mock('../../src/middlewares/receiptScanGuard.js', () => ({ assertReceiptScanningEnabled: () => undefined }));

import { buildReceiptParsePrompt, parseReceipt } from '../../src/services/receiptService';
import { buildReceiptExtractionPrompt, processReceiptScan } from '../../src/services/scan/scanPipeline';
import { tidyModelProductName } from '../../src/utils/capitalizeProductName';
import { languageNameForCode } from '../../src/utils/languageDetection';

const APP_LANGUAGES: Array<[string, string]> = [
  ['en', 'English'], ['ua', 'Ukrainian'], ['ru', 'Russian'], ['lt', 'Lithuanian'], ['pl', 'Polish'],
  ['de', 'German'], ['fr', 'French'], ['es', 'Spanish'], ['it', 'Italian'], ['pt', 'Portuguese'],
  ['ro', 'Romanian'], ['nl', 'Dutch'], ['da', 'Danish'], ['sv', 'Swedish'], ['fi', 'Finnish'],
];

/** What the model returns for each app language: names already clean. */
const MODEL_NAMES: Record<string, string[]> = {
  en: ['Organic Milk 2%', 'Boneless Chicken Breast', 'Peanut Butter'],
  ua: ['Молоко 2,5%', 'Сир твердий Гауда', 'Хліб житній', 'Йогурт з полуницею'],
  ru: ['Молоко 3,2%', 'Творог 5%', 'Масло сливочное', 'Свёкла'],
  lt: ['Pienas 2,5%', 'Sūris Džiugas', 'Grietinė 30%', 'Juoda duona'],
  pl: ['Mleko 3,2%', 'Ser żółty Gouda', 'Sok z jabłek', 'Śmietana 18%'],
  de: ['Vollmilch 3,5%', 'Käse Gouda', 'Hähnchenbrustfilet', 'Butter mit Meersalz'],
  fr: ['Lait demi-écrémé', 'Crème fraîche', 'Pâte à tartiner', 'Jambon de Paris'],
  es: ['Leche entera', 'Jamón serrano', 'Pan de molde', 'Piña'],
  it: ['Latte intero', 'Mozzarella di bufala', 'Pane di grano duro', 'Uova fresche'],
  pt: ['Leite meio-gordo', 'Pão de forma', 'Queijo flamengo', 'Fiambre de peru'],
  ro: ['Lapte 3,5%', 'Smântână 20%', 'Brânză telemea', 'Pâine albă'],
  nl: ['Halfvolle melk', 'Jonge kaas', 'Filet van kip', 'Bruin brood'],
  da: ['Smør', 'Rugbrød', 'Æg', 'Kyllingebryst med skind'],
  sv: ['Smör', 'Mellanmjölk 1,5%', 'Yoghurt med jordgubb', 'Ägg'],
  fi: ['Maito', 'Ruisleipä', 'Voi', 'Kananmuna'],
};

const addItemAnswer = (names: string[]) => ({
  text: JSON.stringify({
    products: names.map((name) => ({ name, quantity_value: 1, quantity_unit: 'pcs', price_total: 1.99 })),
  }),
  model: 'gpt-6-luna',
  fallbackUsed: false,
});

const scanAnswer = (names: string[]) => ({
  text: JSON.stringify({
    products: names.map((name) => ({
      name, quantity_value: 1, quantity_unit: 'pcs', price_total: 1.99, product_type: 'dairy', storage_hint: 'fridge',
    })),
  }),
  model: 'gpt-6-luna',
  fallbackUsed: false,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockOcr.mockResolvedValue('RECEIPT LINE 1.99');
});

describe('language named in full', () => {
  it.each(APP_LANGUAGES)('%s → %s', (code, name) => {
    expect(languageNameForCode(code)).toBe(name);
  });

  it("reads the DB's legacy Ukrainian code and region tags", () => {
    expect(languageNameForCode('uk')).toBe('Ukrainian');
    expect(languageNameForCode('pt-BR')).toBe('Portuguese');
    expect(languageNameForCode('xx')).toBe('English');
    expect(languageNameForCode(undefined)).toBe('English');
  });
});

describe('both receipt prompts ask for names in the user language', () => {
  it.each([...APP_LANGUAGES, ['uk', 'Ukrainian'] as [string, string]])('%s', (code, name) => {
    for (const prompt of [buildReceiptParsePrompt('MILK 1.99', code), buildReceiptExtractionPrompt(code, 'MILK 1.99')]) {
      expect(prompt).toContain(`in ${name}, translated if the receipt is in another language`);
      expect(prompt).not.toMatch(new RegExp(`in ${code}\\b`));
    }
  });
});

describe('tidyModelProductName', () => {
  it.each(Object.entries(MODEL_NAMES))('leaves clean %s names as they are', (_lang, names) => {
    for (const name of names) expect(tidyModelProductName(name)).toBe(name);
  });

  it('only fixes spacing, shouting capitals and the first letter', () => {
    expect(tidyModelProductName('  mleko   3,2% ')).toBe('Mleko 3,2%');
    expect(tidyModelProductName('SMÖR NORMALSALTAT')).toBe('Smör normalsaltat');
    expect(tidyModelProductName('МОЛОКО 2,5%')).toBe('Молоко 2,5%');
    expect(tidyModelProductName('')).toBe('');
  });
});

describe('Add Item receipt shows the model name in every language', () => {
  it.each(APP_LANGUAGES)('%s', async (code) => {
    const names = MODEL_NAMES[code];
    mockAiCall.mockResolvedValue(addItemAnswer(names));
    const result = await parseReceipt('aGVsbG8=', 'premium', code);
    expect(result.products.map((p) => p.name)).toEqual(names);
    expect(mockAiCall.mock.calls[0][1].user).toContain(`in ${languageNameForCode(code)},`);
  });
});

describe('Scan screen receipt shows the model name in every language', () => {
  it.each(APP_LANGUAGES)('%s', async (code) => {
    const names = MODEL_NAMES[code];
    mockAiCall.mockResolvedValue(scanAnswer(names));
    const result = await processReceiptScan({ imageBase64: 'aGVsbG8=', language: code, userTier: 'premium' });
    expect(result.drafts.map((d) => d.name).sort()).toEqual([...names].sort());
  });
});
