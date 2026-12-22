/**
 * Every path that recommends a recipe must pass the member's allergies — SAFETY CRITICAL.
 *
 * The allergen gate itself is tested in allergenFilter.test.ts. This file tests
 * the other half of the safety property, the half that actually failed: the gate
 * existed and was simply not called. A search that forgets to pass `allergens`
 * is indistinguishable from a safe one at a glance, returns results, and looks
 * completely fine in review.
 *
 * So these read the source of the recommendation paths and assert that each call
 * into the library carries the allergies. A new endpoint that forgets fails here
 * rather than in front of an allergic member.
 */

import { readFileSync } from 'fs';
import { join } from 'path';

const SRC = join(__dirname, '../../src');

const read = (relativePath: string): string => readFileSync(join(SRC, relativePath), 'utf-8');

/**
 * The argument list of every call to `name(` in `source`.
 *
 * Brace-counting rather than a regex, because these calls span many lines and
 * contain nested object literals and further calls.
 */
function callArguments(source: string, name: string): string[] {
  const calls: string[] = [];
  const needle = `${name}(`;
  let index = source.indexOf(needle);

  while (index !== -1) {
    let depth = 0;
    let end = index + needle.length - 1;
    for (let i = end; i < source.length; i++) {
      const char = source[i];
      if (char === '(') depth++;
      if (char === ')') {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    calls.push(source.slice(index + needle.length, end));
    index = source.indexOf(needle, end);
  }

  return calls;
}

/** The sources that recommend recipes to a member. */
const RECOMMENDING_SOURCES = [
  'controllers/recipesController.ts',
  'controllers/recipeLibraryController.ts',
  'services/holoBasicChatService.ts',
];

/** Matches both `allergens: x` and the `allergens` shorthand property. */
const PASSES_ALLERGENS = /allergens\s*[:,}]/;

describe('callArguments — the helper these tests rely on', () => {
  it('reads a multi-line call with nested parentheses as one argument list', () => {
    const source = `
      const r = await service.searchByTitle({
        query: q.trim(),
        limit: Math.min(limit, 20),
        allergens: await readProfileAllergens(req.user?.id),
      });
    `;
    const calls = callArguments(source, 'searchByTitle');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('allergens');
  });

  it('finds every call, not just the first', () => {
    const source = 'f({a: 1}); f({b: 2}); f({c: 3});';
    expect(callArguments(source, 'f')).toHaveLength(3);
  });
});

describe('searchByIngredients — the fridge and chat suggestion paths', () => {
  it('the fridge path is one of them, so the search is really being covered', () => {
    const calls = callArguments(read('controllers/recipesController.ts'), 'searchByIngredients');
    expect(calls.length).toBeGreaterThan(0);
  });

  it.each(RECOMMENDING_SOURCES)('every call in %s passes the allergies', (file) => {
    for (const args of callArguments(read(file), 'searchByIngredients')) {
      expect(args).toMatch(PASSES_ALLERGENS);
    }
  });
});

describe('searchByTitle — the search and custom-recipe paths', () => {
  it.each(RECOMMENDING_SOURCES)('every call in %s passes the allergies', (file) => {
    for (const args of callArguments(read(file), 'searchByTitle')) {
      expect(args).toMatch(PASSES_ALLERGENS);
    }
  });
});

describe('getRandomRecipe — "Another recipe" and the no-match fallbacks', () => {
  // Positional, so the allergies are the fifth argument rather than a key. A
  // random recipe is still a recommendation: this is the path that served an
  // unfiltered recipe when a search found nothing.
  it('every call in recipesController passes an allergen argument', () => {
    const calls = callArguments(read('controllers/recipesController.ts'), 'getRandomRecipe');
    expect(calls.length).toBeGreaterThan(0);
    for (const args of calls) {
      const positional = args.split(',').map((part) => part.trim());
      expect(positional.length).toBeGreaterThanOrEqual(5);
      expect(positional[4]).toMatch(/allergens|guards\.allergens/);
    }
  });
});

describe('the allergen gate is not re-implemented anywhere', () => {
  // A second keyword map is how this bug survives a fix: one list gets the new
  // cheese, the other does not, and the recommendation path uses the other.
  it('no recommendation path keeps its own allergy keyword table', () => {
    for (const file of [...RECOMMENDING_SOURCES, 'services/holoChatRecipeEngine.ts', 'services/holoWeekPlanService.ts']) {
      expect(read(file)).not.toMatch(/allergyKeywords\s*[:=]/);
    }
  });

  it('the chat engine defers to the shared gate', () => {
    const source = read('services/holoChatRecipeEngine.ts');
    expect(source).toMatch(/from '\.\.\/utils\/allergenFilter\.js'/);
    expect(source).toMatch(/firstAllergenConflict/);
  });
});

describe('the diet override cannot switch the allergies off', () => {
  // A member may search without their diet ("Search Without Diet" on the empty
  // state). That is a preference being set aside. The allergies are read from
  // the profile in the same breath and must not be reachable from the request.
  const source = read('controllers/recipesController.ts');

  it('reads the allergies from the profile row, not from the request', () => {
    expect(source).toMatch(/profileAllergens\(profileSettings\?\.allergies\)/);
  });

  it('never assigns the allergens from the request body or filters', () => {
    const assignments = source
      .split('\n')
      .filter((line) => /^\s*(const|let)\s+allergens\s*=/.test(line));
    expect(assignments.length).toBeGreaterThan(0);
    for (const line of assignments) {
      expect(line).not.toMatch(/req\.body|filters|preferences/);
    }
  });

  it('lets the diet override clear the diet and nothing else', () => {
    // The only thing `ignoreProfileDiet` is allowed to assign is the diet.
    const overrideAssignments = source
      .split('\n')
      .filter((line) => line.includes('ignoreProfileDiet') && /=[^=]/.test(line))
      .filter((line) => !line.trimStart().startsWith('fetch(')); // debug instrumentation reports both
    expect(overrideAssignments.length).toBeGreaterThan(0);
    for (const line of overrideAssignments) {
      expect(line).toMatch(/effectiveDietType|ignoreProfileDiet\s*=/);
      expect(line).not.toMatch(/allergen/i);
    }
  });
});
