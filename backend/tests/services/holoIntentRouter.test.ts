/**
 * Tests for ingredient entity extraction in the AI intent router.
 *
 * The requested-ingredient guard can only protect a request it knows about, so
 * an ingredient named in a non-English message must come back in
 * entities.focus_items — with an English name alongside it, which is the only
 * spelling our English recipe data can be checked against.
 */

jest.mock('../../src/services/openaiResponseClient', () => ({
  callResponsesAPI: jest.fn(),
}));

import { routeIntent } from '../../src/services/holoIntentRouter';
import { callResponsesAPI } from '../../src/services/openaiResponseClient';
import { estimateTokens, promptTokenBudget } from '../../src/services/holoScopedContext';

const mockCallResponsesAPI = callResponsesAPI as jest.Mock;

/** One ingredient request per app language, with its expected English name. */
const REQUESTS: Array<{ language: string; message: string; item: string; english: string }> = [
  { language: 'en', message: 'Suggest a recipe with tofu.', item: 'tofu', english: 'tofu' },
  { language: 'ua', message: 'Порадь мені рецепт з тофу.', item: 'тофу', english: 'tofu' },
  { language: 'ru', message: 'Посоветуй рецепт с тофу.', item: 'тофу', english: 'tofu' },
  { language: 'lt', message: 'Pasiūlyk receptą su lašiša.', item: 'lašiša', english: 'salmon' },
  { language: 'pl', message: 'Zaproponuj przepis z tofu.', item: 'tofu', english: 'tofu' },
  { language: 'de', message: 'Was kann ich mit Hüttenkäse kochen?', item: 'Hüttenkäse', english: 'cottage cheese' },
  { language: 'ro', message: 'Sugerează o rețetă cu tofu.', item: 'tofu', english: 'tofu' },
  { language: 'it', message: 'Suggerisci una ricetta con tofu.', item: 'tofu', english: 'tofu' },
  { language: 'fr', message: 'Propose une recette avec du tofu.', item: 'tofu', english: 'tofu' },
  { language: 'es', message: 'Sugiéreme una receta con tofu.', item: 'tofu', english: 'tofu' },
  { language: 'nl', message: 'Stel een recept met tofoe voor.', item: 'tofoe', english: 'tofu' },
  { language: 'sv', message: 'Föreslå ett recept med tofu.', item: 'tofu', english: 'tofu' },
  { language: 'da', message: 'Foreslå en opskrift med tofu.', item: 'tofu', english: 'tofu' },
  { language: 'fi', message: 'Ehdota reseptiä tofulla.', item: 'tofu', english: 'tofu' },
  { language: 'pt', message: 'Sugira uma receita com tofu.', item: 'tofu', english: 'tofu' },
];

function routerReply(item: string, english: string): string {
  return JSON.stringify({
    intent_label: 'RECIPE_FOCUS_SINGLE_ITEM',
    mode: 'recipe_suggest',
    confidence: 0.92,
    constraints: {},
    entities: { focus_items: [item], focus_items_en: [english], specific_dish: null },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('ingredient entities across locales', () => {
  it.each(REQUESTS)(
    'keeps the $language ingredient and its English name',
    async ({ language, message, item, english }) => {
      mockCallResponsesAPI.mockResolvedValue(routerReply(item, english));

      const result = await routeIntent({
        user_message: message,
        language,
        userId: 'user-1',
      });

      expect(result.entities.focus_items).toEqual([item]);
      expect(result.entities.focus_items_en).toEqual([english]);
      expect(result.mode).toBe('recipe_suggest');
    }
  );

  it('tolerates a reply without the English names', async () => {
    mockCallResponsesAPI.mockResolvedValue(
      JSON.stringify({
        intent_label: 'RECIPE_FOCUS_SINGLE_ITEM',
        mode: 'recipe_suggest',
        confidence: 0.9,
        constraints: {},
        entities: { focus_items: ['тофу'] },
      })
    );

    const result = await routeIntent({
      user_message: 'Порадь мені рецепт з тофу.',
      language: 'ua',
      userId: 'user-1',
    });

    expect(result.entities.focus_items).toEqual(['тофу']);
    expect(result.entities.focus_items_en).toBeUndefined();
  });

  it('instructs the model with a non-English example, so extraction is not English-only', async () => {
    mockCallResponsesAPI.mockResolvedValue(routerReply('тофу', 'tofu'));

    await routeIntent({
      user_message: 'Порадь мені рецепт з тофу.',
      language: 'ua',
      userId: 'user-1',
    });

    const prompt: string = mockCallResponsesAPI.mock.calls[0][0].systemPrompt;
    expect(prompt).toContain('focus_items_en');
    expect(prompt).toContain('Порадь мені рецепт з тофу.');
    for (const name of ['Ukrainian', 'Lithuanian', 'German', 'Finnish', 'Portuguese']) {
      expect(prompt).toContain(name);
    }
  });
});

describe('the router call', () => {
  it('runs as chat_route (gpt-4o-mini) and leaves the profile out of the payload', async () => {
    mockCallResponsesAPI.mockResolvedValue(routerReply('tofu', 'tofu'));

    await routeIntent({
      user_message: 'Suggest a recipe with tofu.',
      language: 'en',
      userId: 'user-1',
    });

    const args = mockCallResponsesAPI.mock.calls[0][0];
    expect(args.task).toBe('chat_route');
    expect(JSON.parse(args.userContent)).not.toHaveProperty('user_profile');
    expect(JSON.parse(args.userContent)).not.toHaveProperty('fridge_snapshot_summary');
  });

  function thread(count: number, length: number) {
    return Array.from({ length: count }, (_, i) => ({
      role: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant',
      content: `${i} ${'y'.repeat(length)}`,
    }));
  }

  it('reads at most the last four turns', async () => {
    mockCallResponsesAPI.mockResolvedValue(routerReply('tofu', 'tofu'));

    await routeIntent({ user_message: 'and for 4?', language: 'en', recent_turns: thread(8, 10), userId: 'user-1' });

    const sent = JSON.parse(mockCallResponsesAPI.mock.calls[0][0].userContent).recent_turns;
    expect(sent.map((t: any) => t.content[0])).toEqual(['4', '5', '6', '7']);
  });

  it('drops older turns to stay within the token budget, but always keeps the last exchange', async () => {
    mockCallResponsesAPI.mockResolvedValue(routerReply('tofu', 'tofu'));

    await routeIntent({ user_message: 'and for 4?', language: 'en', recent_turns: thread(8, 700), userId: 'user-1' });

    const args = mockCallResponsesAPI.mock.calls[0][0];
    const sent = JSON.parse(args.userContent).recent_turns;
    expect(sent.length).toBeLessThan(4);
    expect(sent.slice(-2).map((t: any) => t.content[0])).toEqual(['6', '7']);
    expect(sent.slice(-2).map((t: any) => t.content.length)).toEqual([500, 500]);
    expect(estimateTokens(args.systemPrompt) + estimateTokens(args.userContent)).toBeLessThanOrEqual(promptTokenBudget(args.systemPrompt));
  });

  it('holds a page-long message and a long thread to the token budget', async () => {
    mockCallResponsesAPI.mockResolvedValue(routerReply('tofu', 'tofu'));

    await routeIntent({ user_message: 'мені '.repeat(1500), language: 'ua', recent_turns: thread(8, 2000), userId: 'user-1' });

    const args = mockCallResponsesAPI.mock.calls[0][0];
    expect(estimateTokens(args.systemPrompt) + estimateTokens(args.userContent)).toBeLessThanOrEqual(promptTokenBudget(args.systemPrompt));
    expect(JSON.parse(args.userContent).recent_turns.map((t: any) => t.content[0])).toEqual(['6', '7']);
  });

  it('fits a whole call with a normal last exchange into the token budget', async () => {
    mockCallResponsesAPI.mockResolvedValue(routerReply('tofu', 'tofu'));

    await routeIntent({ user_message: 'and for 4?', language: 'en', recent_turns: thread(8, 250), userId: 'user-1' });

    const args = mockCallResponsesAPI.mock.calls[0][0];
    expect(estimateTokens(args.systemPrompt) + estimateTokens(args.userContent)).toBeLessThanOrEqual(promptTokenBudget(args.systemPrompt));
  });
});

describe('null-tolerant reply shape', () => {
  const thread = [
    { role: 'user' as const, content: 'What should I use first?' },
    { role: 'assistant' as const, content: 'Use the yogurt and the beef today; both are close to their dates.' },
  ];

  it('accepts "constraints": null and keeps the routed intent (the reply for "why beef?")', async () => {
    mockCallResponsesAPI.mockResolvedValue(
      JSON.stringify({
        intent_label: 'APP_HELP_HOW_TO_USE',
        mode: 'inventory_help',
        confidence: 0.8,
        constraints: null,
        entities: null,
        follow_up: true,
      })
    );

    const result = await routeIntent({
      user_message: 'Why you suggesting beef?',
      language: 'en',
      recent_turns: thread,
      userId: 'user-1',
    });

    expect(result.mode).toBe('inventory_help');
    expect(result.follow_up).toBe(true);
    expect(result.constraints).toEqual({});
    expect(result.entities).toEqual({});
  });

  it('falls back to a text follow-up, never a recipe, when the reply is unusable inside a conversation', async () => {
    mockCallResponsesAPI.mockResolvedValue('not json at all');

    const result = await routeIntent({
      user_message: 'Why you suggesting beef?',
      language: 'en',
      recent_turns: thread,
      userId: 'user-1',
    });

    expect(result.mode).toBe('inventory_help');
    expect(result.follow_up).toBe(true);
  });

  it('keeps the recipe fallback for a fresh chat with an unusable reply', async () => {
    mockCallResponsesAPI.mockResolvedValue('not json at all');

    const result = await routeIntent({
      user_message: 'something for dinner',
      language: 'en',
      userId: 'user-1',
    });

    expect(result.mode).toBe('recipe_suggest');
    expect(result.follow_up).toBeUndefined();
  });
});

describe('described meals (meal_log)', () => {
  it('passes the typed ingredients, units and servings through — and no nutrition field', async () => {
    mockCallResponsesAPI.mockResolvedValue(
      JSON.stringify({
        intent_label: 'MEAL_DESCRIBED',
        mode: 'inventory_help',
        confidence: 0.9,
        constraints: {},
        entities: {},
        follow_up: true,
        meal_log: {
          items: [
            { name: 'oats', name_en: 'rolled oats', amount: 50, unit: 'g' },
            { name: 'egg', name_en: 'egg', amount: 1, unit: 'pcs' },
            { name: 'oat milk Alpro', name_en: 'oat milk', amount: 78, unit: 'ml' },
          ],
          servings: 2,
        },
      })
    );

    const result = await routeIntent({
      user_message: 'But I cook pancake with protein: 50 g oats, 1 egg, 78 ml oat milk Alpro, for me and my husband',
      language: 'en',
      recent_turns: [{ role: 'assistant', content: '[photo meal card: pancakes ~120 g 310 kcal]' }],
      userId: 'user-1',
    });

    expect(result.intent_label).toBe('MEAL_DESCRIBED');
    expect(result.meal_log?.servings).toBe(2);
    expect(result.meal_log?.items).toHaveLength(3);
    expect(result.meal_log?.items[1]).toEqual({ name: 'egg', name_en: 'egg', amount: 1, unit: 'pcs' });
    expect(JSON.stringify(result.meal_log)).not.toMatch(/kcal|protein_g/);
  });

  it('passes a stated finished weight through, as grams and nothing else', async () => {
    mockCallResponsesAPI.mockResolvedValue(
      JSON.stringify({
        intent_label: 'MEAL_DESCRIBED',
        mode: 'inventory_help',
        confidence: 0.9,
        constraints: {},
        entities: {},
        meal_log: { items: [{ name: 'творог', name_en: 'cottage cheese', amount: 360, unit: 'g' }], servings: null, cooked_weight_g: 670 },
      })
    );

    const result = await routeIntent({ user_message: 'творог 360 г, вес готового 670 г', language: 'ru', userId: 'user-1' });

    expect(result.meal_log?.cooked_weight_g).toBe(670);
    expect(JSON.stringify(result.meal_log)).not.toMatch(/kcal|protein_g/);
  });

  it('rejects a meal_log entry with an unknown unit rather than guessing', async () => {
    mockCallResponsesAPI.mockResolvedValue(
      JSON.stringify({
        intent_label: 'MEAL_DESCRIBED',
        mode: 'inventory_help',
        confidence: 0.9,
        constraints: {},
        entities: {},
        meal_log: { items: [{ name: 'oats', name_en: 'oats', amount: 2, unit: 'handful' }], servings: null },
      })
    );

    const result = await routeIntent({
      user_message: 'two handfuls of oats',
      language: 'en',
      userId: 'user-1',
    });

    // Validation failed → the fresh-chat fallback, with nothing to compute from.
    expect(result.meal_log).toBeUndefined();
  });
});

describe('changes to a shown meal (meal_adjust)', () => {
  it('passes the changes through for photo/adjust.ts to validate, and asks for them in the prompt', async () => {
    const changes = [
      { name: '*', share: 0.5, grams: null, replace_en: null, replace_name: null },
      { name: 'яйця', share: null, grams: null, replace_en: 'egg white', replace_name: 'білки' },
    ];
    mockCallResponsesAPI.mockResolvedValue(
      JSON.stringify({ intent_label: 'MEAL_DESCRIBED', mode: 'inventory_help', confidence: 0.9, constraints: {}, entities: {}, follow_up: true, meal_log: null, meal_adjust: { items: changes } })
    );

    const result = await routeIntent({
      user_message: 'половину всього, і без жовтків',
      language: 'ua',
      recent_turns: [{ role: 'assistant', content: '[photo meal card: тост ~60 g 160 kcal, яйця ~100 g 143 kcal; total 303 kcal, computed by the app]' }],
      userId: 'user-1',
    });

    expect(result.meal_adjust?.items).toEqual(changes);
    expect(result.meal_log).toBeNull();
    expect(mockCallResponsesAPI.mock.calls[0][0].systemPrompt).toContain('meal_adjust');
  });

  it('asks for meal_adjust only in a thread whose last answer showed a meal card', async () => {
    mockCallResponsesAPI.mockResolvedValue(routerReply('tofu', 'tofu'));
    await routeIntent({ user_message: 'and for 4?', language: 'en', recent_turns: [{ role: 'assistant', content: 'Here is a tofu stir-fry.' }], userId: 'user-1' });
    await routeIntent({ user_message: 'tofu recipe', language: 'en', userId: 'user-1' });
    for (const call of mockCallResponsesAPI.mock.calls) expect(call[0].systemPrompt).not.toContain('meal_adjust');
  });

  it('keeps the card note when the last exchange has to be clipped', async () => {
    mockCallResponsesAPI.mockResolvedValue(routerReply('tofu', 'tofu'));
    const note = '[photo meal card: авокадо ~70 g 112 kcal, яйця ~100 g 143 kcal; total 255 kcal, computed by the app]';
    await routeIntent({
      user_message: 'без авокадо',
      language: 'ua',
      recent_turns: [
        { role: 'user', content: `0 ${'ж'.repeat(700)}` },
        { role: 'assistant', content: `${'ж'.repeat(700)} ${note}` },
      ],
      userId: 'user-1',
    });

    const args = mockCallResponsesAPI.mock.calls[0][0];
    const sent = JSON.parse(args.userContent).recent_turns;
    expect(sent[1].content.startsWith('[photo meal card: авокадо ~70 g 112 kcal')).toBe(true);
    expect(estimateTokens(args.systemPrompt) + estimateTokens(args.userContent)).toBeLessThanOrEqual(promptTokenBudget(args.systemPrompt));
  });
});
