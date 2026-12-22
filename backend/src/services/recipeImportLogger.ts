/**
 * Recipe Import Logger Service
 * 
 * Provides centralized logging for all recipe import operations.
 * Tracks success, skipped, error, and duplicate statuses in recipe_import_logs table.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';

function getSupabase(): SupabaseClient {
  const supabaseUrl = process.env.SUPABASE_URL || env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }
  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export type ImportStatus = 'success' | 'skipped' | 'error' | 'duplicate';

export interface ImportLogEntry {
  source_name: string;
  source_item_id: string;
  import_status: ImportStatus;
  error_log?: string;
  recipe_id?: string;
}

/**
 * Log a single import attempt
 */
export async function logImport(entry: ImportLogEntry): Promise<void> {
  const supabase = getSupabase();
  
  try {
    const { error } = await supabase
      .from('recipe_import_logs')
      .upsert({
        source_name: entry.source_name,
        source_item_id: entry.source_item_id,
        import_status: entry.import_status,
        error_log: entry.error_log || null,
        recipe_id: entry.recipe_id || null,
      }, {
        onConflict: 'source_name,source_item_id',
      });
    
    if (error) {
      console.error('[IMPORT-LOG] Error logging import:', error);
    }
  } catch (error) {
    console.error('[IMPORT-LOG] Error logging import:', error);
  }
}

/**
 * Log multiple import attempts in batch
 */
export async function logImportBatch(entries: ImportLogEntry[]): Promise<void> {
  if (entries.length === 0) return;
  
  const supabase = getSupabase();
  
  try {
    const { error } = await supabase
      .from('recipe_import_logs')
      .upsert(
        entries.map(e => ({
          source_name: e.source_name,
          source_item_id: e.source_item_id,
          import_status: e.import_status,
          error_log: e.error_log || null,
          recipe_id: e.recipe_id || null,
        })),
        {
          onConflict: 'source_name,source_item_id',
        }
      );
    
    if (error) {
      console.error('[IMPORT-LOG] Error logging batch:', error);
    }
  } catch (error) {
    console.error('[IMPORT-LOG] Error logging batch:', error);
  }
}

/**
 * Get import statistics by source
 */
export async function getImportStats(): Promise<{
  source_name: string;
  total_attempts: number;
  successful: number;
  skipped: number;
  errors: number;
  duplicates: number;
}[]> {
  const supabase = getSupabase();
  
  try {
    const { data, error } = await supabase.rpc('get_recipe_import_stats');
    
    if (error) {
      console.error('[IMPORT-LOG] Error getting stats:', error);
      return [];
    }
    
    return data || [];
  } catch (error) {
    console.error('[IMPORT-LOG] Error getting stats:', error);
    return [];
  }
}

/**
 * Get recent import errors for debugging
 */
export async function getRecentErrors(limit: number = 100): Promise<{
  source_name: string;
  source_item_id: string;
  error_log: string;
  created_at: string;
}[]> {
  const supabase = getSupabase();
  
  try {
    const { data, error } = await supabase
      .from('recipe_import_logs')
      .select('source_name, source_item_id, error_log, created_at')
      .eq('import_status', 'error')
      .order('created_at', { ascending: false })
      .limit(limit);
    
    if (error) {
      console.error('[IMPORT-LOG] Error getting errors:', error);
      return [];
    }
    
    return data || [];
  } catch (error) {
    console.error('[IMPORT-LOG] Error getting errors:', error);
    return [];
  }
}

/**
 * Check if an item has already been imported
 */
export async function isAlreadyImported(sourceName: string, sourceItemId: string): Promise<boolean> {
  const supabase = getSupabase();
  
  try {
    const { data, error } = await supabase
      .from('recipe_import_logs')
      .select('import_status')
      .eq('source_name', sourceName)
      .eq('source_item_id', sourceItemId)
      .single();
    
    if (error) {
      // Not found is expected for new items
      if (error.code === 'PGRST116') return false;
      console.error('[IMPORT-LOG] Error checking import status:', error);
      return false;
    }
    
    return data?.import_status === 'success';
  } catch (error) {
    console.error('[IMPORT-LOG] Error checking import status:', error);
    return false;
  }
}

/**
 * Clear import logs for a specific source (for re-import)
 */
export async function clearImportLogs(sourceName: string): Promise<number> {
  const supabase = getSupabase();
  
  try {
    const { data, error } = await supabase
      .from('recipe_import_logs')
      .delete()
      .eq('source_name', sourceName)
      .select('id');
    
    if (error) {
      console.error('[IMPORT-LOG] Error clearing logs:', error);
      return 0;
    }
    
    return data?.length || 0;
  } catch (error) {
    console.error('[IMPORT-LOG] Error clearing logs:', error);
    return 0;
  }
}

/**
 * Print import statistics summary
 */
export async function printImportSummary(): Promise<void> {
  const stats = await getImportStats();
  
  console.log('\n📊 Recipe Import Statistics\n');
  console.log('='.repeat(70));
  console.log(
    'Source'.padEnd(15) +
    'Total'.padStart(10) +
    'Success'.padStart(10) +
    'Skipped'.padStart(10) +
    'Errors'.padStart(10) +
    'Duplicates'.padStart(12)
  );
  console.log('-'.repeat(70));
  
  let totals = { total: 0, success: 0, skipped: 0, errors: 0, duplicates: 0 };
  
  for (const row of stats) {
    console.log(
      row.source_name.padEnd(15) +
      String(row.total_attempts).padStart(10) +
      String(row.successful).padStart(10) +
      String(row.skipped).padStart(10) +
      String(row.errors).padStart(10) +
      String(row.duplicates).padStart(12)
    );
    
    totals.total += row.total_attempts;
    totals.success += row.successful;
    totals.skipped += row.skipped;
    totals.errors += row.errors;
    totals.duplicates += row.duplicates;
  }
  
  console.log('-'.repeat(70));
  console.log(
    'TOTAL'.padEnd(15) +
    String(totals.total).padStart(10) +
    String(totals.success).padStart(10) +
    String(totals.skipped).padStart(10) +
    String(totals.errors).padStart(10) +
    String(totals.duplicates).padStart(12)
  );
  console.log('='.repeat(70));
}
