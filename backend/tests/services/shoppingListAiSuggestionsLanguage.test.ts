/**
 * Goal-card list optimization ("Budget-Friendly", "Balanced", …) writes three
 * kinds of free text straight into the shopping chat: the summary, the savings
 * note and a per-item reason. The prompt used to pass the bare language code,
 * which the model read as a hint rather than an instruction and answered in
 * English. These tests pin the language name and the fields it applies to.
 */

jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

const mockCreate = jest.fn();

jest.mock('../../src/services/aiService', () => ({
  openai: { chat: { completions: { create: mockCreate } } },
  executeWithFallback: jest.fn(),
  callGemini: jest.fn(),
  groq: null,
}));

import { generateAISuggestions } from '../../src/services/shoppingListService';

function promptSent(): string {
  expect(mockCreate).toHaveBeenCalledTimes(1);
  return mockCreate.mock.calls[0][0].messages[1].content;
}

function systemPromptSent(): string {
  return mockCreate.mock.calls[0][0].messages[0].content;
}

async function optimize(language: string) {
  await generateAISuggestions({
    mode: 'cheaper',
    currentItems: [{ name: 'Quinoa', quantity: 1, unit: 'pieces', category: 'grains_pasta' }],
    budget: 30,
    currency: 'EUR',
    language,
  });
}

describe('AI shopping list suggestions language', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreate.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify({ summary: 'Дешевше', items: [] }) } }],
    });
  });

  it('spells the language out by name instead of passing the code', async () => {
    await optimize('ua');

    const prompt = promptSent();
    expect(prompt).toContain('LANGUAGE: Ukrainian');
    expect(prompt).not.toContain('in ua');
  });

  it('accepts the i18n alias for Ukrainian and regional variants', async () => {
    await optimize('uk-UA');
    expect(promptSent()).toContain('LANGUAGE: Ukrainian');
  });

  it('covers the languages that have no server-side fallback copy', async () => {
    for (const [code, name] of [
      ['sv', 'Swedish'],
      ['fi', 'Finnish'],
      ['da', 'Danish'],
      ['nl', 'Dutch'],
      ['pt', 'Portuguese'],
    ] as const) {
      jest.clearAllMocks();
      mockCreate.mockResolvedValue({
        choices: [{ message: { content: JSON.stringify({ summary: 's', items: [] }) } }],
      });
      await optimize(code);
      expect(promptSent()).toContain(`LANGUAGE: ${name}`);
    }
  });

  it('falls back to English for an unknown code', async () => {
    await optimize('xx');
    expect(promptSent()).toContain('LANGUAGE: English');
  });

  it('requires the summary, the savings note and every reason in that language', async () => {
    await optimize('lt');

    const prompt = promptSent();
    expect(prompt).toContain(
      'Every string the user reads must be written in Lithuanian: item names, "summary", "estimatedSavings" and each item\'s "reason"'
    );
    expect(prompt).toContain('written in Lithuanian');
    // The system message repeats it, because that is what the model obeys most.
    expect(systemPromptSent()).toContain('in Lithuanian');
  });

  it('keeps the stored codes in English so the list still applies', async () => {
    await optimize('de');

    const prompt = promptSent();
    expect(prompt).toContain(
      'MACHINE VALUES (keep exactly as the English codes listed below, never translate): "action", "category", "unit".'
    );
    expect(prompt).toContain('Unit must be one of: pieces, kg, L');
    expect(systemPromptSent()).toContain(
      'only the "action", "category" and "unit" codes stay in English'
    );
  });

  it('keeps the names it matches against the stored list untranslated', async () => {
    await optimize('ua');

    expect(promptSent()).toContain(
      'for a "remove" item\'s "name" and for any "replaces" value, copy the name EXACTLY as it appears in CURRENT SHOPPING LIST'
    );
  });

  it('tells the model not to copy the English goal wording into its answer', async () => {
    await optimize('fr');
    expect(promptSent()).toContain('do not copy their wording into your answer');
  });
});
