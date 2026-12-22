/**
 * Canonical Inventory Count Service
 * Single source of truth for inventory counts used by both Home and Chat
 * Ensures consistency across the app
 */

import { supabase } from '../config/supabase.js';
import { withLogging } from '../utils/supabaseLogger.js';

export interface InventoryCounts {
  total: number;
  byLocation: {
    fridge: number;
    freezer: number;
    pantry: number;
    longTerm: number;
  };
  expired: number;
  expiringSoon: number;
  lowStock: number;
}

/**
 * Get canonical inventory counts for a user
 * This function is used by both Home screen and Chat to ensure consistency
 */
export async function getInventoryCounts(
  userId: string,
  locale: string = 'en',
  now?: Date
): Promise<InventoryCounts> {
  // Get server time if not provided
  let serverNow = now;
  if (!serverNow) {
    try {
      const { data: dbTimeResult } = await supabase.rpc('holo_server_now');
      if (dbTimeResult) {
        serverNow = new Date(dbTimeResult);
      } else {
        serverNow = new Date();
      }
    } catch {
      serverNow = new Date();
    }
  }

  // Fetch all inventory items
  const { data: inventory, error } = await withLogging<Array<{
    id: string;
    location: string | null;
    quantity: number | null;
    expiration_date: string | null;
  }>>(
    { table: 'inventory_items', operation: 'select', userId, locale, schema: 'public', params: { user_id: userId } },
    () => supabase
      .from('inventory_items')
      .select('id, location, quantity, expiration_date')
      .eq('user_id', userId)
  );

  if (error || !inventory) {
    console.error('[InventoryCount] Error fetching inventory:', error);
    return {
      total: 0,
      byLocation: { fridge: 0, freezer: 0, pantry: 0, longTerm: 0 },
      expired: 0,
      expiringSoon: 0,
      lowStock: 0,
    };
  }

  // Calculate counts by location
  const byLocation = {
    fridge: inventory.filter((item) => item.location === 'fridge').length,
    freezer: inventory.filter((item) => item.location === 'freezer').length,
    pantry: inventory.filter((item) => item.location === 'pantry').length,
    longTerm: inventory.filter((item) => item.location === 'longTerm').length,
  };

  // Calculate expired and expiring soon
  const threeDaysFromNow = new Date(serverNow);
  threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);

  const expired = inventory.filter((item) => {
    if (!item.expiration_date) return false;
    return new Date(item.expiration_date) < serverNow;
  }).length;

  const expiringSoon = inventory.filter((item) => {
    if (!item.expiration_date) return false;
    const expiry = new Date(item.expiration_date);
    return expiry >= serverNow && expiry <= threeDaysFromNow;
  }).length;

  // Calculate low stock (only items with quantity <= 1, excluding null)
  const lowStock = inventory.filter((item) => {
    return typeof item.quantity === 'number' && item.quantity <= 1;
  }).length;

  return {
    total: inventory.length,
    byLocation,
    expired,
    expiringSoon,
    lowStock,
  };
}
