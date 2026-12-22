/**
 * useMostUsedProducts
 *
 * Returns the catalog products that the CURRENT user uses most often, ranked by
 * that user's own history and actions. The ranking is fully per-user (never a
 * global/shared popularity): it combines several personal signals, all scoped to
 * the signed-in user:
 *   1. Their recorded activity events (added / bought / consumed products)
 *   2. The products currently in their fridge/pantry inventory
 *   3. The products on their shopping lists
 *
 * Free-form / localized product names from those signals are resolved to catalog
 * products via the shared product detection engine, so the result can be rendered
 * with the same product grid used elsewhere in the manual-add flows.
 */

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/services/supabase';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { getCanonicalProductKey } from '@/utils/productDetection';
import {
  PRODUCT_SUGGESTIONS,
  ProductSuggestion,
} from '@/data/manualAddSuggestions';
import { ESSENTIALS_CATEGORY } from '@/config/constants';

// Map a canonical product key (e.g. "apples") to its catalog suggestion. The
// detection engine keys off `nameKey` with the "products." prefix stripped, so
// we index the catalog the same way to resolve a used product back to a card.
const KEY_TO_SUGGESTION: Map<string, ProductSuggestion> = (() => {
  const map = new Map<string, ProductSuggestion>();
  for (const product of PRODUCT_SUGGESTIONS) {
    const key = product.nameKey.replace('products.', '');
    if (!map.has(key)) map.set(key, product);
  }
  return map;
})();

function suggestionForName(name?: string | null): ProductSuggestion | null {
  if (!name || !name.trim()) return null;
  const canonicalKey = getCanonicalProductKey(name);
  if (!canonicalKey) return null;
  return KEY_TO_SUGGESTION.get(canonicalKey) ?? null;
}

export interface UseMostUsedProductsOptions {
  /** Max number of products to return (default 8). */
  limit?: number;
  /** Exclude household essentials (used by the fridge/inventory flow). */
  excludeEssentials?: boolean;
}

/**
 * Compute the current user's most-used catalog products.
 */
export function useMostUsedProducts(
  options: UseMostUsedProductsOptions = {},
): ProductSuggestion[] {
  const { limit = 8, excludeEssentials = false } = options;

  const userId = useAuthStore((s) => s.user?.id ?? null);
  const inventoryItems = useInventoryStore((s) => s.items);
  const lists = useShoppingListStore((s) => s.lists);

  // Product names pulled from the user's own activity log (server side).
  const [eventNames, setEventNames] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;

    if (!userId) {
      setEventNames([]);
      return;
    }

    (async () => {
      try {
        const { data, error } = await supabase
          .from('user_events')
          .select('product_name')
          .eq('user_id', userId)
          .in('event_type', [
            'inventory_added',
            'purchase_added',
            'inventory_consumed',
          ])
          .not('product_name', 'is', null)
          .order('occurred_at', { ascending: false })
          .limit(500);

        if (cancelled) return;
        if (error) {
          setEventNames([]);
          return;
        }
        setEventNames(
          (data || [])
            .map((row: any) => row.product_name as string)
            .filter((n): n is string => !!n),
        );
      } catch {
        if (!cancelled) setEventNames([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  return useMemo(() => {
    // Aggregate a per-user frequency score keyed by catalog product id.
    const scores = new Map<string, { product: ProductSuggestion; score: number }>();

    const bump = (name: string | null | undefined, weight: number) => {
      const suggestion = suggestionForName(name);
      if (!suggestion) return;
      if (excludeEssentials && suggestion.defaultCategory === ESSENTIALS_CATEGORY) {
        return;
      }
      const existing = scores.get(suggestion.id);
      if (existing) {
        existing.score += weight;
      } else {
        scores.set(suggestion.id, { product: suggestion, score: weight });
      }
    };

    // 1. Activity events — each occurrence is a real usage signal.
    for (const name of eventNames) bump(name, 1);

    // 2. Current inventory — what the user actually keeps on hand.
    for (const item of inventoryItems) bump(item.name, 1);

    // 3. Shopping lists — what the user shops for.
    for (const list of lists) {
      for (const item of list.items || []) bump(item.name, 1);
    }

    return Array.from(scores.values())
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        // Tie-break on catalog popularity so results stay stable.
        return a.product.popularityRank - b.product.popularityRank;
      })
      .slice(0, limit)
      .map((entry) => entry.product);
  }, [eventNames, inventoryItems, lists, limit, excludeEssentials]);
}
