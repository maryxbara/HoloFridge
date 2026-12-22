/**
 * Match Local Recipe Photos to Recipes
 * 
 * This script:
 * 1. Scans the "Recipes Photo" folder for food photography images
 * 2. Uses AI vision to identify what dish each photo shows
 * 3. Matches photos to recipes in the database
 * 4. Uploads matched photos to Supabase storage
 * 
 * Usage:
 *   npx tsx src/scripts/matchLocalPhotos.ts [--analyze] [--match] [--upload]
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import { callGeminiVision } from '../services/aiService.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const PHOTOS_DIR = path.resolve(__dirname, '../../../../Recipes Photo');
const SUPPORTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.avif', '.heic', '.webp'];
const BATCH_SIZE = 10;
const DELAY_BETWEEN_ANALYSES_MS = 2000;

interface PhotoAnalysis {
  filename: string;
  filepath: string;
  dishName: string | null;
  dishType: string | null;
  cuisine: string | null;
  keywords: string[];
  confidence: number;
  error?: string;
}

interface RecipeMatch {
  recipeId: string;
  recipeTitle: string;
  photoFilename: string;
  matchScore: number;
}

/**
 * Get all photo files from the Recipes Photo directory
 */
function getPhotoFiles(): string[] {
  if (!fs.existsSync(PHOTOS_DIR)) {
    console.error(`Photos directory not found: ${PHOTOS_DIR}`);
    return [];
  }

  const files = fs.readdirSync(PHOTOS_DIR);
  return files.filter(file => {
    const ext = path.extname(file).toLowerCase();
    return SUPPORTED_EXTENSIONS.includes(ext);
  });
}

/**
 * Analyze a photo using Gemini Vision to identify the dish
 */
async function analyzePhoto(filepath: string): Promise<PhotoAnalysis | null> {
  const filename = path.basename(filepath);
  
  try {
    // Read file as base64
    const imageBuffer = fs.readFileSync(filepath);
    const base64Image = imageBuffer.toString('base64');
    
    // Determine mime type
    const ext = path.extname(filepath).toLowerCase();
    let mimeType = 'image/jpeg';
    if (ext === '.png') mimeType = 'image/png';
    else if (ext === '.webp') mimeType = 'image/webp';
    else if (ext === '.avif') mimeType = 'image/avif';
    else if (ext === '.heic') mimeType = 'image/heic';

    const prompt = `Analyze this food photograph and identify the dish.

Return a JSON object with:
{
  "dishName": "exact name of the dish (e.g., 'Spaghetti Carbonara', 'Chicken Tikka Masala')",
  "dishType": "category (e.g., 'pasta', 'curry', 'soup', 'salad', 'dessert', 'bread')",
  "cuisine": "cuisine type (e.g., 'Italian', 'Indian', 'Mexican', 'American')",
  "keywords": ["list", "of", "key", "ingredients", "visible"],
  "confidence": 0.0-1.0
}

If you cannot identify the dish clearly, set confidence to 0.
Return ONLY valid JSON.`;

    const result = await callGeminiVision(prompt, base64Image);
    
    let jsonText = result.trim();
    if (jsonText.startsWith('```json')) {
      jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    } else if (jsonText.startsWith('```')) {
      jsonText = jsonText.replace(/```\n?/g, '');
    }

    const analysis = JSON.parse(jsonText);

    return {
      filename,
      filepath,
      dishName: analysis.dishName || null,
      dishType: analysis.dishType || null,
      cuisine: analysis.cuisine || null,
      keywords: analysis.keywords || [],
      confidence: analysis.confidence || 0,
    };
  } catch (error: any) {
    console.error(`Error analyzing ${filename}:`, error.message);
    return {
      filename,
      filepath,
      dishName: null,
      dishType: null,
      cuisine: null,
      keywords: [],
      confidence: 0,
      error: error.message,
    };
  }
}

/**
 * Find matching recipes for a photo analysis
 */
async function findMatchingRecipes(analysis: PhotoAnalysis): Promise<RecipeMatch[]> {
  if (!analysis.dishName || analysis.confidence < 0.5) {
    return [];
  }

  // Search for recipes matching the dish name
  const searchTerms = [
    analysis.dishName,
    ...(analysis.keywords || []).slice(0, 3),
  ].filter(Boolean);

  const matches: RecipeMatch[] = [];

  for (const term of searchTerms) {
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('id, title, cuisine, meal_type')
      .or(`title.ilike.%${term}%,cuisine.ilike.%${term}%`)
      .is('image_url', null) // Only recipes without images
      .limit(10);

    if (error || !recipes) continue;

    for (const recipe of recipes) {
      // Calculate match score
      let score = 0;
      const titleLower = recipe.title.toLowerCase();
      const dishLower = analysis.dishName?.toLowerCase() || '';

      // Exact title match
      if (titleLower === dishLower) {
        score = 100;
      } else if (titleLower.includes(dishLower) || dishLower.includes(titleLower)) {
        score = 80;
      } else {
        // Keyword matching
        const titleWords = titleLower.split(/\s+/);
        const dishWords = dishLower.split(/\s+/);
        const commonWords = titleWords.filter((w: string) => dishWords.includes(w));
        score = Math.min(70, commonWords.length * 20);
      }

      // Cuisine bonus
      if (analysis.cuisine && recipe.cuisine?.toLowerCase() === analysis.cuisine.toLowerCase()) {
        score += 10;
      }

      if (score >= 50) {
        matches.push({
          recipeId: recipe.id,
          recipeTitle: recipe.title,
          photoFilename: analysis.filename,
          matchScore: score,
        });
      }
    }
  }

  // Sort by score and dedupe
  const uniqueMatches = new Map<string, RecipeMatch>();
  for (const match of matches) {
    const existing = uniqueMatches.get(match.recipeId);
    if (!existing || existing.matchScore < match.matchScore) {
      uniqueMatches.set(match.recipeId, match);
    }
  }

  return Array.from(uniqueMatches.values())
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 5);
}

/**
 * Upload photo to Supabase storage and update recipe
 */
async function uploadAndAssignPhoto(
  filepath: string,
  recipeId: string
): Promise<string | null> {
  const filename = path.basename(filepath);
  const ext = path.extname(filepath).toLowerCase();
  
  // Read file
  const fileBuffer = fs.readFileSync(filepath);
  
  // Determine content type
  let contentType = 'image/jpeg';
  if (ext === '.png') contentType = 'image/png';
  else if (ext === '.webp') contentType = 'image/webp';
  else if (ext === '.avif') contentType = 'image/avif';

  // Upload to Supabase storage
  const storagePath = `recipe-images/${recipeId}/${filename}`;
  
  const { data: uploadData, error: uploadError } = await supabase.storage
    .from('public')
    .upload(storagePath, fileBuffer, {
      contentType,
      upsert: true,
    });

  if (uploadError) {
    console.error(`Upload error for ${filename}:`, uploadError);
    return null;
  }

  // Get public URL
  const { data: urlData } = supabase.storage
    .from('public')
    .getPublicUrl(storagePath);

  const publicUrl = urlData?.publicUrl;

  if (!publicUrl) {
    console.error(`Failed to get public URL for ${storagePath}`);
    return null;
  }

  // Update recipe with image URL
  const { error: updateError } = await supabase
    .from('recipes_core')
    .update({
      image_url: publicUrl,
      image_match_status: 'manual',
      image_source: 'local',
    })
    .eq('id', recipeId);

  if (updateError) {
    console.error(`Update error for recipe ${recipeId}:`, updateError);
    return null;
  }

  return publicUrl;
}

/**
 * Main function
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const analyzeOnly = args.includes('--analyze');
  const matchOnly = args.includes('--match');
  const uploadOnly = args.includes('--upload');
  const showHelp = args.includes('--help');

  if (showHelp) {
    console.log(`
Usage: npx tsx src/scripts/matchLocalPhotos.ts [options]

Options:
  --analyze    Analyze photos and save results to JSON
  --match      Match analyzed photos to recipes
  --upload     Upload matched photos to storage
  --help       Show this help

Without options, runs full pipeline: analyze -> match -> upload
`);
    return;
  }

  console.log('=== LOCAL PHOTO MATCHING ===');
  console.log(`Photos directory: ${PHOTOS_DIR}`);

  // Get photo files
  const photoFiles = getPhotoFiles();
  console.log(`Found ${photoFiles.length} photos\n`);

  if (photoFiles.length === 0) {
    console.log('No photos found. Exiting.');
    return;
  }

  // Check for existing analysis
  const analysisFile = path.join(PHOTOS_DIR, 'photo_analysis.json');
  let analyses: PhotoAnalysis[] = [];

  if (fs.existsSync(analysisFile) && !analyzeOnly) {
    console.log('Loading existing analysis...');
    analyses = JSON.parse(fs.readFileSync(analysisFile, 'utf-8'));
    console.log(`Loaded ${analyses.length} analyzed photos\n`);
  }

  // Analyze photos
  if (analyzeOnly || analyses.length === 0) {
    console.log('Analyzing photos with AI vision...\n');
    
    const analyzedFilenames = new Set(analyses.map(a => a.filename));
    const toAnalyze = photoFiles.filter(f => !analyzedFilenames.has(f));
    
    console.log(`${toAnalyze.length} photos to analyze\n`);

    for (let i = 0; i < toAnalyze.length; i++) {
      const file = toAnalyze[i];
      const filepath = path.join(PHOTOS_DIR, file);
      
      process.stdout.write(`[${i + 1}/${toAnalyze.length}] Analyzing ${file}...`);
      
      const analysis = await analyzePhoto(filepath);
      
      if (analysis) {
        analyses.push(analysis);
        if (analysis.dishName) {
          console.log(` ${analysis.dishName} (${(analysis.confidence * 100).toFixed(0)}%)`);
        } else {
          console.log(' (unidentified)');
        }
      } else {
        console.log(' (failed)');
      }

      // Save progress periodically
      if ((i + 1) % 10 === 0) {
        fs.writeFileSync(analysisFile, JSON.stringify(analyses, null, 2));
      }

      await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_ANALYSES_MS));
    }

    // Save final analysis
    fs.writeFileSync(analysisFile, JSON.stringify(analyses, null, 2));
    console.log(`\nSaved analysis to ${analysisFile}`);
  }

  if (analyzeOnly) {
    console.log('\nAnalysis complete. Run with --match to find recipe matches.');
    return;
  }

  // Match photos to recipes
  console.log('\n=== MATCHING PHOTOS TO RECIPES ===\n');
  
  const matchesFile = path.join(PHOTOS_DIR, 'photo_matches.json');
  const allMatches: RecipeMatch[] = [];

  const identifiedPhotos = analyses.filter(a => a.dishName && a.confidence >= 0.5);
  console.log(`${identifiedPhotos.length} photos identified with confidence >= 50%\n`);

  for (let i = 0; i < identifiedPhotos.length; i++) {
    const analysis = identifiedPhotos[i];
    process.stdout.write(`[${i + 1}/${identifiedPhotos.length}] Matching ${analysis.dishName}...`);
    
    const matches = await findMatchingRecipes(analysis);
    
    if (matches.length > 0) {
      allMatches.push(...matches);
      console.log(` ${matches.length} matches (best: ${matches[0].recipeTitle})`);
    } else {
      console.log(' no matches');
    }
  }

  // Save matches
  fs.writeFileSync(matchesFile, JSON.stringify(allMatches, null, 2));
  console.log(`\nSaved ${allMatches.length} matches to ${matchesFile}`);

  if (matchOnly) {
    console.log('\nMatching complete. Run with --upload to assign photos to recipes.');
    return;
  }

  // Upload and assign photos
  console.log('\n=== UPLOADING AND ASSIGNING PHOTOS ===\n');

  // Group matches by recipe (take best match per recipe)
  const bestMatches = new Map<string, RecipeMatch>();
  for (const match of allMatches) {
    const existing = bestMatches.get(match.recipeId);
    if (!existing || existing.matchScore < match.matchScore) {
      bestMatches.set(match.recipeId, match);
    }
  }

  const uniqueMatches = Array.from(bestMatches.values())
    .filter(m => m.matchScore >= 70) // Only high-confidence matches
    .sort((a, b) => b.matchScore - a.matchScore);

  console.log(`${uniqueMatches.length} high-confidence matches to upload\n`);

  let uploaded = 0;
  let failed = 0;

  for (const match of uniqueMatches) {
    const analysis = analyses.find(a => a.filename === match.photoFilename);
    if (!analysis) continue;

    process.stdout.write(`Uploading ${match.photoFilename} -> ${match.recipeTitle}...`);
    
    const url = await uploadAndAssignPhoto(analysis.filepath, match.recipeId);
    
    if (url) {
      uploaded++;
      console.log(' ✓');
    } else {
      failed++;
      console.log(' ✗');
    }
  }

  console.log(`\n=== SUMMARY ===`);
  console.log(`Photos analyzed: ${analyses.length}`);
  console.log(`Photos identified: ${identifiedPhotos.length}`);
  console.log(`Recipe matches found: ${allMatches.length}`);
  console.log(`Photos uploaded: ${uploaded}`);
  console.log(`Upload failures: ${failed}`);
}

main().catch(console.error);
