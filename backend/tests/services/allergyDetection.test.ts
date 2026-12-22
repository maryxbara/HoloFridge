/**
 * Tests for allergy detection — SAFETY CRITICAL.
 *
 * A false negative here can send an allergic user toward an unsafe recipe, so
 * the basic (free/guest) matching path must be correct and predictable. These
 * tests pin its current behavior and also document two known limitations that
 * should be tightened up (see the "known limitation" cases below).
 *
 * We mock every heavy import so only the pure matching logic runs (no AI, no
 * real DB, no env validation).
 */

jest.mock('../../src/config/env', () => ({ env: {} }));
jest.mock('../../src/services/aiService', () => ({
  openai: null,
  callGemini: jest.fn(),
}));
jest.mock('../../src/utils/userTier', () => ({
  noteFeatureUsage: jest.fn(),
  getUserTier: jest.fn(),
}));
jest.mock('../../src/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

import { checkRecipeForAllergens } from '../../src/services/allergyDetectionService';
import { getUserTier } from '../../src/utils/userTier';
import { supabase } from '../../src/config/supabase';

const mockGetUserTier = getUserTier as jest.Mock;
const mockFrom = supabase.from as jest.Mock;

/** Make the user_settings lookup return the given allergy list. */
function withUserAllergies(allergies: string[]) {
  const builder: Record<string, unknown> = {};
  builder.select = () => builder;
  builder.eq = () => builder;
  builder.single = () => Promise.resolve({ data: { allergies }, error: null });
  mockFrom.mockReturnValue(builder);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetUserTier.mockResolvedValue('free'); // deterministic, non-AI path
});

describe('checkRecipeForAllergens — no allergies on profile', () => {
  it('reports the recipe as having no detected allergens', async () => {
    withUserAllergies([]);
    const result = await checkRecipeForAllergens('u1', ['milk', 'flour', 'eggs']);
    expect(result.allergensDetected).toEqual([]);
    expect(result.unsafeIngredients).toEqual([]);
    expect(result.safetyNotes[0]).toMatch(/no allergies/i);
  });
});

describe('checkRecipeForAllergens — explicit allergen present', () => {
  it('flags an ingredient that contains the allergen word', async () => {
    withUserAllergies(['peanut']);
    const result = await checkRecipeForAllergens('u1', ['peanut butter', 'bread']);
    expect(result.allergensDetected).toContain('peanut');
    expect(result.unsafeIngredients).toContain('peanut butter');
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('does NOT flag when the allergen is absent', async () => {
    withUserAllergies(['peanut']);
    const result = await checkRecipeForAllergens('u1', ['rice', 'chicken', 'olive oil']);
    expect(result.allergensDetected).toEqual([]);
    expect(result.severity).toBe('low');
  });

  it('escalates severity from moderate (one allergen) to high (multiple)', async () => {
    withUserAllergies(['peanut']);
    const one = await checkRecipeForAllergens('u1', ['peanut sauce']);
    expect(one.severity).toBe('moderate');

    withUserAllergies(['peanut', 'gluten']);
    const two = await checkRecipeForAllergens('u1', ['peanut sauce', 'gluten free? no gluten here']);
    expect(two.allergensDetected.length).toBe(2);
    expect(two.severity).toBe('high');
  });

  it('suggests dairy-free alternatives when dairy is detected', async () => {
    withUserAllergies(['dairy']);
    const result = await checkRecipeForAllergens('u1', ['dairy cream']);
    expect(result.allergensDetected).toContain('dairy');
    expect(result.safeAlternatives.join(' ')).toMatch(/milk/i);
  });
});

describe('checkRecipeForAllergens — whole-word matching (no substring false positives)', () => {
  it('does NOT flag coconut for a "nut" allergy', async () => {
    withUserAllergies(['nut']);
    const result = await checkRecipeForAllergens('u1', ['coconut milk']);
    expect(result.allergensDetected).not.toContain('nut');
  });

  it('flags real tree nuts (walnuts) for a "tree nuts" allergy via cross-reactivity', async () => {
    withUserAllergies(['tree nuts']);
    const result = await checkRecipeForAllergens('u1', ['chopped walnuts']);
    expect(result.allergensDetected).toContain('tree nuts');
  });
});

describe('checkRecipeForAllergens — hidden-source detection on the basic path', () => {
  it('flags "cheese" for a "dairy" allergy', async () => {
    withUserAllergies(['dairy']);
    const result = await checkRecipeForAllergens('u1', ['cheese', 'tomato']);
    expect(result.allergensDetected).toContain('dairy');
    expect(result.unsafeIngredients).toContain('cheese');
  });

  it('flags "soy sauce" for a "soy" allergy', async () => {
    withUserAllergies(['soy']);
    const result = await checkRecipeForAllergens('u1', ['soy sauce', 'rice']);
    expect(result.allergensDetected).toContain('soy');
  });

  it('flags real "butter" for a "dairy" allergy', async () => {
    withUserAllergies(['dairy']);
    const result = await checkRecipeForAllergens('u1', ['butter', 'flour']);
    expect(result.allergensDetected).toContain('dairy');
  });
});

describe('checkRecipeForAllergens — plant-based foods are not wrongly flagged as dairy', () => {
  it('does NOT flag "almond butter" for a "dairy" allergy', async () => {
    withUserAllergies(['dairy']);
    const result = await checkRecipeForAllergens('u1', ['almond butter', 'jam']);
    expect(result.allergensDetected).not.toContain('dairy');
  });

  it('does NOT flag "coconut milk" for a "milk" allergy', async () => {
    withUserAllergies(['milk']);
    const result = await checkRecipeForAllergens('u1', ['coconut milk', 'curry paste']);
    expect(result.allergensDetected).not.toContain('milk');
  });
});
