/**
 * Image Matching Pipeline
 * Matches recipes to stock images based on title keywords
 * Supports manual review and bulk import of images
 * 
 * Usage:
 *   npx tsx src/scripts/imageMatchingPipeline.ts audit       # Audit current image status
 *   npx tsx src/scripts/imageMatchingPipeline.ts match       # Run auto-matching
 *   npx tsx src/scripts/imageMatchingPipeline.ts review      # List recipes needing review
 *   npx tsx src/scripts/imageMatchingPipeline.ts import <file>  # Import image mappings from JSON
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// Image confidence levels
type ImageConfidence = 'high' | 'medium' | 'low' | 'none';

interface ImageMatch {
  recipe_id: string;
  recipe_title: string;
  image_url: string | null;
  confidence: ImageConfidence;
  match_reason: string;
  needs_review: boolean;
}

interface ImageImport {
  recipe_id: string;
  image_url: string;
  confidence?: ImageConfidence;
  source?: string;
  attribution?: string;
}

/**
 * Extract keywords from recipe title for matching
 */
function extractKeywords(title: string): string[] {
  const stopWords = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
    'of', 'with', 'by', 'from', 'up', 'about', 'into', 'over', 'after',
    'i', 'ii', 'iii', 'iv', 'v', 'style', 'recipe', 'homemade', 'easy',
    'quick', 'best', 'simple', 'classic', 'traditional', 'authentic',
  ]);
  
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2 && !stopWords.has(word));
}

/**
 * Calculate confidence score for image match
 */
function calculateConfidence(
  titleKeywords: string[],
  imageKeywords: string[]
): { confidence: ImageConfidence; matchedKeywords: string[] } {
  const matched = titleKeywords.filter(kw => 
    imageKeywords.some(ik => ik.includes(kw) || kw.includes(ik))
  );
  
  const matchRatio = matched.length / Math.max(titleKeywords.length, 1);
  
  let confidence: ImageConfidence;
  if (matchRatio >= 0.8 && matched.length >= 2) {
    confidence = 'high';
  } else if (matchRatio >= 0.5 || matched.length >= 2) {
    confidence = 'medium';
  } else if (matched.length >= 1) {
    confidence = 'low';
  } else {
    confidence = 'none';
  }
  
  return { confidence, matchedKeywords: matched };
}

/**
 * Audit current image status
 */
async function auditImages(): Promise<void> {
  console.log('=== IMAGE AUDIT ===\n');
  
  const { count: totalRecipes } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true });
  
  const { count: withImageUrl } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .not('image_url', 'is', null)
    .neq('image_url', '');
  
  const { count: withMatchedImage } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .not('matched_image_id', 'is', null);
  
  const { count: needsReview } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true })
    .eq('image_needs_review', true);
  
  console.log(`Total recipes: ${totalRecipes}`);
  console.log(`With image_url: ${withImageUrl} (${((withImageUrl || 0) / (totalRecipes || 1) * 100).toFixed(1)}%)`);
  console.log(`With matched_image_id: ${withMatchedImage} (${((withMatchedImage || 0) / (totalRecipes || 1) * 100).toFixed(1)}%)`);
  console.log(`Needs review: ${needsReview || 0}`);
  console.log(`Without any image: ${(totalRecipes || 0) - (withImageUrl || 0)}`);
  
  // Sample recipes without images
  console.log('\n=== SAMPLE RECIPES WITHOUT IMAGES ===');
  const { data: noImageSample } = await supabase
    .from('recipes_core')
    .select('id, title, cuisine, meal_type')
    .or('image_url.is.null,image_url.eq.')
    .limit(10);
  
  for (const recipe of noImageSample || []) {
    console.log(`  - ${recipe.title} (${recipe.cuisine}, ${recipe.meal_type})`);
  }
}

/**
 * List recipes needing manual review
 */
async function listNeedsReview(limit: number = 50): Promise<void> {
  console.log('=== RECIPES NEEDING IMAGE REVIEW ===\n');
  
  // Get recipes without images or with low confidence
  const { data: recipes } = await supabase
    .from('recipes_core')
    .select('id, title, cuisine, meal_type, image_url, image_confidence')
    .or('image_url.is.null,image_url.eq.,image_confidence.eq.low,image_confidence.eq.none')
    .order('quality_score', { ascending: false })
    .limit(limit);
  
  if (!recipes || recipes.length === 0) {
    console.log('No recipes need review!');
    return;
  }
  
  console.log(`Found ${recipes.length} recipes needing review:\n`);
  
  // Output as JSON for easy import
  const reviewList = recipes.map(r => ({
    recipe_id: r.id,
    title: r.title,
    cuisine: r.cuisine,
    meal_type: r.meal_type,
    current_image: r.image_url || null,
    confidence: r.image_confidence || 'none',
    new_image_url: '', // To be filled in manually
  }));
  
  console.log(JSON.stringify(reviewList, null, 2));
  
  // Save to file
  const outputPath = 'image_review_list.json';
  fs.writeFileSync(outputPath, JSON.stringify(reviewList, null, 2));
  console.log(`\nSaved to ${outputPath}`);
  console.log('Fill in new_image_url values and run: npx tsx src/scripts/imageMatchingPipeline.ts import image_review_list.json');
}

/**
 * Import image mappings from JSON file
 */
async function importImages(filePath: string): Promise<void> {
  console.log(`=== IMPORTING IMAGES FROM ${filePath} ===\n`);
  
  if (!fs.existsSync(filePath)) {
    console.error(`File not found: ${filePath}`);
    process.exit(1);
  }
  
  const content = fs.readFileSync(filePath, 'utf-8');
  const mappings: ImageImport[] = JSON.parse(content);
  
  // Filter to only items with new_image_url set
  const toUpdate = mappings.filter((m: any) => m.new_image_url && m.new_image_url.trim() !== '');
  
  if (toUpdate.length === 0) {
    console.log('No images to import (no new_image_url values set)');
    return;
  }
  
  console.log(`Found ${toUpdate.length} images to import`);
  
  let updated = 0;
  let errors = 0;
  
  for (const mapping of toUpdate) {
    const imageUrl = (mapping as any).new_image_url || mapping.image_url;
    
    const { error } = await supabase
      .from('recipes_core')
      .update({
        image_url: imageUrl,
        image_confidence: mapping.confidence || 'high', // Manual imports are high confidence
        image_needs_review: false,
        image_source: mapping.source || 'manual_import',
        image_attribution: mapping.attribution || null,
      })
      .eq('id', mapping.recipe_id);
    
    if (error) {
      console.error(`Error updating ${mapping.recipe_id}:`, error.message);
      errors++;
    } else {
      updated++;
    }
  }
  
  console.log(`\nImport complete:`);
  console.log(`  Updated: ${updated}`);
  console.log(`  Errors: ${errors}`);
}

/**
 * Add image-related columns if they don't exist
 */
async function ensureImageColumns(): Promise<void> {
  // Check if columns exist by trying to select them
  const { error } = await supabase
    .from('recipes_core')
    .select('image_confidence, image_needs_review, image_source, image_attribution')
    .limit(1);
  
  if (error && error.message.includes('column')) {
    console.log('Adding image-related columns to recipes_core...');
    
    // These columns may need to be added via migration
    console.log('Note: Run the following SQL to add missing columns:');
    console.log(`
ALTER TABLE recipes_core 
ADD COLUMN IF NOT EXISTS image_confidence TEXT DEFAULT 'none',
ADD COLUMN IF NOT EXISTS image_needs_review BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS image_source TEXT,
ADD COLUMN IF NOT EXISTS image_attribution TEXT;
    `);
  }
}

/**
 * Main entry point
 */
async function main(): Promise<void> {
  const command = process.argv[2] || 'audit';
  
  await ensureImageColumns();
  
  switch (command) {
    case 'audit':
      await auditImages();
      break;
    
    case 'review':
      const limit = parseInt(process.argv[3] || '50', 10);
      await listNeedsReview(limit);
      break;
    
    case 'import':
      const filePath = process.argv[3];
      if (!filePath) {
        console.error('Usage: npx tsx src/scripts/imageMatchingPipeline.ts import <file.json>');
        process.exit(1);
      }
      await importImages(filePath);
      break;
    
    default:
      console.log('Usage:');
      console.log('  npx tsx src/scripts/imageMatchingPipeline.ts audit');
      console.log('  npx tsx src/scripts/imageMatchingPipeline.ts review [limit]');
      console.log('  npx tsx src/scripts/imageMatchingPipeline.ts import <file.json>');
  }
}

main().catch(console.error);
