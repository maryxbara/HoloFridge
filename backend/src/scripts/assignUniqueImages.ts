/**
 * Assign Unique Images to All Recipes
 * 
 * Fixes the massive image duplication problem where ~9,000 recipes
 * share only ~219 unique Pexels URLs.
 * 
 * Strategy:
 * 1. Find all recipes that share duplicate image URLs
 * 2. For each recipe, search Pexels for a relevant photo based on title
 * 3. Track assigned photo IDs globally to ensure uniqueness
 * 4. Rate-limited to respect Pexels API (200 req/hour = 3.3/sec)
 * 5. Saves progress to resume if interrupted
 * 
 * Usage:
 *   npx tsx src/scripts/assignUniqueImages.ts [--batch-size=100] [--resume]
 */

import { createClient } from '@supabase/supabase-js';
import * as path from 'path';
import * as fs from 'fs';
import * as dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '../../.env') });

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const PEXELS_API_KEY = process.env.PEXELS_API_KEY!;

const PROGRESS_FILE = path.join(__dirname, '../../image_assignment_progress.json');
const BATCH_SIZE = parseInt(process.argv.find(a => a.startsWith('--batch-size='))?.split('=')[1] || '200');
const RESUME = process.argv.includes('--resume');

// Rate limiting: Pexels allows 200 requests/hour
const DELAY_MS = 2000; // 2 seconds between requests = 30/min = 1800/hr (safe margin)

interface Progress {
  assignedPhotoIds: string[]; // Pexels photo IDs already used
  processedRecipeIds: string[]; // Recipe IDs already processed
  totalAssigned: number;
  totalFailed: number;
  lastRunDate: string;
}

function loadProgress(): Progress {
  if (RESUME && fs.existsSync(PROGRESS_FILE)) {
    console.log('📂 Resuming from saved progress...');
    return JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf-8'));
  }
  return {
    assignedPhotoIds: [],
    processedRecipeIds: [],
    totalAssigned: 0,
    totalFailed: 0,
    lastRunDate: new Date().toISOString(),
  };
}

function saveProgress(progress: Progress): void {
  progress.lastRunDate = new Date().toISOString();
  fs.writeFileSync(PROGRESS_FILE, JSON.stringify(progress, null, 2));
}

function buildSearchQuery(title: string, mealType?: string, cuisine?: string): string {
  // Extract the core dish name - remove generic words
  let query = title
    .toLowerCase()
    .replace(/\b(recipe|homemade|easy|simple|quick|best|classic|traditional|authentic|old.?fashioned)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  
  // Shorten long titles - take first 3-4 meaningful words
  const words = query.split(' ').filter(w => w.length > 2);
  if (words.length > 4) {
    query = words.slice(0, 4).join(' ');
  }
  
  // Add "food dish" for better Pexels results
  return `${query} food dish`;
}

async function searchPexels(query: string, page: number = 1): Promise<any[]> {
  try {
    const response = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=15&page=${page}&orientation=landscape`,
      {
        headers: { Authorization: PEXELS_API_KEY },
        signal: AbortSignal.timeout(10000),
      }
    );
    
    if (!response.ok) {
      if (response.status === 429) {
        console.log('⚠️  Rate limited! Waiting 60 seconds...');
        await sleep(60000);
        return searchPexels(query, page); // Retry
      }
      console.error(`Pexels API error: ${response.status}`);
      return [];
    }
    
    const data = await response.json() as any;
    return data.photos || [];
  } catch (error: any) {
    console.error(`Pexels search error for "${query}": ${error.message}`);
    return [];
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log('═══════════════════════════════════════════════════');
  console.log('      ASSIGN UNIQUE IMAGES TO ALL RECIPES');
  console.log('═══════════════════════════════════════════════════\n');
  console.log(`Batch size: ${BATCH_SIZE}`);
  console.log(`Resume: ${RESUME}`);
  console.log(`Delay between requests: ${DELAY_MS}ms\n`);

  const progress = loadProgress();
  const usedPhotoIds = new Set(progress.assignedPhotoIds);
  const processedIds = new Set(progress.processedRecipeIds);
  
  console.log(`Previously: ${usedPhotoIds.size} photos used, ${processedIds.size} recipes processed\n`);

  // Step 1: Fetch all active recipes and their current image_urls
  console.log('📊 Fetching active recipes...');
  const allRecipes: any[] = [];
  let offset = 0;
  const pageSize = 1000;

  while (true) {
    const { data, error } = await supabase
      .from('recipes_core')
      .select('id, title, meal_type, cuisine, image_url')
      .eq('core_exclude', false)
      .range(offset, offset + pageSize - 1);

    if (error) { console.error('Error:', error.message); throw error; }
    if (!data || data.length === 0) break;
    allRecipes.push(...data);
    offset += pageSize;
  }

  console.log(`✅ Total active recipes: ${allRecipes.length}`);

  // Step 2: Find duplicate image URLs
  const urlCounts = new Map<string, number>();
  for (const r of allRecipes) {
    if (r.image_url) {
      urlCounts.set(r.image_url, (urlCounts.get(r.image_url) || 0) + 1);
    }
  }

  const duplicateUrls = new Set<string>();
  for (const [url, count] of urlCounts) {
    if (count > 1) duplicateUrls.add(url);
  }

  console.log(`🔄 Duplicate image URLs: ${duplicateUrls.size} URLs shared across multiple recipes`);

  // Recipes that need unique images (have duplicate URLs + not yet processed)
  const recipesNeedingImages = allRecipes.filter(r => 
    duplicateUrls.has(r.image_url) && !processedIds.has(r.id)
  );

  console.log(`📋 Recipes needing unique images: ${recipesNeedingImages.length}`);
  console.log(`   (excluding ${processedIds.size} already processed)\n`);

  if (recipesNeedingImages.length === 0) {
    console.log('✅ All recipes already have unique images!');
    return;
  }

  // Step 3: Process in batches
  const batch = recipesNeedingImages.slice(0, BATCH_SIZE);
  console.log(`🔄 Processing batch of ${batch.length} recipes...\n`);

  let assigned = 0;
  let failed = 0;
  let skipped = 0;

  for (let i = 0; i < batch.length; i++) {
    const recipe = batch[i];
    const query = buildSearchQuery(recipe.title, recipe.meal_type, recipe.cuisine);
    
    // Search Pexels
    const photos = await searchPexels(query);
    
    // Find a photo that hasn't been used yet
    let selectedPhoto: any = null;
    for (const photo of photos) {
      const photoId = String(photo.id);
      if (!usedPhotoIds.has(photoId)) {
        selectedPhoto = photo;
        break;
      }
    }
    
    // If all photos from first page are used, try page 2
    if (!selectedPhoto && photos.length > 0) {
      const page2Photos = await searchPexels(query, 2);
      await sleep(DELAY_MS);
      for (const photo of page2Photos) {
        const photoId = String(photo.id);
        if (!usedPhotoIds.has(photoId)) {
          selectedPhoto = photo;
          break;
        }
      }
    }
    
    if (selectedPhoto) {
      const imageUrl = selectedPhoto.src?.large2x || selectedPhoto.src?.large || selectedPhoto.src?.original;
      const photoId = String(selectedPhoto.id);
      
      const { error } = await supabase
        .from('recipes_core')
        .update({ image_url: imageUrl })
        .eq('id', recipe.id);
      
      if (!error) {
        usedPhotoIds.add(photoId);
        progress.assignedPhotoIds.push(photoId);
        assigned++;
        process.stdout.write(`  ✅ [${i + 1}/${batch.length}] "${recipe.title.substring(0, 40)}" → Pexels #${photoId}\n`);
      } else {
        failed++;
        console.error(`  ❌ DB error for "${recipe.title}": ${error.message}`);
      }
    } else {
      skipped++;
      console.log(`  ⚠️  [${i + 1}/${batch.length}] No unique photo found for "${recipe.title.substring(0, 40)}"`);
    }
    
    // Mark as processed regardless
    processedIds.add(recipe.id);
    progress.processedRecipeIds.push(recipe.id);
    
    // Rate limiting
    await sleep(DELAY_MS);
    
    // Save progress every 50 recipes
    if ((i + 1) % 50 === 0) {
      progress.totalAssigned += assigned;
      progress.totalFailed += failed;
      saveProgress(progress);
      console.log(`  💾 Progress saved at ${i + 1}/${batch.length}`);
      assigned = 0;
      failed = 0;
    }
  }

  // Final save
  progress.totalAssigned += assigned;
  progress.totalFailed += failed;
  saveProgress(progress);

  // Report
  console.log(`\n═══════════════════════════════════════════════════`);
  console.log(`  BATCH COMPLETE`);
  console.log(`═══════════════════════════════════════════════════`);
  console.log(`  This batch: ${assigned} assigned, ${failed} failed, ${skipped} skipped`);
  console.log(`  Total progress: ${progress.totalAssigned} assigned, ${progress.totalFailed} failed`);
  console.log(`  Remaining: ${recipesNeedingImages.length - batch.length} recipes`);
  console.log(`  Unique photos used: ${usedPhotoIds.size}`);
  console.log(`\n  Run with --resume to continue next batch.`);
}

main().catch(console.error);
