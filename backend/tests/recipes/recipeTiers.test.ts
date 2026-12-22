/**
 * Integration tests for Recipe Tiers and Clustering
 * Tests the tier-aware search, cluster variants, and stats endpoints
 */

import * as dotenv from 'dotenv';
dotenv.config();

import { createClient, SupabaseClient } from '@supabase/supabase-js';

// These are INTEGRATION tests that assert against a seeded database. They only
// run when explicitly enabled (RUN_DB_INTEGRATION=true) against a real, seeded
// Supabase project — otherwise they are skipped so the default unit-test run is
// deterministic and green.
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const hasCredentials =
  process.env.RUN_DB_INTEGRATION === 'true' &&
  !!SUPABASE_URL &&
  !!SUPABASE_SERVICE_ROLE_KEY;

describe('Recipe Tiers and Clustering', () => {
  let supabase: SupabaseClient;

  beforeAll(() => {
    if (!hasCredentials) {
      console.warn('Skipping tests: Missing Supabase credentials');
      return;
    }
    supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!);
  });

  describe('Tier-aware Search', () => {
    it('should return core recipes by default', async () => {
      if (!hasCredentials) return;

      const { data, error } = await supabase
        .from('recipes_core')
        .select('id, title, tier')
        .eq('tier', 'core')
        .limit(10);

      expect(error).toBeNull();
      expect(data).toBeDefined();
      expect(Array.isArray(data)).toBe(true);
      
      if (data && data.length > 0) {
        // All returned recipes should be core tier
        data.forEach(recipe => {
          expect(recipe.tier).toBe('core');
        });
      }
    });

    it('should return extended recipes when tier=extended', async () => {
      if (!hasCredentials) return;

      const { data, error } = await supabase
        .from('recipes_core')
        .select('id, title, tier')
        .eq('tier', 'extended')
        .limit(10);

      expect(error).toBeNull();
      expect(data).toBeDefined();
      expect(Array.isArray(data)).toBe(true);
      
      if (data && data.length > 0) {
        // All returned recipes should be extended tier
        data.forEach(recipe => {
          expect(recipe.tier).toBe('extended');
        });
      }
    });

    it('should have tier field on all recipes', async () => {
      if (!hasCredentials) return;

      const { data, error } = await supabase
        .from('recipes_core')
        .select('id, tier')
        .is('tier', null)
        .limit(1);

      expect(error).toBeNull();
      // No recipes should have null tier
      expect(data?.length || 0).toBe(0);
    });
  });

  describe('Cluster Variants', () => {
    it('should have cluster_id on some recipes', async () => {
      if (!hasCredentials) return;

      const { count, error } = await supabase
        .from('recipes_core')
        .select('id', { count: 'exact', head: true })
        .not('cluster_id', 'is', null);

      expect(error).toBeNull();
      expect(count).toBeDefined();
      // Should have at least some clustered recipes
      expect(count).toBeGreaterThan(0);
    });

    it('should have recipe_clusters table populated', async () => {
      if (!hasCredentials) return;

      const { count, error } = await supabase
        .from('recipe_clusters')
        .select('id', { count: 'exact', head: true });

      expect(error).toBeNull();
      expect(count).toBeDefined();
      // Should have at least some clusters
      expect(count).toBeGreaterThan(0);
    });

    it('should return variants for clustered recipe', async () => {
      if (!hasCredentials) return;

      // First, get a recipe that has a cluster
      const { data: clusteredRecipe, error: findError } = await supabase
        .from('recipes_core')
        .select('id, cluster_id')
        .not('cluster_id', 'is', null)
        .limit(1)
        .single();

      if (findError || !clusteredRecipe) {
        console.warn('No clustered recipes found, skipping variant test');
        return;
      }

      // Get all recipes in the same cluster
      const { data: variants, error: variantsError } = await supabase
        .from('recipes_core')
        .select('id, title, cuisine, quality_score, variant_rank')
        .eq('cluster_id', clusteredRecipe.cluster_id)
        .order('variant_rank', { ascending: true });

      expect(variantsError).toBeNull();
      expect(variants).toBeDefined();
      expect(Array.isArray(variants)).toBe(true);
      
      if (variants && variants.length > 0) {
        // Should have at least 2 recipes in a cluster
        expect(variants.length).toBeGreaterThanOrEqual(2);
        
        // Variant ranks should be sequential starting from 1
        variants.forEach((v, idx) => {
          expect(v.variant_rank).toBe(idx + 1);
        });
      }
    });
  });

  describe('Tier Statistics', () => {
    it('should return correct tier counts', async () => {
      if (!hasCredentials) return;

      // Get core count
      const { count: coreCount, error: coreError } = await supabase
        .from('recipes_core')
        .select('id', { count: 'exact', head: true })
        .eq('tier', 'core');

      expect(coreError).toBeNull();
      expect(coreCount).toBeDefined();
      expect(coreCount).toBeGreaterThan(0);

      // Get extended count
      const { count: extendedCount, error: extendedError } = await supabase
        .from('recipes_core')
        .select('id', { count: 'exact', head: true })
        .eq('tier', 'extended');

      expect(extendedError).toBeNull();
      expect(extendedCount).toBeDefined();
      // Extended count could be 0 if no extended recipes

      // Get total count
      const { count: totalCount, error: totalError } = await supabase
        .from('recipes_core')
        .select('id', { count: 'exact', head: true });

      expect(totalError).toBeNull();
      expect(totalCount).toBeDefined();
      
      // Total should equal core + extended
      expect(totalCount).toBe((coreCount || 0) + (extendedCount || 0));
    });

    it('should have recipe_tier_stats view', async () => {
      if (!hasCredentials) return;

      const { data, error } = await supabase
        .from('recipe_tier_stats')
        .select('*')
        .limit(1);

      // View might not exist in all environments
      if (error?.code === '42P01') {
        console.warn('recipe_tier_stats view not found, skipping');
        return;
      }

      expect(error).toBeNull();
      expect(data).toBeDefined();
    });
  });

  describe('Fingerprints', () => {
    it('should have title_fingerprint on recipes', async () => {
      if (!hasCredentials) return;

      const { data, error } = await supabase
        .from('recipes_core')
        .select('id, title, title_fingerprint')
        .not('title_fingerprint', 'is', null)
        .limit(5);

      expect(error).toBeNull();
      expect(data).toBeDefined();
      
      if (data && data.length > 0) {
        data.forEach(recipe => {
          expect(recipe.title_fingerprint).toBeDefined();
          expect(typeof recipe.title_fingerprint).toBe('string');
          expect(recipe.title_fingerprint.length).toBeGreaterThan(0);
        });
      }
    });

    it('should have ingredients_fingerprint on recipes', async () => {
      if (!hasCredentials) return;

      const { data, error } = await supabase
        .from('recipes_core')
        .select('id, title, ingredients_fingerprint')
        .not('ingredients_fingerprint', 'is', null)
        .limit(5);

      expect(error).toBeNull();
      expect(data).toBeDefined();
      
      if (data && data.length > 0) {
        data.forEach(recipe => {
          expect(recipe.ingredients_fingerprint).toBeDefined();
          expect(typeof recipe.ingredients_fingerprint).toBe('string');
        });
      }
    });
  });

  describe('Data Quality', () => {
    it('should have quality_score on all core recipes', async () => {
      if (!hasCredentials) return;

      const { data, error } = await supabase
        .from('recipes_core')
        .select('id, quality_score')
        .eq('tier', 'core')
        .is('quality_score', null)
        .limit(1);

      expect(error).toBeNull();
      // No core recipes should have null quality_score
      expect(data?.length || 0).toBe(0);
    });

    it('should have most core recipes with quality_score >= 35', async () => {
      if (!hasCredentials) return;

      // Count core recipes with low quality scores
      const { count: lowQualityCount, error: lowError } = await supabase
        .from('recipes_core')
        .select('id', { count: 'exact', head: true })
        .eq('tier', 'core')
        .lt('quality_score', 35);

      expect(lowError).toBeNull();

      // Count total core recipes
      const { count: totalCore, error: totalError } = await supabase
        .from('recipes_core')
        .select('id', { count: 'exact', head: true })
        .eq('tier', 'core');

      expect(totalError).toBeNull();

      // At least 95% of core recipes should have quality_score >= 35
      const lowPercentage = ((lowQualityCount || 0) / (totalCore || 1)) * 100;
      expect(lowPercentage).toBeLessThan(5);
    });
  });
});
