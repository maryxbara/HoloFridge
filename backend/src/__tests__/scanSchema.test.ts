import { scanResponseSchema } from '../types/scanSchema.js';

describe('scanResponseSchema', () => {
  const base = {
    correlation_id: '00000000-0000-4000-8000-000000000000',
    source: 'ocr',
    product: {
      name: 'Test',
      brand: null,
      category: 'other',
      net_quantity: { value: null, unit: null },
      ingredients: null,
      allergens: null,
      nutrition: {
        per_100: { kcal: null, protein: null, carbs: null, fat: null, fiber: null },
        serving_size: { value: null, unit: null },
      },
      storage: { recommended: 'pantry', section: null },
      price: { amount: null, currency: null, source: 'user_input', region: null },
    },
    confidence: {
      name: 0.5,
      brand: 0.1,
      category: 0.5,
      quantity: 0.2,
      nutrition: 0.2,
      storage: 0.5,
      price: 0.1,
    },
    follow_up_questions: [],
    debug: { ocr_text: '', barcode: null },
  };

  it('accepts a minimal valid payload', () => {
    const parsed = scanResponseSchema.parse(base);
    expect(parsed.product.category).toBe('other');
  });

  it('rejects invalid category', () => {
    expect(() =>
      scanResponseSchema.parse({
        ...base,
        product: { ...base.product, category: 'invalid' },
      })
    ).toThrow();
  });
});
