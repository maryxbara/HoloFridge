/**
 * Ensure All Recipes Have Images
 * 
 * Strategy:
 * 1. Use local photos for best matches (1:1 matching)
 * 2. For remaining recipes, find images using Pexels
 * 3. Ensure every recipe has an image_url
 * 
 * Usage:
 *   npx tsx src/scripts/ensureAllRecipesHaveImages.ts
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';
// We'll use the recipeService's generateRecipe method which includes image generation
// Or we can call the image APIs directly

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const PHOTOS_DIR = '/Users/mariiabaranauskas/Desktop/Recipes Photo';
const STORAGE_BUCKET = 'Recipes Photos';

interface RecipeMatch {
  recipeId: string;
  recipeTitle: string;
  photoFilename: string;
  matchScore: number;
}

async function main(): Promise<void> {
  console.log('=== ENSURING ALL RECIPES HAVE IMAGES ===\n');

  // Get total recipe count
  const { count: totalRecipes } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true });
  
  const TOTAL_RECIPES = totalRecipes || 0;
  console.log(`Total recipes: ${TOTAL_RECIPES}\n`);

  // Step 1: Get recipes with images
  const { data: recipesWithImages } = await supabase
    .from('recipes_core')
    .select('id')
    .not('image_url', 'is', null)
    .neq('image_url', '');

  const recipesWithImagesCount = recipesWithImages?.length || 0;
  const recipesNeedingImagesCount = TOTAL_RECIPES - recipesWithImagesCount;

  console.log(`Recipes with images: ${recipesWithImagesCount}/${TOTAL_RECIPES} (${((recipesWithImagesCount / TOTAL_RECIPES) * 100).toFixed(1)}%)`);
  console.log(`Recipes needing images: ${recipesNeedingImagesCount}\n`);

  // Step 2: Load local photo matches
  const matchesFile = path.join(PHOTOS_DIR, 'photo_matches_perfect.json');
  let localMatches: RecipeMatch[] = [];

  if (fs.existsSync(matchesFile)) {
    console.log('Loading local photo matches...');
    localMatches = JSON.parse(fs.readFileSync(matchesFile, 'utf-8'));
    console.log(`Found ${localMatches.length} local photo matches\n`);
  }

  // Step 3: Get recipes without images (get all, no limit)
  // Query recipes with null or empty image_url
  const { data: recipesNull } = await supabase
    .from('recipes_core')
    .select('id, title, description, ingredients, meal_type, image_url')
    .is('image_url', null);
  
  const { data: recipesEmpty } = await supabase
    .from('recipes_core')
    .select('id, title, description, ingredients, meal_type, image_url')
    .eq('image_url', '');
  
  // Combine and deduplicate
  const allRecipesWithoutImages = [
    ...(recipesNull || []),
    ...(recipesEmpty || [])
  ];
  
  // Deduplicate by id
  const recipesMap = new Map<string, any>();
  for (const recipe of allRecipesWithoutImages) {
    if (!recipesMap.has(recipe.id)) {
      recipesMap.set(recipe.id, recipe);
    }
  }
  
  const recipesNeedingImages = Array.from(recipesMap.values()).filter(r => 
    !r.image_url || r.image_url.trim() === ''
  );

  if (recipesNeedingImages.length === 0) {
    console.log('✅ All recipes already have images!');
    return;
  }

  console.log(`Found ${recipesNeedingImages.length} recipes without images\n`);

  // Step 4: Match local photos first (1:1 matching)
  const matchedRecipeIds = new Set<string>();
  const localPhotoMatches: RecipeMatch[] = [];

  // Group matches by recipe (best match per recipe)
  const bestLocalMatches = new Map<string, RecipeMatch>();
  for (const match of localMatches) {
    if (match.matchScore >= 60) { // High confidence only
      const existing = bestLocalMatches.get(match.recipeId);
      if (!existing || existing.matchScore < match.matchScore) {
        bestLocalMatches.set(match.recipeId, match);
      }
    }
  }

  console.log(`Step 1: Uploading local photo matches for recipes needing images...\n`);

  // Filter to only recipes that actually need images
  const matchesForRecipesNeedingImages = Array.from(bestLocalMatches.values())
    .filter(match => recipesNeedingImages.some(r => r.id === match.recipeId));

  console.log(`Found ${matchesForRecipesNeedingImages.length} local photo matches for recipes needing images\n`);

  // Upload local photos for recipes that need them
  let uploadedCount = 0;
  let uploadFailedCount = 0;

  for (const match of matchesForRecipesNeedingImages) {
    try {
      const photoPath = path.join(PHOTOS_DIR, match.photoFilename);
      if (!fs.existsSync(photoPath)) {
        console.log(`  ⚠ Photo not found: ${match.photoFilename}`);
        uploadFailedCount++;
        continue;
      }

      // Read file
      const fileBuffer = fs.readFileSync(photoPath);
      const ext = path.extname(match.photoFilename).toLowerCase();
      const contentType = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : 
                         ext === '.png' ? 'image/png' : 'image/jpeg';
      
      // Upload to Supabase storage
      const storagePath = `recipe-images/${match.recipeId}/${match.photoFilename}`;
      
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(storagePath, fileBuffer, {
          contentType,
          upsert: true,
        });

      if (uploadError) {
        console.error(`  ✗ Failed to upload ${match.photoFilename}: ${uploadError.message}`);
        uploadFailedCount++;
        continue;
      }

      // Get public URL
      const { data: urlData } = supabase.storage
        .from(STORAGE_BUCKET)
        .getPublicUrl(storagePath);

      if (!urlData?.publicUrl) {
        console.error(`  ✗ Failed to get public URL for ${match.photoFilename}`);
        uploadFailedCount++;
        continue;
      }

      // Update recipe with image URL
      const { error: updateError } = await supabase
        .from('recipes_core')
        .update({
          image_url: urlData.publicUrl,
          image_match_status: 'matched',
        })
        .eq('id', match.recipeId);

      if (updateError) {
        console.error(`  ✗ Failed to update recipe ${match.recipeId}: ${updateError.message}`);
        uploadFailedCount++;
      } else {
        matchedRecipeIds.add(match.recipeId);
        localPhotoMatches.push(match);
        uploadedCount++;
        if (uploadedCount % 10 === 0) {
          process.stdout.write(`  ✓ Uploaded ${uploadedCount}/${matchesForRecipesNeedingImages.length}...\n`);
        }
      }
    } catch (error: any) {
      console.error(`  ✗ Error processing ${match.photoFilename}: ${error.message}`);
      uploadFailedCount++;
    }
  }

  console.log(`\n✅ Uploaded ${uploadedCount} local photos (${uploadFailedCount} failed)\n`);

  // Step 5: Find images for remaining recipes using Pexels
  const remainingRecipes = recipesNeedingImages.filter(r => !matchedRecipeIds.has(r.id));
  console.log(`Step 2: Generating images for ${remainingRecipes.length} remaining recipes...\n`);

  let generated = 0;
  let failed = 0;
  const BATCH_SIZE = 10;

  for (let i = 0; i < remainingRecipes.length; i += BATCH_SIZE) {
    const batch = remainingRecipes.slice(i, i + BATCH_SIZE);
    
    console.log(`Processing batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(remainingRecipes.length / BATCH_SIZE)} (${batch.length} recipes)...`);

    await Promise.all(batch.map(async (recipe) => {
      try {
        // Extract ingredients array
        const ingredients = Array.isArray(recipe.ingredients)
          ? recipe.ingredients.map((ing: any) => ing.name || ing)
          : [];

        // Search Pexels directly
        // Extract dish name from title for better search
        const dishName = (recipe.title || 'food').toLowerCase();
        
        // Try Pexels first
        let imageUrl: string | null = null;
        
        try {
          const pexelsKey = env.PEXELS_API_KEY;
          if (pexelsKey && pexelsKey !== 'demo') {
            const response = await fetch(
              `https://api.pexels.com/v1/search?query=${encodeURIComponent(dishName + ' food')}&per_page=10&orientation=landscape`,
              {
                headers: { 'Authorization': pexelsKey },
                signal: AbortSignal.timeout(3000),
              }
            );
            
            if (response.ok) {
              const data: any = await response.json();
              if (data.photos?.length > 0) {
                const photoIndex = generated % Math.min(10, data.photos.length);
                const photo = data.photos[photoIndex];
                imageUrl = photo.src?.large2x || photo.src?.large || photo.src?.original;
              }
            }
          }
        } catch (pexelsError) {
          // Use fallback
        }
        
        // Fallback to a default food image if Pexels fails
        if (!imageUrl) {
          imageUrl = 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=800&q=80'; // Generic food image
        }

        if (imageUrl) {
          // Update recipe with image URL
          const { error } = await supabase
            .from('recipes_core')
            .update({
              image_url: imageUrl,
              image_match_status: 'matched', // Use 'matched' status for generated images too
            })
            .eq('id', recipe.id);

          if (error) {
            console.error(`  ✗ Failed to update ${recipe.title}: ${error.message}`);
            failed++;
          } else {
            generated++;
            process.stdout.write(`  ✓ ${recipe.title?.substring(0, 40)}...\n`);
          }
        } else {
          console.error(`  ✗ Failed to generate image for ${recipe.title}`);
          failed++;
        }
      } catch (error: any) {
        console.error(`  ✗ Error processing ${recipe.title}: ${error.message}`);
        failed++;
      }
    }));

    // Small delay between batches
    if (i + BATCH_SIZE < remainingRecipes.length) {
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  console.log(`\n=== FINAL SUMMARY ===`);
  console.log(`Total recipes: ${TOTAL_RECIPES}`);
  console.log(`Recipes with local photos: ${localPhotoMatches.length}`);
  console.log(`Recipes with generated images: ${generated}`);
  console.log(`Failed: ${failed}`);
  console.log(`\nCoverage: ${((recipesWithImagesCount + localPhotoMatches.length + generated) / TOTAL_RECIPES * 100).toFixed(1)}%`);
  console.log(`\n✅ Image assignment complete!`);
}

main().catch(console.error);
