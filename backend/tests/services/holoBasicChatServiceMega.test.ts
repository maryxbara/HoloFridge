/**
 * Tests for Holo Basic Chat Service - MEGA Version
 * Comprehensive tests for entity matching, inventory/shopping/profile handlers
 */

import { describe, it, expect, beforeEach, jest, afterEach } from '@jest/globals';

// Mock supabase before importing the service
jest.mock('../../src/config/supabase', () => ({
  supabase: {
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      insert: jest.fn().mockReturnThis(),
      update: jest.fn().mockReturnThis(),
      delete: jest.fn().mockReturnThis(),
      upsert: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      ilike: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      single: jest.fn(() => Promise.resolve({ data: null, error: null })),
    })),
    rpc: jest.fn(() => Promise.resolve({ data: [], error: null })),
  },
}));

// Mock recipe library service
jest.mock('../../src/services/recipeLibraryService', () => ({
  recipeLibraryService: {
    searchByIngredients: jest.fn(() =>
      Promise.resolve({
        recipes: [
          { id: 'recipe-1', title: 'Chicken Rice', image_url: '', cook_time_minutes: 30, match_percentage: 80 },
          { id: 'recipe-2', title: 'Pasta Primavera', image_url: '', cook_time_minutes: 25, match_percentage: 70 },
        ],
        total: 2,
        hasMore: false,
      })
    ),
    getRecipeById: jest.fn(() =>
      Promise.resolve({
        id: 'recipe-1',
        title: 'Chicken Rice',
        description: 'Delicious chicken rice',
        ingredients: [{ name: 'chicken', quantity: 500, unit: 'g' }, { name: 'rice', quantity: 200, unit: 'g' }],
        steps: [{ number: 1, description: 'Cook rice' }, { number: 2, description: 'Cook chicken' }],
        calories: 450,
        protein: 35,
        carbs: 50,
        fats: 12,
      })
    ),
    getSuggestions: jest.fn(() =>
      Promise.resolve([
        { id: 'recipe-1', title: 'Chicken Rice', image_url: '', cook_time_minutes: 30 },
        { id: 'recipe-2', title: 'Pasta Primavera', image_url: '', cook_time_minutes: 25 },
        { id: 'recipe-3', title: 'Vegetable Stir Fry', image_url: '', cook_time_minutes: 20 },
      ])
    ),
  },
}));

// Mock entity index service
jest.mock('../../src/services/holoEntityIndexService', () => ({
  holoEntityIndexService: {
    matchUserProducts: jest.fn(() => Promise.resolve([])),
    matchRecipes: jest.fn(() => Promise.resolve([])),
    syncProductsForUser: jest.fn(() => Promise.resolve({ synced: 0, errors: [] })),
  },
  matchUserProducts: jest.fn(() => Promise.resolve([])),
  matchRecipes: jest.fn(() => Promise.resolve([])),
}));

import { clearCache, _internal } from '../../src/services/holoBasicChatService';

describe('holoBasicChatService - MEGA', () => {
  beforeEach(() => {
    clearCache();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // ==================== SLOT EXTRACTION ====================

  describe('Slot Extraction', () => {
    it('should extract quantity and unit', async () => {
      const lexicon = [
        { locale: 'en', term_type: 'unit', canonical: 'kg', aliases: ['kilogram', 'kilograms'] },
        { locale: 'en', term_type: 'unit', canonical: 'g', aliases: ['gram', 'grams'] },
      ];

      const slots = await _internal.extractSlots('add 2 kg of rice', 'en', lexicon);

      expect(slots.qty).toBe(2);
      expect(slots.unit).toBe('kg');
    });

    it('names the product without the amount the message gave', async () => {
      const lexicon = [
        { locale: 'en', term_type: 'unit', canonical: 'kg', aliases: ['kilogram', 'kilograms'] },
      ];

      const onions = await _internal.extractSlots('add 3 onions to my pantry', 'en', lexicon);
      expect(onions.qty).toBe(3);
      expect(onions.item).toBe('onions');

      const rice = await _internal.extractSlots('add 2 kg of rice to my pantry', 'en', lexicon);
      expect(rice.item).toBe('rice');

      const desserts = await _internal.extractSlots('add 2 desserts to my pantry', 'en', lexicon);
      expect(desserts.item).toBe('desserts');

      const plain = await _internal.extractSlots('add 7up to my pantry', 'en', lexicon);
      expect(plain.item).toBe('7up');
    });

    it('should extract multiple ingredients', async () => {
      const lexicon = [
        { locale: 'en', term_type: 'ingredient', canonical: 'chicken', aliases: [] },
        { locale: 'en', term_type: 'ingredient', canonical: 'rice', aliases: [] },
        { locale: 'en', term_type: 'connector', canonical: 'and', aliases: [] },
      ];

      const slots = await _internal.extractSlots('chicken and rice', 'en', lexicon);

      expect(slots.ingredients).toBeDefined();
      expect(slots.ingredients?.length).toBeGreaterThanOrEqual(2);
    });

    it('should extract ingredients from comma-separated list', async () => {
      const lexicon = [
        { locale: 'en', term_type: 'ingredient', canonical: 'chicken', aliases: [] },
        { locale: 'en', term_type: 'ingredient', canonical: 'rice', aliases: [] },
        { locale: 'en', term_type: 'ingredient', canonical: 'tomato', aliases: [] },
      ];

      const slots = await _internal.extractSlots('chicken, rice, tomato', 'en', lexicon);

      expect(slots.ingredients).toBeDefined();
      expect(slots.ingredients?.length).toBe(3);
    });

    it('should extract Ukrainian ingredients', async () => {
      const lexicon = [
        { locale: 'uk', term_type: 'ingredient', canonical: 'курка', aliases: ['курятина'] },
        { locale: 'uk', term_type: 'ingredient', canonical: 'рис', aliases: [] },
        { locale: 'uk', term_type: 'connector', canonical: 'і', aliases: ['та'] },
      ];

      const slots = await _internal.extractSlots('курка і рис', 'uk', lexicon);

      expect(slots.ingredients).toBeDefined();
    });
  });

  // ==================== HEURISTIC EVALUATION ====================

  describe('Heuristic Evaluation', () => {
    it('should evaluate INGREDIENT_LIST>=2 correctly', () => {
      const result1 = _internal.evaluateHeuristic('INGREDIENT_LIST>=2', { ingredients: ['chicken', 'rice'] });
      expect(result1).toBe(true);

      const result2 = _internal.evaluateHeuristic('INGREDIENT_LIST>=2', { ingredients: ['chicken'] });
      expect(result2).toBe(false);

      const result3 = _internal.evaluateHeuristic('INGREDIENT_LIST>=2', {});
      expect(result3).toBe(false);
    });

    it('should evaluate HAS_PRODUCT_ENTITY correctly', () => {
      const result1 = _internal.evaluateHeuristic('HAS_PRODUCT_ENTITY', { productId: 'prod-1' });
      expect(result1).toBe(true);

      const result2 = _internal.evaluateHeuristic('HAS_PRODUCT_ENTITY', {});
      expect(result2).toBe(false);
    });

    it('should evaluate WANTS_EXPIRING correctly', () => {
      const result1 = _internal.evaluateHeuristic('WANTS_EXPIRING', {}, undefined, undefined, 'what is expiring soon');
      expect(result1).toBe(true);

      const result2 = _internal.evaluateHeuristic('WANTS_EXPIRING', {}, undefined, undefined, 'show my products');
      expect(result2).toBe(false);
    });

    it('should evaluate WANTS_LOW_STOCK correctly', () => {
      const result1 = _internal.evaluateHeuristic('WANTS_LOW_STOCK', {}, undefined, undefined, 'what is running out');
      expect(result1).toBe(true);

      const result2 = _internal.evaluateHeuristic('WANTS_LOW_STOCK', {}, undefined, undefined, 'show recipes');
      expect(result2).toBe(false);
    });

    it('should evaluate WANTS_SHOW_INVENTORY correctly', () => {
      const result1 = _internal.evaluateHeuristic('WANTS_SHOW_INVENTORY', {}, undefined, undefined, 'show my fridge');
      expect(result1).toBe(true);

      const result2 = _internal.evaluateHeuristic('WANTS_SHOW_INVENTORY', {}, undefined, undefined, 'find recipes');
      expect(result2).toBe(false);
    });

    it('should evaluate WANTS_SHOW_SHOPPING correctly', () => {
      const result1 = _internal.evaluateHeuristic('WANTS_SHOW_SHOPPING', {}, undefined, undefined, 'show my shopping list');
      expect(result1).toBe(true);

      const result2 = _internal.evaluateHeuristic('WANTS_SHOW_SHOPPING', {}, undefined, undefined, 'find recipes');
      expect(result2).toBe(false);
    });

    it('should evaluate OFF_TOPIC correctly', () => {
      const result1 = _internal.evaluateHeuristic('OFF_TOPIC', {}, undefined, undefined, 'tell me a joke');
      expect(result1).toBe(true);

      const result2 = _internal.evaluateHeuristic('OFF_TOPIC', {}, undefined, undefined, 'find recipes');
      expect(result2).toBe(false);
    });

    it('should evaluate OPEN_RECIPE_FROM_UI correctly', () => {
      const result1 = _internal.evaluateHeuristic('OPEN_RECIPE_FROM_UI', {}, { type: 'open_recipe', recipe_id: 'recipe-1' });
      expect(result1).toBe(true);

      const result2 = _internal.evaluateHeuristic('OPEN_RECIPE_FROM_UI', {}, { type: 'open_recipe' });
      expect(result2).toBe(false);
    });

    it('should evaluate SHOW_STEPS_FROM_UI correctly', () => {
      const result1 = _internal.evaluateHeuristic('SHOW_STEPS_FROM_UI', {}, { type: 'show_steps' });
      expect(result1).toBe(true);

      const result2 = _internal.evaluateHeuristic('SHOW_STEPS_FROM_UI', {}, { type: 'open_recipe' });
      expect(result2).toBe(false);
    });
  });

  // ==================== TEMPLATE RENDERING ====================

  describe('Template Rendering', () => {
    it('should render template with ingredients', () => {
      const result = _internal.renderTemplate('Looking for recipes with {ingredients}...', {
        ingredients: ['chicken', 'rice'],
      });

      expect(result).toBe('Looking for recipes with chicken, rice...');
    });

    it('should render template with count', () => {
      const result = _internal.renderTemplate('You have {count} items.', { count: 5 });

      expect(result).toBe('You have 5 items.');
    });

    it('should clean up empty placeholders', () => {
      const result = _internal.renderTemplate('Searching for "{query}"...', {});

      expect(result).not.toContain('{query}');
      expect(result).not.toContain('""');
    });

    it('should render nutrition template', () => {
      const result = _internal.renderTemplate(
        'Nutrition: {calories} kcal, {protein}g protein',
        { calories: 450, protein: 35 }
      );

      expect(result).toBe('Nutrition: 450 kcal, 35g protein');
    });

    it('should render template with product', () => {
      const result = _internal.renderTemplate('Added {product} to your inventory.', { product: 'milk' });

      expect(result).toBe('Added milk to your inventory.');
    });

    it('should render template with qty and unit', () => {
      const result = _internal.renderTemplate('Added {qty} {unit} of {item}', { qty: 2, unit: 'kg', item: 'rice' });

      expect(result).toBe('Added 2 kg of rice');
    });

    it('should handle missing placeholders gracefully', () => {
      const result = _internal.renderTemplate('Diet: {diet}, Allergies: {allergies}', { diet: 'vegan' });

      expect(result).toContain('vegan');
      expect(result).not.toContain('{diet}');
    });
  });

  // ==================== TEXT NORMALIZATION ====================

  describe('Text Normalization', () => {
    it('should lowercase text', () => {
      expect(_internal.normalizeText('HELLO WORLD')).toBe('hello world');
    });

    it('should trim whitespace', () => {
      expect(_internal.normalizeText('  hello  ')).toBe('hello');
    });

    it('should collapse multiple spaces', () => {
      expect(_internal.normalizeText('hello    world')).toBe('hello world');
    });

    it('should handle empty string', () => {
      expect(_internal.normalizeText('')).toBe('');
    });

    it('should handle Cyrillic text', () => {
      expect(_internal.normalizeText('  ПРИВІТ  СВІТ  ')).toBe('привіт світ');
    });
  });

  // ==================== CACHE MANAGEMENT ====================

  describe('Cache Management', () => {
    it('should clear cache successfully', () => {
      expect(() => clearCache()).not.toThrow();
    });
  });

  // ==================== MULTILINGUAL SUPPORT ====================

  describe('Multilingual Support', () => {
    it('should extract Ukrainian quantity and unit', async () => {
      const lexicon = [
        { locale: 'uk', term_type: 'unit', canonical: 'кг', aliases: ['кілограм', 'кіло'] },
        { locale: 'uk', term_type: 'unit', canonical: 'л', aliases: ['літр', 'літри'] },
      ];

      const slots = await _internal.extractSlots('додай 2 кг рису', 'uk', lexicon);

      expect(slots.qty).toBe(2);
      expect(slots.unit).toBe('кг');
    });

    it('should extract Russian quantity and unit', async () => {
      const lexicon = [
        { locale: 'ru', term_type: 'unit', canonical: 'кг', aliases: ['килограмм', 'кило'] },
        { locale: 'ru', term_type: 'unit', canonical: 'л', aliases: ['литр', 'литры'] },
      ];

      const slots = await _internal.extractSlots('добавь 1 л молока', 'ru', lexicon);

      expect(slots.qty).toBe(1);
      expect(slots.unit).toBe('л');
    });

    it('should extract German quantity and unit', async () => {
      const lexicon = [
        { locale: 'de', term_type: 'unit', canonical: 'kg', aliases: ['kilogramm', 'kilo'] },
        { locale: 'de', term_type: 'unit', canonical: 'g', aliases: ['gramm'] },
      ];

      const slots = await _internal.extractSlots('füge 500 g mehl hinzu', 'de', lexicon);

      expect(slots.qty).toBe(500);
      expect(slots.unit).toBe('g');
    });

    it('should extract Polish quantity and unit', async () => {
      const lexicon = [
        { locale: 'pl', term_type: 'unit', canonical: 'kg', aliases: ['kilogram', 'kilogramy'] },
        { locale: 'pl', term_type: 'unit', canonical: 'g', aliases: ['gram', 'gramy'] },
      ];

      const slots = await _internal.extractSlots('dodaj 300 g mąki', 'pl', lexicon);

      expect(slots.qty).toBe(300);
      expect(slots.unit).toBe('g');
    });
  });

  // ==================== DIET AND LOCATION EXTRACTION ====================

  describe('Diet and Location Extraction', () => {
    it('should extract diet preference', async () => {
      const lexicon = [
        { locale: 'en', term_type: 'diet', canonical: 'vegan', aliases: ['plant-based'] },
        { locale: 'en', term_type: 'diet', canonical: 'vegetarian', aliases: ['veggie'] },
      ];

      const slots = await _internal.extractSlots('find vegan recipes', 'en', lexicon);

      expect(slots.diet).toBe('vegan');
    });

    it('should extract location', async () => {
      const lexicon = [
        { locale: 'en', term_type: 'location', canonical: 'fridge', aliases: ['refrigerator'] },
        { locale: 'en', term_type: 'location', canonical: 'freezer', aliases: [] },
        { locale: 'en', term_type: 'location', canonical: 'pantry', aliases: ['cupboard'] },
      ];

      const slots = await _internal.extractSlots('add milk to fridge', 'en', lexicon);

      expect(slots.location).toBe('fridge');
    });
  });

  // ==================== HEURISTIC EDGE CASES ====================

  describe('Heuristic Edge Cases', () => {
    it('should handle undefined normalizedText', () => {
      const result = _internal.evaluateHeuristic('WANTS_EXPIRING', {});
      expect(result).toBe(false);
    });

    it('should handle empty slots', () => {
      const result = _internal.evaluateHeuristic('INGREDIENT_LIST>=2', {});
      expect(result).toBe(false);
    });

    it('should handle unknown heuristic', () => {
      const result = _internal.evaluateHeuristic('UNKNOWN_HEURISTIC', {});
      expect(result).toBe(false);
    });
  });
});
