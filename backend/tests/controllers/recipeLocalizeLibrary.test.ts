/**
 * POST /recipes/localize and the recipe library. Every library recipe is stored
 * translated into every app language, so opening one never needs the model —
 * whichever language the plan stored it in, and even though word-based language
 * detection reads some Danish, Finnish, Portuguese and Dutch translations as
 * another language. A typed recipe that only shares a title with one is still
 * translated.
 */

type Row = { recipe_id: string; language_code: string; title?: string; description: string | null; ingredients?: unknown; steps: unknown };
const mockRows: Row[] = [];
const mockIn = jest.fn();
const mockEq = jest.fn();

jest.mock('../../src/config/supabase', () => ({
  supabase: {
    from: jest.fn(() => {
      const filters: Record<string, unknown> = {};
      const chain: any = {
        select: () => chain,
        in: (column: string, values: string[]) => {
          mockIn(column, values);
          filters[column] = values;
          return chain;
        },
        eq: (column: string, value: unknown) => {
          mockEq(column, value);
          filters[column] = value;
          return chain;
        },
        limit: async () => ({
          data: mockRows.filter(
            (r) =>
              (filters.title === undefined || r.title === filters.title) &&
              (filters.recipe_id === undefined || r.recipe_id === filters.recipe_id) &&
              (filters.language_code === undefined || (filters.language_code as string[]).includes(r.language_code)),
          ),
          error: null,
        }),
      };
      return chain;
    }),
  },
}));

jest.mock('../../src/services/cacheService', () => ({
  cacheGet: jest.fn(async () => null),
  cacheSet: jest.fn(async () => undefined),
}));

const mockGenerateTranslation = jest.fn();
jest.mock('../../src/services/recipeTranslationService', () => ({
  recipeTranslationService: { translateRecipeWords: (...args: unknown[]) => mockGenerateTranslation(...args) },
}));

import { recipesController } from '../../src/controllers/recipesController';

// A stored Danish library translation that word-based detection reads as another language.
const danish = {
  id: 'k1',
  title: 'Østrigsk Kirsebær Quark Yoghurt Skål (Ingen tilsat sukker, GF)',
  description: 'En lækker østrigsk morgenmadsopskrift',
  ingredients: ['Quark', 'Græsk yoghurt', 'Kirsebær', 'Chiafrø', 'Mandler', 'Kanel', 'Salt'].map((name) => ({ name })),
  steps: ['Bland quark, yoghurt, kanel, et nip salt.', 'Top med kirsebær, chia.', 'Afslut med mandler; server.'].map((description) => ({ description })),
};

const danishRow: Row = {
  recipe_id: 'r1',
  language_code: 'da',
  title: danish.title,
  description: danish.description,
  steps: danish.steps.map((s, i) => ({ number: i + 1, description: s.description })),
};

const englishRow: Row = {
  recipe_id: 'r1',
  language_code: 'en',
  title: 'Austrian Cherry Quark Yogurt Bowl (No added sugar, GF)',
  description: 'A delicious Austrian breakfast recipe',
  ingredients: ['Quark', 'Greek yogurt', 'Cherries', 'Chia seeds', 'Almonds', 'Cinnamon', 'Salt'].map((name) => ({ name, quantity: 1 })),
  steps: ['Mix quark, yogurt, cinnamon, a pinch of salt.', 'Top with cherries, chia.', 'Finish with almonds; serve.'].map((description, i) => ({ number: i + 1, description })),
};

async function localize(recipe: typeof danish, targetLanguage = 'da') {
  const res: any = { statusCode: 200, body: undefined };
  res.status = (code: number) => ((res.statusCode = code), res);
  res.json = (body: unknown) => ((res.body = body), res);
  await recipesController.localizeRecipes({ user: { id: 'u1' }, body: { targetLanguage, recipes: [recipe] } } as any, res);
  return res;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRows.length = 0;
  mockGenerateTranslation.mockImplementation(async (recipe: any) => ({ ...recipe, title: `${recipe.title} (translated)` }));
});

describe('localize a library recipe', () => {
  it('returns the stored translation without calling the model', async () => {
    mockRows.push(danishRow);

    const res = await localize(danish);

    expect(mockGenerateTranslation).not.toHaveBeenCalled();
    expect(res.body.data.recipes[0]).toMatchObject({ id: 'k1', localized: true, title: danish.title });
    expect(mockEq).toHaveBeenCalledWith('title', danish.title);
  });

  it('serves the library translation in the reader language when the plan stored another', async () => {
    mockRows.push(danishRow, englishRow);

    const res = await localize(danish, 'en');

    expect(mockGenerateTranslation).not.toHaveBeenCalled();
    expect(res.body.data.recipes[0]).toMatchObject({
      id: 'k1',
      localized: true,
      title: englishRow.title,
      description: englishRow.description,
    });
    const out = res.body.data.recipes[0];
    expect(out.ingredients.map((i: any) => i.name)).toEqual((englishRow.ingredients as any[]).map((i) => i.name));
    expect(out.steps.map((s: any) => s.description)).toEqual((englishRow.steps as any[]).map((s) => s.description));
  });

  it('looks Ukrainian up under both codes the table has used', async () => {
    mockRows.push(danishRow);
    await localize(danish, 'ua');
    expect(mockIn).toHaveBeenCalledWith('language_code', ['uk', 'ua']);
  });

  it('still translates a typed recipe that only shares the title', async () => {
    mockRows.push({ ...danishRow, steps: [{ number: 1, description: 'Noget helt andet.' }] }, englishRow);

    const res = await localize(danish, 'en');

    expect(mockGenerateTranslation).toHaveBeenCalledTimes(1);
    expect(res.body.data.recipes[0].title).toBe(`${danish.title} (translated)`);
  });

  it('still translates when no library row has the title', async () => {
    await localize(danish);
    expect(mockGenerateTranslation).toHaveBeenCalledTimes(1);
  });
});
