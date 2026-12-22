import {
  tidyIngredients,
  translateImported,
  translateWithDeepL,
  recipeFromCaption,
  parseIngredientLine,
  isoMinutes,
  findSchemaRecipe,
  recipeFromSchema,
  isPrivateAddress,
  parseImportUrl,
  importRecipeFromUrl,
  recipeFromModel,
  RecipeImportError,
} from '../../src/services/recipeImportService';

describe('parseIngredientLine', () => {
  it.each([
    ['200 g flour', 200, 'g', 'Flour'],
    ['200g plain flour', 200, 'g', 'Plain flour'],
    ['1 ½ cups milk', 1.5, 'cup', 'Milk'],
    ['1 1/2 tbsp olive oil', 1.5, 'tbsp', 'Olive oil'],
    ['1/2 tsp salt', 0.5, 'tsp', 'Salt'],
    ['2 large eggs', 2, 'pcs', 'Large eggs'],
    ['2-3 cloves garlic', 2, 'clove', 'Garlic'],
    ['500 мл молока', 500, 'ml', 'Молока'],
  ])('%s', (line, q, u, n) => {
    const r = parseIngredientLine(line);
    expect(r.quantity).toBeCloseTo(q);
    expect(r.unit).toBe(u);
    expect(r.name).toBe(n);
    expect(r.original).toBe(line);
  });
  it('keeps a line with no amount whole, quantity 0', () => {
    expect(parseIngredientLine('Salt and pepper to taste')).toEqual({ name: 'Salt and pepper to taste', quantity: 0, unit: '', original: 'Salt and pepper to taste' });
  });
});

it('isoMinutes', () => {
  expect(isoMinutes('PT1H30M')).toBe(90);
  expect(isoMinutes('PT15M')).toBe(15);
  expect(isoMinutes('nope')).toBeNull();
});

const PAGE = `<html><head><meta property="og:image" content="https://x.com/og.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":["Recipe"],"name":"Lemon &amp; Herb Chicken","image":[{"url":"https://cdn.x.com/c.jpg"}],"recipeYield":"4 servings","prepTime":"PT10M","cookTime":"PT40M","recipeCuisine":"Greek",
"recipeIngredient":["4 chicken thighs","1 lemon","2 tbsp olive oil"],
"recipeInstructions":[{"@type":"HowToSection","itemListElement":[{"@type":"HowToStep","text":"Heat the oven to 200°C."},{"@type":"HowToStep","text":"Roast for 40 minutes."}]}],
"nutrition":{"calories":"420 kcal"}}]}</script></head><body></body></html>`;

it('reads the site’s own schema.org recipe through @graph and sections', () => {
  const r = recipeFromSchema(findSchemaRecipe(PAGE), new URL('https://www.x.com/r/1'))!;
  expect(r.title).toBe('Lemon & Herb Chicken');
  expect(r.image_url).toBe('https://cdn.x.com/c.jpg');
  expect(r.servings).toBe(4);
  expect(r.prep_time).toBe(10);
  expect(r.cook_time).toBe(40);
  expect(r.calories).toBe(420);
  expect(r.cuisine).toBe('Greek');
  expect(r.ingredients).toHaveLength(3);
  expect(r.steps.map((s) => s.description)).toEqual(['Heat the oven to 200°C.', 'Roast for 40 minutes.']);
  expect(r.source_host).toBe('x.com');
  expect(r.method).toBe('schema');
});

describe('safety', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1'])('blocks %s', (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });
  it('allows public addresses', () => {
    expect(isPrivateAddress('93.184.216.34')).toBe(false);
  });
  it('takes the link out of a shared caption, and refuses other schemes', () => {
    expect(parseImportUrl('Look at this https://www.instagram.com/p/abc/ 😍').hostname).toBe('www.instagram.com');
    expect(() => parseImportUrl('file:///etc/passwd')).toThrow(RecipeImportError);
    expect(() => parseImportUrl('not a link')).toThrow(RecipeImportError);
  });
  it('refuses a link to our own network before any request', async () => {
    const fetchImpl = jest.fn();
    await expect(importRecipeFromUrl('http://127.0.0.1:3000/admin', { allowAi: true, callModel: jest.fn(), fetchImpl: fetchImpl as any })).rejects.toMatchObject({ code: 'BLOCKED_HOST' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('importRecipeFromUrl', () => {
  const page = (html: string) =>
    jest.fn(async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } })) as any;

  it('uses the schema and never the model when the site publishes a recipe', async () => {
    const callModel = jest.fn();
    const r = await importRecipeFromUrl('https://93.184.216.34/recipe', { allowAi: true, callModel, fetchImpl: page(PAGE) });
    expect(r.title).toBe('Lemon & Herb Chicken');
    expect(callModel).not.toHaveBeenCalled();
  });

  it('with the model fallback switched on, asks for AI consent when no rule reads the page', async () => {
    const html = '<html><head><meta property="og:description" content="Pasta: 200 g spaghetti, 2 eggs"></head></html>';
    await expect(importRecipeFromUrl('https://93.184.216.34/p', { allowAi: false, aiFallback: true, callModel: jest.fn(), fetchImpl: page(html) })).rejects.toMatchObject({ code: 'AI_CONSENT_REQUIRED' });
  });

  it('the model path keeps only what came back and invents no nutrition', async () => {
    const html = '<html><head><meta property="og:title" content="Carbonara"><meta property="og:image" content="https://x.com/i.jpg"><meta property="og:description" content="Carbonara: 200 g spaghetti, 2 eggs, pecorino. Boil pasta, mix eggs."></head></html>';
    const r = await recipeFromModel(html, new URL('https://x.com/p'), async () =>
      JSON.stringify({ recipe: { title: 'Carbonara', servings: 2, ingredients: [{ name: 'Spaghetti', quantity: 200, unit: 'g', original: '200 g spaghetti' }, { name: 'Pecorino', quantity: 'some', unit: '' }], steps: ['Boil pasta.', 'Mix eggs.'] } }),
    );
    expect(r!.method).toBe('ai');
    expect(r!.calories).toBeNull();
    expect(r!.ingredients[1]).toEqual({ name: 'Pecorino', quantity: 0, unit: '', original: 'Pecorino' });
    expect(r!.image_url).toBe('https://x.com/i.jpg');
    expect(r!.steps).toHaveLength(2);
  });

  it('a page that is not a recipe says so', async () => {
    const html = '<html><head><title>News</title></head><body><p>Today the weather is fine and nothing else happened at all here.</p></body></html>';
    await expect(importRecipeFromUrl('https://93.184.216.34/n', { allowAi: true, callModel: async () => '{"recipe":null}', fetchImpl: page(html) })).rejects.toMatchObject({ code: 'NOT_A_RECIPE' });
  });
});

describe('tidyIngredients and translateImported (26 Nov 2026)', () => {
  const ing = (original: string) => ({ name: original, quantity: 1, unit: '', original });
  it('drops repeated lines and step sentences', () => {
    const out = tidyIngredients([ing('Цедра 1 лайма и 1 лимона'), ing('Цедра 1 лайма и 1 лимона'), ing('В конце по желанию сбрызгиваем свежим соком лайма.'), ing('Соль - щепотка')]);
    expect(out.map((i) => i.original)).toEqual(['Цедра 1 лайма и 1 лимона', 'Соль - щепотка']);
  });
  const base: any = { title: 'Креветки', description: null, image_url: null, servings: 1, prep_time: null, cook_time: 10, calories: null, ingredients: [ing('Соль - щепотка')], steps: [{ number: 1, description: 'Посолить.' }], cuisine: null, source_url: 'https://x.com', source_host: 'x.com', method: 'ai' };
  it('translates into the app language', async () => {
    const out = await translateImported(base, 'en', async () => JSON.stringify({ title: 'Shrimp', description: null, ingredients: [{ name: 'Salt', original: 'Salt - a pinch' }], steps: ['Salt it.'] }));
    expect(out.title).toBe('Shrimp');
    expect(out.ingredients[0].original).toBe('Salt - a pinch');
    expect(out.steps[0].description).toBe('Salt it.');
  });
  it('keeps the original when the model answers something else', async () => {
    expect(await translateImported(base, 'en', async () => 'nope')).toBe(base);
    expect(await translateImported(base, 'en', async () => JSON.stringify({ title: 'X', ingredients: [], steps: [] }))).toBe(base);
    expect(await translateImported(base, 'xx', async () => '{}')).toBe(base);
  });
});

describe('translateWithDeepL (26 Nov 2026, no AI)', () => {
  const ing = { name: 'Соль', quantity: 0.5, unit: 'ч. л.', original: 'Соль - щепотка' };
  const base: any = { title: 'Креветки', description: null, image_url: null, servings: 1, prep_time: null, cook_time: 10, calories: null, ingredients: [ing], steps: [{ number: 1, description: 'Посолить.' }], cuisine: null, source_url: 'https://x.com', source_host: 'x.com', method: 'ai' };
  const dict: Record<string, string> = { 'Креветки': 'Shrimp', ' ': ' ', 'Соль': 'Salt', 'Соль - щепотка': 'Salt - a pinch', 'ч. л.': 'tsp', 'Посолить.': 'Salt it.' };
  const deepl = (calls: any[]) => (async (url: string, init: any) => {
    const body = JSON.parse(init.body);
    calls.push({ url, body, auth: init.headers.Authorization });
    return { ok: true, json: async () => ({ translations: body.text.map((t: string) => ({ text: dict[t] ?? t })) }) };
  }) as any;
  it('translates title, ingredients, units and steps on the free endpoint', async () => {
    const calls: any[] = [];
    const out = await translateWithDeepL(base, 'en', 'abc:fx', deepl(calls));
    expect(calls[0].url).toBe('https://api-free.deepl.com/v2/translate');
    expect(calls[0].body.target_lang).toBe('EN-US');
    expect(out.title).toBe('Shrimp');
    expect(out.description).toBeNull();
    expect(out.ingredients[0]).toMatchObject({ name: 'Salt', original: 'Salt - a pinch', unit: 'tsp', quantity: 0.5 });
    expect(out.steps[0].description).toBe('Salt it.');
  });
  it('Ukrainian goes as UK; no key or DeepL trouble keeps the original', async () => {
    const calls: any[] = [];
    await translateWithDeepL(base, 'ua', 'k', deepl(calls));
    expect(calls[0].body.target_lang).toBe('UK');
    expect(calls[0].url).toBe('https://api.deepl.com/v2/translate');
    expect(await translateWithDeepL(base, 'en', undefined, deepl([]))).toBe(base);
    expect(await translateWithDeepL(base, 'en', 'k', (async () => ({ ok: false })) as any)).toBe(base);
    expect(await translateWithDeepL(base, 'en', 'k', (async () => { throw new Error('x'); }) as any)).toBe(base);
  });
});

describe('recipeFromCaption (26 Nov 2026, no AI)', () => {
  const ig = (caption: string) =>
    `<html><head><meta property="og:title" content="Chef on Instagram" /><meta property="og:image" content="https://cdn/x.jpg" /><meta property="og:description" content="1,234 likes, 56 comments - chef on November 20, 2026: &quot;${caption.replace(/\n/g, '&#10;').replace(/"/g, '&quot;')}&quot;." /></head><body></body></html>`;
  const url = new URL('https://www.instagram.com/reel/abc/');
  it('reads headings, "name - amount" lines and numbered steps', () => {
    const r = recipeFromCaption(
      ig('Креветки баттерфляй с пармезаном 🦐\nСочные креветки с аппетитной сырной корочкой.\n\nИнгредиенты:\n- Креветки - 1 кг\n- Петрушка - 1 пучок\n- Чеснок - 4-5 зубчиков\n- Пармезан - 70 г\n- Хлопья чили - 0.5 ч. л.\n- Соль - щепотка\n\nПриготовление:\n1. Надрезать креветки вдоль спинки.\n2. Посолить и смазать маслом.\n3. Запекать 8-10 минут при 200°C.\n#рецепт #креветки'),
      url,
    )!;
    expect(r.method).toBe('caption');
    expect(r.title).toBe('Креветки баттерфляй с пармезаном');
    expect(r.description).toBe('Сочные креветки с аппетитной сырной корочкой.');
    expect(r.ingredients.map((i) => i.name)).toEqual(['Креветки', 'Петрушка', 'Чеснок', 'Пармезан', 'Хлопья чили', 'Соль']);
    expect(r.ingredients[0]).toMatchObject({ quantity: 1, unit: 'kg' });
    expect(r.ingredients[3]).toMatchObject({ quantity: 70, unit: 'g' });
    expect(r.ingredients[4]).toMatchObject({ quantity: 0.5, unit: 'tsp' });
    expect(r.ingredients[5]).toMatchObject({ quantity: 0 });
    expect(r.steps.map((s) => s.description)).toEqual(['Надрезать креветки вдоль спинки.', 'Посолить и смазать маслом.', 'Запекать 8-10 минут при 200°C.']);
    expect(r.image_url).toBe('https://cdn/x.jpg');
  });
  it('English without headings: bullets then numbered steps', () => {
    const r = recipeFromCaption(ig('Easy pasta\n• 200 g spaghetti\n• 2 cloves garlic\n• 3 tbsp olive oil\n1. Boil the pasta.\n2. Fry the garlic in oil and toss.'), url)!;
    expect(r.title).toBe('Easy pasta');
    expect(r.ingredients.map((i) => [i.name, i.quantity, i.unit])).toEqual([['Spaghetti', 200, 'g'], ['Garlic', 2, 'clove'], ['Olive oil', 3, 'tbsp']]);
    expect(r.steps).toHaveLength(2);
  });
  it('a caption with no recipe is null, and the import says NOT_A_RECIPE without asking the model', async () => {
    const html = ig('Sunset at the beach with friends, what a day! #summer');
    expect(recipeFromCaption(html, url)).toBeNull();
    const model = jest.fn();
    await expect(importRecipeFromUrl('https://93.184.216.34/p', { allowAi: true, callModel: model, fetchImpl: jest.fn(async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } })) as any })).rejects.toMatchObject({ code: 'NOT_A_RECIPE' });
    expect(model).not.toHaveBeenCalled();
  });
});
