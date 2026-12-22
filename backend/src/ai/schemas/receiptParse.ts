/**
 * `receipt_parse` — Phase 2. Defined now so the router's task table is complete
 * and the schema is reviewed with the others; no route calls it in Phase 1.
 * Verbatim from docs/holo-upgrade-v3.md B4.2.
 */

import { z } from 'zod';

export const RECEIPT_CURRENCIES = ['EUR', 'PLN', 'SEK', 'DKK', 'UAH', 'RON', 'other'] as const;
export const RECEIPT_UNITS = ['pcs', 'g', 'kg', 'ml', 'l'] as const;

export const RECEIPT_PARSE_JSON_SCHEMA = {
  $id: 'receipt_parse',
  type: 'object',
  additionalProperties: false,
  required: ['store', 'purchased_at', 'currency', 'lines'],
  properties: {
    store: { type: ['string', 'null'] },
    purchased_at: { type: ['string', 'null'], description: 'ISO date' },
    currency: { type: 'string', enum: [...RECEIPT_CURRENCIES] },
    lines: {
      type: 'array',
      maxItems: 80,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['raw_text', 'name', 'quantity', 'unit', 'price_total', 'is_food'],
        properties: {
          raw_text: { type: 'string' },
          name: { type: 'string' },
          quantity: { type: 'number' },
          unit: { type: 'string', enum: [...RECEIPT_UNITS] },
          price_total: { type: ['number', 'null'] },
          is_food: { type: 'boolean' },
        },
      },
    },
  },
} as const;

export const ReceiptLine = z
  .object({
    raw_text: z.string(),
    name: z.string(),
    quantity: z.number(),
    unit: z.enum(RECEIPT_UNITS),
    price_total: z.number().nullable(),
    is_food: z.boolean(),
  })
  .strict();

export const ReceiptParseOutput = z
  .object({
    store: z.string().nullable(),
    purchased_at: z.string().nullable(),
    currency: z.enum(RECEIPT_CURRENCIES),
    lines: z.array(ReceiptLine).max(80),
  })
  .strict();

export type ReceiptParseOutput = z.infer<typeof ReceiptParseOutput>;
