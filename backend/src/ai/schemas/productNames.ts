/**
 * `product_names` — a fridge or shopping-list name in the reader's language.
 *
 * Family members store product names in whatever language they use, and the
 * product dictionary only knows ~660 products, so a brand, a qualifier or a
 * free-typed name used to reach the reader as written (31 Oct: "family mode
 * mixes languages"). The server asks the model only for names neither the
 * dictionary nor the ingredient catalog knows, and caches every answer
 * (services/productNameLocalizer.ts). Names only, never a number.
 */

import { z } from 'zod';

export const PRODUCT_NAMES_MAX_ITEMS = 25;

export const PRODUCT_NAMES_JSON_SCHEMA = {
  $id: 'product_names',
  type: 'object',
  additionalProperties: false,
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      maxItems: PRODUCT_NAMES_MAX_ITEMS,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['idx', 'name'],
        properties: {
          idx: { type: 'integer', minimum: 0, maximum: PRODUCT_NAMES_MAX_ITEMS - 1 },
          name: { type: 'string', maxLength: 80 },
        },
      },
    },
  },
} as const;

export const ProductNamesItem = z
  .object({
    idx: z.number().int().min(0).max(PRODUCT_NAMES_MAX_ITEMS - 1),
    name: z.string().max(80),
  })
  .strict();

export const ProductNamesOutput = z
  .object({
    items: z.array(ProductNamesItem).max(PRODUCT_NAMES_MAX_ITEMS),
  })
  .strict();

export type ProductNamesOutput = z.infer<typeof ProductNamesOutput>;
