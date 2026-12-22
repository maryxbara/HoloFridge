/**
 * Receipt View Builder for HOLO Scan
 * 
 * Builds grouped receipt_view from drafts for UI display
 * Groups items by Location → Category (like shopping list view)
 */

import type { AddItemDraft, Location, Category, ReceiptView } from '../../types/addItemSchemas.js';
import { CategoryByLocation } from '../../types/addItemSchemas.js';

interface ReceiptViewItem {
  name: string;
  qty?: string;
  note?: string;
}

interface ReceiptViewGroup {
  group: Category;
  items: ReceiptViewItem[];
}

interface ReceiptViewSection {
  section: Location;
  groups: ReceiptViewGroup[];
}

/**
 * Build receipt_view from drafts
 * Groups items by location (section) → category (group)
 */
export function buildReceiptView(
  drafts: AddItemDraft[],
  title: string = 'Receipt items'
): ReceiptView {
  if (!drafts || drafts.length === 0) {
    return null;
  }
  
  // Group drafts by location → category
  const locationMap = new Map<Location, Map<Category, AddItemDraft[]>>();
  
  for (const draft of drafts) {
    const location = draft.location;
    const category = draft.category;
    
    if (!locationMap.has(location)) {
      locationMap.set(location, new Map());
    }
    
    const categoryMap = locationMap.get(location)!;
    if (!categoryMap.has(category)) {
      categoryMap.set(category, []);
    }
    
    categoryMap.get(category)!.push(draft);
  }
  
  // Build sections in order: Fridge → Freezer → Pantry → Long-term
  const locationOrder: Location[] = ['Fridge', 'Freezer', 'Pantry', 'Long-term'];
  const sections: ReceiptViewSection[] = [];
  
  for (const location of locationOrder) {
    const categoryMap = locationMap.get(location);
    if (!categoryMap || categoryMap.size === 0) continue;
    
    // Get categories in order for this location
    const categoryOrder = CategoryByLocation[location] as readonly Category[];
    const groups: ReceiptViewGroup[] = [];
    
    for (const category of categoryOrder) {
      const draftsInCategory = categoryMap.get(category);
      if (!draftsInCategory || draftsInCategory.length === 0) continue;
      
      const items: ReceiptViewItem[] = draftsInCategory.map(draft => ({
        name: draft.name,
        qty: formatQuantityForReceipt(draft.quantity, draft.unit),
        note: draft.brand || undefined,
      }));
      
      groups.push({
        group: category,
        items,
      });
    }
    
    if (groups.length > 0) {
      sections.push({
        section: location,
        groups,
      });
    }
  }
  
  return {
    title,
    sections,
  };
}

/**
 * Format quantity for receipt display
 */
function formatQuantityForReceipt(quantity: number, unit: string): string {
  if (quantity <= 0) return '';
  
  // For pieces, just show the number
  if (unit === 'pcs') {
    return quantity === 1 ? '1' : String(quantity);
  }
  
  // For kg/L/ml, show with unit
  if (Number.isInteger(quantity)) {
    return `${quantity} ${unit}`;
  }
  
  // Round to 2 decimal places
  return `${Math.round(quantity * 100) / 100} ${unit}`;
}

/**
 * Merge duplicate items in receipt
 * Combines items with same name by summing quantities
 */
export function mergeDuplicateItems(drafts: AddItemDraft[]): AddItemDraft[] {
  const mergedMap = new Map<string, AddItemDraft>();
  
  for (const draft of drafts) {
    // Create key from name + unit + location
    const key = `${draft.name.toLowerCase()}_${draft.unit}_${draft.location}`;
    
    if (mergedMap.has(key)) {
      const existing = mergedMap.get(key)!;
      // Sum quantities
      existing.quantity += draft.quantity;
      // Keep higher confidence
      if (draft.confidence > existing.confidence) {
        existing.confidence = draft.confidence;
      }
      // Merge evidence
      existing.evidence_text = [
        ...new Set([...existing.evidence_text, ...draft.evidence_text]),
      ];
    } else {
      // Clone to avoid mutation
      mergedMap.set(key, { ...draft, evidence_text: [...draft.evidence_text] });
    }
  }
  
  return Array.from(mergedMap.values());
}

/**
 * Sort drafts by location order, then by category order within location
 */
export function sortDraftsByLocationCategory(drafts: AddItemDraft[]): AddItemDraft[] {
  const locationOrder: Location[] = ['Fridge', 'Freezer', 'Pantry', 'Long-term'];
  
  return [...drafts].sort((a, b) => {
    // Sort by location first
    const locA = locationOrder.indexOf(a.location);
    const locB = locationOrder.indexOf(b.location);
    if (locA !== locB) return locA - locB;
    
    // Then by category within location
    const catOrderA = CategoryByLocation[a.location] as readonly string[];
    const catOrderB = CategoryByLocation[b.location] as readonly string[];
    const catIdxA = catOrderA.indexOf(a.category);
    const catIdxB = catOrderB.indexOf(b.category);
    if (catIdxA !== catIdxB) return catIdxA - catIdxB;
    
    // Then by name
    return a.name.localeCompare(b.name);
  });
}

/**
 * Get receipt statistics
 */
export function getReceiptStats(drafts: AddItemDraft[]): {
  totalItems: number;
  byLocation: Record<Location, number>;
  estimatedTotal: number | null;
} {
  const byLocation: Record<Location, number> = {
    'Fridge': 0,
    'Freezer': 0,
    'Pantry': 0,
    'Long-term': 0,
  };
  
  let estimatedTotal = 0;
  let hasPrices = false;
  
  for (const draft of drafts) {
    byLocation[draft.location]++;
    
    if (draft.price_per_unit !== null && draft.price_per_unit > 0) {
      estimatedTotal += draft.price_per_unit * draft.quantity;
      hasPrices = true;
    }
  }
  
  return {
    totalItems: drafts.length,
    byLocation,
    estimatedTotal: hasPrices ? Math.round(estimatedTotal * 100) / 100 : null,
  };
}

