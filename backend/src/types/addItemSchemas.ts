/**
 * Add Item Schemas for HOLO Scan System
 * Strict contracts that match the "Add Item" modal UI 1:1
 * 
 * Non-negotiable constraints:
 * - Units are: 
 *   - Metric: pcs | kg | ml | L (no grams - convert to kg)
 *   - Imperial: pcs | lb | oz | fl oz | gal
 * - Location/Category must match exact taxonomy from Home page
 * - Language comes from user_settings DB table
 * - Unit system comes from user_settings DB table
 */

import { z } from 'zod';

// ============================================================
// LOCATION & CATEGORY TAXONOMY (matches Home page exactly)
// ============================================================

export const LocationSchema = z.enum(['Fridge', 'Freezer', 'Pantry', 'Long-term']);
export type Location = z.infer<typeof LocationSchema>;

export const CategoryByLocation = {
  'Fridge': [
    'Vegetables & Fruits',
    'Dairy & Eggs',
    'Meat, Fish & Protein',
    'Grains & Bakery',
    'Fats & Oils',
    'Ready Meals & Leftovers',
    'Sweets & Snacks',
  ] as const,
  'Freezer': [
    'Frozen Protein',
    'Frozen Veggies',
    'Ready Meals',
    'Desserts',
    'Ice & Smoothies',
  ] as const,
  'Pantry': [
    'Grains & Pasta',
    'Legumes & Beans',
    'Spices & Seasonings',
    'Baking Essentials',
    'Canned Goods & Jars',
    'Drinks',
    'Oils & Sauces',
  ] as const,
  'Long-term': [
    'Bulk Storage',
    'Ferments & Pickles',
    'Preserves',
    'Emergency Shelf',
  ] as const,
} as const;

// All possible categories
export const AllCategories = [
  ...CategoryByLocation['Fridge'],
  ...CategoryByLocation['Freezer'],
  ...CategoryByLocation['Pantry'],
  ...CategoryByLocation['Long-term'],
] as const;

export type Category = typeof AllCategories[number];

// Category schema that accepts any valid category
export const CategorySchema = z.enum(AllCategories);

// ============================================================
// UNIT SCHEMA (UI buttons only - supports metric and imperial)
// Metric: pcs | kg | ml | L (no grams - convert to kg)
// Imperial: pcs | lb | oz | fl oz | gal
// ============================================================

export const UnitSchema = z.enum(['pcs', 'kg', 'ml', 'L', 'lb', 'oz', 'fl oz', 'gal']);
export type UiUnit = z.infer<typeof UnitSchema>;

// ============================================================
// ADD ITEM DRAFT SCHEMA
// ============================================================

export const AddItemDraftSchema = z.object({
  // Core fields matching Add Item modal
  name: z.string().min(1).max(120),
  
  location: LocationSchema,
  category: CategorySchema,
  
  quantity: z.number().min(0).default(1),
  unit: UnitSchema.default('pcs'),
  
  is_open: z.boolean().default(false),
  
  expires_on: z.string().nullable().default(null), // YYYY-MM-DD or null
  price_per_unit: z.number().nullable().default(null),
  
  // Additional metadata
  barcode: z.string().nullable().default(null),
  brand: z.string().nullable().default(null),
  
  // Confidence & evidence - 95%+ target
  confidence: z.number().min(0).max(1).default(0.90),
  evidence_text: z.array(z.string()).default([]),
});

export type AddItemDraft = z.infer<typeof AddItemDraftSchema>;

// ============================================================
// SCAN MODE & STATUS
// ============================================================

export const ScanModeSchema = z.enum(['manual', 'photo_single', 'barcode', 'receipt']);
export type ScanMode = z.infer<typeof ScanModeSchema>;

export const ScanStatusSchema = z.enum(['ok', 'needs_review', 'failed']);
export type ScanStatus = z.infer<typeof ScanStatusSchema>;

// ============================================================
// RECEIPT VIEW SCHEMA (grouped helper for UI)
// ============================================================

export const ReceiptViewItemSchema = z.object({
  name: z.string().max(120),
  qty: z.string().optional(),
  note: z.string().optional(),
});

export const ReceiptViewGroupSchema = z.object({
  group: CategorySchema,
  items: z.array(ReceiptViewItemSchema),
});

export const ReceiptViewSectionSchema = z.object({
  section: LocationSchema,
  groups: z.array(ReceiptViewGroupSchema),
});

export const ReceiptViewSchema = z.object({
  title: z.string().default('Receipt items'),
  sections: z.array(ReceiptViewSectionSchema),
}).nullable().default(null);

export type ReceiptView = z.infer<typeof ReceiptViewSchema>;

// ============================================================
// ACTION SCHEMA
// ============================================================

export const ActionTypeSchema = z.enum([
  'auto_add_inventory',
  'review_items',
  'retry',
  'open_manual_edit',
]);

export const ActionSchema = z.object({
  type: ActionTypeSchema,
  label: z.string().min(1).max(60),
  params: z.record(z.any()).default({}),
});

export type ScanAction = z.infer<typeof ActionSchema>;

// ============================================================
// SCAN RESPONSE SCHEMA (final API response)
// ============================================================

export const ScanResponseSchema = z.object({
  mode: ScanModeSchema,
  language: z.string().min(2).max(10),
  
  status: ScanStatusSchema,
  confidence: z.number().min(0).max(1),
  
  drafts: z.array(AddItemDraftSchema).max(80).default([]),
  
  receipt_view: ReceiptViewSchema,
  
  actions: z.array(ActionSchema).max(6).default([]),
  
  errors: z.array(z.string()).max(10).default([]),
});

export type ScanResponse = z.infer<typeof ScanResponseSchema>;

// ============================================================
// VALIDATION HELPERS
// ============================================================

/**
 * Validate that a category belongs to the specified location
 */
export function validateDraftLocationCategory(draft: { location: string; category: string }): boolean {
  const allowedCategories = CategoryByLocation[draft.location as Location] as readonly string[] | undefined;
  return !!allowedCategories?.includes(draft.category);
}

/**
 * Get allowed categories for a location
 */
export function getCategoriesForLocation(location: Location): readonly string[] {
  return CategoryByLocation[location] || [];
}

/**
 * Check if a category is valid for any location
 */
export function isValidCategory(category: string): boolean {
  return AllCategories.includes(category as Category);
}

/**
 * Find the location for a given category
 */
export function findLocationForCategory(category: string): Location | null {
  for (const [location, categories] of Object.entries(CategoryByLocation)) {
    if ((categories as readonly string[]).includes(category)) {
      return location as Location;
    }
  }
  return null;
}

/**
 * Build actions array based on status and mode
 */
export function buildActionsForStatus(
  status: ScanStatus,
  mode: ScanMode,
  itemsCount: number = 0
): ScanAction[] {
  const actions: ScanAction[] = [];
  
  if (status === 'failed') {
    // Failed: MUST include retry + open_manual_edit
    actions.push({ type: 'retry', label: 'Retry scan', params: {} });
    actions.push({ type: 'open_manual_edit', label: 'Add manually', params: {} });
  } else if (status === 'needs_review') {
    // Needs review: review_items + (auto_add for receipts) + open_manual_edit
    actions.push({ type: 'review_items', label: 'Review', params: {} });
    if (mode === 'receipt' && itemsCount > 0) {
      actions.push({ type: 'auto_add_inventory', label: 'Add selected', params: { items_count: itemsCount } });
    }
    actions.push({ type: 'open_manual_edit', label: 'Manual edit', params: {} });
  } else if (status === 'ok') {
    // OK: auto_add_inventory + open_manual_edit
    if (itemsCount > 0) {
      actions.push({ type: 'auto_add_inventory', label: 'Add to Home', params: { items_count: itemsCount } });
    }
    actions.push({ type: 'open_manual_edit', label: 'Edit', params: {} });
  }
  
  return actions;
}

/**
 * Determine status based on drafts and confidence
 * Updated for 95%+ target confidence
 */
export function determineStatus(drafts: AddItemDraft[], averageConfidence: number): ScanStatus {
  if (drafts.length === 0 || averageConfidence < 0.75) {
    return 'failed';
  }
  
  // 95%+ target: OK status requires 95% confidence
  if (averageConfidence >= 0.95 && drafts.every(d => validateDraftLocationCategory(d))) {
    return 'ok';
  }
  
  return 'needs_review';
}

