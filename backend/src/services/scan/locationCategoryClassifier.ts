/**
 * Location & Category Classifier for HOLO Scan
 * 
 * Classifies products into the exact Home page taxonomy:
 * - Location: Fridge | Freezer | Pantry | Long-term
 * - Category: Valid category for that location (exact chip names)
 * 
 * Uses comprehensive product taxonomy with 1000+ keywords covering
 * all common home food storage items.
 */

import type { Location, Category } from '../../types/addItemSchemas.js';
import { CategoryByLocation } from '../../types/addItemSchemas.js';
import { classifyByTaxonomy } from './productTaxonomy.js';

type ClassificationResult = {
  location: Location;
  category: Category;
  confLoc: number;
  confCat: number;
};

/**
 * Normalize string for matching
 */
function norm(s: string): string {
  return (s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Classify product location and category based on name and text evidence
 * 
 * Uses comprehensive taxonomy with 1000+ keywords, with fallback to
 * legacy rules for edge cases.
 */
export function classifyLocationCategory(input: { name: string; text: string }): ClassificationResult {
  const n = norm(input.name);
  const t = norm(input.text);
  const combined = `${n} ${t}`;
  
  // ============================================================
  // STEP 1: Try comprehensive taxonomy first
  // ============================================================
  const taxonomyResult = classifyByTaxonomy(combined);
  if (taxonomyResult && taxonomyResult.confidence >= 0.7) {
    return {
      location: taxonomyResult.location,
      category: taxonomyResult.category,
      confLoc: taxonomyResult.confidence,
      confCat: taxonomyResult.confidence * 0.95,
    };
  }
  
  // ============================================================
  // STEP 2: Fallback to legacy keyword rules for low-confidence cases
  // ============================================================
  const has = (keywords: string[]) => keywords.some(x => combined.includes(x));
  
  // ============================================================
  // FREEZER DETECTION (most specific - check first)
  // ============================================================
  
  if (has(['frozen', 'ice cream', 'морозиво', 'заморож', 'лід'])) {
    // Ice cream, gelato, sorbet → Desserts
    if (has(['ice cream', 'sorbet', 'gelato', 'морозиво'])) {
      return { location: 'Freezer', category: 'Desserts', confLoc: 0.9, confCat: 0.85 };
    }
    
    // Smoothie, berries, ice cubes → Ice & Smoothies
    if (has(['smoothie', 'berries', 'ice cube', 'смузі', 'ягоди', 'кубики льоду'])) {
      return { location: 'Freezer', category: 'Ice & Smoothies', confLoc: 0.88, confCat: 0.82 };
    }
    
    // Frozen protein
    if (has(['chicken', 'beef', 'fish', 'salmon', 'shrimp', 'tofu', 'protein', 'курка', 'яловичина', 'риба', 'лосось', 'креветки'])) {
      return { location: 'Freezer', category: 'Frozen Protein', confLoc: 0.88, confCat: 0.8 };
    }
    
    // Frozen vegetables
    if (has(['broccoli', 'spinach', 'peas', 'corn', 'vegetable', 'броколі', 'шпинат', 'горох', 'кукурудза', 'овочі'])) {
      return { location: 'Freezer', category: 'Frozen Veggies', confLoc: 0.88, confCat: 0.8 };
    }
    
    // Default frozen → Ready Meals
    return { location: 'Freezer', category: 'Ready Meals', confLoc: 0.8, confCat: 0.7 };
  }
  
  // ============================================================
  // SWEETS & SNACKS - Check BEFORE dairy (brand names like "Milka" contain "milk")
  // ============================================================
  
  // Known chocolate/candy brands (check first to avoid false matches)
  if (has(['milka', 'lindt', 'ferrero', 'kinder', 'nutella', 'oreo', 'snickers', 'mars', 'twix', 
           'bounty', 'kitkat', 'kit kat', 'toblerone', 'raffaello', 'ritter sport', 'cadbury',
           'hershey', 'reese', 'maltesers', 'm&m', 'skittles', 'haribo', 'trolli', 'gummy',
           'roshen', 'корона', 'рошен', 'світоч', 'svitoch', 'avk'])) {
    return { location: 'Fridge', category: 'Sweets & Snacks', confLoc: 0.9, confCat: 0.92 };
  }
  
  // Chocolate products (check before dairy)
  if (has(['chocolate', 'шоколад', 'candy bar', 'цукерк'])) {
    return { location: 'Fridge', category: 'Sweets & Snacks', confLoc: 0.85, confCat: 0.88 };
  }
  
  // ============================================================
  // FRIDGE DETECTION
  // ============================================================
  
  // Dairy & Eggs (high confidence) - Exclude brand names that contain "milk" but aren't dairy
  const isDairyProduct = has(['milk', 'yogurt', 'yoghurt', 'cheese', 'kefir', 'butter', 'egg', 'cream', 'sour cream',
           'молоко', 'йогурт', 'сир', 'кефір', 'масло', 'яйц', 'вершки', 'сметана',
           'кефир', 'сыр', 'творог', 'ряженка', 'сливки',
           'mleko', 'jogurt', 'ser', 'jajko', 'śmietana', 'twaróg',
           'milch', 'joghurt', 'käse', 'ei', 'sahne', 'quark',
           'leche', 'yogur', 'queso', 'huevo', 'nata',
           'latte', 'formaggio', 'burro', 'uovo', 'panna',
           'lait', 'yaourt', 'fromage', 'beurre', 'oeuf', 'crème',
           'lapte', 'iaurt', 'brânză', 'branza', 'unt', 'smântână', 'smantana',
           'pienas', 'jogurtas', 'sūris', 'suris', 'sviestas', 'kiaušin', 'grietinė', 'grietine', 'varškė', 'varške', 'kefyras']);
  const isNotDairy = has(['milka', 'chocolate', 'candy', 'шоколад', 'цукерк']);
  
  if (isDairyProduct && !isNotDairy) {
    return { location: 'Fridge', category: 'Dairy & Eggs', confLoc: 0.9, confCat: 0.88 };
  }
  
  // Meat, Fish & Protein
  if (has(['chicken', 'beef', 'pork', 'fish', 'salmon', 'tuna', 'shrimp', 'tofu', 'protein', 'meat', 'steak', 'ham', 'bacon', 'sausage', 'veal', 'lamb', 'turkey', 'duck',
           'курка', 'курятин', 'яловичина', 'свинина', 'риба', 'лосось', 'тунець', 'креветки', 'тофу', 'м\'ясо', 'стейк', 'шинка', 'бекон', 'ковбаса', 'ковбаси', 'телятин', 'баранин', 'індичк', 'качк', 'фарш', 'сосиск', 'морепродукт',
           'мясо', 'говядин', 'курица', 'рыба', 'колбас', 'ветчина', 'сосиск',
           'mięso', 'kurczak', 'wołowin', 'wieprzow', 'ryba', 'kiełbas', 'szynka',
           'fleisch', 'hähnchen', 'hühnchen', 'fisch', 'lachs', 'wurst', 'schinken',
           'carne', 'pollo', 'cerdo', 'pescado', 'salmón', 'jamón', 'chorizo',
           'manzo', 'maiale', 'pesce', 'salmone', 'prosciutto', 'salsiccia',
           'viande', 'poulet', 'boeuf', 'porc', 'poisson', 'saumon', 'jambon',
           'pui', 'pește', 'carne', 'somon', 'șuncă', 'cârnați',
           'vištiena', 'jautiena', 'kiauliena', 'žuvis', 'lašiša', 'kumpis', 'dešra'])) {
    return { location: 'Fridge', category: 'Meat, Fish & Protein', confLoc: 0.85, confCat: 0.82 };
  }
  
  // Vegetables & Fruits
  if (has(['apple', 'banana', 'orange', 'berry', 'tomato', 'cucumber', 'lettuce', 'spinach', 'vegetable', 'fruit', 'carrot', 'pepper', 'onion', 'broccoli', 'avocado', 'lemon', 'grape', 'celery',
           'яблуко', 'яблука', 'банан', 'апельсин', 'ягод', 'помідор', 'помідори', 'огірок', 'огірки', 'салат', 'шпинат', 'овоч', 'фрукт', 'морква', 'перець', 'цибуля', 'броколі', 'авокадо', 'лимон', 'виноград', 'селера', 'картопл', 'капуст', 'груш', 'слив', 'персик', 'вишн', 'малин',
           'помидор', 'огурец', 'морковь', 'картошка', 'овощи', 'фрукты', 'яблоко',
           'pomidor', 'ogorek', 'marchew', 'ziemniak', 'warzywa', 'owoce', 'jabłko',
           'tomate', 'gurke', 'karotte', 'kartoffel', 'gemüse', 'obst', 'apfel',
           'pepino', 'zanahoria', 'patata', 'verdura', 'fruta', 'manzana',
           'pomodoro', 'cetriolo', 'carota', 'patata', 'verdura', 'frutta', 'mela',
           'concombre', 'carotte', 'pomme de terre', 'légume', 'fruit', 'pomme',
           'roșie', 'castravete', 'morcov', 'cartof', 'legume', 'fructe', 'măr',
           'pomidoras', 'agurkas', 'morka', 'bulvė', 'daržovės', 'vaisiai', 'obuolys'])) {
    return { location: 'Fridge', category: 'Vegetables & Fruits', confLoc: 0.8, confCat: 0.78 };
  }
  
  // Grains & Bakery (fresh bread in fridge)
  if (has(['bread', 'bun', 'croissant', 'bagel', 'хліб', 'булка', 'круасан', 'бейгл',
           'хлеб', 'батон', 'chleb', 'bułka', 'brot', 'brötchen', 'pan', 'pane', 'pain', 'pâine', 'paine', 'duona'])) {
    return { location: 'Fridge', category: 'Grains & Bakery', confLoc: 0.65, confCat: 0.7 };
  }
  
  // Ready Meals & Leftovers
  if (has(['leftover', 'ready meal', 'meal prep', 'cooked', 'залишки', 'готова страва', 'приготовлен',
           'остатки', 'готовая еда', 'resztki', 'reste', 'sobras', 'avanzi', 'restes', 'resturi', 'likučiai'])) {
    return { location: 'Fridge', category: 'Ready Meals & Leftovers', confLoc: 0.75, confCat: 0.75 };
  }
  
  // Sweets & Snacks (remaining items - cookies, cake, chips, etc.)
  if (has(['cookie', 'cake', 'snack', 'chips', 'candy', 'wafer', 'biscuit', 'donut', 'doughnut', 'muffin',
           'печиво', 'торт', 'тістечк', 'снек', 'чіпси', 'цукерки', 'вафл', 'бісквіт', 'пончик', 'еклер', 'мафін', 'капкейк',
           'конфет', 'czekolada', 'ciastko', 'chipsy', 'schokolade', 'kuchen', 'keks',
           'tarta', 'galleta', 'cioccolato', 'biscott', 'chocolat', 'gâteau',
           'ciocolată', 'ciocolata', 'šokoladas', 'saldain'])) {
    return { location: 'Fridge', category: 'Sweets & Snacks', confLoc: 0.75, confCat: 0.82 };
  }
  
  // Fats & Oils (refrigerated oils)
  if (has(['olive oil', 'avocado oil', 'coconut oil', 'оливкова олія', 'кокосова олія'])) {
    return { location: 'Fridge', category: 'Fats & Oils', confLoc: 0.55, confCat: 0.75 };
  }
  
  // ============================================================
  // PANTRY DETECTION
  // ============================================================
  
  // Grains & Pasta
  if (has(['pasta', 'rice', 'oats', 'buckwheat', 'grain', 'noodles', 'quinoa', 'couscous',
           'макарон', 'рис', 'вівсянка', 'гречка', 'крупа', 'локшина', 'кіноа', 'кускус',
           'овсянк', 'хлопья', 'ryż', 'kasza', 'makaron', 'płatki',
           'reis', 'nudeln', 'haferflock', 'müsli', 'arroz', 'avena', 'cereales',
           'riso', 'farro', 'riz', 'pâtes', 'avoine', 'orez', 'paste',
           'ryžiai', 'grikiai', 'makaronai', 'dribsniai'])) {
    return { location: 'Pantry', category: 'Grains & Pasta', confLoc: 0.9, confCat: 0.85 };
  }
  
  // Legumes & Beans
  if (has(['beans', 'lentils', 'chickpeas', 'legumes', 'peas', 'квасоля', 'сочевиця', 'нут', 'бобов', 'горох',
           'фасоль', 'чечевица', 'fasola', 'soczewica', 'ciecierzyca', 'groch',
           'bohne', 'linse', 'kichererbse', 'judía', 'lenteja', 'garbanzo',
           'fagioli', 'lenticchi', 'ceci', 'haricot', 'lentille', 'pois chiche',
           'fasole', 'linte', 'năut', 'pupelė', 'lęšiai', 'avinžirniai'])) {
    return { location: 'Pantry', category: 'Legumes & Beans', confLoc: 0.9, confCat: 0.85 };
  }
  
  // Spices & Seasonings
  if (has(['spice', 'salt', 'pepper', 'seasoning', 'paprika', 'cinnamon', 'oregano', 'basil', 'cumin',
           'спеці', 'сіль', 'перець', 'приправ', 'паприка', 'кориця', 'орегано', 'базилік', 'кмин',
           'соль', 'специи', 'корица', 'sól', 'pieprz', 'przyprawa', 'cynamon',
           'salz', 'pfeffer', 'gewürz', 'zimt', 'sal', 'pimienta', 'especias', 'canela',
           'sale', 'pepe', 'spezie', 'cannella', 'sel', 'poivre', 'épice', 'cannelle',
           'sare', 'piper', 'condiment', 'druska', 'pipirai', 'prieskon'])) {
    return { location: 'Pantry', category: 'Spices & Seasonings', confLoc: 0.9, confCat: 0.86 };
  }
  
  // Baking Essentials (CHECK BEFORE Drinks to prevent cocoa/sugar from going to Drinks)
  if (has(['flour', 'baking powder', 'baking soda', 'yeast', 'vanilla', 'sugar',
           'борошно', 'мука', 'розпушувач', 'сода', 'дріжджі', 'ваніль', 'цукор',
           'сахар', 'дрожжи', 'mąka', 'cukier', 'drożdże',
           'mehl', 'zucker', 'hefe', 'backpulv', 'harina', 'azúcar', 'levadura',
           'farina', 'zucchero', 'lievito', 'farine', 'sucre', 'levure',
           'făină', 'faina', 'zahăr', 'zahar', 'drojdie', 'miltai', 'cukrus', 'mielės'])) {
    return { location: 'Pantry', category: 'Baking Essentials', confLoc: 0.88, confCat: 0.84 };
  }
  
  // Canned Goods & Jars
  if (has(['canned', 'can ', 'jar', 'tomato sauce', 'tuna can', 'pickles jar', 'консерв', 'банка', 'томатн', 'соус',
           'тушёнк', 'шпроты', 'konserw', 'puszka', 'konserve', 'dose',
           'conserva', 'lata', 'scatola', 'boîte', 'conservă', 'cutie', 'konservai', 'skardinė'])) {
    return { location: 'Pantry', category: 'Canned Goods & Jars', confLoc: 0.88, confCat: 0.84 };
  }
  
  // Drinks (tea, coffee - dry goods in pantry)
  if (has(['tea bag', 'coffee bean', 'ground coffee', 'instant coffee', 'espresso bean', 'чай пакет', 'кава зерн', 'мелена кава', 'розчинна кава',
           'herbata', 'kawa', 'tee', 'kaffee', 'café', 'té', 'caffè', 'tè', 'thé', 'ceai', 'cafea', 'arbata', 'kava'])) {
    return { location: 'Pantry', category: 'Drinks', confLoc: 0.9, confCat: 0.88 };
  }
  
  // Oils & Sauces
  if (has(['sauce', 'ketchup', 'mayo', 'mayonnaise', 'soy sauce', 'vinegar', 'oil', 'mustard',
           'соус', 'кетчуп', 'майонез', 'соєвий', 'оцет', 'олія', 'гірчиця',
           'горчица', 'уксус', 'sos', 'majonez', 'musztarda', 'ocet', 'olej',
           'soße', 'senf', 'essig', 'öl', 'salsa', 'mostaza', 'vinagre', 'aceite',
           'maionese', 'senape', 'aceto', 'olio', 'moutarde', 'vinaigre', 'huile',
           'muștar', 'oțet', 'ulei', 'padažas', 'kečupas', 'majonezas', 'actas', 'aliejus'])) {
    return { location: 'Pantry', category: 'Oils & Sauces', confLoc: 0.85, confCat: 0.82 };
  }
  
  // ============================================================
  // LONG-TERM DETECTION
  // ============================================================
  
  // Bulk Storage
  if (has(['bulk', 'big bag', 'sack', '25kg', '50kg', 'мішок', 'оптов',
           'мешок', 'worek', 'großpackung', 'saco', 'sacco', 'sac', 'maišas'])) {
    return { location: 'Long-term', category: 'Bulk Storage', confLoc: 0.8, confCat: 0.78 };
  }
  
  // Ferments & Pickles
  if (has(['ferment', 'kimchi', 'sauerkraut', 'pickles', 'fermented', 'ферментов', 'кімчі', 'квашена капуста', 'солоні огірки', 'мариновані',
           'квашеная капуста', 'маринованные', 'kiszona kapusta', 'ogórek kiszony',
           'essiggurke', 'chucrut', 'encurtid', 'sottacet', 'choucroute',
           'murătur', 'varză murată', 'raugint'])) {
    return { location: 'Long-term', category: 'Ferments & Pickles', confLoc: 0.8, confCat: 0.8 };
  }
  
  // Preserves
  if (has(['jam', 'preserve', 'marmalade', 'honey', 'варення', 'джем', 'мармелад', 'мед',
           'варенье', 'мёд', 'dżem', 'miód', 'marmelade', 'honig', 'konfitüre',
           'mermelada', 'miel', 'marmellata', 'miele', 'confiture',
           'gem', 'dulceață', 'miere', 'džemas', 'medus'])) {
    return { location: 'Long-term', category: 'Preserves', confLoc: 0.78, confCat: 0.8 };
  }
  
  // Emergency Shelf
  if (has(['emergency', 'ration', 'survival', 'екстрений', 'раціон',
           'тушёнка', 'сухой паёк', 'racja', 'notvorrat', 'avarinės'])) {
    return { location: 'Long-term', category: 'Emergency Shelf', confLoc: 0.78, confCat: 0.78 };
  }
  
  // ============================================================
  // DRINKS (all drinks go to Pantry/Drinks per taxonomy)
  // ============================================================
  
  // Juice, soda, ready-to-drink beverages -> Pantry/Drinks
  if (has(['juice', 'soda', 'cola', 'sprite', 'fanta', 'pepsi', 'lemonade', 'smoothie', 'energy drink', 'sports drink',
           'сік', 'газован', 'кола', 'лимонад', 'смузі', 'енергетик',
           'сок', 'газировка', 'морс', 'sok', 'napój gazowany', 'lemoniada',
           'saft', 'limonade', 'zumo', 'refresco', 'succo', 'bibita',
           'jus', 'boisson', 'suc', 'băutură', 'sultys', 'gėrimas'])) {
    return { location: 'Pantry', category: 'Drinks', confLoc: 0.85, confCat: 0.85 };
  }
  
  // Tea (loose or bags) and coffee (ground or beans) and cocoa -> Pantry/Drinks
  if (has(['tea', 'coffee', 'espresso', 'matcha', 'cocoa', 'dark roast', 'medium roast',
           'чай', 'кава', 'еспресо', 'матча', 'какао',
           'кофе', 'herbata', 'kawa', 'tee', 'kaffee', 'café', 'té', 'caffè', 'tè',
           'thé', 'ceai', 'cafea', 'arbata', 'kakava'])) {
    return { location: 'Pantry', category: 'Drinks', confLoc: 0.88, confCat: 0.85 };
  }
  
  // Water and other beverages -> Pantry/Drinks
  if (has(['water', 'mineral water', 'sparkling water', 'drink', 'beverage', 'вода', 'мінеральна', 'газована вода', 'напій',
           'wasser', 'agua', 'acqua', 'eau', 'apă', 'vanduo'])) {
    return { location: 'Pantry', category: 'Drinks', confLoc: 0.75, confCat: 0.75 };
  }
  
  // ============================================================
  // DEFAULT FALLBACK
  // ============================================================
  
  // Use taxonomy result if available (even low confidence), otherwise hard fallback
  if (taxonomyResult) {
    return {
      location: taxonomyResult.location,
      category: taxonomyResult.category,
      confLoc: taxonomyResult.confidence,
      confCat: taxonomyResult.confidence * 0.9,
    };
  }
  
  return { location: 'Pantry', category: 'Canned Goods & Jars', confLoc: 0.45, confCat: 0.4 };
}

/**
 * Get classification with validation
 * Ensures category is valid for location, repairs if needed
 */
export function classifyWithValidation(input: { name: string; text: string }): ClassificationResult {
  const result = classifyLocationCategory(input);
  
  // Validate that category belongs to location
  const allowedCategories = CategoryByLocation[result.location] as readonly string[];
  if (!allowedCategories.includes(result.category)) {
    // Use first category of the location as fallback
    const fallbackCategory = allowedCategories[0] as Category;
    console.warn(`[Classifier] Category "${result.category}" invalid for location "${result.location}", using "${fallbackCategory}"`);
    return {
      ...result,
      category: fallbackCategory,
      confCat: result.confCat * 0.5, // Reduce confidence for repair
    };
  }
  
  return result;
}

/**
 * Classify product with AI-extracted data
 */
export function classifyFromAiExtraction(data: {
  name: string;
  brand?: string;
  evidenceText?: string[];
  isRefrigerated?: boolean;
  isFrozen?: boolean;
}): ClassificationResult {
  // Build combined text from all evidence
  const combinedText = [
    data.name,
    data.brand || '',
    ...(data.evidenceText || []),
  ].join(' ');
  
  // Override for explicit frozen/refrigerated hints
  if (data.isFrozen) {
    const result = classifyLocationCategory({ name: data.name, text: 'frozen ' + combinedText });
    if (result.location !== 'Freezer') {
      // Force freezer location
      const freezerCategories = CategoryByLocation['Freezer'] as readonly string[];
      return {
        location: 'Freezer',
        category: freezerCategories[0] as Category,
        confLoc: 0.9,
        confCat: 0.7,
      };
    }
    return result;
  }
  
  return classifyWithValidation({ name: data.name, text: combinedText });
}

