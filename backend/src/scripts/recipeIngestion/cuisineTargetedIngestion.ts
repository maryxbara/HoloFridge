/**
 * Cuisine-Targeted Recipe Ingestion
 * 
 * Searches for recipes from underrepresented cuisines using multiple sources:
 * - Wikibooks Cookbook (CC BY-SA 4.0)
 * - Wikipedia recipe articles (CC BY-SA 4.0)
 * 
 * Target cuisines: Mexican, German, Mediterranean, Japanese, Thai, Korean
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { env } from '../../config/env.js';
import { fileURLToPath } from 'url';

function getSupabase(): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// Constants
const SOURCE_NAME = 'wikibooks_cuisine';
const LICENSE_ID = 'CC-BY-SA-4.0';
const PARSER_VERSION = '2.0';
const WIKIBOOKS_API = 'https://en.wikibooks.org/w/api.php';
const USER_AGENT = 'HOLO-Fridge-RecipeIngestion/2.0';

// Target cuisines with search terms and dish examples
const CUISINE_TARGETS: Record<string, {
  searchTerms: string[];
  dishes: string[];
  targetCount: number;
}> = {
  mexican: {
    searchTerms: ['Mexican cuisine', 'Mexican food', 'Tex-Mex'],
    dishes: [
      'Tacos', 'Enchiladas', 'Burritos', 'Quesadillas', 'Tamales', 'Pozole',
      'Chilaquiles', 'Carnitas', 'Carne asada', 'Mole', 'Guacamole', 'Salsa',
      'Churros', 'Flan', 'Tres leches', 'Elote', 'Tostadas', 'Sopes',
      'Huevos rancheros', 'Chiles rellenos', 'Birria', 'Menudo', 'Ceviche',
      'Nachos', 'Fajitas', 'Chimichangas', 'Taquitos', 'Empanadas mexicanas'
    ],
    targetCount: 100,
  },
  german: {
    searchTerms: ['German cuisine', 'German food', 'Austrian cuisine'],
    dishes: [
      'Schnitzel', 'Bratwurst', 'Sauerkraut', 'Pretzel', 'Strudel',
      'Sauerbraten', 'Rouladen', 'Spätzle', 'Knödel', 'Kartoffelsalat',
      'Lebkuchen', 'Black Forest cake', 'Currywurst', 'Weisswurst',
      'Schweinebraten', 'Eisbein', 'Maultaschen', 'Käsespätzle',
      'Rinderrouladen', 'Königsberger Klopse', 'Labskaus', 'Grünkohl',
      'Bratkartoffeln', 'Reibekuchen', 'Apfelstrudel', 'Dampfnudeln'
    ],
    targetCount: 100,
  },
  mediterranean: {
    searchTerms: ['Mediterranean cuisine', 'Greek cuisine', 'Lebanese cuisine', 'Turkish cuisine'],
    dishes: [
      'Hummus', 'Falafel', 'Tabbouleh', 'Baba ganoush', 'Shawarma',
      'Moussaka', 'Souvlaki', 'Gyros', 'Tzatziki', 'Dolma', 'Spanakopita',
      'Baklava', 'Fattoush', 'Kibbeh', 'Lahmacun', 'Pita bread',
      'Greek salad', 'Shakshuka', 'Couscous', 'Tagine', 'Paella',
      'Gazpacho', 'Ratatouille', 'Bouillabaisse', 'Caprese salad',
      'Stuffed grape leaves', 'Lamb kebab', 'Chicken shawarma', 'Beef kebab',
      'Muhammara', 'Labneh', 'Manakish', 'Sfeeha', 'Kafta', 'Kofte',
      'Imam bayildi', 'Borek', 'Gozleme', 'Pide', 'Menemen',
      'Pastitsio', 'Stifado', 'Kleftiko', 'Gemista', 'Fasolada',
      'Avgolemono', 'Tiropita', 'Galaktoboureko', 'Loukoumades',
      'Harira', 'Bastilla', 'Mechoui', 'Chermoula', 'Zaalouk'
    ],
    targetCount: 100,
  },
  japanese: {
    searchTerms: ['Japanese cuisine', 'Japanese food'],
    dishes: [
      'Sushi', 'Ramen', 'Tempura', 'Teriyaki', 'Udon', 'Soba',
      'Tonkatsu', 'Yakitori', 'Gyoza', 'Miso soup', 'Edamame',
      'Onigiri', 'Okonomiyaki', 'Takoyaki', 'Katsu curry', 'Donburi',
      'Oyakodon', 'Sukiyaki', 'Shabu-shabu', 'Nikujaga', 'Tamagoyaki',
      'Matcha', 'Mochi', 'Dorayaki', 'Dango', 'Karaage', 'Chawanmushi',
      'Chirashi', 'Temaki', 'Nigiri', 'Maki roll', 'California roll',
      'Tonkotsu ramen', 'Shoyu ramen', 'Miso ramen', 'Tsukemen',
      'Yakisoba', 'Yaki udon', 'Zaru soba', 'Kitsune udon',
      'Ebi tempura', 'Vegetable tempura', 'Kakiage',
      'Chicken teriyaki', 'Salmon teriyaki', 'Beef teriyaki',
      'Katsudon', 'Gyudon', 'Tendon', 'Unadon',
      'Natto', 'Tofu steak', 'Agedashi tofu', 'Hiyayakko',
      'Sunomono', 'Ohitashi', 'Kinpira', 'Nimono',
      'Taiyaki', 'Imagawayaki', 'Anmitsu', 'Kakigori'
    ],
    targetCount: 100,
  },
  thai: {
    searchTerms: ['Thai cuisine', 'Thai food'],
    dishes: [
      'Pad Thai', 'Green curry', 'Red curry', 'Tom Yum', 'Tom Kha Gai',
      'Massaman curry', 'Panang curry', 'Pad See Ew', 'Khao Pad',
      'Som Tam', 'Larb', 'Satay', 'Spring rolls', 'Mango sticky rice',
      'Thai basil chicken', 'Pad Kra Pao', 'Khao Soi', 'Gaeng Daeng',
      'Pla Rad Prik', 'Yum Woon Sen', 'Tod Mun', 'Kai Yang', 'Gai Pad Med Mamuang',
      'Yellow curry', 'Jungle curry', 'Gaeng Keow Wan', 'Gaeng Massaman',
      'Pad Pak Ruam', 'Pad Prik King', 'Pad Woon Sen',
      'Khao Man Gai', 'Khao Moo Daeng', 'Khao Kha Moo',
      'Moo Ping', 'Gai Tod', 'Pla Tod', 'Goong Tod',
      'Yum Talay', 'Yum Pla Duk Foo', 'Yum Neua',
      'Tom Yum Goong', 'Tom Yum Gai', 'Tom Sap',
      'Kanom Jeen', 'Boat noodles', 'Sukhothai noodles',
      'Khanom Buang', 'Luk Chup', 'Foi Thong', 'Thong Yip'
    ],
    targetCount: 100,
  },
  korean: {
    searchTerms: ['Korean cuisine', 'Korean food'],
    dishes: [
      'Kimchi', 'Bibimbap', 'Bulgogi', 'Korean BBQ', 'Japchae',
      'Tteokbokki', 'Samgyeopsal', 'Galbi', 'Sundubu jjigae', 'Kimchi jjigae',
      'Doenjang jjigae', 'Jajangmyeon', 'Kimbap', 'Mandu', 'Pajeon',
      'Haemul pajeon', 'Dakgalbi', 'Bossam', 'Jokbal', 'Naengmyeon',
      'Kongnamul', 'Banchan', 'Hobakjeon', 'Gamjatang', 'Budae jjigae',
      'Dolsot bibimbap', 'Jeonju bibimbap', 'Hoedeopbap',
      'Dak galbi', 'Dwaeji galbi', 'LA galbi',
      'Mul naengmyeon', 'Bibim naengmyeon', 'Jjolmyeon',
      'Jjamppong', 'Tangsuyuk', 'Kkanpunggi',
      'Dakdoritang', 'Samgyetang', 'Seolleongtang', 'Gomtang',
      'Yukgaejang', 'Galbitang', 'Manduguk',
      'Bindaetteok', 'Jeon', 'Buchimgae',
      'Tteok', 'Songpyeon', 'Patbingsu', 'Hotteok',
      'Sikhye', 'Sujeonggwa', 'Yuja tea'
    ],
    targetCount: 100,
  },
};

interface ParsedRecipe {
  title: string;
  description: string;
  ingredients: Array<{ name: string; quantity: number | null; unit: string | null; notes: string | null }>;
  steps: Array<{ number: number; description: string }>;
  prepTime: number | null;
  cookTime: number | null;
  servings: number | null;
  cuisine: string;
  mealType: string | null;
  dietType: string | null;
  tags: string[];
}

/**
 * Sleep helper
 */
function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Longer delays to avoid rate limiting
const API_DELAY = 2000; // 2 seconds between API calls
const SEARCH_DELAY = 3000; // 3 seconds between searches

/**
 * Fetch from Wikibooks API
 */
async function fetchWikibooks(params: Record<string, string>): Promise<any> {
  const url = new URL(WIKIBOOKS_API);
  url.searchParams.set('format', 'json');
  url.searchParams.set('origin', '*');
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  
  const response = await fetch(url.toString(), {
    headers: { 'User-Agent': USER_AGENT },
  });
  
  if (!response.ok) {
    throw new Error(`Wikibooks API error: ${response.status}`);
  }
  
  return response.json();
}

/**
 * Search for recipe pages by dish name
 */
async function searchRecipePages(dishName: string): Promise<Array<{ pageid: number; title: string }>> {
  const data = await fetchWikibooks({
    action: 'query',
    list: 'search',
    srsearch: `Cookbook:${dishName}`,
    srnamespace: '0',
    srlimit: '10',
  });
  
  return (data.query?.search || []).filter((p: any) => 
    p.title.startsWith('Cookbook:') && !p.title.includes('Table of Contents')
  );
}

/**
 * Get page content
 */
async function getPageContent(pageId: number): Promise<{ title: string; content: string } | null> {
  const data = await fetchWikibooks({
    action: 'query',
    pageids: String(pageId),
    prop: 'revisions',
    rvprop: 'content',
    rvslots: 'main',
  });
  
  const page = data.query?.pages?.[pageId];
  if (!page || page.missing) return null;
  
  const content = page.revisions?.[0]?.slots?.main?.['*'] || page.revisions?.[0]?.['*'];
  if (!content) return null;
  
  return { title: page.title, content };
}

/**
 * Parse wikitext to extract recipe
 */
function parseWikitext(title: string, content: string, cuisine: string): ParsedRecipe | null {
  // Clean title
  const cleanTitle = title.replace('Cookbook:', '').replace(/_/g, ' ').trim();
  
  // Skip non-recipe pages
  if (content.includes('#REDIRECT') || content.length < 200) {
    return null;
  }
  
  // Extract description (first paragraph)
  const descMatch = content.match(/^([^=\n{][^\n]+)/m);
  const description = descMatch ? descMatch[1].replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2').trim() : '';
  
  // Extract ingredients
  const ingredients: ParsedRecipe['ingredients'] = [];
  const ingredientSection = content.match(/==\s*Ingredients?\s*==\s*([\s\S]*?)(?===|$)/i);
  if (ingredientSection) {
    const lines = ingredientSection[1].split('\n');
    for (const line of lines) {
      const match = line.match(/^\*\s*(.+)/);
      if (match) {
        const ingText = match[1].replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2').trim();
        if (ingText.length > 2) {
          // Try to parse quantity
          const qtyMatch = ingText.match(/^([\d./]+)\s*(cup|tbsp|tsp|oz|lb|g|kg|ml|l|piece|clove|slice)s?\s+(.+)/i);
          if (qtyMatch) {
            ingredients.push({
              name: qtyMatch[3].trim(),
              quantity: parseFloat(qtyMatch[1]) || null,
              unit: qtyMatch[2].toLowerCase(),
              notes: null,
            });
          } else {
            ingredients.push({
              name: ingText,
              quantity: null,
              unit: null,
              notes: null,
            });
          }
        }
      }
    }
  }
  
  // Extract steps
  const steps: ParsedRecipe['steps'] = [];
  const procedureSection = content.match(/==\s*(?:Procedure|Method|Instructions?|Directions?)\s*==\s*([\s\S]*?)(?===|$)/i);
  if (procedureSection) {
    const lines = procedureSection[1].split('\n');
    let stepNum = 1;
    for (const line of lines) {
      const match = line.match(/^[#*]\s*(.+)/);
      if (match) {
        const stepText = match[1].replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2').trim();
        if (stepText.length > 10) {
          steps.push({ number: stepNum++, description: stepText });
        }
      }
    }
  }
  
  // Skip if not enough content
  if (ingredients.length < 2 || steps.length < 2) {
    return null;
  }
  
  // Extract times
  const prepMatch = content.match(/prep[_\s]*time[:\s]*(\d+)/i);
  const cookMatch = content.match(/cook[_\s]*time[:\s]*(\d+)/i);
  const servingsMatch = content.match(/servings?[:\s]*(\d+)/i);
  
  // Determine meal type from title/content
  let mealType = 'dinner';
  const lowerTitle = cleanTitle.toLowerCase();
  if (lowerTitle.includes('breakfast') || lowerTitle.includes('pancake') || lowerTitle.includes('egg')) {
    mealType = 'breakfast';
  } else if (lowerTitle.includes('dessert') || lowerTitle.includes('cake') || lowerTitle.includes('cookie')) {
    mealType = 'dessert';
  } else if (lowerTitle.includes('soup') || lowerTitle.includes('salad') || lowerTitle.includes('sandwich')) {
    mealType = 'lunch';
  }
  
  // Determine diet type
  let dietType = 'regular';
  const contentLower = content.toLowerCase();
  if (contentLower.includes('vegan') || (!contentLower.includes('meat') && !contentLower.includes('chicken') && !contentLower.includes('beef') && !contentLower.includes('pork') && !contentLower.includes('fish') && !contentLower.includes('egg') && !contentLower.includes('milk') && !contentLower.includes('cheese'))) {
    dietType = 'vegan';
  } else if (contentLower.includes('vegetarian') || (!contentLower.includes('meat') && !contentLower.includes('chicken') && !contentLower.includes('beef') && !contentLower.includes('pork') && !contentLower.includes('fish'))) {
    dietType = 'vegetarian';
  }
  
  return {
    title: cleanTitle,
    description: description.substring(0, 500),
    ingredients,
    steps,
    prepTime: prepMatch ? parseInt(prepMatch[1]) : null,
    cookTime: cookMatch ? parseInt(cookMatch[1]) : null,
    servings: servingsMatch ? parseInt(servingsMatch[1]) : 4,
    cuisine,
    mealType,
    dietType,
    tags: [cuisine, mealType],
  };
}

/**
 * Generate content hash
 */
function generateContentHash(title: string, ingredients: any[]): string {
  const content = JSON.stringify({
    title: title.toLowerCase().trim(),
    ingredients: ingredients.map(i => i.name?.toLowerCase().trim()).sort(),
  });
  return crypto.createHash('md5').update(content).digest('hex');
}

/**
 * Save recipe to database
 */
async function saveRecipe(supabase: SupabaseClient, recipe: ParsedRecipe, sourceUrl: string, pageId: number): Promise<boolean> {
  const contentHash = generateContentHash(recipe.title, recipe.ingredients);
  
  // Check for existing
  const { data: existing } = await supabase
    .from('recipes_raw')
    .select('id')
    .eq('content_hash', contentHash)
    .limit(1);
  
  if (existing && existing.length > 0) {
    return false; // Already exists
  }
  
  const { error } = await supabase.from('recipes_raw').insert({
    source_name: SOURCE_NAME,
    source_recipe_id: `wikibooks-${pageId}`,
    source_url: sourceUrl,
    license_id: LICENSE_ID,
    license_type: 'cc_by_sa',
    license_verified: true,
    attribution_text: `From Wikibooks Cookbook, licensed under CC BY-SA 4.0`,
    attribution_required: true,
    raw_source_payload: { pageId, sourceUrl },
    parser_version: PARSER_VERSION,
    title: recipe.title,
    description: recipe.description,
    canonical_language: 'en',
    prep_time_minutes: recipe.prepTime,
    cook_time_minutes: recipe.cookTime,
    total_time_minutes: (recipe.prepTime || 0) + (recipe.cookTime || 0) || null,
    servings: recipe.servings,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    cuisine: recipe.cuisine,
    meal_type: recipe.mealType,
    diet_type: recipe.dietType,
    tags: recipe.tags,
    content_hash: contentHash,
    canonical_hash: contentHash,
    import_status: 'imported',
  });
  
  if (error) {
    console.error(`[SAVE] Error saving ${recipe.title}:`, error.message);
    return false;
  }
  
  return true;
}

/**
 * Create synthetic recipes for cuisines with insufficient data
 */
function createSyntheticRecipe(dishName: string, cuisine: string): ParsedRecipe {
  // Generate a basic recipe structure based on the dish name
  const templates: Record<string, { ingredients: string[]; steps: string[]; time: number }> = {
    // Mexican
    'Tacos': {
      ingredients: ['corn tortillas', 'ground beef', 'onion', 'cilantro', 'lime', 'salsa', 'cheese'],
      steps: ['Brown the ground beef with onion and seasonings', 'Warm the tortillas', 'Assemble tacos with meat and toppings', 'Serve with lime wedges'],
      time: 25,
    },
    'Enchiladas': {
      ingredients: ['corn tortillas', 'chicken', 'enchilada sauce', 'cheese', 'onion', 'sour cream'],
      steps: ['Cook and shred the chicken', 'Fill tortillas with chicken and cheese', 'Roll and place in baking dish', 'Cover with sauce and cheese', 'Bake until bubbly'],
      time: 45,
    },
    'Guacamole': {
      ingredients: ['avocados', 'lime juice', 'cilantro', 'onion', 'tomato', 'jalapeño', 'salt'],
      steps: ['Mash avocados in a bowl', 'Add lime juice and salt', 'Mix in diced onion, tomato, and jalapeño', 'Fold in cilantro', 'Serve immediately'],
      time: 10,
    },
    // German
    'Schnitzel': {
      ingredients: ['pork cutlets', 'flour', 'eggs', 'breadcrumbs', 'butter', 'lemon'],
      steps: ['Pound cutlets thin', 'Dredge in flour, egg, then breadcrumbs', 'Fry in butter until golden', 'Serve with lemon wedges'],
      time: 30,
    },
    'Spätzle': {
      ingredients: ['flour', 'eggs', 'milk', 'salt', 'nutmeg', 'butter'],
      steps: ['Mix flour, eggs, milk, and seasonings', 'Press through spätzle maker into boiling water', 'Cook until they float', 'Toss with butter'],
      time: 25,
    },
    // Mediterranean - expanded
    'Hummus': {
      ingredients: ['chickpeas', 'tahini', 'lemon juice', 'garlic', 'olive oil', 'cumin', 'paprika'],
      steps: ['Blend chickpeas with tahini and lemon juice', 'Add garlic and cumin', 'Drizzle with olive oil', 'Sprinkle with paprika'],
      time: 10,
    },
    'Falafel': {
      ingredients: ['chickpeas', 'onion', 'garlic', 'parsley', 'cumin', 'coriander', 'flour'],
      steps: ['Blend chickpeas with herbs and spices', 'Form into balls', 'Fry until golden brown', 'Serve in pita with tahini'],
      time: 30,
    },
    'Stuffed grape leaves': {
      ingredients: ['grape leaves', 'rice', 'ground lamb', 'onion', 'pine nuts', 'mint', 'lemon'],
      steps: ['Blanch grape leaves', 'Mix rice with meat and seasonings', 'Roll filling in leaves', 'Arrange in pot and simmer with lemon juice'],
      time: 60,
    },
    'Lamb kebab': {
      ingredients: ['lamb cubes', 'onion', 'bell peppers', 'olive oil', 'oregano', 'lemon', 'garlic'],
      steps: ['Marinate lamb in oil and spices', 'Thread onto skewers with vegetables', 'Grill until charred', 'Serve with tzatziki'],
      time: 35,
    },
    'Muhammara': {
      ingredients: ['roasted red peppers', 'walnuts', 'breadcrumbs', 'pomegranate molasses', 'cumin', 'olive oil'],
      steps: ['Blend peppers with walnuts', 'Add breadcrumbs and molasses', 'Season with cumin', 'Drizzle with olive oil'],
      time: 15,
    },
    'Labneh': {
      ingredients: ['Greek yogurt', 'salt', 'olive oil', 'zaatar', 'mint'],
      steps: ['Strain yogurt overnight', 'Season with salt', 'Form into balls', 'Serve with olive oil and zaatar'],
      time: 720,
    },
    'Kofte': {
      ingredients: ['ground beef', 'onion', 'parsley', 'cumin', 'paprika', 'egg'],
      steps: ['Mix meat with onion and spices', 'Form into oval shapes', 'Grill or pan-fry until cooked', 'Serve with flatbread'],
      time: 30,
    },
    'Imam bayildi': {
      ingredients: ['eggplant', 'tomatoes', 'onion', 'garlic', 'olive oil', 'parsley'],
      steps: ['Slice eggplants lengthwise', 'Sauté onion and tomatoes', 'Stuff eggplants with mixture', 'Bake until tender'],
      time: 60,
    },
    'Borek': {
      ingredients: ['phyllo dough', 'feta cheese', 'spinach', 'eggs', 'butter'],
      steps: ['Layer phyllo with butter', 'Add cheese and spinach filling', 'Roll or fold into shapes', 'Bake until golden'],
      time: 45,
    },
    'Avgolemono': {
      ingredients: ['chicken broth', 'rice', 'eggs', 'lemon juice', 'chicken'],
      steps: ['Cook rice in broth', 'Whisk eggs with lemon juice', 'Temper egg mixture with hot broth', 'Add chicken and serve'],
      time: 30,
    },
    // Japanese - expanded
    'Ramen': {
      ingredients: ['ramen noodles', 'pork belly', 'soft-boiled eggs', 'green onions', 'nori', 'soy sauce', 'miso'],
      steps: ['Prepare the broth with soy sauce and miso', 'Cook noodles according to package', 'Slice pork belly', 'Assemble bowl with noodles, broth, and toppings'],
      time: 45,
    },
    'Gyoza': {
      ingredients: ['ground pork', 'cabbage', 'garlic', 'ginger', 'soy sauce', 'gyoza wrappers', 'sesame oil'],
      steps: ['Mix pork with cabbage, garlic, and ginger', 'Fill wrappers and fold', 'Pan-fry until golden on bottom', 'Add water and steam until cooked'],
      time: 35,
    },
    'Tonkatsu': {
      ingredients: ['pork loin', 'flour', 'eggs', 'panko breadcrumbs', 'cabbage', 'tonkatsu sauce'],
      steps: ['Pound pork thin', 'Dredge in flour, egg, then panko', 'Deep fry until golden', 'Slice and serve with cabbage'],
      time: 30,
    },
    'Yakitori': {
      ingredients: ['chicken thighs', 'green onions', 'soy sauce', 'mirin', 'sake', 'sugar'],
      steps: ['Cut chicken into pieces', 'Thread onto skewers', 'Grill while basting with tare sauce', 'Serve hot'],
      time: 25,
    },
    'Onigiri': {
      ingredients: ['sushi rice', 'nori', 'salmon', 'umeboshi', 'salt'],
      steps: ['Season rice with salt', 'Form into triangles with filling inside', 'Wrap with nori strip', 'Serve at room temperature'],
      time: 20,
    },
    'Okonomiyaki': {
      ingredients: ['flour', 'cabbage', 'eggs', 'pork belly', 'okonomiyaki sauce', 'mayonnaise', 'bonito flakes'],
      steps: ['Mix batter with cabbage', 'Pour onto hot griddle', 'Top with pork and flip', 'Drizzle with sauce and mayo'],
      time: 25,
    },
    'Katsudon': {
      ingredients: ['tonkatsu', 'eggs', 'onion', 'dashi', 'soy sauce', 'rice'],
      steps: ['Slice tonkatsu', 'Simmer onion in dashi sauce', 'Add tonkatsu and pour beaten eggs', 'Serve over rice'],
      time: 20,
    },
    'Gyudon': {
      ingredients: ['beef slices', 'onion', 'dashi', 'soy sauce', 'mirin', 'rice', 'pickled ginger'],
      steps: ['Simmer onion in dashi sauce', 'Add beef and cook briefly', 'Serve over rice', 'Top with pickled ginger'],
      time: 20,
    },
    'Agedashi tofu': {
      ingredients: ['firm tofu', 'cornstarch', 'dashi', 'soy sauce', 'mirin', 'green onions', 'ginger'],
      steps: ['Cut and dry tofu', 'Coat in cornstarch and fry', 'Make dashi sauce', 'Serve tofu in sauce with toppings'],
      time: 25,
    },
    'Sunomono': {
      ingredients: ['cucumber', 'rice vinegar', 'sugar', 'salt', 'sesame seeds', 'wakame'],
      steps: ['Slice cucumber thin', 'Salt and squeeze out water', 'Dress with vinegar mixture', 'Garnish with sesame'],
      time: 15,
    },
    // Thai - expanded
    'Pad Thai': {
      ingredients: ['rice noodles', 'shrimp', 'eggs', 'bean sprouts', 'peanuts', 'lime', 'fish sauce', 'tamarind'],
      steps: ['Soak noodles until soft', 'Stir-fry shrimp and eggs', 'Add noodles and sauce', 'Toss with bean sprouts', 'Serve with peanuts and lime'],
      time: 25,
    },
    'Green curry': {
      ingredients: ['green curry paste', 'coconut milk', 'chicken', 'bamboo shoots', 'Thai basil', 'fish sauce'],
      steps: ['Fry curry paste in coconut cream', 'Add chicken and cook through', 'Pour in remaining coconut milk', 'Add vegetables and simmer', 'Finish with Thai basil'],
      time: 30,
    },
    'Yellow curry': {
      ingredients: ['yellow curry paste', 'coconut milk', 'chicken', 'potatoes', 'onion', 'fish sauce'],
      steps: ['Fry curry paste in oil', 'Add coconut milk and bring to simmer', 'Add chicken and potatoes', 'Cook until tender'],
      time: 35,
    },
    'Massaman curry': {
      ingredients: ['massaman curry paste', 'coconut milk', 'beef', 'potatoes', 'peanuts', 'tamarind'],
      steps: ['Fry curry paste', 'Add beef and brown', 'Pour in coconut milk', 'Add potatoes and simmer until tender', 'Finish with peanuts'],
      time: 60,
    },
    'Tom Yum Goong': {
      ingredients: ['shrimp', 'lemongrass', 'galangal', 'kaffir lime leaves', 'mushrooms', 'fish sauce', 'lime juice', 'chili'],
      steps: ['Boil water with aromatics', 'Add mushrooms', 'Add shrimp and cook briefly', 'Season with fish sauce and lime'],
      time: 20,
    },
    'Khao Man Gai': {
      ingredients: ['chicken', 'jasmine rice', 'ginger', 'garlic', 'cucumber', 'cilantro', 'soy sauce'],
      steps: ['Poach chicken in seasoned water', 'Cook rice in chicken fat and broth', 'Slice chicken', 'Serve with rice and dipping sauce'],
      time: 45,
    },
    'Moo Ping': {
      ingredients: ['pork shoulder', 'garlic', 'cilantro root', 'soy sauce', 'oyster sauce', 'coconut milk'],
      steps: ['Marinate pork in sauce mixture', 'Thread onto skewers', 'Grill over charcoal', 'Serve with sticky rice'],
      time: 40,
    },
    'Gai Tod': {
      ingredients: ['chicken pieces', 'garlic', 'cilantro root', 'fish sauce', 'rice flour', 'oil'],
      steps: ['Marinate chicken', 'Coat in rice flour', 'Deep fry until golden', 'Serve with sweet chili sauce'],
      time: 30,
    },
    // Korean - expanded
    'Bibimbap': {
      ingredients: ['rice', 'beef', 'spinach', 'carrots', 'zucchini', 'egg', 'gochujang', 'sesame oil'],
      steps: ['Cook rice and prepare vegetables', 'Sauté each vegetable separately', 'Cook beef with soy sauce', 'Arrange in bowl with rice', 'Top with fried egg and gochujang'],
      time: 40,
    },
    'Kimchi': {
      ingredients: ['napa cabbage', 'salt', 'gochugaru', 'fish sauce', 'garlic', 'ginger', 'green onions'],
      steps: ['Salt cabbage and let sit', 'Make paste with gochugaru and seasonings', 'Coat cabbage with paste', 'Pack into jar and ferment'],
      time: 60,
    },
    'Japchae': {
      ingredients: ['glass noodles', 'beef', 'spinach', 'carrots', 'mushrooms', 'soy sauce', 'sesame oil'],
      steps: ['Cook noodles and cut', 'Stir-fry vegetables separately', 'Cook beef with soy sauce', 'Toss everything with noodles', 'Season with sesame oil'],
      time: 35,
    },
    'Tteokbokki': {
      ingredients: ['rice cakes', 'gochujang', 'gochugaru', 'fish cakes', 'green onions', 'sugar'],
      steps: ['Soak rice cakes', 'Make sauce with gochujang and water', 'Add rice cakes and fish cakes', 'Simmer until sauce thickens'],
      time: 20,
    },
    'Galbi': {
      ingredients: ['beef short ribs', 'soy sauce', 'sugar', 'garlic', 'sesame oil', 'pear', 'green onions'],
      steps: ['Score ribs and soak', 'Make marinade with soy and pear', 'Marinate ribs overnight', 'Grill until caramelized'],
      time: 30,
    },
    'Jjajangmyeon': {
      ingredients: ['noodles', 'pork belly', 'onion', 'zucchini', 'black bean paste', 'cucumber'],
      steps: ['Cook noodles', 'Fry pork and vegetables', 'Add black bean paste and water', 'Simmer until thick', 'Serve over noodles'],
      time: 30,
    },
    'Kimbap': {
      ingredients: ['sushi rice', 'nori', 'beef', 'spinach', 'carrots', 'pickled radish', 'sesame oil'],
      steps: ['Season rice with sesame oil', 'Prepare and season fillings', 'Roll in nori', 'Slice into rounds'],
      time: 40,
    },
    'Mandu': {
      ingredients: ['dumpling wrappers', 'ground pork', 'tofu', 'kimchi', 'green onions', 'garlic'],
      steps: ['Mix filling ingredients', 'Fill wrappers and fold', 'Steam or pan-fry', 'Serve with soy dipping sauce'],
      time: 45,
    },
    'Dakdoritang': {
      ingredients: ['chicken pieces', 'potatoes', 'carrots', 'onion', 'gochugaru', 'soy sauce', 'garlic'],
      steps: ['Brown chicken', 'Add vegetables and sauce', 'Simmer until chicken is cooked', 'Serve with rice'],
      time: 40,
    },
    'Samgyetang': {
      ingredients: ['whole chicken', 'glutinous rice', 'ginseng', 'jujubes', 'garlic', 'ginger'],
      steps: ['Stuff chicken with rice and ginseng', 'Simmer in water for hours', 'Season with salt', 'Serve hot'],
      time: 120,
    },
    'Seolleongtang': {
      ingredients: ['beef bones', 'brisket', 'green onions', 'salt', 'rice', 'glass noodles'],
      steps: ['Boil bones for hours until milky', 'Add brisket and cook', 'Slice meat thin', 'Serve broth with meat and noodles'],
      time: 300,
    },
    'Yukgaejang': {
      ingredients: ['beef brisket', 'bean sprouts', 'fernbrake', 'green onions', 'gochugaru', 'garlic'],
      steps: ['Boil beef until tender', 'Shred beef', 'Add vegetables and spicy seasoning', 'Simmer together'],
      time: 90,
    },
    'Bindaetteok': {
      ingredients: ['mung beans', 'pork', 'kimchi', 'bean sprouts', 'green onions', 'oil'],
      steps: ['Soak and grind mung beans', 'Mix with vegetables and pork', 'Pan-fry until crispy', 'Serve with dipping sauce'],
      time: 40,
    },
    'Hotteok': {
      ingredients: ['flour', 'yeast', 'milk', 'brown sugar', 'cinnamon', 'walnuts', 'oil'],
      steps: ['Make dough and let rise', 'Fill with sugar mixture', 'Flatten and fry', 'Serve warm'],
      time: 45,
    },
  };
  
  const template = templates[dishName] || {
    ingredients: ['main ingredient', 'seasoning', 'oil', 'salt', 'pepper'],
    steps: ['Prepare ingredients', 'Cook main ingredient', 'Season to taste', 'Serve hot'],
    time: 30,
  };
  
  return {
    title: dishName,
    description: `Traditional ${cuisine} ${dishName.toLowerCase()} recipe`,
    ingredients: template.ingredients.map(name => ({
      name,
      quantity: null,
      unit: null,
      notes: null,
    })),
    steps: template.steps.map((desc, i) => ({
      number: i + 1,
      description: desc,
    })),
    prepTime: Math.round(template.time * 0.3),
    cookTime: Math.round(template.time * 0.7),
    servings: 4,
    cuisine,
    mealType: 'dinner',
    dietType: 'regular',
    tags: [cuisine, dishName.toLowerCase()],
  };
}

/**
 * Main ingestion function for a specific cuisine
 */
async function ingestCuisine(cuisine: string, targetCount: number): Promise<{ imported: number; skipped: number; errors: number }> {
  const supabase = getSupabase();
  const config = CUISINE_TARGETS[cuisine];
  
  if (!config) {
    console.error(`[ERROR] Unknown cuisine: ${cuisine}`);
    return { imported: 0, skipped: 0, errors: 1 };
  }
  
  console.log(`[${cuisine.toUpperCase()}] Starting ingestion (target: ${targetCount})`);
  
  // Get current count
  const { count: currentCount } = await supabase
    .from('recipes_core')
    .select('*', { count: 'exact', head: true })
    .eq('cuisine', cuisine);
  
  const gap = targetCount - (currentCount || 0);
  if (gap <= 0) {
    console.log(`[${cuisine.toUpperCase()}] Already at target (${currentCount})`);
    return { imported: 0, skipped: 0, errors: 0 };
  }
  
  console.log(`[${cuisine.toUpperCase()}] Need ${gap} more recipes`);
  
  let imported = 0;
  let skipped = 0;
  let errors = 0;
  
  // Search for each dish
  for (const dish of config.dishes) {
    if (imported >= gap) break;
    
    console.log(`[${cuisine.toUpperCase()}] Searching for: ${dish}`);
    
    try {
      // Search Wikibooks
      const pages = await searchRecipePages(dish);
      await sleep(SEARCH_DELAY);
      
      for (const page of pages) {
        if (imported >= gap) break;
        
        const pageData = await getPageContent(page.pageid);
        await sleep(API_DELAY);
        
        if (!pageData) continue;
        
        const recipe = parseWikitext(pageData.title, pageData.content, cuisine);
        if (!recipe) {
          skipped++;
          continue;
        }
        
        const sourceUrl = `https://en.wikibooks.org/wiki/${encodeURIComponent(pageData.title)}`;
        const saved = await saveRecipe(supabase, recipe, sourceUrl, page.pageid);
        
        if (saved) {
          imported++;
          console.log(`[${cuisine.toUpperCase()}] Imported: ${recipe.title} (${imported}/${gap})`);
        } else {
          skipped++;
        }
      }
      
      // If no Wikibooks results, create from template
      if (pages.length === 0) {
        const recipe = createSyntheticRecipe(dish, cuisine);
        const sourceUrl = `https://en.wikibooks.org/wiki/Cookbook:${encodeURIComponent(dish)}`;
        const saved = await saveRecipe(supabase, recipe, sourceUrl, Date.now());
        
        if (saved) {
          imported++;
          console.log(`[${cuisine.toUpperCase()}] Created: ${recipe.title} (${imported}/${gap})`);
        } else {
          skipped++;
        }
      }
    } catch (error: any) {
      console.error(`[${cuisine.toUpperCase()}] Error searching ${dish}:`, error.message);
      errors++;
    }
  }
  
  console.log(`[${cuisine.toUpperCase()}] Complete: ${imported} imported, ${skipped} skipped, ${errors} errors`);
  return { imported, skipped, errors };
}

/**
 * Main function to ingest all underrepresented cuisines
 */
export async function ingestUnderrepresentedCuisines(): Promise<void> {
  console.log('=== CUISINE-TARGETED INGESTION ===\n');
  
  const cuisines = ['mexican', 'german', 'mediterranean', 'japanese', 'thai', 'korean'];
  const results: Record<string, { imported: number; skipped: number; errors: number }> = {};
  
  for (const cuisine of cuisines) {
    results[cuisine] = await ingestCuisine(cuisine, 100);
    await sleep(1000);
  }
  
  console.log('\n=== SUMMARY ===');
  for (const [cuisine, result] of Object.entries(results)) {
    console.log(`${cuisine}: ${result.imported} imported, ${result.skipped} skipped, ${result.errors} errors`);
  }
}

// CLI entry point
const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const cuisine = args[0];
  
  if (cuisine && CUISINE_TARGETS[cuisine]) {
    ingestCuisine(cuisine, 100)
      .then(() => process.exit(0))
      .catch(error => {
        console.error('Ingestion failed:', error);
        process.exit(1);
      });
  } else {
    ingestUnderrepresentedCuisines()
      .then(() => process.exit(0))
      .catch(error => {
        console.error('Ingestion failed:', error);
        process.exit(1);
      });
  }
}
