/**
 * The database fast path asks the model for one sentence and nothing else.
 *
 * Regression this pins: the sentence used to be requested through the shared
 * generator prompt, which requires a full recipe card. The model wrote the
 * sentence, then started the card, ran out of output tokens mid-card, and the
 * invalid JSON threw the finished sentence away with it — in all 15 locales the
 * user saw the bare recipe title instead of an introduction. This path takes
 * plain text, so there is no card to truncate and no JSON to invalidate.
 */

jest.mock('../../src/services/openaiResponseClient', () => ({
  callResponsesAPI: jest.fn(),
}));

import { callResponsesAPI } from '../../src/services/openaiResponseClient';
import { clampSentence, writeRecipeIntroSentence } from '../../src/services/holoSentenceWriter';

const mockCall = callResponsesAPI as jest.Mock;

const RECIPE = {
  title: 'Slow-Roasted Mediterranean Chicken Thighs with Lemon, Garlic and Cherry Tomatoes',
  ingredients: ['Chicken breast (600 g)', 'Cherry tomatoes (250 g)', 'Garlic (4 cloves)'],
  userId: 'user-1',
  intent: 'RECIPE_FROM_INVENTORY',
};

beforeEach(() => {
  jest.clearAllMocks();
  mockCall.mockResolvedValue('A cosy roasted chicken traybake with lemon and tomatoes.');
});

describe('the request it makes', () => {
  it('asks for plain text, so there is no JSON envelope to truncate', async () => {
    await writeRecipeIntroSentence({ ...RECIPE, languageName: 'English' });

    expect(mockCall).toHaveBeenCalledTimes(1);
    expect(mockCall.mock.calls[0][0]).toMatchObject({
      responseFormat: 'text',
      maxOutputTokens: 200,
    });
    expect(mockCall.mock.calls[0][0]).not.toHaveProperty('model');
  });

  it('does not carry the generator prompt, the inventory or the recipe rows', async () => {
    await writeRecipeIntroSentence({ ...RECIPE, languageName: 'Ukrainian' });

    const { systemPrompt, userContent } = mockCall.mock.calls[0][0];

    // The card is already built in code; nothing here should ask for one.
    expect(systemPrompt).not.toContain('DATABASE RECIPE RULES');
    expect(systemPrompt).not.toContain('HoloChatResponseSchema');
    expect(systemPrompt).not.toContain('recipe_id');
    expect(systemPrompt).toContain('ONE sentence');

    // Only the chosen title and its ingredients travel, as labeled data blocks.
    expect(userContent).toContain('LANGUAGE: Ukrainian');
    expect(userContent).toContain(RECIPE.title);
    expect(userContent).toContain('Cherry tomatoes (250 g)');
    expect(userContent).not.toContain('fridge_snapshot');
    expect(userContent).not.toContain('database_recipes');
  });

  it('attributes the call for cost logging', async () => {
    await writeRecipeIntroSentence({ ...RECIPE, languageName: 'English' });

    expect(mockCall.mock.calls[0][0]).toMatchObject({
      userId: 'user-1',
      chatType: 'main',
      intent: 'RECIPE_FROM_INVENTORY',
    });
  });
});

describe('the sentence it returns', () => {
  it('passes a long Ukrainian sentence through complete and unclamped', async () => {
    // 24 words of Cyrillic: the case that used to truncate. Cyrillic costs
    // roughly twice the tokens per character that English does.
    const uk =
      'Ароматні курячі стегенця повільного запікання з лимоном та часником — ' +
      'соковита страва, яка чудово підійде для сімейної вечері у вихідний день.';
    mockCall.mockResolvedValue(uk);

    const sentence = await writeRecipeIntroSentence({ ...RECIPE, languageName: 'Ukrainian' });

    expect(sentence).toBe(uk.replace(/\s+/g, ' '));
    expect(sentence.endsWith('.')).toBe(true);
    expect(sentence).not.toBe(RECIPE.title);
  });

  it('passes a long Lithuanian sentence through complete and unclamped', async () => {
    const lt =
      'Lėtai skrudinti vištos kulšeliai su citrina, česnakais ir vyšniniais ' +
      'pomidorais — sultingas patiekalas jaukiai šeimos vakarienei.';
    mockCall.mockResolvedValue(lt);

    const sentence = await writeRecipeIntroSentence({ ...RECIPE, languageName: 'Lithuanian' });

    expect(sentence).toBe(lt.replace(/\s+/g, ' '));
    expect(sentence.endsWith('.')).toBe(true);
  });

  it('collapses stray whitespace and quotes the model may wrap around it', async () => {
    mockCall.mockResolvedValue('  A cosy   roasted chicken traybake.\n');

    expect(await writeRecipeIntroSentence({ ...RECIPE, languageName: 'English' })).toBe(
      'A cosy roasted chicken traybake.'
    );
  });

  it('returns empty when the model says nothing, so the caller can fall back', async () => {
    mockCall.mockResolvedValue('');

    expect(await writeRecipeIntroSentence({ ...RECIPE, languageName: 'English' })).toBe('');
  });

  it('clamps a runaway reply to the message_short ceiling', async () => {
    mockCall.mockResolvedValue('word '.repeat(200));

    const sentence = await writeRecipeIntroSentence({ ...RECIPE, languageName: 'English' });

    expect(sentence.length).toBeLessThanOrEqual(280);
  });
});

describe('clampSentence', () => {
  it('leaves a sentence within budget untouched', () => {
    expect(clampSentence('A short sentence.', 280)).toBe('A short sentence.');
  });

  it('cuts on a word boundary rather than mid-word', () => {
    const clamped = clampSentence('alpha bravo charlie delta echo foxtrot', 20);

    expect(clamped).toBe('alpha bravo charlie');
    expect(clamped.length).toBeLessThanOrEqual(20);
  });

  it('handles a single word longer than the budget', () => {
    expect(clampSentence('a'.repeat(50), 10)).toBe('a'.repeat(10));
  });
});
