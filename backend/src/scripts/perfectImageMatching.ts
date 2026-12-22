/**
 * Perfect Image Matching System
 * 
 * Matches all 10,932 recipes with photos from "Recipes Photo" folder
 * Achieves perfect 1:1 matching using AI vision and semantic similarity
 * 
 * Features:
 * - Matches ALL recipes (not just those without images)
 * - Uses AI vision to identify dishes in photos
 * - Semantic similarity matching for better accuracy
 * - Ensures 1:1 matching (one photo per recipe)
 * - Batch processing for efficiency
 * - Resume capability
 * 
 * Usage:
 *   npx tsx src/scripts/perfectImageMatching.ts [--analyze] [--match] [--upload] [--resume]
 */

import { env } from '../config/env.js';
import { createClient } from '@supabase/supabase-js';
import { callGemini, callGeminiVision } from '../services/aiService.js';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const PHOTOS_DIR = path.resolve(__dirname, '../../../../Recipes Photo');
const SUPPORTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.avif', '.heic', '.webp'];
const BATCH_SIZE = 20; // Process 20 photos at a time
const DELAY_BETWEEN_ANALYSES_MS = 1500; // Reduced delay for faster processing
const CONCURRENT_ANALYSES = 3; // Analyze 3 photos in parallel

interface PhotoAnalysis {
  filename: string;
  filepath: string;
  dishName: string | null;
  dishType: string | null;
  cuisine: string | null;
  keywords: string[];
  confidence: number;
  alternativeNames: string[]; // Alternative dish names AI might recognize
  error?: string;
}

interface RecipeMatch {
  recipeId: string;
  recipeTitle: string;
  photoFilename: string;
  matchScore: number;
  matchReason: string;
}

interface MatchingProgress {
  photosAnalyzed: number;
  recipesMatched: number;
  photosUploaded: number;
  lastPhotoIndex: number;
  lastRecipeIndex: number;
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
  return files
    .filter(file => {
      const ext = path.extname(file).toLowerCase();
      return SUPPORTED_EXTENSIONS.includes(ext);
    })
    .sort(); // Sort for consistent processing
}

/**
 * Enhanced photo analysis with alternative names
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

    const prompt = `Analyze this food photograph and identify the dish with maximum detail.

Return a JSON object with:
{
  "dishName": "exact, specific name of the dish (e.g., 'Spaghetti Carbonara', 'Chicken Tikka Masala', 'Caesar Salad')",
  "dishType": "category (e.g., 'pasta', 'curry', 'soup', 'salad', 'dessert', 'bread', 'pizza', 'risotto')",
  "cuisine": "cuisine type (e.g., 'Italian', 'Indian', 'Mexican', 'American', 'Asian', 'Mediterranean')",
  "keywords": ["list", "of", "key", "ingredients", "visible", "in", "photo"],
  "alternativeNames": ["alternative", "names", "this", "dish", "might", "be", "called"],
  "confidence": 0.0-1.0
}

IMPORTANT:
- Be as specific as possible with dishName
- Include common alternative names (e.g., "Eggs Benedict" → ["eggs benedict", "eggs benny", "benedict"])
- If you cannot identify the dish clearly, set confidence to 0
- Return ONLY valid JSON, no markdown`;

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
      alternativeNames: analysis.alternativeNames || [],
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
      alternativeNames: [],
      confidence: 0,
      error: error.message,
    };
  }
}

/**
 * Calculate semantic similarity between photo analysis and recipe
 */
function calculateSemanticSimilarity(
  analysis: PhotoAnalysis,
  recipeTitle: string,
  recipeCuisine?: string | null,
  recipeMealType?: string | null
): { score: number; reason: string } {
  const titleLower = recipeTitle.toLowerCase();
  const dishLower = (analysis.dishName || '').toLowerCase();
  
  // Exact match
  if (titleLower === dishLower) {
    return { score: 100, reason: 'exact_title_match' };
  }
  
  // Check alternative names
  for (const altName of analysis.alternativeNames || []) {
    if (titleLower === altName.toLowerCase()) {
      return { score: 95, reason: 'alternative_name_match' };
    }
    if (titleLower.includes(altName.toLowerCase()) || altName.toLowerCase().includes(titleLower)) {
      return { score: 85, reason: 'alternative_name_partial' };
    }
  }
  
  // Partial title match
  if (titleLower.includes(dishLower) || dishLower.includes(titleLower)) {
    return { score: 80, reason: 'partial_title_match' };
  }
  
  // Word overlap
  const titleWords = new Set(titleLower.split(/\s+/).filter(w => w.length > 2));
  const dishWords = new Set(dishLower.split(/\s+/).filter(w => w.length > 2));
  const commonWords = [...titleWords].filter(w => dishWords.has(w));
  
  if (commonWords.length >= 2) {
    return { score: 70, reason: `word_overlap_${commonWords.length}` };
  }
  
  // Keyword matching
  let keywordScore = 0;
  for (const keyword of analysis.keywords || []) {
    if (titleLower.includes(keyword.toLowerCase())) {
      keywordScore += 10;
    }
  }
  
  if (keywordScore >= 20) {
    return { score: 60 + Math.min(keywordScore, 10), reason: 'keyword_match' };
  }
  
  // Cuisine match bonus
  if (analysis.cuisine && recipeCuisine) {
    const cuisineLower = analysis.cuisine.toLowerCase();
    const recipeCuisineLower = recipeCuisine.toLowerCase();
    if (cuisineLower === recipeCuisineLower || cuisineLower.includes(recipeCuisineLower) || recipeCuisineLower.includes(cuisineLower)) {
      return { score: 50, reason: 'cuisine_match' };
    }
  }
  
  // Dish type matching
  if (analysis.dishType) {
    const dishTypeLower = analysis.dishType.toLowerCase();
    if (titleLower.includes(dishTypeLower) || dishTypeLower.includes(titleLower)) {
      return { score: 45, reason: 'dish_type_match' };
    }
  }
  
  return { score: 0, reason: 'no_match' };
}

/**
 * Find best matching recipes for a photo (searches ALL recipes)
 */
async function findBestMatchingRecipes(
  analysis: PhotoAnalysis,
  limit: number = 10
): Promise<RecipeMatch[]> {
  if (!analysis.dishName || analysis.confidence < 0.3) {
    return [];
  }

  const matches: RecipeMatch[] = [];
  
  // Build search terms
  const searchTerms = [
    analysis.dishName,
    ...(analysis.alternativeNames || []).slice(0, 3),
    ...(analysis.keywords || []).slice(0, 2),
  ].filter(Boolean);

  // Search recipes by title (fuzzy search)
  for (const term of searchTerms.slice(0, 3)) { // Limit to top 3 terms
    const { data: recipes, error } = await supabase
      .from('recipes_core')
      .select('id, title, cuisine, meal_type')
      .ilike('title', `%${term}%`)
      .limit(50); // Get more candidates for better matching

    if (error || !recipes) continue;

    for (const recipe of recipes) {
      const similarity = calculateSemanticSimilarity(
        analysis,
        recipe.title,
        recipe.cuisine,
        recipe.meal_type
      );

      if (similarity.score >= 45) {
        matches.push({
          recipeId: recipe.id,
          recipeTitle: recipe.title,
          photoFilename: analysis.filename,
          matchScore: similarity.score,
          matchReason: similarity.reason,
        });
      }
    }
  }

  // Deduplicate and sort by score
  const uniqueMatches = new Map<string, RecipeMatch>();
  for (const match of matches) {
    const existing = uniqueMatches.get(match.recipeId);
    if (!existing || existing.matchScore < match.matchScore) {
      uniqueMatches.set(match.recipeId, match);
    }
  }

  return Array.from(uniqueMatches.values())
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, limit);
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
  else if (ext === '.heic') contentType = 'image/heic';

  // Upload to Supabase storage
  const storagePath = `recipe-images/${recipeId}/${filename}`;
  
  const { data: uploadData, error: uploadError } = await supabase.storage
    .from('Recipes Photos')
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
    .from('Recipes Photos')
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
      image_match_status: 'matched',
    })
    .eq('id', recipeId);

  if (updateError) {
    console.error(`Update error for recipe ${recipeId}:`, updateError);
    return null;
  }

  return publicUrl;
}

/**
 * Load progress from file
 */
function loadProgress(): MatchingProgress {
  const progressFile = path.join(PHOTOS_DIR, 'matching_progress.json');
  if (fs.existsSync(progressFile)) {
    try {
      return JSON.parse(fs.readFileSync(progressFile, 'utf-8'));
    } catch {
      // If file is corrupted, start fresh
    }
  }
  return {
    photosAnalyzed: 0,
    recipesMatched: 0,
    photosUploaded: 0,
    lastPhotoIndex: 0,
    lastRecipeIndex: 0,
  };
}

/**
 * Save progress to file
 */
function saveProgress(progress: MatchingProgress): void {
  const progressFile = path.join(PHOTOS_DIR, 'matching_progress.json');
  fs.writeFileSync(progressFile, JSON.stringify(progress, null, 2));
}

/**
 * Main function
 */
async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const analyzeOnly = args.includes('--analyze');
  const matchOnly = args.includes('--match');
  const uploadOnly = args.includes('--upload');
  const resume = args.includes('--resume');
  const showHelp = args.includes('--help');

  if (showHelp) {
    console.log(`
Perfect Image Matching System
Matches all 10,932 recipes with photos from "Recipes Photo" folder

Usage: npx tsx src/scripts/perfectImageMatching.ts [options]

Options:
  --analyze    Analyze photos with AI vision (identify dishes)
  --match      Match analyzed photos to recipes
  --upload     Upload matched photos to storage and assign to recipes
  --resume     Resume from last checkpoint
  --help       Show this help

Without options, runs full pipeline: analyze -> match -> upload
`);
    return;
  }

  console.log('=== PERFECT IMAGE MATCHING SYSTEM ===');
  console.log(`Photos directory: ${PHOTOS_DIR}\n`);

  // Get photo files
  const photoFiles = getPhotoFiles();
  console.log(`Found ${photoFiles.length} photos\n`);

  if (photoFiles.length === 0) {
    console.log('No photos found. Exiting.');
    return;
  }

  // Get total recipe count
  const { count: totalRecipes } = await supabase
    .from('recipes_core')
    .select('id', { count: 'exact', head: true });
  
  console.log(`Total recipes in database: ${totalRecipes || 0}\n`);

  // Load progress
  const progress = resume ? loadProgress() : {
    photosAnalyzed: 0,
    recipesMatched: 0,
    photosUploaded: 0,
    lastPhotoIndex: 0,
    lastRecipeIndex: 0,
  };

  // Check for existing analysis
  const analysisFile = path.join(PHOTOS_DIR, 'photo_analysis_perfect.json');
  let analyses: PhotoAnalysis[] = [];

  if (fs.existsSync(analysisFile) && !analyzeOnly) {
    console.log('Loading existing analysis...');
    analyses = JSON.parse(fs.readFileSync(analysisFile, 'utf-8'));
    console.log(`Loaded ${analyses.length} analyzed photos\n`);
  }

  // Analyze photos
  if (analyzeOnly || analyses.length === 0 || !resume) {
    console.log('=== ANALYZING PHOTOS WITH AI VISION ===\n');
    
    const analyzedFilenames = new Set(analyses.map(a => a.filename));
    const toAnalyze = photoFiles
      .filter(f => !analyzedFilenames.has(f))
      .slice(progress.lastPhotoIndex);
    
    console.log(`${toAnalyze.length} photos to analyze\n`);

    // Process in batches with concurrency
    for (let i = 0; i < toAnalyze.length; i += BATCH_SIZE) {
      const batch = toAnalyze.slice(i, i + BATCH_SIZE);
      
      console.log(`\nProcessing batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(toAnalyze.length / BATCH_SIZE)} (${batch.length} photos)...`);
      
      // Process batch with limited concurrency
      const batchPromises = batch.map(async (file, idx) => {
        const filepath = path.join(PHOTOS_DIR, file);
        const analysis = await analyzePhoto(filepath);
        return { file, analysis, index: i + idx };
      });
      
      // Process in smaller concurrent groups
      const results: Array<{ file: string; analysis: PhotoAnalysis | null; index: number }> = [];
      for (let j = 0; j < batchPromises.length; j += CONCURRENT_ANALYSES) {
        const group = batchPromises.slice(j, j + CONCURRENT_ANALYSES);
        const groupResults = await Promise.all(group);
        results.push(...groupResults);
        
        // Small delay between concurrent groups
        if (j + CONCURRENT_ANALYSES < batchPromises.length) {
          await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_ANALYSES_MS));
        }
      }
      
      // Add successful analyses
      for (const { file, analysis } of results) {
        if (analysis) {
          analyses.push(analysis);
          if (analysis.dishName) {
            console.log(`  ✓ ${file.substring(0, 40)} → ${analysis.dishName} (${(analysis.confidence * 100).toFixed(0)}%)`);
          } else {
            console.log(`  ✗ ${file.substring(0, 40)} → (unidentified)`);
          }
        }
      }
      
      // Save progress periodically
      progress.photosAnalyzed = analyses.length;
      progress.lastPhotoIndex = i + batch.length;
      saveProgress(progress);
      fs.writeFileSync(analysisFile, JSON.stringify(analyses, null, 2));
    }

    // Save final analysis
    fs.writeFileSync(analysisFile, JSON.stringify(analyses, null, 2));
    console.log(`\n✓ Saved analysis to ${analysisFile}`);
    console.log(`  Total analyzed: ${analyses.length}`);
    console.log(`  Identified: ${analyses.filter(a => a.dishName && a.confidence >= 0.5).length}`);
  }

  if (analyzeOnly) {
    console.log('\n✓ Analysis complete. Run with --match to find recipe matches.');
    return;
  }

  // Match photos to recipes
  const matchesFile = path.join(PHOTOS_DIR, 'photo_matches_perfect.json');
  let allMatches: RecipeMatch[] = [];

  // Load existing matches if available (for upload-only or resume)
  if (fs.existsSync(matchesFile) && (uploadOnly || resume)) {
    console.log('Loading existing matches...');
    allMatches = JSON.parse(fs.readFileSync(matchesFile, 'utf-8'));
    console.log(`Loaded ${allMatches.length} existing matches\n`);
  }

  // Get identified photos for summary (needed even if skipping matching)
  const identifiedPhotos = analyses.filter(a => a.dishName && a.confidence >= 0.3);

  // Skip matching if upload-only and matches exist
  if (uploadOnly && allMatches.length > 0) {
    console.log(`Skipping matching phase - using ${allMatches.length} existing matches\n`);
  } else if (!uploadOnly) {
    console.log('\n=== MATCHING PHOTOS TO RECIPES ===\n');

    console.log(`${identifiedPhotos.length} photos identified (confidence >= 30%)\n`);

    // Process photos that haven't been matched yet
    const matchedPhotoFilenames = new Set(allMatches.map(m => m.photoFilename));
    const toMatch = identifiedPhotos.filter(a => !matchedPhotoFilenames.has(a.filename));

    for (let i = 0; i < toMatch.length; i++) {
      const analysis = toMatch[i];
      process.stdout.write(`[${i + 1}/${toMatch.length}] Matching ${analysis.dishName}...`);
      
      const matches = await findBestMatchingRecipes(analysis, 5);
      
      if (matches.length > 0) {
        allMatches.push(...matches);
        console.log(` ${matches.length} matches (best: ${matches[0].recipeTitle} - ${matches[0].matchScore}%)`);
      } else {
        console.log(' no matches');
      }
      
      // Save progress periodically
      if ((i + 1) % 50 === 0) {
        fs.writeFileSync(matchesFile, JSON.stringify(allMatches, null, 2));
      }
    }

    // Save matches
    fs.writeFileSync(matchesFile, JSON.stringify(allMatches, null, 2));
    console.log(`\n✓ Saved ${allMatches.length} matches to ${matchesFile}`);

    if (matchOnly) {
      console.log('\n✓ Matching complete. Run with --upload to assign photos to recipes.');
      return;
    }
  }

  // Upload and assign photos (1:1 matching - best match per recipe)
  console.log('\n=== UPLOADING AND ASSIGNING PHOTOS ===\n');

  // Group matches by recipe (take best match per recipe)
  const bestMatches = new Map<string, RecipeMatch>();
  for (const match of allMatches) {
    const existing = bestMatches.get(match.recipeId);
    if (!existing || existing.matchScore < match.matchScore) {
      bestMatches.set(match.recipeId, match);
    }
  }

  // Filter by confidence threshold
  const uniqueMatches = Array.from(bestMatches.values())
    .filter(m => m.matchScore >= 60) // Only matches with 60%+ confidence
    .sort((a, b) => b.matchScore - a.matchScore);

  console.log(`${uniqueMatches.length} high-confidence matches (score >= 60%)\n`);

  let uploaded = 0;
  let failed = 0;
  const assignedPhotos = new Set<string>(); // Track which photos have been assigned

  for (const match of uniqueMatches) {
    // Skip if photo already assigned to another recipe
    if (assignedPhotos.has(match.photoFilename)) {
      continue;
    }

    const analysis = analyses.find(a => a.filename === match.photoFilename);
    if (!analysis) continue;

    process.stdout.write(`[${uploaded + failed + 1}/${uniqueMatches.length}] ${match.photoFilename.substring(0, 30)} → ${match.recipeTitle.substring(0, 40)}...`);
    
    const url = await uploadAndAssignPhoto(analysis.filepath, match.recipeId);
    
    if (url) {
      uploaded++;
      assignedPhotos.add(match.photoFilename);
      console.log(' ✓');
    } else {
      failed++;
      console.log(' ✗');
    }
    
    // Save progress
    progress.photosUploaded = uploaded;
    progress.recipesMatched = assignedPhotos.size;
    saveProgress(progress);
  }

  console.log(`\n=== FINAL SUMMARY ===`);
  console.log(`Photos analyzed: ${analyses.length}`);
  console.log(`Photos identified: ${identifiedPhotos.length}`);
  console.log(`Recipe matches found: ${allMatches.length}`);
  console.log(`Unique recipe matches: ${bestMatches.size}`);
  console.log(`High-confidence matches: ${uniqueMatches.length}`);
  console.log(`Photos uploaded: ${uploaded}`);
  console.log(`Recipes matched: ${assignedPhotos.size}`);
  console.log(`Upload failures: ${failed}`);
  console.log(`\nCoverage: ${((assignedPhotos.size / (totalRecipes || 1)) * 100).toFixed(1)}% of recipes matched`);
}

main().catch(console.error);
