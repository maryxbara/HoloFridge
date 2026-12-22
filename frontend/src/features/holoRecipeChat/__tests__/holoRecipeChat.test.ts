/**
 * Holo Recipe Chat — logic tests
 *
 * Covers the acceptance scenarios that can be verified as pure logic:
 *  - Premium may open the recipe chat; Free/Standard may not (button gating)
 *  - The attachment carries the data the chat panel needs
 */

import {
  canUseHoloRecipeChat,
  buildRecipeChatAttachment,
} from '../logic';

describe('canUseHoloRecipeChat (plan gating)', () => {
  it('allows Premium', () => {
    expect(canUseHoloRecipeChat('premium')).toBe(true);
  });

  it('hides the button for Free and Standard', () => {
    expect(canUseHoloRecipeChat('free')).toBe(false);
    expect(canUseHoloRecipeChat('standard')).toBe(false);
  });
});

describe('buildRecipeChatAttachment', () => {
  it('carries the id, title and image', () => {
    const attachment = buildRecipeChatAttachment({
      recipeId: 'recipe_123',
      title: 'Spinach Onigiri',
      imageUrl: 'https://example.com/onigiri.jpg',
      context: {
        title: 'Spinach Onigiri',
        servings: 1,
        calories: 440,
        timeMinutes: 42,
        ingredients: ['Rice (160 g)'],
        have: ['Eggs'],
        missing: ['Rice'],
      },
    });
    expect(attachment.recipeId).toBe('recipe_123');
    expect(attachment.title).toBe('Spinach Onigiri');
    expect(attachment.imageUrl).toBe('https://example.com/onigiri.jpg');
  });

  it('defaults imageUrl to null when none is provided', () => {
    const attachment = buildRecipeChatAttachment({
      recipeId: 'r1',
      title: 'T',
      context: { title: 'T', ingredients: [], have: [], missing: [] },
    });
    expect(attachment.imageUrl).toBeNull();
  });

  it('carries structured details for the expandable full-recipe view', () => {
    const attachment = buildRecipeChatAttachment({
      recipeId: 'r1',
      title: 'Spinach Onigiri',
      context: {
        title: 'Spinach Onigiri',
        servings: 2,
        timeMinutes: 42,
        calories: 440,
        ingredients: ['Rice (160 g)', 'Water (110 g)'],
        steps: ['Rinse the rice', 'Cook for 12 minutes'],
        have: [],
        missing: [],
      },
    });
    expect(attachment.details).toEqual({
      servings: 2,
      timeMinutes: 42,
      calories: 440,
      ingredients: ['Rice (160 g)', 'Water (110 g)'],
      steps: ['Rinse the rice', 'Cook for 12 minutes'],
    });
  });
});
