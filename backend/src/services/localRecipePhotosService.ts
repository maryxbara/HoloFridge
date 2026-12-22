/**
 * Local Recipe Photos Service
 * Serves curated recipe photography from "recipes new photos" folder.
 * Priority: DB image_url (Supabase Storage) → title-matched local photo → empty.
 */

import * as fs from 'fs';
import * as path from 'path';

/** Matched image row shape (from recipe_images_matched) */
export interface MatchedImageRow {
  url_full: string;
  match_score?: number;
  author_name?: string;
  source_url?: string;
  license_type?: string;
  attribution_required?: boolean;
}

/** Result of primary image resolution */
export interface PrimaryRecipeImageResult {
  url: string;
  attribution?: {
    author_name?: string;
    source_url?: string;
    license_type?: string;
    attribution_required?: boolean;
  } | null;
}

// Cache for photo list
let cachedPhotos: string[] = [];
let photoCategories: Map<string, string[]> = new Map();
let titlePhotoMap: Map<string, string> = new Map();
let lastCacheTime = 0;
const CACHE_TTL = 60 * 60 * 1000; // 1 hour

const FOLDER_NAME = 'recipes new photos';

// Candidate paths: relative to backend cwd, project root, or two levels up
const CANDIDATE_PATHS = [
  path.join(process.cwd(), '..', FOLDER_NAME),
  path.join(process.cwd(), FOLDER_NAME),
  path.join(process.cwd(), '..', '..', FOLDER_NAME),
];

function getPhotosFolder(): string {
  for (const p of CANDIDATE_PATHS) {
    if (fs.existsSync(p)) return p;
  }
  return CANDIDATE_PATHS[0];
}

/**
 * Extract a normalised recipe title from a photo filename.
 * Strips extension, quotes, smart quotes, leading/trailing whitespace, collapses spaces.
 */
function titleFromFilename(filename: string): string {
  return filename
    .replace(/\.(jpe?g|png|webp)$/i, '')
    .replace(/[""\u201c\u201d]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalise a recipe title for fuzzy map lookup (lowercase, no diacritics/quotes/punctuation).
 */
function normalizeTitleForLookup(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/["'\u201c\u201d\u2018\u2019`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Prefix entries for truncated-filename matching (sorted longest first)
let prefixEntries: { prefix: string; photo: string }[] = [];

function loadTitlePhotoMap(): void {
  if (titlePhotoMap.size > 0) return;

  const prefixList: { prefix: string; photo: string; len: number }[] = [];
  for (const photo of cachedPhotos) {
    const title = titleFromFilename(photo);
    const norm = normalizeTitleForLookup(title);
    titlePhotoMap.set(norm, photo);
    prefixList.push({ prefix: norm, photo, len: norm.length });
  }
  prefixList.sort((a, b) => b.len - a.len);
  prefixEntries = prefixList;
  console.log(`[LOCAL_PHOTOS] Built ${titlePhotoMap.size} title→photo mappings from filenames`);
}

function getDirectTitleMatch(title: string): string | null {
  loadTitlePhotoMap();
  if (titlePhotoMap.size === 0) return null;

  const norm = normalizeTitleForLookup(title);

  // Exact normalised match
  const exact = titlePhotoMap.get(norm);
  if (exact) return exact;

  // Prefix match (handles truncated filenames, min 15 chars)
  for (const { prefix, photo } of prefixEntries) {
    if (prefix.length >= 15 && norm.startsWith(prefix)) return photo;
  }

  return null;
}

/**
 * Load and cache all photos from the folder
 */
function loadPhotos(): string[] {
  const now = Date.now();
  if (cachedPhotos.length > 0 && now - lastCacheTime < CACHE_TTL) {
    return cachedPhotos;
  }

  const folder = getPhotosFolder();
  try {
    if (!fs.existsSync(folder)) {
      console.warn(`[LOCAL_PHOTOS] Photos folder not found: ${folder}`);
      return [];
    }

    const files = fs.readdirSync(folder);
    cachedPhotos = files
      .filter(f => /\.(jpg|jpeg|png|webp)$/i.test(f))
      .map(f => f);
    
    lastCacheTime = now;
    console.log(`[LOCAL_PHOTOS] Loaded ${cachedPhotos.length} photos from ${folder}`);
    
    // Build indexes
    buildCategoryIndex();
    loadTitlePhotoMap();
    
    return cachedPhotos;
  } catch (error) {
    console.error('[LOCAL_PHOTOS] Error loading photos:', error);
    return [];
  }
}

/**
 * Build category index from photo filenames
 * Pexels photos have descriptive filenames like "pexels-author-12345.jpg"
 */
function buildCategoryIndex(): void {
  photoCategories.clear();
  
  // Food category keywords for matching (dish-first; expanded for lux Recipes Photos + Pexels)
  const categories: Record<string, string[]> = {
    // Main dishes
    'pasta': ['pasta', 'spaghetti', 'noodle', 'linguine', 'penne', 'fettuccine', 'macaroni', 'lasagna', 'ravioli', 'carbonara', 'alfredo'],
    'pizza': ['pizza', 'flatbread', 'margherita'],
    'burger': ['burger', 'hamburger', 'sandwich', 'sloppy', 'joe', 'sloppy joe'],
    'steak': ['steak', 'beef', 'meat', 'grill', 'ribeye', 'sirloin'],
    'chicken': ['chicken', 'poultry', 'wing', 'breast', 'roast chicken', 'fried chicken'],
    'fish': ['fish', 'salmon', 'tuna', 'seafood', 'shrimp', 'lobster', 'cod', 'tilapia', 'trout'],
    'soup': ['soup', 'broth', 'stew', 'chowder', 'bisque', 'ramen', 'pho'],
    'salad': ['salad', 'greens', 'lettuce', 'vegetable', 'caesar', 'garden salad'],
    'rice': ['rice', 'risotto', 'paella', 'pilaf', 'biryani', 'fried rice', 'mushroom risotto'],
    'mushroom': ['mushroom', 'mushrooms', 'risotto', 'pasta', 'cream'],
    
    // Desserts
    'cake': ['cake', 'cupcake', 'cheesecake', 'brownie', 'layer cake'],
    'chocolate': ['chocolate', 'cocoa', 'truffle', 'candy', 'candies', 'rocky road', 'marshmallow', 'fudge'],
    'fruit': ['fruit', 'berry', 'apple', 'orange', 'strawberry', 'banana', 'berries', 'citrus'],
    'ice cream': ['ice cream', 'gelato', 'sorbet', 'frozen', 'sundae'],
    'pastry': ['pastry', 'croissant', 'danish', 'tart', 'pie', 'strudel'],
    'cookie': ['cookie', 'biscuit', 'macaroon', 'shortbread'],
    
    // Breakfast
    'breakfast': ['breakfast', 'egg', 'bacon', 'pancake', 'waffle', 'toast', 'omelette', 'eggs', 'brunch'],
    'coffee': ['coffee', 'espresso', 'latte', 'cappuccino', 'brew'],
    
    // Cuisines
    'asian': ['asian', 'chinese', 'japanese', 'thai', 'vietnamese', 'korean', 'sushi', 'ramen', 'wok', 'stir fry'],
    'mexican': ['mexican', 'taco', 'burrito', 'enchilada', 'quesadilla', 'nacho'],
    'indian': ['indian', 'curry', 'naan', 'tandoori', 'masala', 'biryani', 'dal'],
    'mediterranean': ['mediterranean', 'greek', 'hummus', 'falafel', 'pita'],
    'italian': ['italian', 'bruschetta', 'risotto', 'tiramisu', 'gelato', 'antipasto'],
    
    // General food
    'appetizer': ['appetizer', 'starter', 'snack', 'finger food', 'dip', 'wings'],
    'drink': ['drink', 'beverage', 'smoothie', 'juice', 'cocktail'],
    'bread': ['bread', 'baguette', 'loaf', 'roll', 'sourdough'],
    'cheese': ['cheese', 'cheddar', 'mozzarella', 'parmesan'],
    'vegetarian': ['vegetarian', 'vegan', 'plant', 'tofu', 'tempeh'],
  };

  // Index photos by category based on filename keywords
  for (const photo of cachedPhotos) {
    const lowerPhoto = photo.toLowerCase();
    for (const [category, keywords] of Object.entries(categories)) {
      for (const keyword of keywords) {
        if (lowerPhoto.includes(keyword)) {
          if (!photoCategories.has(category)) {
            photoCategories.set(category, []);
          }
          photoCategories.get(category)!.push(photo);
          break;
        }
      }
    }
  }
}

/**
 * Get a deterministic but unique photo for a recipe (by recipe id so each recipe gets a different image from the pool)
 * Uses recipe id + title and meal type to pick from category-matched photos
 */
export function getRecipePhoto(title: string, mealType?: string, cuisine?: string, recipeId?: string | null): string | null {
  const photos = loadPhotos();
  if (photos.length === 0) {
    return null;
  }

  // Priority 1: direct title→photo mapping (from migration script)
  if (title) {
    const directMatch = getDirectTitleMatch(title);
    if (directMatch && photos.includes(directMatch)) {
      return directMatch;
    }
  }

  // Priority 2: category-based matching (fallback for unmapped recipes)
  const titleLower = (title || '').toLowerCase();
  const mealTypeLower = (mealType || '').toLowerCase();
  const cuisineLower = (cuisine || '').toLowerCase();

  let matchedPhotos: string[] = [];

  for (const [category, categoryPhotos] of photoCategories.entries()) {
    const categoryKeywords = category.split(' ');
    for (const keyword of categoryKeywords) {
      if (titleLower.includes(keyword) || mealTypeLower.includes(keyword) || cuisineLower.includes(keyword)) {
        matchedPhotos = [...matchedPhotos, ...categoryPhotos];
        break;
      }
    }
  }

  if (matchedPhotos.length === 0) {
    return null;
  }

  matchedPhotos = [...new Set(matchedPhotos)];

  const luxFilenameKeywords = ['lux', 'luxury', 'ideal', 'apple', 'editorial', 'premium'];
  const preferred = matchedPhotos.filter(p => luxFilenameKeywords.some(kw => p.toLowerCase().includes(kw)));
  const pool = preferred.length > 0 ? preferred : matchedPhotos;

  const hash = hashString((recipeId || '') + title + (mealType || '') + (cuisine || ''));
  const index = hash % pool.length;

  return pool[index];
}

/**
 * Resolve primary recipe image.
 * Priority: DB Supabase Storage URL → title-matched local photo (dev) → empty.
 */
export function getPrimaryRecipeImage(params: {
  recipeId?: string | null;
  title: string;
  meal_type?: string | null;
  cuisine?: string | null;
  matchedImage?: MatchedImageRow | null;
  recipeImageUrl?: string | null;
}): PrimaryRecipeImageResult {
  const { title, meal_type, cuisine, recipeId, recipeImageUrl } = params;

  // 1. DB-stored Supabase Storage URL — production source of truth
  if (recipeImageUrl && recipeImageUrl.trim() !== '' && !recipeImageUrl.startsWith('/api/recipe-photos/')) {
    return { url: recipeImageUrl, attribution: null };
  }

  // 2. Title-matched local photo (dev-only fallback)
  if (title) {
    const directMatch = getDirectTitleMatch(title);
    if (directMatch) {
      return { url: `/api/recipe-photos/${encodeURIComponent(directMatch)}`, attribution: null };
    }
  }

  // 3. Category-based local photo (dev-only fallback)
  if (loadPhotos().length > 0) {
    const localPhoto = getRecipePhoto(title || '', meal_type || undefined, cuisine || undefined, recipeId);
    if (localPhoto) {
      return { url: `/api/recipe-photos/${encodeURIComponent(localPhoto)}`, attribution: null };
    }
  }

  return { url: '', attribution: null };
}

/**
 * Get photo URL for serving
 */
export function getPhotoUrl(filename: string, baseUrl: string): string {
  return `${baseUrl}/api/recipe-photos/${encodeURIComponent(filename)}`;
}

/**
 * Get photo file path
 */
export function getPhotoPath(filename: string): string | null {
  const folder = getPhotosFolder();
  const filePath = path.resolve(folder, filename);

  // Prevent path traversal: resolved path must remain inside the photos folder
  if (!filePath.startsWith(path.resolve(folder) + path.sep) && filePath !== path.resolve(folder)) {
    return null;
  }
  
  if (fs.existsSync(filePath)) {
    return filePath;
  }
  return null;
}

/**
 * Get all available photos
 */
export function getAllPhotos(): string[] {
  return loadPhotos();
}

/**
 * Get photos by category
 */
export function getPhotosByCategory(category: string): string[] {
  loadPhotos(); // Ensure loaded
  return photoCategories.get(category.toLowerCase()) || [];
}

/**
 * Get random luxury food photo
 */
export function getRandomPhoto(): string | null {
  const photos = loadPhotos();
  if (photos.length === 0) return null;
  
  const index = Math.floor(Math.random() * photos.length);
  return photos[index];
}

/**
 * Hash string to number for deterministic selection
 */
function hashString(str: string): number {
  let hash = 5381;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) + hash) ^ str.charCodeAt(i);
  }
  return Math.abs(hash);
}

/**
 * Get photo count
 */
export function getPhotoCount(): number {
  return loadPhotos().length;
}

/**
 * Check if photos are available
 */
export function hasPhotos(): boolean {
  return loadPhotos().length > 0;
}
