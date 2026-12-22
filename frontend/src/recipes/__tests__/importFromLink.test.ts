import { importedToRecipe, importErrorKey, type ImportedRecipe } from '@/recipes/importFromLink';

const draft: ImportedRecipe = {
  title: 'Carbonara',
  description: null,
  image_url: 'https://x.com/c.jpg',
  servings: null,
  prep_time: 10,
  cook_time: 15,
  calories: null,
  ingredients: [{ name: 'Spaghetti', quantity: 200, unit: 'g', original: '200 g spaghetti' }],
  steps: [{ number: 1, description: 'Boil.' }],
  cuisine: 'Italian',
  source_url: 'https://x.com/r',
  source_host: 'x.com',
  method: 'schema',
};

it('a draft becomes a recipe the app can save and open, with its source', () => {
  const r = importedToRecipe(draft);
  expect(r).toMatchObject({ title: 'Carbonara', servings: 2, prep_time: 10, cook_time: 15, source_url: 'https://x.com/r', tags: ['imported'], cuisine: 'Italian' });
  expect(r.ingredients).toEqual([{ name: 'Spaghetti', quantity: 200, unit: 'g' }]);
  expect(r.protein).toBeNull();
});

it('every refusal has its own words', () => {
  expect(importErrorKey('INVALID_URL')).toBe('importRecipe.err_url');
  expect(importErrorKey('BLOCKED_HOST')).toBe('importRecipe.err_url');
  expect(importErrorKey('NOT_A_RECIPE')).toBe('importRecipe.err_not_recipe');
  expect(importErrorKey('AI_CONSENT_REQUIRED')).toBe('importRecipe.err_consent');
  expect(importErrorKey(undefined)).toBe('importRecipe.err_fetch');
});
