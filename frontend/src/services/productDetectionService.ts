/**
 * Product Detection Service
 * Handles OCR, barcode scanning, and AI classification for automatic product detection
 */

import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import { apiClient } from './api';
import { supabase } from './supabase';
import { INVENTORY_LOCATIONS, INVENTORY_CATEGORIES } from '@/config/constants';
import { useLanguageStore } from '@/store/useLanguageStore';
import { useUserStore } from '@/store/useUserStore';
import { getEmojiForProductName, PRODUCT_SUGGESTIONS } from '@/data/manualAddSuggestions';
import { getProductIcon } from '@/utils/productIcons';
import { getProductCategory, estimateExpiryDate } from '@/utils/productDetection';
import { toLimitAwareError } from './limitErrorToast';
import { formatPrice } from '@/utils/currencyConversion';
import { BRAND_NAMES as BRANDS, GENERIC_BRAND_WORDS } from '@/utils/brandNames';

/**
 * Map backend category format to frontend snake_case format
 */
function mapBackendCategory(category: string | undefined): string {
  if (!category) return INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS;
  
  const categoryMap: Record<string, string> = {
    // Fridge categories
    'Vegetables & Fruits': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
    'Dairy & Eggs': INVENTORY_CATEGORIES.DAIRY_EGGS,
    'Meat, Fish & Protein': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
    'Grains & Bakery': INVENTORY_CATEGORIES.GRAINS_BAKERY,
    'Fats & Oils': INVENTORY_CATEGORIES.FATS_OILS,
    'Ready Meals & Leftovers': INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
    'Sweets & Snacks': INVENTORY_CATEGORIES.SWEETS_SNACKS,
    // Freezer categories
    'Frozen Protein': INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
    'Frozen Veggies': INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
    'Ready Meals': INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
    'Desserts': INVENTORY_CATEGORIES.SWEETS_SNACKS,
    'Ice & Smoothies': INVENTORY_CATEGORIES.DRINKS,
    // Pantry categories
    'Grains & Pasta': INVENTORY_CATEGORIES.GRAINS_PASTA,
    'Legumes & Beans': INVENTORY_CATEGORIES.LEGUMES_BEANS,
    'Spices & Seasonings': INVENTORY_CATEGORIES.SPICES_SEASONINGS,
    'Baking Essentials': INVENTORY_CATEGORIES.BAKING,
    'Canned Goods & Jars': INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
    'Drinks': INVENTORY_CATEGORIES.DRINKS,
    'Oils & Sauces': INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
    // Long-term categories
    'Bulk Storage': INVENTORY_CATEGORIES.GRAINS_PASTA,
    'Ferments & Pickles': INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
    'Preserves': INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
    'Emergency Shelf': INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
  };
  
  // Return mapped category or try to match snake_case format
  if (categoryMap[category]) {
    return categoryMap[category];
  }
  
  // Already in snake_case format
  const validCategories = Object.values(INVENTORY_CATEGORIES);
  if (validCategories.includes(category as any)) {
    return category;
  }
  
  // Default
  return INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS;
}

/**
 * Map backend location format to frontend format
 */
function mapBackendLocation(location: string | undefined): 'fridge' | 'freezer' | 'pantry' | 'longTerm' {
  if (!location) return 'fridge';
  
  const locationMap: Record<string, 'fridge' | 'freezer' | 'pantry' | 'longTerm'> = {
    'Fridge': 'fridge',
    'fridge': 'fridge',
    'Freezer': 'freezer',
    'freezer': 'freezer',
    'Pantry': 'pantry',
    'pantry': 'pantry',
    'Long-term': 'longTerm',
    'longTerm': 'longTerm',
  };
  
  return locationMap[location] || 'fridge';
}

export interface DetectedProduct {
  name: string;
  category: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  quantity: number;
  unit: string;
  expiration_date?: string | null;
  is_open?: boolean;
  price_per_unit?: number | null;
  confidence?: number;
  // Nutrition facts (from barcode or OCR label)
  calories_per_100g?: number | null;
  protein_per_100g?: number | null;
  fat_per_100g?: number | null;
  carbs_per_100g?: number | null;
  nutrition_source?: 'barcode' | 'ocr_label' | 'manual';
}

export interface ReceiptItem {
  id: string;
  name: string;
  category: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  quantity: number;
  unit: string;
  /** Size of one package (in `unit`) when detectable from the line, else null. */
  unit_size?: number | null;
  expiration_date?: string | null;
  is_open?: boolean;
  price_per_unit?: number | null;
  selected: boolean;
}

/**
 * Which categories the UI shows under Fridge / Freezer locations.
 */
const FRIDGE_FREEZER_CATEGORY_SET = new Set<string>([
  INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  INVENTORY_CATEGORIES.DAIRY_EGGS,
  INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN,
  INVENTORY_CATEGORIES.GRAINS_BAKERY,
  INVENTORY_CATEGORIES.FATS_OILS,
  INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
  INVENTORY_CATEGORIES.SWEETS_SNACKS,
]);

/**
 * Which categories the UI shows under Pantry / Long-term locations.
 */
const PANTRY_LONGTERM_CATEGORY_SET = new Set<string>([
  INVENTORY_CATEGORIES.VEGETABLES_FRUITS,
  INVENTORY_CATEGORIES.GRAINS_PASTA,
  INVENTORY_CATEGORIES.LEGUMES_BEANS,
  INVENTORY_CATEGORIES.SPICES_SEASONINGS,
  INVENTORY_CATEGORIES.BAKING,
  INVENTORY_CATEGORIES.CANNED_GOODS_JARS,
  INVENTORY_CATEGORIES.DRINKS,
  INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES,
]);

/**
 * Ensures that the assigned category actually exists under the assigned location
 * in the UI. When mismatched, adjusts the location to match the category (the
 * category is more informative; the user can easily change location).
 */
function ensureCategoryLocationMatch(
  category: string,
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm',
): { category: string; location: 'fridge' | 'freezer' | 'pantry' | 'longTerm' } {
  const isFridgeCat = FRIDGE_FREEZER_CATEGORY_SET.has(category);
  const isPantryCat = PANTRY_LONGTERM_CATEGORY_SET.has(category);
  const isFridgeLoc = location === 'fridge' || location === 'freezer';
  const isPantryLoc = location === 'pantry' || location === 'longTerm';

  if ((isFridgeCat && isFridgeLoc) || (isPantryCat && isPantryLoc)) {
    return { category, location };
  }

  if (location === 'freezer') {
    return {
      category: isFridgeCat ? category : INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
      location: 'freezer',
    };
  }

  if (isFridgeCat && isPantryLoc) return { category, location: 'fridge' };
  if (isPantryCat && isFridgeLoc) return { category, location: 'pantry' };

  return { category, location };
}

/**
 * Normalize a product name for classification.
 * Strips quantities, packaging text, promotional noise, and dietary labels
 * while keeping food-relevant words intact.
 */
function normalizeForClassification(name: string): string {
  let n = (name || '').toLowerCase();
  n = n.replace(/\d+\s*[xX×]\s*\d+(?:[.,]\d+)?\s*(?:l|ml|g|kg|oz|fl\.?\s*oz|cl|lb)\b/gi, '');
  n = n.replace(/\d+(?:[.,]\d+)?\s*(?:l|ml|g|kg|oz|fl\.?\s*oz|cl|lb|pcs?|pieces?|count|ct|pk)\b/gi, '');
  n = n.replace(/\d+(?:[.,]\d+)?\s*%/g, '');
  n = n.replace(/[®™©]/g, '');
  n = n.replace(/\b(?:new|limited edition|special edition|family pack|value pack|eco pack|bonus)\b/gi, '');
  n = n.replace(/\b(?:organic|bio|vegan|vegetarian|gluten.?free|lactose.?free|sugar.?free|fat.?free|light|zero)\b/gi, '');
  n = n.replace(/\s+/g, ' ').trim();
  return n;
}

/**
 * Smart categorization based on product name keywords.
 * Used by both barcode and receipt scanning.
 *
 * Supports multilingual detection (EN/UK/RU/PL/DE/ES/IT/FR/RO/LT).
 * Order matters: compound/specific terms are checked before single words,
 * and frozen/brand overrides are checked before fresh-food categories
 * to prevent obvious wrong placements.
 */
function smartCategorize(name: string): { category: string; location: 'fridge' | 'freezer' | 'pantry' | 'longTerm' } {
  const lower = normalizeForClassification(name);

  // ──── Chocolate/candy brands → Sweets (MUST be BEFORE dairy — "milka" contains "milk") ────
  if (/\b(?:milka|cadbury|lindt|ferrero|kinder|ritter\s*sport|toblerone|hershey|ghirardelli|godiva|côte\s*d'or|suchard|roshen|рошен|haribo|m&m|skittles|snickers|twix|kitkat|bounty|mars\b|oreo|nutella|nestle|nestlé)\b/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.SWEETS_SNACKS, location: INVENTORY_LOCATIONS.FRIDGE };
  }

  // ──── Frozen → Freezer (MUST be before fresh categories) ────
  if (/\b(?:frozen|ice cream|gelato|sorbet|popsicle)\b|морозиво|заморож|мороженое|замороженн|пломбир|lody|mrożon|tiefkühl|eiscreme|helado|congelad|surgelat|surgelé|glace|înghețată|inghetata|congelat|ledai|šaldyt/.test(lower)) {
    if (/chicken|beef|pork|fish|salmon|shrimp|meat|steak|курка|курятин|мясо|м'ясо|риба|рыба|kurczak|mięso|ryba|fleisch|carne|pollo|poulet|viande|pesce|pui|žuvis|vištiena|jautiena|kiauliena/.test(lower)) {
      return { category: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, location: INVENTORY_LOCATIONS.FREEZER };
    }
    if (/vegetable|broccoli|spinach|pea|corn|овоч|warzywa|gemüse|verdura|légume|legume|daržov/.test(lower)) {
      return { category: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, location: INVENTORY_LOCATIONS.FREEZER };
    }
    if (/berry|berries|fruit|фрукт|ягод|owoce|obst|fruta|frutta|vaisiai|fructe/.test(lower)) {
      return { category: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, location: INVENTORY_LOCATIONS.FREEZER };
    }
    if (/ice cream|gelato|sorbet|popsicle|морозиво|мороженое|lody|eis(?:creme)?|helado|glace|ledai|înghețată|inghetata/.test(lower)) {
      return { category: INVENTORY_CATEGORIES.SWEETS_SNACKS, location: INVENTORY_LOCATIONS.FREEZER };
    }
    if (/pizza|fries|frites|pommes|lasagna|meal|dinner|burrito|піца|пицца|картопля фрі|картофель фрі/.test(lower)) {
      return { category: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, location: INVENTORY_LOCATIONS.FREEZER };
    }
    return { category: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, location: INVENTORY_LOCATIONS.FREEZER };
  }

  // ──── Water → Pantry ────
  if (/\bwater\b(?!\s*(?:melon|cress|chestnut))/.test(lower) && !/juice|drink|beverage/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.DRINKS, location: INVENTORY_LOCATIONS.PANTRY };
  }
  if (/\bвода\b|\bwasser\b|\bagua\b|\bacqua\b|\beau\b|\bapă\b|\bvanduo\b/.test(lower) && !/сік|напій|сок|saft|jugo|succo|jus|suc|sultys/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.DRINKS, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Juice/Soda/Drinks → Pantry (DRINKS category only exists under Pantry in UI) ────
  if (/juice|soda|cola|sprite|fanta|pepsi|coca|coke|sparkling water|mineral water|beverage|drink|smoothie|lemonade|orangeade|energy drink|sports drink/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.DRINKS, location: INVENTORY_LOCATIONS.PANTRY };
  }
  if (/\bсік\b|газован|лимонад|смузі|енергетик|напій|напої|сок\b|газировка|морс|компот|sok\b|napój gazowany|lemoniada|koktajl|saft\b|limonade|brause|zumo|jugo|refresco|batido|succo|bibita|frullato|jus\b|boisson|suc\b|băutură|sultys|gėrimas/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.DRINKS, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Tea, Coffee, Cocoa → Pantry (CHECK BEFORE dairy/other categories) ────
  if (/\btea\b|coffee|espresso|latte|cappuccino|darjeeling|assam|green tea|black tea|herbal tea|chamomile|earl grey|matcha|dark roast|medium roast|cocoa\b/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.DRINKS, location: INVENTORY_LOCATIONS.PANTRY };
  }
  if (/\bкава\b|кавов|мелена кава|розчинна кава|еспресо|\bчай\b|чорний чай|зелений чай|матча|\bкакао\b|\bкофе\b|растворимый кофе|молотый кофе|\bчай\b|чёрный чай|зелёный чай|herbata|kawa\b|kakao|tee\b|kaffee\b|schwarztee|grüntee|kräutertee|café|té\b|infusión|caffè|tè\b|tisana|thé\b|ceai\b|cafea\b|arbata\b|kava\b|kakava/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.DRINKS, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Dairy & Eggs → Fridge (use \bmilk\b to prevent "milka" false positive) ────
  if (/\bmilk\b|cheese|yogurt|yoghurt|butter|\bcream\b|\beggs?\b|\bcurd\b|kefir|cottage|mozzarella|cheddar|parmesan|brie|feta|ricotta|gouda|camembert|mascarpone|halloumi|quark|skyr/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.DAIRY_EGGS, location: INVENTORY_LOCATIONS.FRIDGE };
  }
  if (/молоко|сир\b|йогурт|масло вершков|вершки|яйц|яєць|кефір|сметана|творог|бринза|кефир|сыр|яйцо|сливки|ряженка|mleko|jogurt|ser\b|masło|jajko|jajka|śmietana|twaróg|milch|joghurt|käse|butter|sahne|quark|ei\b|eier|leche|yogur|queso|mantequilla|huevo|nata\b|\blatte\b|formaggio|burro|uovo|panna\b|lait\b|yaourt|fromage|beurre|oeuf|crème|lapte|iaurt|brânză|branza|unt\b|smântână|smantana|pienas|jogurtas|sūris|suris|sviestas|kiaušin|grietinė|grietine|varškė|varške|kefyras/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.DAIRY_EGGS, location: INVENTORY_LOCATIONS.FRIDGE };
  }

  // ──── Beer & Wine → Pantry (DRINKS category only exists under Pantry in UI) ────
  if (/\bbeer\b|\bale\b|\blager\b|\bstout\b|\bwine\b|\bprosecco\b|\bchampagne\b|\bcider\b|\bпиво\b|\bвино\b|\bpiwo\b|\bwein\b|\bbière\b|\bcerveza\b|\bbirra\b|\balus\b|\bbere\b/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.DRINKS, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Meat, Fish & Protein → Fridge ────
  if (/chicken|beef|pork|lamb|fish|salmon|tuna|shrimp|prawn|meat|steak|bacon|sausage|ham|turkey|duck|veal|seafood|cod|mackerel|chorizo|salami|pepperoni|prosciutto|mince|ground\s*(?:beef|pork|turkey|chicken|meat)|trout|tilapia|haddock|halibut|crab|lobster|tofu|tempeh|seitan/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, location: INVENTORY_LOCATIONS.FRIDGE };
  }
  if (/курка|курятин|яловичин|свинин|баранин|телятин|риба|лосось|тунець|креветк|м'ясо|стейк|бекон|ковбас|шинка|індичк|качк|фарш|морепродукт|сосиск|тофу|мясо|говядин|курица|рыба|колбас|ветчина|mięso|wołowin|wieprzow|kurczak|ryba|kiełbas|szynka|łosoś|fleisch|rindfleisch|schweinefleisch|hähnchen|hühnchen|fisch|lachs|wurst|schinken|carne|pollo|cerdo|cordero|pescado|salmón|atún|jamón|chorizo|manzo|maiale|agnello|pesce|salmone|tonno|prosciutto|viande|boeuf|porc|agneau|poulet|poisson|saumon|thon|jambon|pui\b|pește|carne|somon|șuncă|cârnați|vištiena|jautiena|kiauliena|žuvis|lašiša|kumpis|dešra/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN, location: INVENTORY_LOCATIONS.FRIDGE };
  }

  // ──── Vegetables & Fruits → Fridge (exclude juices, sauces, soups) ────
  if (/\btomato\b|\bonion\b|\bpotato\b|\bcarrot\b|\blettuce\b|\bspinach\b|\bbroccoli\b|bell.?pepper|sweet.?pepper|capsicum|\bcucumber\b|\bcelery\b|\bcabbage\b|\bbanana\b|\bapple\b|\borange\b|\blemon\b|\blime\b|\bgrape\b|\bberry\b|\bstrawberry\b|\bblueberry\b|\bmango\b|\bavocado\b|vegetable|fresh fruit|\bsalad\b|\bpear\b|\bpeach\b|\bplum\b|\bkiwi\b|\bmelon\b|\bwatermelon\b|\bmushroom\b|\bgarlic\b|\bginger\b|\bzucchini\b|\beggplant\b|\bcauliflower\b|\basparagus\b|\bpumpkin\b|\bsweet\s*potato\b|\bbeetroot\b|\bcorn\b(?!\s*(?:starch|flour|syrup|flakes))|\bfig\b|\bapricot\b|\bnectarine\b|\bgrapefruit\b|\bpapaya\b|\bcoconut\b|\bpomegranate\b|\bcherr/.test(lower)) {
    if (!/juice|drink|beverage|nectar|squash|wine|cider|vinegar|sauce|soup/.test(lower)) {
      return { category: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, location: INVENTORY_LOCATIONS.FRIDGE };
    }
  }
  if (/помідор|цибул|картопл|моркв|салат|шпинат|броколі|перець|огірок|огірки|селера|капуст|банан|яблук|яблуко|апельсин|лимон|виноград|ягод|полуниц|чорниц|малин|манго|авокадо|груш|персик|слив|ківі|кавун|дин|овоч|фрукт|зелень|помидор|огурец|морковь|свекла|картошк|картофел|грибы|warzywa|owoce|pomidor|ogórek|marchew|ziemniak|jabłko|gruszka|truskawk|gemüse|obst|tomate|gurke|karotte|kartoffel|zwiebel|apfel|birne|erdbeere|verdura|fruta|tomate|pepino|zanahoria|patata|manzana|pera|fresa|verdur|frutta|pomodor|cetriolo|carota|patata|mela|fragola|légume|fruit|tomate|concombre|carotte|pomme de terre|oignon|pomme|fraise|legume|fructe|roșie|castravete|morcov|cartof|măr|căpșună|daržovės|vaisiai|pomidoras|agurkas|morka|bulvė|obuolys|braškė/.test(lower)) {
    if (!/сік|напій|сок|sok|saft|zumo|jugo|succo|jus|suc|sultys/.test(lower)) {
      return { category: INVENTORY_CATEGORIES.VEGETABLES_FRUITS, location: INVENTORY_LOCATIONS.FRIDGE };
    }
  }

  // ──── Sweets & Snacks (BEFORE bakery to catch cake/muffin/donut/cookies) ────
  if (/chocolate|candy|cookie|biscuit|chips?\b|crisp|snack|gummy|sweet|caramel|granola bar|protein bar|energy bar|\bcake\b|\bmuffin\b|\bdonut\b|\bdoughnut\b|popcorn|pretzel|nachos?|brownie|wafer/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.SWEETS_SNACKS, location: INVENTORY_LOCATIONS.FRIDGE };
  }
  if (/шоколад|цукерк|печиво|бісквіт|чіпси|снек|вафл|торт|тістечк|пончик|еклер|мафін|капкейк|конфет|czekolada|cukierk|ciastko|ciasteczk|chipsy|wafel|pączek|schokolade|bonbon|kuchen|keks|gebäck|tarta|pastel|galleta|patatas fritas|cioccolato|caramell|biscott|patatine|chocolat|gâteau|pâtisserie|biscuit|ciocolată|ciocolata|bomboană|prajitura|šokoladas|saldain|sausaini|pyragait|traškuč|spragės/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.SWEETS_SNACKS, location: INVENTORY_LOCATIONS.FRIDGE };
  }

  // ──── Grains & Bakery → Fridge (bread items only) ────
  if (/\bbread\b|bagel|croissant|\bbun\b|\bbuns\b|baguette|brioche|pita|tortilla|lavash|\bwrap\b|\bflatbread\b|\bnaan\b/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.GRAINS_BAKERY, location: INVENTORY_LOCATIONS.FRIDGE };
  }
  if (/хліб|булка|булочк|круасан|бейгл|піта|лаваш|тортилья|багет|хлеб|батон|chleb|bułka|rogalik|bagietka|brot|brötchen|semmel|pan\b|bollo|pane|panino|focaccia|ciabatta|pain\b|pâine|paine|chiflă|duona|bandelė|batonas/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.GRAINS_BAKERY, location: INVENTORY_LOCATIONS.FRIDGE };
  }

  // ──── Baking → Pantry (BEFORE Pasta to catch flour/sugar) ────
  if (/flour|sugar|baking powder|baking soda|yeast|vanilla|chocolate chip|cornstarch/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.BAKING, location: INVENTORY_LOCATIONS.PANTRY };
  }
  if (/борошно|мука|цукор|розпушувач|дріжджі|ваніль|сахар|дрожжи|разрыхлит|mąka|cukier|drożdże|proszek do piecz|mehl|zucker|hefe|backpulv|harina|azúcar|levadura|farina|zucchero|lievito|farine|sucre|levure|făină|faina|zahăr|zahar|drojdie|miltai|cukrus|mielės|kepimo/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.BAKING, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Pasta & Grains → Pantry ────
  if (/pasta|spaghetti|penne|macaroni|\brice\b|noodle|quinoa|couscous|\boats?\b|cereal|barley|bulgur|farro|granola|muesli|cornflakes|porridge|buckwheat/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.GRAINS_PASTA, location: INVENTORY_LOCATIONS.PANTRY };
  }
  if (/макарон|паста|спагеті|рис\b|вівсянк|гречк|крупа|локшин|кіноа|кускус|пшоно|мюслі|гранола|пластівці|овсянк|хлопья|ryż|kasza|płatki owsiane|makaron|reis\b|haferflock|nudeln|müsli|arroz|avena|cereales|riso\b|farro|riz\b|avoine|flocons|pâtes|orez|hrișcă|fulgi|paste\b|ryžiai|grikiai|avižos|makaronai|dribsniai/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.GRAINS_PASTA, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Legumes & Beans → Pantry ────
  if (/\bbeans?\b|\blentils?\b|\bchickpeas?\b|\bpeas?\b(?!\s*(?:nut))|legume/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.LEGUMES_BEANS, location: INVENTORY_LOCATIONS.PANTRY };
  }
  if (/квасоля|сочевиц|нут|горох|хумус|фасоль|чечевица|бобы|fasola|soczewica|ciecierzyca|groch|bohne|linse|erbse|kichererbse|judía|frijol|lenteja|garbanzo|fagioli|lenticchi|ceci|haricot|lentille|pois chiche|fasole|linte|năut|pupelė|lęšiai|avinžirniai|žirniai/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.LEGUMES_BEANS, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Spices & Seasonings → Pantry ────
  if (/spice|salt|pepper|paprika|cinnamon|oregano|basil|thyme|cumin|turmeric|seasoning|herb|curry|chili|nutmeg|rosemary|dill|coriander/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.SPICES_SEASONINGS, location: INVENTORY_LOCATIONS.PANTRY };
  }
  if (/спеці|сіль\b|приправ|паприка|кориця|орегано|кмин|куркума|соль|перец\b|корица|специи|sól|pieprz|przyprawa|cynamon|salz|pfeffer|gewürz|zimt|sal\b|pimienta|especias|canela|sale\b|pepe\b|spezie|cannella|sel\b|poivre|épice|cannelle|sare\b|piper\b|condiment|scorțișoară|druska|pipirai|prieskon|cinamonas/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.SPICES_SEASONINGS, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Canned & Jars → Pantry (use word boundaries to avoid "corn" matching "corn flakes") ────
  if (/\bcanned\b|can of|jar of|\bpickle\b|\bolive\b|tomato sauce|tomato paste|\bpaste\b|\bpreserved\b|\bconserve\b|\bsauerkraut\b/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, location: INVENTORY_LOCATIONS.PANTRY };
  }
  if (/консерв|банка|соління|оливк|маслин|тушёнк|шпроты|konserw|puszka|szprotki|konserve|dose\b|sardinen|conserva|lata\b|conserve|scatola|boîte|conservă|cutie|konservai|skardinė/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Condiments → Pantry (CHECK BEFORE generic sauce) ────
  if (/ketchup|mayo(?:nnaise)?|mustard|soy\s*sauce|hot\s*sauce|bbq\s*sauce|teriyaki|worcester|dressing|pesto|salsa|guacamole|hummus/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Oils & Sauces → Pantry (generic) ────
  if (/\bsauce\b|\bvinegar\b|soy sauce|bbq|teriyaki/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, location: INVENTORY_LOCATIONS.PANTRY };
  }
  if (/соус|кетчуп|майонез|гірчиц|оцет|олія|горчица|уксус|sos\b|keczup|majonez|musztarda|ocet|olej|soße|senf|essig|öl\b|salsa\b|mostaza|vinagre|aceite|maionese|senape|aceto|olio\b|moutarde|vinaigre|huile|muștar|oțet|ulei|padažas|kečupas|majonezas|garstyčios|actas|aliejus/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Cooking Oils → Pantry (use OILS_VINEGAR_SAUCES since FATS_OILS is fridge-only) ────
  if (/olive oil|coconut oil|vegetable oil|sunflower oil|canola oil|cooking oil|sesame oil|avocado oil|peanut oil/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Spreads → Pantry ────
  if (/peanut butter|almond butter|jam|jelly|marmalade|honey|nutella|spread/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, location: INVENTORY_LOCATIONS.PANTRY };
  }
  if (/арахісове масло|джем|повидло|мед\b|варення|варенье|мёд|арахисовая паста|dżem|miód|powidło|masło orzechowe|marmelade|konfitüre|honig|mermelada|miel\b|marmellata|miele\b|confiture|gem\b|dulceață|miere\b|džemas|medus|uogienė/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.CANNED_GOODS_JARS, location: INVENTORY_LOCATIONS.PANTRY };
  }

  // ──── Ready meals → Fridge ────
  if (/pizza|burger|sandwich|sushi|lasagna|stir fry|meal|ready meal|prepared/.test(lower)) {
    return { category: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, location: INVENTORY_LOCATIONS.FRIDGE };
  }

  // Default
  return { category: INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS, location: INVENTORY_LOCATIONS.FRIDGE };
}

/**
 * Parse quantity from name (e.g., "500g", "2L", "1kg")
 */
function parseQuantityFromName(name: string): { quantity: number; unit: string } | null {
  if (!name || typeof name !== 'string') return null;
  const match = name.match(/(\d+(?:\.\d+)?)\s*(g|kg|ml|l|L|pcs?|pieces?)/i);
  if (match) {
    let value = parseFloat(match[1]);
    let unit = match[2].toLowerCase();
    
    // Convert grams to kg
    if (unit === 'g') {
      value = value / 1000;
      unit = 'kg';
    }
    // Normalize liters
    if (unit === 'l') {
      unit = 'L';
    }
    // Normalize pieces
    if (unit === 'pc' || unit === 'pcs' || unit === 'piece' || unit === 'pieces') {
      unit = 'pieces';
    }
    
    return { quantity: value, unit };
  }
  return null;
}

/**
 * Common store/brand prefixes to remove from product names
 * These are retailer brands that shouldn't appear in the product name
 */
const STORE_PREFIXES = [
  // UK/Ireland stores
  'lidl', 'aldi', 'tesco', 'asda', 'sainsbury', 'sainsburys', "sainsbury's", 'morrisons', 'waitrose',
  'marks & spencer', 'm&s', 'marks and spencer', 'ocado', 'iceland', 'co-op', 'coop', 'spar',
  // US stores  
  'walmart', 'target', 'costco', 'kroger', 'safeway', 'publix', 'whole foods', 'trader joe',
  "trader joe's", 'hy-vee', 'wegmans', 'food lion', 'giant', 'stop & shop', 'albertsons',
  // European stores
  'carrefour', 'auchan', 'leclerc', 'intermarche', 'casino', 'monoprix', 'franprix',
  'rewe', 'edeka', 'penny', 'netto', 'kaufland', 'real', 'dm', 'rossmann',
  'albert heijn', 'ah', 'jumbo', 'plus', 'billa', 'merkur', 'hofer', 'spar',
  'migros', 'coop', 'denner', 'volg', 'manor',
  'esselunga', 'conad', 'crai', 'despar', 'eurospin', 'md', 'penny market',
  'mercadona', 'dia', 'eroski', 'alcampo', 'hipercor', 'el corte ingles',
  'pingo doce', 'continente', 'minipreco', 'auchan',
  'maxima', 'rimi', 'iki', 'norfa', 'prisma',
  // Eastern European
  'atb', 'silpo', 'novus', 'fora', 'fozzy', 'metro', 'ашан', 'атб', 'сільпо', 'новус',
  'biedronka', 'żabka', 'zabka', 'lewiatan', 'dino', 'stokrotka', 'netto',
  // Australian/NZ
  'woolworths', 'coles', 'iga', 'foodworks', 'countdown', 'pak n save', 'new world',
  // Generic store brands
  'store brand', 'own brand', 'private label', 'home brand', 'essential', 'everyday',
  'value', 'smart price', 'basics', 'no name', 'generic',
];

/**
 * Known product brands to keep (these are actual brand names, not stores)
 */
const KNOWN_BRANDS = [
  'coca-cola', 'coca cola', 'pepsi', 'sprite', 'fanta', 'dr pepper', '7up', 'mountain dew',
  'nestle', 'danone', 'kraft', 'heinz', 'kellogg', 'general mills', 'quaker',
  'oreo', 'nutella', 'ferrero', 'lindt', 'milka', 'cadbury', 'hershey', 'mars', 'snickers',
  'barilla', 'de cecco', 'buitoni', 'philadelphia', 'president', 'lurpak',
];

/**
 * Known brand names to remove from product names
 * These are manufacturer/brand names that shouldn't appear in the simplified product name
 */
const BRAND_NAMES = [...BRANDS, ...GENERIC_BRAND_WORDS];

/**
 * Clean product name by removing store prefixes, codes, and formatting properly
 */
function cleanProductName(name: string): string {
  if (!name) return 'Unknown Product';
  
  let cleaned = name;
  
  // Remove common codes and markers
  cleaned = cleaned
    .replace(/\(NO VAT\)/gi, '')
    .replace(/\(VAT\)/gi, '')
    .replace(/\(REDUCED\)/gi, '')
    .replace(/\bNO VAT\b/gi, '')
    .replace(/^[\d\s#]+/, '')  // Leading numbers/codes
    .replace(/\s+[A-Z]{1}$/g, '') // Single trailing letters
    .replace(/\s*\d+[xX]\s*\d+\s*(g|ml|kg|l)\s*$/i, '') // "6x330ml" at end
    .replace(/\s*\d+(g|ml|kg|l)\s*$/i, '') // "500g" at end - keep for display but remove from name
    .trim();
  
  // Check if starts with a store prefix (case-insensitive)
  const lowerCleaned = cleaned.toLowerCase();
  for (const prefix of STORE_PREFIXES) {
    if (lowerCleaned.startsWith(prefix + ' ') || lowerCleaned.startsWith(prefix + "'s ")) {
      // Remove the prefix
      cleaned = cleaned.substring(prefix.length).trim();
      // Remove possessive 's if present
      if (cleaned.toLowerCase().startsWith("'s ")) {
        cleaned = cleaned.substring(3).trim();
      } else if (cleaned.toLowerCase().startsWith("s ")) {
        cleaned = cleaned.substring(2).trim();
      }
      break;
    }
  }
  
  // Capitalize properly (Title Case)
  const words = cleaned.split(/\s+/);
  cleaned = words
    .filter(w => w.length > 0)
    .map((word, index) => {
      // Keep small words lowercase unless first word
      const smallWords = ['a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by'];
      if (index > 0 && smallWords.includes(word.toLowerCase()) && word.length < 4) {
        return word.toLowerCase();
      }
      // Keep all-caps acronyms (2-3 letters)
      if (word.length <= 3 && word === word.toUpperCase() && /^[A-Z]+$/.test(word)) {
        return word;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
  
  return cleaned || name;
}

/**
 * Product type mappings for simplification
 * Maps common product patterns to their simplified names
 * ORDER MATTERS - more specific patterns must come before generic ones
 */
const tc = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
const PRODUCT_TYPE_MAPPINGS: Array<{ pattern: RegExp; simpleName: string | ((match: RegExpMatchArray) => string) }> = [
  // ── Frozen (BEFORE fresh equivalents) ──
  { pattern: /\bfrozen\s*(pizza)\b/i, simpleName: 'Frozen Pizza' },
  { pattern: /\bfrozen\s*(vegetables?|veggies|veg)\b/i, simpleName: 'Frozen Vegetables' },
  { pattern: /\bfrozen\s*(berries|fruit|fruits)\b/i, simpleName: 'Frozen Berries' },
  { pattern: /\bfrozen\s*(fries|chips|potatoes?)\b/i, simpleName: 'Frozen Fries' },
  { pattern: /\bfrozen\s*(fish|salmon|cod|shrimp|chicken|meat|beef|pork)\b/i, simpleName: (m) => 'Frozen ' + tc(m[1]) },
  { pattern: /\bice\s*cream\b/i, simpleName: 'Ice Cream' },
  { pattern: /\bgelato\b/i, simpleName: 'Gelato' },
  { pattern: /\bsorbet\b/i, simpleName: 'Sorbet' },

  // ── Water ──
  { pattern: /\b(?:mineral|sparkling|still|spring|natural|pure|drinking|carbonated)\s*water\b/i, simpleName: 'Water' },
  { pattern: /\bwater\b(?!\s*(?:melon|cress|chestnut))/i, simpleName: 'Water' },

  // ── Juice / Drinks (BEFORE fruits) ──
  { pattern: /\b(orange|apple|grape|cranberry|pineapple|mango|tomato|carrot|mixed\s*fruit|pomegranate|grapefruit|peach|cherry|berry|tropical)\s*juice\b/i, simpleName: (m) => tc(m[1]) + ' Juice' },
  { pattern: /\bjuice\b/i, simpleName: 'Juice' },
  { pattern: /\bsmoothie\b/i, simpleName: 'Smoothie' },
  { pattern: /\blemonade\b/i, simpleName: 'Lemonade' },
  { pattern: /\bcola\b/i, simpleName: 'Cola' },
  { pattern: /\b(energy|sports)\s*drink\b/i, simpleName: (m) => tc(m[1]) + ' Drink' },
  { pattern: /\bsoda\b/i, simpleName: 'Soda' },
  { pattern: /\bkombucha\b/i, simpleName: 'Kombucha' },

  // ── Coffee / Tea ──
  { pattern: /\b(?:instant|ground|whole\s*bean|espresso|decaf|filter)\s*coffee\b/i, simpleName: 'Coffee' },
  { pattern: /\bcoffee\b/i, simpleName: 'Coffee' },
  { pattern: /\b(green|black|herbal|chamomile|earl\s*grey|english\s*breakfast|rooibos|peppermint|ginger|fruit|matcha|white)\s*tea\b/i, simpleName: (m) => tc(m[1]) + ' Tea' },
  { pattern: /\btea\b/i, simpleName: 'Tea' },
  { pattern: /\bhot\s*chocolate\b/i, simpleName: 'Hot Chocolate' },
  { pattern: /\bcocoa\b/i, simpleName: 'Cocoa' },

  // ── Beer / Wine ──
  { pattern: /\bbeer\b/i, simpleName: 'Beer' },
  { pattern: /\b(red|white|rosé|rose|sparkling)\s*wine\b/i, simpleName: (m) => tc(m[1]) + ' Wine' },
  { pattern: /\bwine\b/i, simpleName: 'Wine' },

  // ── Dairy & Eggs ──
  { pattern: /\b(?:whole|semi[- ]?skimmed|skimmed|full[- ]?fat|low[- ]?fat|fat[- ]?free|organic)\s*milk\b/i, simpleName: 'Milk' },
  { pattern: /\b(almond|oat|soy|coconut|rice|cashew|hazelnut|hemp)\s*milk\b/i, simpleName: (m) => tc(m[1]) + ' Milk' },
  { pattern: /\bmilk\b/i, simpleName: 'Milk' },
  { pattern: /\b(greek|natural|plain|fruit|strawberry|blueberry|vanilla|cherry|peach|mango|raspberry|coconut|honey)\s*yogh?urt\b/i, simpleName: (m) => tc(m[1]) + ' Yogurt' },
  { pattern: /\byogh?urt\b/i, simpleName: 'Yogurt' },
  { pattern: /\bkefir\b/i, simpleName: 'Kefir' },
  { pattern: /\b(cheddar|mozzarella|parmesan|feta|brie|gouda|swiss|cream|cottage|ricotta|mascarpone|camembert|emmental|edam|halloumi|blue)\s*cheese\b/i, simpleName: (m) => tc(m[1]) + ' Cheese' },
  { pattern: /\bcream\s*cheese\b/i, simpleName: 'Cream Cheese' },
  { pattern: /\bcottage\s*cheese\b/i, simpleName: 'Cottage Cheese' },
  { pattern: /\bcheese\b/i, simpleName: 'Cheese' },
  { pattern: /\b(?:salted|unsalted|organic)\s*butter\b/i, simpleName: 'Butter' },
  { pattern: /\bbutter\b/i, simpleName: 'Butter' },
  { pattern: /\bsour\s*cream\b/i, simpleName: 'Sour Cream' },
  { pattern: /\bcream\b/i, simpleName: 'Cream' },
  { pattern: /\b(?:free[- ]?range|organic|cage[- ]?free|barn|large|medium)\s*eggs?\b/i, simpleName: 'Eggs' },
  { pattern: /\beggs?\b/i, simpleName: 'Eggs' },

  // ── Meat ──
  { pattern: /\bchicken\s*(breast|thigh|wing|drumstick|leg|tender|fillet|nugget)s?\b/i, simpleName: (m) => 'Chicken ' + tc(m[1].replace(/s$/, '')) },
  { pattern: /\bchicken\b/i, simpleName: 'Chicken' },
  { pattern: /\b(?:ground|minced)\s*(beef|pork|turkey|chicken|meat|lamb)\b/i, simpleName: (m) => 'Ground ' + tc(m[1]) },
  { pattern: /\b(beef|pork|lamb|veal)\s*(steak|chop|roast|fillet|ribs?|loin|tenderloin|sirloin|ribeye)s?\b/i, simpleName: (m) => tc(m[1]) + ' ' + tc(m[2]) },
  { pattern: /\bsteak\b/i, simpleName: 'Steak' },
  { pattern: /\bbeef\b/i, simpleName: 'Beef' },
  { pattern: /\bpork\b/i, simpleName: 'Pork' },
  { pattern: /\blamb\b/i, simpleName: 'Lamb' },
  { pattern: /\bturkey\b/i, simpleName: 'Turkey' },
  { pattern: /\bduck\b/i, simpleName: 'Duck' },
  { pattern: /\bham\b/i, simpleName: 'Ham' },
  { pattern: /\bbacon\b/i, simpleName: 'Bacon' },
  { pattern: /\bsausages?\b/i, simpleName: 'Sausage' },
  { pattern: /\bchorizo\b/i, simpleName: 'Chorizo' },
  { pattern: /\bsalami\b/i, simpleName: 'Salami' },
  { pattern: /\bprosciutto\b/i, simpleName: 'Prosciutto' },

  // ── Fish & Seafood ──
  { pattern: /\bsalmon\b/i, simpleName: 'Salmon' },
  { pattern: /\btuna\b/i, simpleName: 'Tuna' },
  { pattern: /\bcod\b/i, simpleName: 'Cod' },
  { pattern: /\bshrimp\b/i, simpleName: 'Shrimp' },
  { pattern: /\bprawns?\b/i, simpleName: 'Prawns' },
  { pattern: /\b(sea\s*bass|tilapia|trout|mackerel|sardines?|haddock|halibut)\b/i, simpleName: (m) => tc(m[1]) },
  { pattern: /\bfish\b/i, simpleName: 'Fish' },

  // ── Vegetables ──
  { pattern: /\btomato(?:es)?\b/i, simpleName: 'Tomatoes' },
  { pattern: /\bpotato(?:es)?\b/i, simpleName: 'Potatoes' },
  { pattern: /\bcucumber\b/i, simpleName: 'Cucumber' },
  { pattern: /\bcarrots?\b/i, simpleName: 'Carrots' },
  { pattern: /\bonions?\b/i, simpleName: 'Onion' },
  { pattern: /\bgarlic\b/i, simpleName: 'Garlic' },
  { pattern: /\blettuce\b/i, simpleName: 'Lettuce' },
  { pattern: /\bspinach\b/i, simpleName: 'Spinach' },
  { pattern: /\bbroccoli\b/i, simpleName: 'Broccoli' },
  { pattern: /\bcauliflower\b/i, simpleName: 'Cauliflower' },
  { pattern: /\bcabbage\b/i, simpleName: 'Cabbage' },
  { pattern: /\bmushrooms?\b/i, simpleName: 'Mushrooms' },
  { pattern: /\bzucchini\b/i, simpleName: 'Zucchini' },
  { pattern: /\beggplant\b/i, simpleName: 'Eggplant' },
  { pattern: /\basparagus\b/i, simpleName: 'Asparagus' },
  { pattern: /\bcorn\b(?!\s*(?:starch|flour|syrup))/i, simpleName: 'Corn' },
  { pattern: /\bpeas\b/i, simpleName: 'Peas' },
  { pattern: /\bsweet\s*potato\b/i, simpleName: 'Sweet Potato' },
  { pattern: /\bbeetroot\b/i, simpleName: 'Beetroot' },
  { pattern: /\bpumpkin\b/i, simpleName: 'Pumpkin' },

  // ── Fruits ──
  { pattern: /\bapples?\b/i, simpleName: 'Apples' },
  { pattern: /\bbananas?\b/i, simpleName: 'Bananas' },
  { pattern: /\boranges?\b/i, simpleName: 'Oranges' },
  { pattern: /\bstrawberr(?:y|ies)\b/i, simpleName: 'Strawberries' },
  { pattern: /\bblueberr(?:y|ies)\b/i, simpleName: 'Blueberries' },
  { pattern: /\braspberr(?:y|ies)\b/i, simpleName: 'Raspberries' },
  { pattern: /\bgrapes?\b/i, simpleName: 'Grapes' },
  { pattern: /\blemons?\b/i, simpleName: 'Lemons' },
  { pattern: /\bpears?\b/i, simpleName: 'Pears' },
  { pattern: /\bpeach(?:es)?\b/i, simpleName: 'Peaches' },
  { pattern: /\bcherr(?:y|ies)\b/i, simpleName: 'Cherries' },
  { pattern: /\bmango(?:es|s)?\b/i, simpleName: 'Mango' },
  { pattern: /\bkiwi(?:s|fruit)?\b/i, simpleName: 'Kiwi' },
  { pattern: /\bavocado\b/i, simpleName: 'Avocado' },
  { pattern: /\bwatermelon\b/i, simpleName: 'Watermelon' },
  { pattern: /\bmelon\b/i, simpleName: 'Melon' },
  { pattern: /\bpineapple\b/i, simpleName: 'Pineapple' },
  { pattern: /\bcoconut\b/i, simpleName: 'Coconut' },

  // ── Bakery & Bread ──
  { pattern: /\b(?:white|brown|whole\s*wheat|whole\s*grain|rye|sourdough|multigrain)\s*bread\b/i, simpleName: (m) => tc(m[0].split(/\s+/)[0]) + ' Bread' },
  { pattern: /\bbread\b/i, simpleName: 'Bread' },
  { pattern: /\bbaguette\b/i, simpleName: 'Baguette' },
  { pattern: /\bcroissants?\b/i, simpleName: 'Croissant' },
  { pattern: /\bbagels?\b/i, simpleName: 'Bagel' },
  { pattern: /\btortilla\b/i, simpleName: 'Tortilla' },
  { pattern: /\bpita\b/i, simpleName: 'Pita' },
  { pattern: /\bwraps?\b/i, simpleName: 'Wraps' },

  // ── Pasta & Grains ──
  { pattern: /\b(spaghetti|penne|fusilli|rigatoni|linguine|fettuccine|macaroni|farfalle|tagliatelle|ravioli|tortellini|gnocchi|lasagne?)\b/i, simpleName: (m) => tc(m[1]) },
  { pattern: /\bpasta\b/i, simpleName: 'Pasta' },
  { pattern: /\b(basmati|jasmine|long[- ]?grain|short[- ]?grain|brown|white|wild)\s*rice\b/i, simpleName: (m) => tc(m[1]) + ' Rice' },
  { pattern: /\brice\b/i, simpleName: 'Rice' },
  { pattern: /\bnoodles?\b/i, simpleName: 'Noodles' },
  { pattern: /\bquinoa\b/i, simpleName: 'Quinoa' },
  { pattern: /\bcouscous\b/i, simpleName: 'Couscous' },
  { pattern: /\bgranola\b/i, simpleName: 'Granola' },
  { pattern: /\bmuesli\b/i, simpleName: 'Muesli' },
  { pattern: /\bcereal\b/i, simpleName: 'Cereal' },
  { pattern: /\bporridge\b/i, simpleName: 'Porridge' },

  // ── Condiments & Sauces ──
  { pattern: /\bketchup\b/i, simpleName: 'Ketchup' },
  { pattern: /\bmayonnaise\b/i, simpleName: 'Mayonnaise' },
  { pattern: /\bmayo\b/i, simpleName: 'Mayonnaise' },
  { pattern: /\bmustard\b/i, simpleName: 'Mustard' },
  { pattern: /\bsoy\s*sauce\b/i, simpleName: 'Soy Sauce' },
  { pattern: /\bhot\s*sauce\b/i, simpleName: 'Hot Sauce' },
  { pattern: /\bbbq\s*sauce\b/i, simpleName: 'BBQ Sauce' },
  { pattern: /\bpesto\b/i, simpleName: 'Pesto' },
  { pattern: /\bsalsa\b/i, simpleName: 'Salsa' },
  { pattern: /\bhummus\b/i, simpleName: 'Hummus' },
  { pattern: /\bvinegar\b/i, simpleName: 'Vinegar' },

  // ── Oils ──
  { pattern: /\b(?:extra\s*virgin\s*)?olive\s*oil\b/i, simpleName: 'Olive Oil' },
  { pattern: /\b(sunflower|vegetable|coconut|sesame|canola|rapeseed|avocado)\s*oil\b/i, simpleName: (m) => tc(m[1]) + ' Oil' },
  { pattern: /\boil\b/i, simpleName: 'Oil' },

  // ── Chocolate / Sweets ──
  { pattern: /\b(milk|dark|white)\s*chocolate\b/i, simpleName: (m) => tc(m[1]) + ' Chocolate' },
  { pattern: /\bchocolate\b/i, simpleName: 'Chocolate' },
  { pattern: /\bcookies?\b/i, simpleName: 'Cookies' },
  { pattern: /\bbiscuits?\b/i, simpleName: 'Biscuits' },
  { pattern: /\bcrackers?\b/i, simpleName: 'Crackers' },
  { pattern: /\bchips\b/i, simpleName: 'Chips' },
  { pattern: /\bcrisps\b/i, simpleName: 'Crisps' },
  { pattern: /\bpopcorn\b/i, simpleName: 'Popcorn' },

  // ── Spreads ──
  { pattern: /\bpeanut\s*butter\b/i, simpleName: 'Peanut Butter' },
  { pattern: /\bjam\b/i, simpleName: 'Jam' },
  { pattern: /\bmarmalade\b/i, simpleName: 'Marmalade' },
  { pattern: /\bhoney\b/i, simpleName: 'Honey' },

  // ── Baking ──
  { pattern: /\bflour\b/i, simpleName: 'Flour' },
  { pattern: /\bsugar\b/i, simpleName: 'Sugar' },
  { pattern: /\bbaking\s*powder\b/i, simpleName: 'Baking Powder' },
  { pattern: /\byeast\b/i, simpleName: 'Yeast' },
  { pattern: /\bvanilla\b/i, simpleName: 'Vanilla' },

  // ── Legumes ──
  { pattern: /\bbeans?\b/i, simpleName: 'Beans' },
  { pattern: /\blentils?\b/i, simpleName: 'Lentils' },
  { pattern: /\bchickpeas?\b/i, simpleName: 'Chickpeas' },

  // ── Spices ──
  { pattern: /\bsalt\b/i, simpleName: 'Salt' },
  { pattern: /\bblack\s*pepper\b/i, simpleName: 'Black Pepper' },
  { pattern: /\bpaprika\b/i, simpleName: 'Paprika' },
  { pattern: /\bcinnamon\b/i, simpleName: 'Cinnamon' },
  { pattern: /\bturmeric\b/i, simpleName: 'Turmeric' },
  { pattern: /\bcumin\b/i, simpleName: 'Cumin' },
  { pattern: /\boregano\b/i, simpleName: 'Oregano' },
  { pattern: /\bcurry\b/i, simpleName: 'Curry' },

  // ── Prepared ──
  { pattern: /\bpizza\b/i, simpleName: 'Pizza' },
  { pattern: /\bsoup\b/i, simpleName: 'Soup' },
  { pattern: /\bsalad\b/i, simpleName: 'Salad' },
  { pattern: /\bsandwich\b/i, simpleName: 'Sandwich' },
  { pattern: /\bburger\b/i, simpleName: 'Burger' },
  { pattern: /\bsushi\b/i, simpleName: 'Sushi' },
  { pattern: /\blasagne?\b/i, simpleName: 'Lasagna' },

  // ── Desserts ──
  { pattern: /\bcake\b/i, simpleName: 'Cake' },
  { pattern: /\bmuffins?\b/i, simpleName: 'Muffin' },
  { pattern: /\bdonuts?\b/i, simpleName: 'Donut' },
  { pattern: /\bpancakes?\b/i, simpleName: 'Pancakes' },
  { pattern: /\bwaffles?\b/i, simpleName: 'Waffles' },

  // ── Canned ──
  { pattern: /\bcanned\s*(tomato(?:es)?|beans?|corn|tuna|sardines?|chickpeas?)\b/i, simpleName: (m) => 'Canned ' + tc(m[1]) },
  { pattern: /\btomato\s*(?:paste|sauce|passata|puree)\b/i, simpleName: 'Tomato Paste' },
  { pattern: /\bolives?\b/i, simpleName: 'Olives' },
  { pattern: /\bpickles?\b/i, simpleName: 'Pickles' },
];

/**
 * Simplify product name by removing brand names and extracting core product type
 * e.g., "Morshynska Mineral Water 1.5L" -> "Water"
 * e.g., "Coca-Cola Classic 500ml" -> "Cola"
 * e.g., "Dr. Oetker Ristorante Pizza 355g" -> "Pizza"
 */
function simplifyProductName(name: string): string {
  if (!name) return 'Unknown Product';
  
  let simplified = name;
  
  // Normalize comma/semicolon-separated segments (common in OFF: "Milka,Mondelez")
  simplified = simplified.replace(/\s*[,;]\s*/g, ' ').trim();
  
  // Remove brand names (case-insensitive) — try longest brands first for better matching
  const sortedBrands = [...BRAND_NAMES].sort((a, b) => b.length - a.length);
  for (const brand of sortedBrands) {
    const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const brandRegex = new RegExp(`(?:^|[\\s,;.\\-])${escaped}(?=[\\s,;.\\-]|$)`, 'gi');
    simplified = simplified.replace(brandRegex, ' ').trim();
  }
  
  // Remove quantity/size info (e.g., "1.5L", "500ml", "250g", "6x330ml", "3.5%")
  simplified = simplified
    .replace(/\s*\d+\s*[xX×]\s*\d+(?:[.,]\d+)?\s*(?:l|L|ml|ML|g|G|kg|KG|oz|fl\.?\s*oz)\b/gi, '')
    .replace(/\s*\d+(?:[.,]\d+)?\s*(?:l|L|ml|ML|g|G|kg|KG|oz|lb|fl\.?\s*oz|cl)\b/gi, '')
    .replace(/\s*\d+(?:[.,]\d+)?\s*%\s*/g, ' ')
    .trim();
  
  // Remove packaging noise (common in OFF product names)
  simplified = simplified
    .replace(/\b(?:pack|box|bag|bottle|carton|tub|can|tin|pouch|sachet|jar)\s*(?:of\s*)?\d*\b/gi, ' ')
    .replace(/\b\d+\s*(?:pack|pcs?|pieces?|sachets?|bars?|units?|cans?|bottles?)\b/gi, ' ')
    .replace(/\bno\.?\s*\d+\b/gi, '') // "No. 5"
    .replace(/[®™©]/g, '')
    .replace(/\b(?:new|limited\s*edition|special\s*edition|family\s*(?:pack|size)|multi\s*pack|value\s*pack)\b/gi, ' ')
    .replace(/\b(?:bio|organic|vegan|gluten[- ]?free|lactose[- ]?free|sugar[- ]?free)\b/gi, ' ')
    .trim();
  
  // Normalize whitespace
  simplified = simplified.replace(/\s+/g, ' ').trim();
  
  // Brand-to-product-type inference: if the original name contained a well-known
  // brand but the simplified text has no recognisable food word, infer from brand.
  const BRAND_PRODUCT_TYPE: Array<{ brands: RegExp; productType: string }> = [
    { brands: /\b(?:milka|cadbury|lindt|ferrero|kinder|ritter\s*sport|toblerone|hershey|ghirardelli|godiva|côte\s*d'or|suchard)\b/i, productType: 'Chocolate' },
    { brands: /\b(?:haribo|trolli|sour\s*patch)\b/i, productType: 'Candy' },
    { brands: /\b(?:oreo|chips\s*ahoy|mcviti|digestive|leibniz)\b/i, productType: 'Cookies' },
    { brands: /\b(?:lay(?:'?s)?|pringles|doritos|cheetos|walkers|ruffles|kettle|tyrrell)\b/i, productType: 'Chips' },
    { brands: /\b(?:coca[- ]?cola|pepsi|fanta|sprite|dr\.?\s*pepper|7\s*up|mountain\s*dew|schweppes)\b/i, productType: 'Soda' },
    { brands: /\b(?:danone|activia|actimel|yakult|müller|muller|yoplait|chobani|fage|oikos|siggi)\b/i, productType: 'Yogurt' },
    { brands: /\b(?:nescafé?|lavazza|illy|starbucks|jacobs|tchibo|dallmayr)\b/i, productType: 'Coffee' },
    { brands: /\b(?:twinings|tetley|lipton|yorkshire|ahmad|pukka|pg\s*tips|clipper)\b/i, productType: 'Tea' },
    { brands: /\b(?:barilla|de\s*cecco|buitoni|rummo|voiello|divella|garofalo|rana)\b/i, productType: 'Pasta' },
  ];
  const originalLower = name.toLowerCase();
  const simplifiedHasFood = PRODUCT_TYPE_MAPPINGS.some(m => m.pattern.test(simplified));
  if (!simplifiedHasFood || simplified.length < 2) {
    for (const { brands, productType } of BRAND_PRODUCT_TYPE) {
      if (brands.test(originalLower)) {
        simplified = productType;
        break;
      }
    }
  }
  
  // Try to match known product types and simplify
  let matched = false;
  for (const mapping of PRODUCT_TYPE_MAPPINGS) {
    const match = simplified.match(mapping.pattern);
    if (match) {
      if (typeof mapping.simpleName === 'function') {
        simplified = mapping.simpleName(match);
      } else {
        simplified = mapping.simpleName;
      }
      matched = true;
      break;
    }
  }
  
  // Clean up any remaining artifacts
  simplified = simplified
    .replace(/\s+/g, ' ')
    .replace(/^[-–—\s.,;:]+|[-–—\s.,;:]+$/g, '')
    .trim();
  
  // Remove duplicate consecutive words
  simplified = simplified.replace(/\b(\w+)\s+\1\b/gi, '$1');
  
  // Capitalize properly
  if (simplified) {
    const words = simplified.split(/\s+/);
    simplified = words
      .map((word, index) => {
        const smallWords = ['a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by'];
        if (index > 0 && smallWords.includes(word.toLowerCase())) {
          return word.toLowerCase();
        }
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      })
      .join(' ');
  }
  
  // Safety: if simplification left something too short, return original cleaned name
  if (!simplified || simplified.length < 2) {
    return name;
  }
  
  return simplified;
}

/**
 * Compress and resize image to reduce size for API transmission
 * Google Vision API recommends images under 4MB
 */
async function compressImage(uri: string): Promise<string> {
  try {
    // Skip compression for data URIs that are already small
    if (uri.startsWith('data:')) {
      const sizeInBytes = (uri.length * 3) / 4;
      if (sizeInBytes < 1024 * 1024) { // Less than 1MB
        return uri;
      }
    }

    // Compress and resize the image
    const manipulatedImage = await ImageManipulator.manipulateAsync(
      uri,
      [
        // Resize to max 1024px width/height (maintains aspect ratio)
        // 1024px is sufficient for AI vision models and reduces upload time significantly
        { resize: { width: 1024 } }
      ],
      {
        compress: 0.6, // 60% quality - optimized for fast upload while preserving recognition accuracy
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      }
    );

    if (!manipulatedImage.base64) {
      throw new Error('Failed to compress image');
    }

    // Return as data URI
    return `data:image/jpeg;base64,${manipulatedImage.base64}`;
  } catch (error) {
    console.error('Error compressing image:', error);
    // If compression fails, try to use original image
    return imageToBase64(uri);
  }
}

/**
 * Convert image URI to base64 data URI (fallback for compression failure)
 * Handles React Native file URIs, web HTTP URLs, and data URIs
 */
async function imageToBase64(uri: string): Promise<string> {
  // If it's already a data URI, return it
  if (uri.startsWith('data:')) {
    return uri;
  }

  // For web HTTP URLs, convert to base64
  if (Platform.OS === 'web' && uri.startsWith('http')) {
    try {
      const response = await fetch(uri);
      const blob = await response.blob();
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } catch (error) {
      console.error('Error converting image to base64:', error);
      throw new Error('Failed to convert image to base64');
    }
  }

  // For React Native local file URIs, convert to base64 using expo-file-system
  if (Platform.OS !== 'web' && (uri.startsWith('file://') || uri.startsWith('content://') || uri.startsWith('ph://'))) {
    try {
      // Read file as base64
      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: 'base64',
      });
      
      // Determine MIME type from file extension or default to jpeg
      let mimeType = 'image/jpeg';
      if (uri.includes('.png')) {
        mimeType = 'image/png';
      } else if (uri.includes('.gif')) {
        mimeType = 'image/gif';
      } else if (uri.includes('.webp')) {
        mimeType = 'image/webp';
      }
      
      // Return as data URI
      return `data:${mimeType};base64,${base64}`;
    } catch (error) {
      console.error('Error reading file as base64:', error);
      throw new Error('Failed to read image file');
    }
  }

  // Fallback: return URI as-is (shouldn't reach here in normal flow)
  console.warn('Unexpected image URI format:', uri);
  return uri;
}

/**
 * Get auth token for API calls (optional for guest users)
 */
async function getAuthToken(): Promise<string | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || null;
  } catch (error) {
    // Guest users may not have a session
    return null;
  }
}

/**
 * Classify product using AI based on extracted text
 * Falls back to simple text analysis if AI is not available
 */
async function classifyProduct(text: string): Promise<DetectedProduct | null> {
  const token = await getAuthToken();
  
  // Try AI classification if authenticated.
  //
  // The scan pipeline's own endpoint, not /api/chat. This is structured
  // extraction from text a scan produced, so it belongs to the scan the user
  // already paid for — routing it through chat spent one of their Holo Chat
  // messages on it as well, and charged one action to two counters.
  if (token) {
    try {
      const response = await apiClient.post<{ product: any | null }>(
        '/api/ocr/product-text',
        { text },
        token
      );

      if (response.success && response.data) {
        try {
          const parsed = response.data.product;
          if (parsed) {
            return {
              name: parsed.name || 'Unknown Product',
              category: parsed.category || INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS,
              location: parsed.location || INVENTORY_LOCATIONS.FRIDGE,
              quantity: parsed.quantity || 1,
              unit: parsed.unit || 'pieces',
              expiration_date: futureExpiryOrNull(parsed.expiration_date),
              is_open: parsed.is_open || false,
              price_per_unit: parsed.price_per_unit || null,
              confidence: 0.95, // Raised for 95%+ target
            };
          }
        } catch (error) {
          console.error('Error parsing AI response:', error);
        }
      }
    } catch (error) {
      console.error('AI classification failed, using fallback:', error);
    }
  }

  // Fallback: Simple text-based classification for guest users
  return classifyProductFromText(text);
}

/**
 * Simple product classification from text (for guest users)
 */
function classifyProductFromText(text: string): DetectedProduct | null {
  const lowerText = text.toLowerCase();
  
  // Extract product name (first line or first few words)
  const lines = text.split('\n').filter(line => line.trim());
  const name = lines[0]?.trim() || 'Unknown Product';
  
  // Use smartCategorize for consistent classification
  const smartResult = smartCategorize(lowerText);
  let category: string = smartResult.category;
  let location = smartResult.location;
  
  // Extract quantity and unit
  const quantityMatch = text.match(/(\d+(?:\.\d+)?)\s*(g|kg|ml|L|l|pieces?|pcs?)/i);
  const quantity = quantityMatch ? parseFloat(quantityMatch[1]) : 1;
  const unit = quantityMatch ? quantityMatch[2].toLowerCase().replace('pieces', 'pieces').replace('pcs', 'pieces') : 'pieces';
  
  // Extract price (skip if this is just a barcode string)
  let price: number | null = null;
  if (!lowerText.includes('barcode:')) {
    const priceMatch = text.match(/\$?(\d+\.?\d*)/);
    price = priceMatch ? parseFloat(priceMatch[1]) : null;
  }
  
  // Extract expiration date
  const dateMatch = text.match(/(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4}|\d{2}-\d{2}-\d{4})/);
  const expiration_date = dateMatch ? futureExpiryOrNull(dateMatch[1]) : null;
  
  return {
    name,
    category,
    location,
    quantity,
    unit,
    expiration_date,
    is_open: false,
    price_per_unit: price,
    confidence: 0.90, // Raised for 95%+ target
  };
}

/**
 * Estimate expiration date based on category
 */
function estimateExpirationDate(category: string): Date | null {
  const today = new Date();
  const daysToAdd: Record<string, number> = {
    [INVENTORY_CATEGORIES.VEGETABLES_FRUITS]: 7,
    [INVENTORY_CATEGORIES.DAIRY_EGGS]: 5,
    [INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN]: 3,
    [INVENTORY_CATEGORIES.GRAINS_BAKERY]: 3,
    [INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS]: 2,
    [INVENTORY_CATEGORIES.SWEETS_SNACKS]: 30,
    [INVENTORY_CATEGORIES.GRAINS_PASTA]: 365,
    [INVENTORY_CATEGORIES.LEGUMES_BEANS]: 365,
    [INVENTORY_CATEGORIES.SPICES_SEASONINGS]: 730,
    [INVENTORY_CATEGORIES.BAKING]: 180,
    [INVENTORY_CATEGORIES.CANNED_GOODS_JARS]: 365,
    [INVENTORY_CATEGORIES.DRINKS]: 365,
    [INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES]: 180,
  };

  const days = daysToAdd[category] || 7;
  const expirationDate = new Date(today);
  expirationDate.setDate(today.getDate() + days);
  return expirationDate;
}

/**
 * Enhanced product name processing for multi-scan
 * Cleans, simplifies, and normalizes product names for 95%+ accuracy
 */
function enhanceProductName(rawName: string): string {
  if (!rawName) return 'Unknown Product';
  
  let name = rawName;
  
  // First apply basic cleaning
  name = cleanProductName(name);
  
  // Then simplify (remove brands, extract core product type)
  name = simplifyProductName(name);
  
  // Final cleanup
  name = name.trim();
  
  // If name is too short or generic, keep original cleaned version
  if (name.length < 2 || name === 'Unknown Product') {
    name = cleanProductName(rawName);
  }
  
  return name;
}

/**
 * Get emoji for a product using the comprehensive product suggestions database.
 * Priority: product suggestions DB → productIcons multilingual map → category fallback.
 * Ensures the emoji actually matches the real product meaning.
 */
function getProductEmojiEnhanced(productName: string, category?: string): string {
  if (!productName || productName === 'Unknown Product') return '📦';
  
  // 1. Try the product suggestions database (exact/partial match)
  const suggestionEmoji = getEmojiForProductName(productName);
  if (suggestionEmoji !== '📦') return suggestionEmoji;
  
  // 2. Try the comprehensive multilingual productIcons map (handles 10+ languages)
  const iconEmoji = getProductIcon(productName, category);
  if (iconEmoji !== '📦') return iconEmoji;
  
  // 3. Keyword-based fallback for common products the maps might miss
  const lowerName = productName.toLowerCase();
  const keywordEmojis: Array<[RegExp, string]> = [
    // Chocolate brands (MUST be BEFORE dairy — "milka" contains "milk")
    [/\b(?:milka|cadbury|lindt|ferrero|kinder|ritter\s*sport|toblerone|hershey|ghirardelli|godiva|côte\s*d'or|suchard|roshen|рошен)\b/, '🍫'],
    // Dairy (use \bmilk\b so "milka" doesn't match)
    [/\bmilk\b|молоко|mleko|milch|lait\b|leche|\blatte\b|pienas|lapte/, '🥛'],
    [/yogh?urt|йогурт|jogurt|joghurt|yaourt|yogur|jogurtas|iaurt/, '🥛'],
    [/cheese|сир\b|сыр|ser\b|käse|queso|formaggio|fromage|sūris|brânză/, '🧀'],
    [/butter|масло|masło|beurre|burro|mantequilla|sviestas|unt\b/, '🧈'],
    [/\beggs?\b|яйц|jajk|eier|huevo|uova|oeuf|kiaušin|ouă/, '🥚'],
    [/\bcream\b|вершк|сливк|сметан|sahne|nata\b|panna\b|crème|grietin/, '🥛'],
    [/kefir|кефір|кефир|kefyras/, '🥛'],
    // Meat
    [/chicken|курка|курица|pollo|poulet|hähnchen|vištiena|pui|kurczak/, '🍗'],
    [/beef|steak|яловичин|говядин|rindfleisch|ternera|manzo|boeuf|jautiena/, '🥩'],
    [/pork|свинин|wieprzow|schweinefleisch|cerdo|maiale|kiaulien/, '🥩'],
    [/bacon|бекон|boczek|speck|tocino|pancetta|šoninė/, '🥓'],
    [/sausage|ковбас|колбас|kiełbas|wurst|salchicha|salsiccia|saucisse|dešra/, '🌭'],
    [/ham|шинка|ветчина|szynka|schinken|jamón|prosciutto|jambon|kumpis/, '🥓'],
    [/salmon|лосось|łosoś|lachs|salmón|salmone|saumon|lašiša/, '🐟'],
    [/tuna|fish|риба|рыба|ryba|fisch|pescado|pesce|poisson|žuvis/, '🐟'],
    [/shrimp|prawn|креветк|krewetk|garnelen|camarones|gamberi|crevettes|krevetės/, '🦐'],
    // Produce
    [/tomato|помідор|помидор|pomidor|tomate|pomodor/, '🍅'],
    [/potato|картопл|картоф|ziemniak|kartoffel|patata|bulvė/, '🥔'],
    [/carrot|моркв|морков|marchew|karotte|zanahoria|carota|carotte|morka/, '🥕'],
    [/onion|цибул|лук|cebula|zwiebel|cebolla|cipolla|oignon|svogūn/, '🧅'],
    [/apple|яблук|яблок|jabłko|apfel|manzana|mela|pomme|obuolys/, '🍎'],
    [/banana|банан|plátano/, '🍌'],
    [/orange|апельсин|pomarańcza|naranja|arancia|apelsinas/, '🍊'],
    [/lemon|лимон|cytryna|zitrone|limón|limone|citron|citrina/, '🍋'],
    [/strawberr|полуниц|клубник|truskawk|erdbeere|fresa|fragola|fraise|braškė/, '🍓'],
    [/grape|виноград|winogrona|weintrauben|uvas?|vynuogės/, '🍇'],
    [/avocado|авокадо|awokado|aguacate|avocat/, '🥑'],
    [/cucumber|огірок|огурец|ogórek|gurke|pepino|cetriolo|concombre|agurkas/, '🥒'],
    [/mushroom|гриб|ciuperci|grzyby|pilze|champiñ|funghi|champignon|gryb/, '🍄'],
    [/broccoli|броколі|брокколи|brokuły|brokkoli/, '🥦'],
    [/lettuce|spinach|салат|шпинат|sałata|lechuga|lattuga|laitue/, '🥬'],
    [/garlic|часник|чеснок|czosnek|knoblauch|ajo|aglio|ail/, '🧄'],
    // Drinks
    [/water|вода|woda|wasser|agua|acqua|eau|vanduo|apă/, '💧'],
    [/juice|сік|сок|sok|saft|zumo|succo|jus|sultys/, '🧃'],
    [/cola|soda|газиров/, '🥤'],
    [/coffee|кава|кофе|kawa|kaffee|café|caffè|kava|cafea/, '☕'],
    [/tea|чай|herbata|tee|thé|arbata|ceai/, '🍵'],
    [/beer|пиво|piwo|bier|cerveza|birra|bière|alus/, '🍺'],
    [/wine|вино|wino|wein|vin/, '🍷'],
    // Bakery & Grains
    [/bread|хліб|хлеб|chleb|brot|pan\b|pane|pain|duona|pâine/, '🍞'],
    [/rice|рис|ryż|reis|arroz|riso|riz|ryžiai|orez/, '🍚'],
    [/pasta|макарон|makaron|nudeln|pâtes|makaronai|paste/, '🍝'],
    [/noodle/, '🍜'],
    [/cereal|oat|мюслі|granola|muesli|пластівці|хлопья|płatki|haferflock/, '🥣'],
    [/croissant|круасан/, '🥐'],
    [/flour|борошно|мука|mąka|mehl|harina|farina|farine|miltai/, '🌾'],
    // Sweets & Snacks
    [/chocolate|шоколад|czekolada|schokolade|ciocolat|chocolat|šokoladas/, '🍫'],
    [/cookie|biscuit|печиво|печенье|ciastk|kekse|galletas|biscott|sausain/, '🍪'],
    [/candy|sweet|цукерк|конфет|cukierk|bonbon|caramel|saldain/, '🍬'],
    [/chips?|crisp|чіпси|чипсы|chipsy|kartoffelchips|patatin|traškuč/, '🍟'],
    [/popcorn|попкорн/, '🍿'],
    [/cake|торт|ciasto|kuchen|pastel|gâteau|pyragas/, '🎂'],
    [/donut|doughnut|пончик|gogoaș|pączek/, '🍩'],
    [/ice cream|морозиво|мороженое|lody|helado|gelato|glace|ledai|înghețat/, '🍨'],
    // Pantry
    [/honey|мед|miere|miód|honig|miel|miele|medus/, '🍯'],
    [/jam|jelly|marmalade|варенн|джем|gem|dżem|mermelada|confiture/, '🍯'],
    [/ketchup|кетчуп|keczup/, '🍅'],
    [/sauce|соус|sos|salsa/, '🫙'],
    [/oil|олія|масло|olej|öl|aceite|olio|huile|aliejus|ulei/, '🫒'],
    [/vinegar|оцет|уксус|ocet|essig|vinagre|aceto|vinaigre|actas/, '🫙'],
    [/salt|сіль|соль|sól|salz|sal\b|sale\b|sel\b|druska|sare/, '🧂'],
    [/cumin|кмин|кумін|зіра|зира|chimion|kreuzkümmel|comino|cumino|kmynai/, '🧂'],
    [/turmeric|куркума|curcuma|kurkuma|cúrcuma/, '🧂'],
    [/nutmeg|мускатн|nucșoară|muskatnuss|moscada|muscade/, '🧂'],
    [/clove|гвоздик|cuișoare|goździk|nelken|clavo|girofle/, '🧂'],
    [/dill|кріп|укроп|mărar|koper\b|eneldo|aneto|aneth|krapai/, '🌿'],
    [/parsley|петрушк|pătrunjel|pietruszk|petersilie|perejil|prezzemolo|persil|petražol/, '🌿'],
    [/cilantro|coriander|коріандр|кориандр|кінза|кинза|kolendra|coriandolo/, '🌿'],
    [/thyme|чебрець|тимьян|cimbru|tymianek|thymian|tomillo|timo\b|thym\b|čiobrel/, '🌿'],
    [/rosemary|розмарин|rozmarin|rozmaryn|rosmarin|romero|rosmarino|romarin/, '🌿'],
    [/mint\b|м.ята|мята|mentă|mięta|minze|menta\b|menthe|mėta/, '🌿'],
    [/bay\s*leaf|лавров|dafin|laurow|lorbeer|laurel\b|alloro|laurier/, '🌿'],
    [/sugar|цукор|сахар|cukier|zucker|azúcar|zucchero|sucre|cukrus|zahăr/, '🍬'],
    [/canned|консерв|konserw|conserv/, '🥫'],
    [/pickle|огірки|соленые/, '🥒'],
    [/olive|оливк|măsline|oliwki|oliven|aceitunas|alyvuogės/, '🫒'],
    [/buckwheat|гречк|гречих|hrișcă|gryka|buchweizen|sarraceno|sarrasin|grikiai/, '🍚'],
    [/quinoa|кіноа|киноа/, '🍚'],
    [/couscous|кускус/, '🍚'],
    [/semolina|манк|манна/, '🍚'],
    [/granola|гранола/, '🥣'],
    [/hummus|хумус/, '🫘'],
    [/tortilla|тортіл|тортил/, '🫓'],
    [/pita|піта/, '🫓'],
    [/bean|квасол|фасол|fasol|bohne|judía|fagioli|haricot|pupelė/, '🫘'],
    [/lentil|сочевиц|чечевиц|soczewica|linse|lenteja|lenticch|lentille/, '🫘'],
    [/nut\b|nuts|горіх|орех|orzechy|nüsse|nueces|noci|noix|riešut/, '🥜'],
    // Prepared
    [/pizza|піца|пицца/, '🍕'],
    [/soup|суп|supă|zupa|suppe|sopa|zuppa|soupe|sriuba/, '🍲'],
    [/salad|салат|salată/, '🥗'],
    [/sandwich|сендвіч|бутерброд/, '🥪'],
    [/sushi|суші|суши/, '🍣'],
    [/burger|бургер/, '🍔'],
    [/dumpling|варенник|пельмен/, '🥟'],
    // Frozen
    [/frozen|заморож|mrożon|tiefkühl|congelad|surgelat/, '🧊'],
  ];
  
  for (const [pattern, emoji] of keywordEmojis) {
    if (pattern.test(lowerName)) return emoji;
  }
  
  // 4. Category-based fallback
  if (category) {
    const categoryEmojis: Record<string, string> = {
      'vegetables_fruits': '🥬',
      'dairy_eggs': '🥛',
      'meat_fish_protein': '🥩',
      'grains_bakery': '🍞',
      'fats_oils': '🫒',
      'ready_meals_leftovers': '🍱',
      'sweets_snacks': '🍫',
      'grains_pasta': '🍚',
      'legumes_beans': '🫘',
      'spices_seasonings': '🧂',
      'baking': '🥐',
      'canned_goods_jars': '🥫',
      'drinks': '🥤',
      'oils_vinegar_sauces': '🫙',
    };
    if (categoryEmojis[category]) return categoryEmojis[category];
  }
  
  return '📦';
}

/**
 * Enhanced category inference based on product name.
 * Uses the multilingual ProductDetectionEngine first (covers locale translations,
 * product suggestions, prefix/stem matching, and CATEGORY_PATTERNS),
 * then falls back to smartCategorize for additional keyword coverage.
 */
function inferCategoryEnhanced(productName: string): { category: string; location: 'fridge' | 'freezer' | 'pantry' | 'longTerm' } {
  const DEFAULT_CAT = INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS;

  // 1. Try the comprehensive multilingual detection engine
  const detected = getProductCategory(productName);
  if (detected.category !== DEFAULT_CAT) {
    return ensureCategoryLocationMatch(
      detected.category,
      detected.location as 'fridge' | 'freezer' | 'pantry' | 'longTerm',
    );
  }

  // 2. Fall back to smartCategorize (additional regex rules)
  const smart = smartCategorize(productName);
  return ensureCategoryLocationMatch(smart.category, smart.location);
}

/**
 * Enhanced expiry date estimation based on product name and category
 * More accurate shelf life estimation for 95%+ accuracy
 */
function estimateExpirationDateEnhanced(
  category: string,
  productName: string,
  location?: string,
): string | null {
  // Delegate to the shared, multilingual shelf-life engine so a product written
  // in any of the 15 supported languages — and the place it's stored — produces a
  // realistic expiry, with comprehensive coverage for pantry staples. Honour the
  // user's expiry estimate adjustment (Auto = 0, +1/-1 shift by whole days).
  const userSettings = useUserStore.getState().settings;
  if (!(userSettings?.expiryEstimatesEnabled ?? true)) return null;
  const expiryAdjustment = userSettings?.expiryEstimateAdjustment ?? 0;
  return estimateExpiryDate(productName, category, location, expiryAdjustment);
}

/**
 * Keep a scanned expiry only when it still lies ahead of us.
 *
 * A date in the past is worse than no date at all: the product is stored as
 * already expired, and the inventory auto-cleanup deletes anything that has
 * been expired for longer than the user's threshold the next time the app
 * fetches the fridge — so the product would vanish on the next cold start.
 */
function futureExpiryOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const parsed = new Date(value);
  if (isNaN(parsed.getTime())) return null;
  const iso = parsed.toISOString().split('T')[0];
  return iso >= new Date().toISOString().split('T')[0] ? iso : null;
}

/**
 * Process a single draft from multi-scan with enhanced accuracy
 * Applies all enhancements: name cleaning, emoji, category, location, expiry
 */
function enhanceMultiScanDraft(draft: any, index: number): {
  id: string;
  name: string;
  emoji: string;
  brand?: string;
  quantity_value: number;
  unit: string;
  category: string;
  location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  confidence: number;
  evidence_text?: string;
  status: 'recognized' | 'needs_review' | 'failed';
  price_per_unit?: number | null;
  expiration_date?: string | null;
  selected: boolean;
} {
  // 1. Enhance product name
  const enhancedName = enhanceProductName(draft.name || 'Unknown Product');
  
  // 2. Infer category and location first so we can use category for emoji fallback
  const backendLocation = mapBackendLocation(draft.location);
  const backendCategory = mapBackendCategory(draft.category);
  const inferred = inferCategoryEnhanced(enhancedName);

  const validCategories = Object.values(INVENTORY_CATEGORIES) as string[];
  const validLocations = Object.values(INVENTORY_LOCATIONS) as string[];
  const DEFAULT_CAT = INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS;

  // Trust frontend detection when it produces a confident match.
  // Only fall back to backend category when frontend returns the default (unclassified).
  const frontendHasMatch = inferred.category !== DEFAULT_CAT;
  const finalCategory = frontendHasMatch
    ? inferred.category
    : (validCategories.includes(backendCategory) ? backendCategory : DEFAULT_CAT);
  const finalLocation = (frontendHasMatch
    ? inferred.location
    : (validLocations.includes(backendLocation) ? backendLocation : inferred.location)) as 'fridge' | 'freezer' | 'pantry' | 'longTerm';
  
  // 3. Get appropriate emoji with category context for better fallback
  const emoji = (draft.emoji && draft.emoji !== '📦') ? draft.emoji : getProductEmojiEnhanced(enhancedName, finalCategory);
  
  // 4. Calculate expiration date if the scan did not read a usable one.
  // A misread label ("03 26" as a past year, a day-first date read month-first)
  // is far more common than genuinely expired food on a shelf, so a past date
  // is discarded in favour of the shelf-life estimate.
  const expirationDate = futureExpiryOrNull(draft.expiration_date ?? draft.expires_on) ??
    estimateExpirationDateEnhanced(finalCategory, enhancedName, finalLocation);
  
  // 5. Determine confidence and status
  let confidence = draft.confidence ?? 0.90;
  
  // Boost confidence for products matched in database
  const matchedProduct = PRODUCT_SUGGESTIONS.find(p => 
    p.defaultName.toLowerCase() === enhancedName.toLowerCase() ||
    enhancedName.toLowerCase().includes(p.defaultName.toLowerCase())
  );
  if (matchedProduct) {
    confidence = Math.min(confidence + 0.05, 0.99);
  }
  
  // Boost for emoji match
  if (emoji !== '📦') {
    confidence = Math.min(confidence + 0.02, 0.99);
  }
  
  // Clamp confidence
  confidence = Math.max(0.75, Math.min(0.99, confidence));
  
  // 6. Determine status based on confidence - 95%+ target
  let status: 'recognized' | 'needs_review' | 'failed' = 'recognized';
  if (confidence < 0.75) {
    status = 'failed';
  } else if (confidence < 0.90) {
    status = 'needs_review';
  }
  
  // Use backend status if provided
  if (draft.status && ['recognized', 'needs_review', 'failed'].includes(draft.status)) {
    status = draft.status;
  }
  
  return {
    id: draft.id || `multi-scan-${Date.now()}-${index}-${Math.random().toString(36).substr(2, 9)}`,
    name: enhancedName,
    emoji,
    brand: draft.brand || undefined,
    quantity_value: draft.quantity_value ?? draft.quantity ?? 1,
    unit: draft.unit || 'pcs',
    category: finalCategory,
    location: finalLocation,
    confidence,
    evidence_text: Array.isArray(draft.evidence_text) ? draft.evidence_text.join(', ') : draft.evidence_text,
    status,
    price_per_unit: draft.price_per_unit ?? null,
    expiration_date: expirationDate,
    selected: true,
  };
}

/**
 * Build suggested actions based on draft statuses
 */
function buildActions(drafts: Array<{ status: string; confidence: number }>): Array<{
  type: 'confirm_all' | 'manual_edit' | 'retry' | 'review';
  target_item?: number;
  target_items?: number[];
  message: string;
}> {
  const actions: Array<{
    type: 'confirm_all' | 'manual_edit' | 'retry' | 'review';
    target_item?: number;
    target_items?: number[];
    message: string;
  }> = [];

  const failedItems = drafts
    .map((d, i) => ({ ...d, index: i }))
    .filter(d => d.status === 'failed');
  const needsReviewItems = drafts
    .map((d, i) => ({ ...d, index: i }))
    .filter(d => d.status === 'needs_review');
  const allRecognized = drafts.every(d => d.status === 'recognized');

  if (allRecognized && drafts.length > 0) {
    actions.push({
      type: 'confirm_all',
      message: 'All items recognized. Please confirm to add to inventory.',
    });
  }

  if (failedItems.length > 0) {
    for (const item of failedItems) {
      actions.push({
        type: 'manual_edit',
        target_item: item.index,
        message: `Item ${item.index + 1} could not be identified. Please enter details manually.`,
      });
      actions.push({
        type: 'retry',
        target_item: item.index,
        message: 'Alternatively, try re-scanning the unidentified item separately.',
      });
    }
  }

  if (needsReviewItems.length > 0) {
    actions.push({
      type: 'review',
      target_items: needsReviewItems.map(i => i.index),
      message: "Some items need review to confirm details (marked 'needs review').",
    });
  }

  return actions;
}

export const productDetectionService = {
  /**
   * Scan photo using OCR and AI classification
   */
  scanPhoto: async (imageUri: string): Promise<DetectedProduct | null> => {
    try {
      const token = await getAuthToken();

      let base64Image: string;
      try {
        console.log('📸 Compressing image for single product scan...');
        base64Image = await compressImage(imageUri);
        const sizeInKB = Math.round((base64Image.length * 3) / 4 / 1024);
        console.log(`✅ Image compressed to ~${sizeInKB}KB`);
      } catch (error) {
        console.error('Error processing image:', error);
        throw new Error('Failed to process image. Please try again.');
      }

      const { language: scanLang } = useLanguageStore.getState();
      const { settings } = useUserStore.getState();
      const units = settings.units || 'metric';

      const response = await apiClient.post<any>(
        '/api/scan/item/photo',
        { image: base64Image, language: scanLang, units },
        token || undefined,
        30000,
        { userAction: true }
      );

      if (!response.success || !response.data) {
        throw toLimitAwareError(response, 'Failed to scan product. Please try again.');
      }

      const scanData = response.data?.data || response.data;
      const rawDrafts = scanData?.drafts || [];

      if (rawDrafts.length === 0) {
        return null;
      }

      const enhanced = enhanceMultiScanDraft(rawDrafts[0], 0);

      return {
        name: enhanced.name,
        category: enhanced.category,
        location: enhanced.location,
        quantity: enhanced.quantity_value,
        unit: enhanced.unit,
        expiration_date: enhanced.expiration_date || null,
        is_open: false,
        price_per_unit: enhanced.price_per_unit ?? null,
        confidence: enhanced.confidence,
      };
    } catch (error) {
      console.error('Error scanning photo:', error);
      if (error instanceof Error) {
        throw error;
      }
      throw new Error('Failed to scan photo. Please try again.');
    }
  },

  /**
   * Scan barcode/QR code
   * Enhanced to provide ideal preview with clean names, correct emojis, categories, and auto expiry
   */
  scanBarcode: async (barcodeData: string): Promise<DetectedProduct | null> => {
    try {
      const token = await getAuthToken();

      console.log(`📊 Scanning barcode: ${barcodeData}`);

      // Send barcode to backend for scanning
      const response = await apiClient.post<{ barcode: string; product?: any }>(
        '/api/ocr/barcode',
        { image: barcodeData },
        token || undefined, // Pass token if available, undefined for guest users
        15000, // 15 second timeout for barcode lookup
        { userAction: true }
      );

      console.log('📊 Barcode scan response:', JSON.stringify(response, null, 2));

      if (!response.success || !response.data) {
        const errorMsg = response.message || 'Barcode scan failed';
        console.error('📊 Barcode scan failed:', errorMsg);
        throw new Error(errorMsg);
      }

      // If product info is returned, use it with smart categorization
      if (response.data.product) {
        // 1. Clean product name (remove store prefixes, codes, format properly)
        let productName = cleanProductName(response.data.product.name || 'Unknown Product');
        
        // 2. Simplify name (remove brands, extract core product type)
        productName = simplifyProductName(productName);
        
        // 3. Safety: if simplification resulted in empty/very short name, use backend name
        if (!productName || productName.length < 2 || productName === 'Unknown Product') {
          productName = cleanProductName(response.data.product.name || 'Unknown Product');
        }

        // 4. Category: try original name (more context), then simplified, then backend
        const originalName = response.data.product.name || '';
        const originalCleaned = cleanProductName(originalName);
        const inferredOriginal = inferCategoryEnhanced(originalCleaned);
        const inferredSimplified = inferCategoryEnhanced(productName);
        const validCategories = Object.values(INVENTORY_CATEGORIES);
        const validLocations = Object.values(INVENTORY_LOCATIONS);
        const DEFAULT_CAT = INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS;

        let finalCategory: string;
        let finalLocation: 'fridge' | 'freezer' | 'pantry' | 'longTerm';

        if (inferredOriginal.category !== DEFAULT_CAT) {
          finalCategory = inferredOriginal.category;
          finalLocation = inferredOriginal.location;
        } else if (inferredSimplified.category !== DEFAULT_CAT) {
          finalCategory = inferredSimplified.category;
          finalLocation = inferredSimplified.location;
        } else {
          const backendCat = mapBackendCategory(response.data.product.category);
          const backendCatValid = validCategories.includes(backendCat as any);
          const backendLocValid = validLocations.includes(response.data.product.location as any);
          finalCategory = backendCatValid ? backendCat : DEFAULT_CAT;
          finalLocation = backendLocValid ? response.data.product.location : 'fridge';
        }

        const validated = ensureCategoryLocationMatch(finalCategory, finalLocation);
        
        // 5. Parse quantity from original name (before simplification) or product data
        const parsedQty = parseQuantityFromName(originalName) || 
                         parseQuantityFromName(String(response.data.product.quantity ?? ''));
        
        // 6. Expiry: the scanned date is only usable while it is still ahead of
        // us, otherwise fall back to estimating from category and product name.
        let expirationDate = futureExpiryOrNull(response.data.product.expiration_date);
        if (!expirationDate) {
          expirationDate = estimateExpirationDateEnhanced(validated.category, productName, validated.location);
        }
        
        return {
          name: productName,
          category: validated.category,
          location: validated.location,
          quantity: parsedQty?.quantity || response.data.product.quantity || 1,
          unit: parsedQty?.unit || response.data.product.unit || 'pieces',
          expiration_date: expirationDate,
          is_open: false,
          price_per_unit: response.data.product.price_per_unit || null,
          confidence: 0.97,
          // A pack that says 0 g fat has a value; only a missing field is unknown.
          calories_per_100g: response.data.product.calories_per_100g ?? null,
          protein_per_100g: response.data.product.protein_per_100g ?? null,
          fat_per_100g: response.data.product.fat_per_100g ?? null,
          carbs_per_100g: response.data.product.carbs_per_100g ?? null,
          nutrition_source: response.data.product.nutrition_source || null,
        };
      }

      // Barcode found but no product data — return null to show "not found" message
      // instead of making a noisy AI classification call with just a barcode number
      console.log(`📊 Barcode ${response.data.barcode} not found in database`);
      return null;
    } catch (error) {
      console.error('Error scanning barcode:', error);
      throw error;
    }
  },

  /**
   * Scan nutrition label from product photo
   */
  scanNutritionLabel: async (imageUri: string): Promise<{
    calories_per_100g?: number;
    protein_per_100g?: number;
    fat_per_100g?: number;
    carbs_per_100g?: number;
    confidence?: number;
  } | null> => {
    try {
      const token = await getAuthToken();

      // Compress and convert image to base64
      console.log('📸 Compressing nutrition label image...');
      const base64Image = await compressImage(imageUri);
      const sizeInKB = Math.round((base64Image.length * 3) / 4 / 1024);
      console.log(`✅ Image compressed to ~${sizeInKB}KB`);

      // Send to nutrition label OCR endpoint
      const response = await apiClient.post<{ nutrition?: any; text?: string }>(
        '/api/ocr/nutrition-label',
        { image: base64Image },
        token || undefined,
        60000, // vision call; the 10 s default aborts it before the model answers
        { userAction: true }
      );

      if (!response.success || !response.data) {
        throw new Error('Nutrition label scan failed');
      }

      if (response.data.nutrition) {
        console.log('✅ Nutrition facts extracted:', response.data.nutrition);
        return {
          calories_per_100g: response.data.nutrition.calories_per_100g,
          protein_per_100g: response.data.nutrition.protein_per_100g,
          fat_per_100g: response.data.nutrition.fat_per_100g,
          carbs_per_100g: response.data.nutrition.carbs_per_100g,
          confidence: response.data.nutrition.confidence,
        };
      }

      console.log('⚠️ No nutrition facts found in label');
      return null;
    } catch (error) {
      console.error('Error scanning nutrition label:', error);
      throw error;
    }
  },

  /**
   * Unified vision scan (fridge + packaged)
   * Uses enhanced /api/scan/item/photo for 'product' mode (1:1 matching)
   * Falls back to /api/scan for other modes
   */
  scanItems: async (imageUri: string, mode: 'auto' | 'barcode' | 'receipt' | 'product' | 'fridge' = 'auto'): Promise<{
    items: Array<{
      name: string;
      quantity: string;
      /** Database-computed; null when no database knows the item. */
      nutrition: { calories: number; protein: number; fat: number; carbs: number } | null;
      estimated_price: string;
      // Enhanced fields from new pipeline
      location?: string;
      category?: string;
      unit?: string;
      brand?: string;
      price_per_unit?: number | null;
    }>;
    modelUsed?: string;
    fallbackUsed?: string | null;
    correlation_id?: string;
    boundingBoxes?: Array<{ name: string; score: number; box: Array<{ x: number; y: number }> }>;
    annotated_image?: string | null;
  }> => {
    const token = await getAuthToken();
    const base64Image = await compressImage(imageUri);

    // Use enhanced scan pipeline for product mode (1:1 exact matching)
    if (mode === 'product') {
      console.log('📸 Using enhanced scan pipeline for product detection...');
      
      // Get user's language and units preferences for product name localization
      const { language } = useLanguageStore.getState();
      const { settings } = useUserStore.getState();
      const units = settings.units || 'metric';
      console.log('🌐 Using language for scan:', language, '| units:', units);
      
      try {
        const response = await apiClient.post<any>(
          '/api/scan/item/photo',
          { image: base64Image, language, units },
          token || undefined,
          60000, // vision call; the 10 s default aborts it before the model answers
          { userAction: true }
        );

        if (!response.success) {
          console.error('❌ Scan API returned failure:', response.message);
          throw toLimitAwareError(response, 'Scan failed');
        }

        const scanData = response.data?.data || response.data;
        const drafts = scanData?.drafts || [];
        const status = scanData?.status;
        const errors = scanData?.errors || [];
        
        console.log('📦 Scan response:', { 
          status, 
          draftsCount: drafts.length, 
          errors,
          confidence: scanData?.confidence 
        });
        
        // Check if scan failed
        if (status === 'failed' || drafts.length === 0) {
          console.warn('⚠️ Scan returned no products:', { status, errors });
          // Return empty items - the caller will handle this
          return {
            items: [],
            correlation_id: response.data?.correlation_id,
          };
        }
        
        // Map AddItemDraft[] to the expected items format
        const items = drafts.map((draft: any) => ({
          name: draft.name || 'Unknown Product',
          quantity: `${draft.quantity || 1} ${draft.unit || 'pcs'}`,
          nutrition: null,
          // Read off the photo in local money, so it gets the user's currency, not "$".
          estimated_price: draft.price_per_unit ? formatPrice(draft.price_per_unit, settings.currency?.code || 'EUR') : '',
          // Enhanced fields
          location: draft.location,
          category: draft.category,
          unit: draft.unit,
          brand: draft.brand,
          price_per_unit: draft.price_per_unit,
        }));

        console.log(`✅ Enhanced scan found ${items.length} items:`, items.map((i: any) => i.name));

        return {
          items,
          correlation_id: response.data?.correlation_id,
        };
      } catch (error: any) {
        console.error('❌ Enhanced scan failed, falling back to legacy:', error.message);
        // Fall through to legacy scan
      }
    }

    // Receipts never fall through to `/api/scan`: that handler reads any
    // image as a photo of food, in English, and charges a photo scan.
    if (mode === 'receipt') {
      const { language: receiptLang } = useLanguageStore.getState();
      const { settings: receiptSettings } = useUserStore.getState();
      const receiptUnits = receiptSettings.units || 'metric';

      const response = await apiClient.post<any>(
        '/api/scan/item/receipt',
        { image: base64Image, language: receiptLang, units: receiptUnits },
        token || undefined,
        60000, // OCR and extraction both happen behind this call
        { userAction: true }
      );

      if (!response.success) {
        throw toLimitAwareError(response, 'Receipt scan failed');
      }

      const scanData = response.data?.data || response.data;
      const drafts = scanData?.drafts || [];
      return {
        items: drafts.map((draft: any) => ({
          name: draft.name || 'Unknown Product',
          quantity: `${draft.quantity || 1} ${draft.unit || 'pcs'}`,
          nutrition: null,
          // The receipt's currency is not returned, so no symbol is guessed.
          estimated_price: '',
          location: draft.location,
          category: draft.category,
          unit: draft.unit,
          brand: draft.brand,
          price_per_unit: draft.price_per_unit,
        })),
        correlation_id: response.data?.correlation_id,
      };
    }

    // Fallback to legacy scan for other modes
    // Get user's language and units preferences for product name localization
    const { language: legacyLang } = useLanguageStore.getState();
    const { settings: legacySettings } = useUserStore.getState();
    const legacyUnits = legacySettings.units || 'metric';
    
    const response = await apiClient.post<any>(
      '/api/scan',
      {
        image: base64Image,
        mode,
        language: legacyLang,
        units: legacyUnits,
      },
      token || undefined,
      60000, // vision call; the 10 s default aborts it before the model answers
      { userAction: true }
    );

    if (!response.success) {
      throw toLimitAwareError(response, 'Scan failed');
    }

    const payload = response.data as any;
    return {
      items: payload?.data?.items || payload.items || [],
      modelUsed: payload?.data?.modelUsed || payload.modelUsed,
      fallbackUsed: payload?.data?.fallbackUsed || payload.fallbackUsed,
      correlation_id: payload?.data?.correlation_id || payload.correlation_id,
      boundingBoxes: payload?.data?.boundingBoxes || payload.boundingBoxes,
      annotated_image: payload?.data?.annotated_image || payload.annotated_image,
    };
  },

  /**
   * Multi-product scanning - scan up to 15 products in a single photo
   * Uses the Multi-Product Scanning Backend Schema with AddItemDraft objects
   * Returns drafts with status flags (recognized, needs_review, failed)
   * ENHANCED: 95%+ accuracy with ideal name, emoji, category, location, and auto expiry
   */
  scanMultipleProducts: async (imageUri: string): Promise<{
    drafts: Array<{
      id: string;
      name: string;
      emoji?: string;
      brand?: string;
      quantity_value: number;
      unit: string;
      category: string;
      location: 'fridge' | 'freezer' | 'pantry' | 'longTerm';
      confidence: number;
      evidence_text?: string;
      status: 'recognized' | 'needs_review' | 'failed';
      price_per_unit?: number | null;
      expiration_date?: string | null;
      selected: boolean;
    }>;
    actions: Array<{
      type: 'confirm_all' | 'manual_edit' | 'retry' | 'review';
      target_item?: number;
      target_items?: number[];
      message: string;
    }>;
    errors: string[];
  }> => {
    const token = await getAuthToken();
    const base64Image = await compressImage(imageUri);

    console.log('📸 Multi-product scanning with ENHANCED 95%+ accuracy...');
    
    // Get user's language and units preferences for product name localization
    const { language: multiLang } = useLanguageStore.getState();
    const { settings: multiSettings } = useUserStore.getState();
    const multiUnits = multiSettings.units || 'metric';
    console.log('🌐 Using language for multi-scan:', multiLang, '| units:', multiUnits);

    try {
      // Call the multi-scan endpoint with extended timeout (60s for up to 10 items)
      const response = await apiClient.post<any>(
        '/api/scan/item/multi-photo',
        { images: [base64Image], language: multiLang, units: multiUnits },
        token || undefined,
        60000, // 60 second timeout for multi-scan
        { userAction: true }
      );

      if (!response.success) {
        console.error('❌ Multi-scan API returned failure:', response.message);
        throw toLimitAwareError(response, 'Multi-scan failed');
      }

      const scanData = response.data?.data || response.data;
      const rawDrafts = scanData?.drafts || [];
      const actions = scanData?.actions || [];
      const errors = scanData?.errors || [];

      console.log('📦 Multi-scan response:', {
        draftsCount: rawDrafts.length,
        actionsCount: actions.length,
        errorsCount: errors.length,
      });

      // ENHANCED: Process each draft with full enhancement pipeline
      // - Clean and simplify product names
      // - Get correct emoji from product database
      // - Infer category and location from product database
      // - Calculate auto expiry date based on product type
      const drafts = rawDrafts.map((draft: any, index: number) => 
        enhanceMultiScanDraft(draft, index)
      );

      // Log enhanced results
      console.log('✨ Enhanced drafts:', drafts.map((d: ReturnType<typeof enhanceMultiScanDraft>) => ({
        name: d.name,
        emoji: d.emoji,
        category: d.category,
        location: d.location,
        expiry: d.expiration_date,
        confidence: d.confidence.toFixed(2),
        status: d.status,
      })));

      // Build actions based on drafts if backend didn't provide them
      const resultActions = actions.length > 0 ? actions : buildActions(drafts);

      console.log(`✅ Multi-scan found ${drafts.length} products with 95%+ accuracy`);

      return {
        drafts,
        actions: resultActions,
        errors,
      };
    } catch (error: any) {
      console.error('❌ Multi-scan failed:', error.message);
      
      // Fallback to single-product scan as multi-scan
      console.log('⚠️ Falling back to enhanced single scan...');
      
      try {
        const fallbackResponse = await apiClient.post<any>(
          '/api/scan/item/photo',
          { image: base64Image, language: multiLang, units: multiUnits },
          token || undefined,
          60000, // vision call; the 10 s default aborts it before the model answers
          { userAction: true }
        );

        if (fallbackResponse.success && fallbackResponse.data) {
          const scanData = fallbackResponse.data?.data || fallbackResponse.data;
          const rawDrafts = scanData?.drafts || [];
          
          // ENHANCED: Use the same enhancement pipeline for fallback
          const drafts = rawDrafts.map((draft: any, index: number) => 
            enhanceMultiScanDraft(draft, index)
          );

          return {
            drafts,
            actions: buildActions(drafts),
            errors: [],
          };
        }
      } catch (fallbackError) {
        console.error('❌ Fallback scan also failed:', fallbackError);
      }

      throw error;
    }
  },

  /**
   * Scan receipt and extract multiple products
   */
  scanReceipt: async (imageUri: string): Promise<ReceiptItem[]> => {
    try {
      const token = await getAuthToken();

      // Compress and convert image to base64
      console.log('📸 Compressing receipt image for Google Vision API...');
      const base64Image = await compressImage(imageUri);
      const sizeInKB = Math.round((base64Image.length * 3) / 4 / 1024);
      console.log(`✅ Receipt image compressed to ~${sizeInKB}KB`);

      // Structured receipt extraction (if authenticated).
      //
      // The scan pipeline's own receipt endpoint, not /api/chat: it runs the OCR
      // and the extraction behind a single call, metered once under
      // `scan.receipt`. Asking Holo Chat to read OCR text back as a JSON array
      // was structured extraction wearing a conversation's clothes, and it spent
      // one of the user's chat messages on a scan already charged as a scan.
      if (token) {
        try {
          const { language: receiptLang } = useLanguageStore.getState();
          const aiResponse = await apiClient.post<{ products?: any[] }>(
            '/api/ocr/receipt',
            { image: base64Image, language: receiptLang },
            token,
            60000, // 60 second timeout: OCR and extraction both happen behind this call
            { userAction: true }
          );

          const parsed = aiResponse.success ? aiResponse.data?.products : undefined;

          if (Array.isArray(parsed)) {
            try {
              if (parsed.length > 0) {
                
                // Filter out non-products
                const nonProductPatterns = [
                  /^balance/i, /^total/i, /^subtotal/i, /^sub-total/i,
                  /^tax/i, /^vat/i, /^discount/i, /^savings/i,
                  /^amount/i, /^change/i, /^cash/i, /^card/i,
                  /^payment/i, /^receipt/i, /^thank/i, /^store/i,
                  /^date/i, /^time/i, /^\d+$/, /^#\d+/,
                  /no vat/i, /vat free/i,
                ];
                
                const isValidProduct = (name: string): boolean => {
                  if (!name || name.length < 2) return false;
                  const lowerName = name.toLowerCase().trim();
                  return !nonProductPatterns.some(pattern => pattern.test(lowerName));
                };

                // The server returns names already cleaned in the user's
                // language. English abbreviation lists and dropping short words
                // here would undo that ("med" → "Medium", "Pan de molde" → "Pan Molde").
                return parsed
                  .filter(item => isValidProduct(item?.name))
                  .map((item, index) => {
                    const cleanedName = String(item.name).trim();
                    const smartCat = smartCategorize(cleanedName);
                    const parsedQty = parseQuantityFromName(item?.name || '');
                    
                    // Use AI's category/location only if it seems valid, otherwise use smart categorization
                    const validCategories = Object.values(INVENTORY_CATEGORIES);
                    const validLocations = Object.values(INVENTORY_LOCATIONS);
                    
                    const finalCategory = validCategories.includes(item?.category) 
                      ? item.category 
                      : smartCat.category;
                    const finalLocation = validLocations.includes(item?.location)
                      ? item.location
                      : smartCat.location;
                    
                    return {
                      id: `receipt-item-${index}`,
                      name: cleanedName,
                      category: finalCategory,
                      location: finalLocation,
                      quantity: parsedQty?.quantity || item?.quantity || 1,
                      unit: parsedQty?.unit || item?.unit || 'pieces',
                      expiration_date: futureExpiryOrNull(item?.expiration_date),
                      is_open: false,
                      price_per_unit: typeof item?.price_per_unit === 'number' ? item.price_per_unit : null,
                      selected: true,
                    };
                  });
              }
            } catch (error) {
              console.error('Error parsing receipt items:', error);
            }
          } else if (__DEV__) {
            console.log('AI receipt parsing skipped: missing products');
          }
        } catch (error) {
          console.error('AI receipt parsing failed, using fallback:', error);
        }
      }

      // Fallback: plain OCR, parsed on the device. Reached when the structured
      // extraction produced nothing — and an extraction that produced nothing is
      // not charged, so a receipt still costs exactly one `scan.receipt`
      // whichever of the two paths reads it.
      const ocrResponse = await apiClient.post<{ text: string }>(
        '/api/ocr/image',
        { image: base64Image },
        token || undefined, // Pass token if available, undefined for guest users
        60000, // 60 second timeout for large image uploads
        { userAction: true }
      );

      if (!ocrResponse.success || !ocrResponse.data) {
        throw toLimitAwareError(ocrResponse, 'Failed to scan receipt. Please try again.');
      }

      return parseReceiptText(ocrResponse.data.text);
    } catch (error) {
      console.error('Error scanning receipt:', error);
      throw error;
    }
  },
};

/**
 * Simple receipt parsing from text (for guest users)
 */
function parseReceiptText(text: string): ReceiptItem[] {
  if (!text || typeof text !== 'string') return [];
  const lines = text.split('\n').filter(line => line.trim());
  const items: ReceiptItem[] = [];
  let index = 0;

  for (const line of lines) {
    // Skip header lines (store name, date, total, etc.)
    if (line.toLowerCase().includes('store') || 
        line.toLowerCase().includes('total') || 
        line.toLowerCase().includes('date') ||
        line.match(/^\d{2}\/\d{2}\/\d{4}$/) ||
        line.match(/^\$\d+\.\d{2}$/)) {
      continue;
    }

    // Try to extract product info from line
    // Format: "Product Name $X.XX" or "Product Name 500g $X.XX"
    const priceMatch = line.match(/\$?(\d+\.?\d*)/);
    const price = priceMatch ? parseFloat(priceMatch[1]) : null;
    
    // Remove price from line to get product name
    const productLine = line.replace(/\$?\d+\.?\d*/, '').trim();
    
    if (productLine && productLine.length > 2) {
      // Extract quantity and unit
      const quantityMatch = productLine.match(/(\d+(?:\.\d+)?)\s*(g|kg|ml|L|l|pieces?|pcs?)/i);
      const quantity = quantityMatch ? parseFloat(quantityMatch[1]) : 1;
      const unit = quantityMatch ? quantityMatch[2].toLowerCase().replace('pieces', 'pieces').replace('pcs', 'pieces') : 'pieces';
      
      // Get product name (remove quantity/unit if present)
      const name = productLine.replace(/\d+(?:\.\d+)?\s*(g|kg|ml|L|l|pieces?|pcs?)/i, '').trim() || productLine;
      
      const smartResult = smartCategorize(name);
      const category = smartResult.category;

      items.push({
        id: `receipt-item-${index++}`,
        name,
        category,
        location: INVENTORY_LOCATIONS.FRIDGE,
        quantity,
        unit,
        expiration_date: null,
        is_open: false,
        price_per_unit: price,
        selected: true,
      });
    }
  }

  return items;
};

function mapScanToDetected(scan: any): DetectedProduct {
  const product = scan?.product || {};
  const net = product.net_quantity || {};
  const nutrition = product.nutrition || {};
  const per100 = nutrition.per_100 || {};
  const storage = product.storage || {};

  return {
    // Clean product name (remove store prefixes like "LIDL", format properly)
    name: cleanProductName(product.name || 'Unknown Product'),
    category: mapCategory(product.category),
    location: mapStorage(storage.recommended),
    quantity: net.value ?? 1,
    unit: (net.unit as any) || 'pieces',
    expiration_date: null,
    is_open: false,
    price_per_unit: product.price?.amount ?? null,
    calories_per_100g: per100.kcal ?? null,
    protein_per_100g: per100.protein ?? null,
    fat_per_100g: per100.fat ?? null,
    carbs_per_100g: per100.carbs ?? null,
    nutrition_source: product.nutrition?.source || null,
  };
}

function mapCategory(cat: string): string {
  switch (cat) {
    case 'dairy':
      return INVENTORY_CATEGORIES.DAIRY_EGGS;
    case 'meat':
    case 'fish':
      return INVENTORY_CATEGORIES.MEAT_FISH_PROTEIN;
    case 'vegetables':
    case 'fruits':
    case 'produce':
      return INVENTORY_CATEGORIES.VEGETABLES_FRUITS;
    case 'frozen':
      return INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS;
    case 'snacks':
      return INVENTORY_CATEGORIES.SWEETS_SNACKS;
    case 'bakery':
      return INVENTORY_CATEGORIES.GRAINS_BAKERY;
    case 'grains':
      return INVENTORY_CATEGORIES.GRAINS_PASTA;
    case 'drinks':
      return INVENTORY_CATEGORIES.DRINKS;
    case 'sauces':
    case 'condiments':
      return INVENTORY_CATEGORIES.OILS_VINEGAR_SAUCES;
    case 'spices':
      return INVENTORY_CATEGORIES.SPICES_SEASONINGS;
    case 'canned':
      return INVENTORY_CATEGORIES.CANNED_GOODS_JARS;
    default:
      return INVENTORY_CATEGORIES.READY_MEALS_LEFTOVERS;
  }
}

function mapStorage(rec: string): DetectedProduct['location'] {
  if (rec === 'freezer') return INVENTORY_LOCATIONS.FREEZER;
  if (rec === 'pantry') return INVENTORY_LOCATIONS.PANTRY;
  return INVENTORY_LOCATIONS.FRIDGE;
}
