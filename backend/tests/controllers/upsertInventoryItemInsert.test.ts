/**
 * Integration tests for the upsert_inventory_item RPC.
 *
 * Covers the first-time-insert path, which failed with
 * `42703: column "barcode" of relation "inventory_items" does not exist`
 * because the function's INSERT branch listed columns the table never had.
 * Adding more of an already-present item took the UPDATE branch and worked, so
 * the regression only showed up on the very first add of a given product.
 */

import * as dotenv from 'dotenv';
dotenv.config();

import { randomUUID } from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

// INTEGRATION tests: they assert against a real database and only run when
// explicitly enabled (RUN_DB_INTEGRATION=true), so the default unit-test run
// stays deterministic.
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const hasCredentials =
  process.env.RUN_DB_INTEGRATION === 'true' &&
  !!SUPABASE_URL &&
  !!SUPABASE_SERVICE_ROLE_KEY;

describe('upsert_inventory_item', () => {
  let supabase: SupabaseClient;
  let userId: string | null = null;

  // Suffixed so it can never collide with a product the user actually owns,
  // which keeps us on the INSERT branch on the first call.
  const itemName = `ZZ Test Item ${randomUUID()}`;
  const location = 'pantry';

  beforeAll(async () => {
    if (!hasCredentials) {
      console.warn('Skipping tests: set RUN_DB_INTEGRATION=true and Supabase credentials');
      return;
    }
    supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!);

    // inventory_items.user_id has a foreign key to users, so borrow a real one.
    const { data } = await supabase.from('users').select('id').limit(1).single();
    userId = data?.id ?? null;
  });

  afterAll(async () => {
    if (!hasCredentials || !userId) return;
    await supabase.from('inventory_items').delete().eq('user_id', userId).eq('name', itemName);
  });

  const upsert = (quantity: number) =>
    supabase.rpc('upsert_inventory_item', {
      p_user_id: userId,
      p_name: itemName,
      p_category: 'other',
      p_location: location,
      p_quantity: quantity,
      p_unit: 'pcs',
      p_expiration_date: null,
      p_is_open: false,
      p_barcode: null,
      p_brand: null,
    });

  it('inserts an item the user does not have yet', async () => {
    if (!hasCredentials) return;
    expect(userId).toBeTruthy();

    const { data, error } = await upsert(2);

    expect(error).toBeNull();
    expect(Array.isArray(data)).toBe(true);
    expect(data).toHaveLength(1);
    expect(data![0]).toMatchObject({
      user_id: userId,
      name: itemName,
      location,
      category: 'other',
      unit: 'pcs',
    });
    expect(Number(data![0].quantity)).toBe(2);
  });

  it('accumulates quantity on a second add instead of inserting again', async () => {
    if (!hasCredentials) return;

    const { data, error } = await upsert(3);

    expect(error).toBeNull();
    expect(Number(data![0].quantity)).toBe(5);

    const { data: rows } = await supabase
      .from('inventory_items')
      .select('id')
      .eq('user_id', userId!)
      .eq('name', itemName);
    expect(rows).toHaveLength(1);
  });

  it('accepts barcode and brand arguments without persisting them', async () => {
    if (!hasCredentials) return;

    const { error } = await supabase.rpc('upsert_inventory_item', {
      p_user_id: userId,
      p_name: itemName,
      p_category: 'other',
      p_location: location,
      p_quantity: 1,
      p_unit: 'pcs',
      p_expiration_date: null,
      p_is_open: false,
      p_barcode: '0123456789012',
      p_brand: 'Test Brand',
    });

    expect(error).toBeNull();
  });
});
