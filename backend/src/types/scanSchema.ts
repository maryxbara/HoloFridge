import { z } from 'zod';

export const netQuantitySchema = z.object({
  value: z.number().nullable(),
  unit: z.enum(['g', 'kg', 'ml', 'l', 'pcs']).nullable(),
});

export const nutritionSchema = z.object({
  per_100: z.object({
    kcal: z.number().nullable(),
    protein: z.number().nullable(),
    carbs: z.number().nullable(),
    fat: z.number().nullable(),
    fiber: z.number().nullable(),
  }),
  serving_size: z.object({
    value: z.number().nullable(),
    unit: z.enum(['g', 'ml']).nullable(),
  }),
});

export const priceSchema = z.object({
  amount: z.number().nullable(),
  currency: z.enum(['UAH', 'EUR', 'USD']).nullable(),
  source: z.enum(['user_input', 'receipt_history', 'external_api']).nullable(),
  region: z.string().nullable(),
});

export const productSchema = z.object({
  name: z.string().nullable(),
  brand: z.string().nullable(),
  category: z.enum([
    'dairy',
    'meat',
    'fish',
    'vegetables',
    'fruits',
    'frozen',
    'snacks',
    'drinks',
    'sauces',
    'bakery',
    'other',
  ]),
  net_quantity: netQuantitySchema,
  ingredients: z.string().nullable(),
  allergens: z.array(z.string()).nullable(),
  nutrition: nutritionSchema,
  storage: z.object({
    recommended: z.enum(['fridge', 'freezer', 'pantry']),
    section: z.string().nullable(),
  }),
  price: priceSchema,
});

export const confidenceSchema = z.object({
  name: z.number(),
  brand: z.number(),
  category: z.number(),
  quantity: z.number(),
  nutrition: z.number(),
  storage: z.number(),
  price: z.number(),
});

export const scanResponseSchema = z.object({
  correlation_id: z.string().uuid(),
  source: z.enum(['barcode', 'ocr', 'mixed']),
  product: productSchema,
  confidence: confidenceSchema,
  follow_up_questions: z.array(z.string()),
  debug: z.object({
    ocr_text: z.string().nullable(),
    barcode: z.string().nullable(),
  }),
});

export type ScanResponse = z.infer<typeof scanResponseSchema>;
