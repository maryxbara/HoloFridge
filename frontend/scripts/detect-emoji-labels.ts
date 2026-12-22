/**
 * detect-emoji-labels.ts
 *
 * Auto-labels each normalized emoji using @xenova/transformers
 * image-to-text captioning (runs locally on CPU, no paid APIs).
 *
 * Falls back to a keyword classifier if model fails.
 *
 * Reads:  holo_emoji_normalized/normalization_metrics.json
 * Writes: holo_emoji_normalized/detection_results.json
 */

import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..');
const NORM_DIR = path.join(ROOT, 'src', 'assets', 'holo_emoji_normalized');
const NEEDS_REGEN = path.join(NORM_DIR, 'needs_regen');
const METRICS_PATH = path.join(NORM_DIR, 'normalization_metrics.json');
const OUTPUT_PATH = path.join(NORM_DIR, 'detection_results.json');

// ─── Taxonomy ─────────────────────────────────────────────────────────
const CATEGORIES: Record<string, string[]> = {
  fruits: [
    'apple', 'banana', 'orange', 'lemon', 'lime', 'grape', 'grapes', 'strawberry',
    'blueberry', 'raspberry', 'cherry', 'cherries', 'peach', 'pear', 'plum',
    'watermelon', 'melon', 'cantaloupe', 'kiwi', 'mango', 'pineapple',
    'coconut', 'avocado', 'fig', 'pomegranate', 'apricot', 'grapefruit',
    'tangerine', 'mandarin', 'papaya', 'passion fruit', 'guava', 'lychee',
    'dragonfruit', 'persimmon', 'fruit', 'berries', 'citrus',
  ],
  vegetables: [
    'carrot', 'broccoli', 'tomato', 'potato', 'onion', 'garlic', 'pepper',
    'bell pepper', 'chili', 'cucumber', 'lettuce', 'cabbage', 'spinach',
    'kale', 'celery', 'corn', 'peas', 'pea', 'beans', 'bean', 'mushroom',
    'eggplant', 'aubergine', 'zucchini', 'squash', 'pumpkin', 'beet',
    'radish', 'turnip', 'asparagus', 'artichoke', 'leek', 'cauliflower',
    'brussels sprout', 'sweet potato', 'yam', 'ginger', 'vegetable',
    'salad', 'herb', 'parsley', 'basil', 'cilantro', 'dill', 'rosemary',
    'thyme', 'mint', 'olive', 'olives',
  ],
  meat: [
    'meat', 'beef', 'steak', 'pork', 'lamb', 'chicken', 'turkey', 'duck',
    'ham', 'bacon', 'sausage', 'salami', 'hot dog', 'ribs', 'drumstick',
    'wing', 'thigh', 'breast', 'leg', 'roast', 'chop', 'cutlet',
    'meatball', 'ground', 'patty', 'jerky', 'prosciutto', 'poultry',
  ],
  fish: [
    'fish', 'salmon', 'tuna', 'shrimp', 'prawn', 'lobster', 'crab',
    'oyster', 'mussel', 'clam', 'squid', 'octopus', 'sardine', 'anchovy',
    'cod', 'trout', 'mackerel', 'sushi', 'sashimi', 'seafood', 'caviar',
  ],
  dairy: [
    'milk', 'cheese', 'butter', 'yogurt', 'cream', 'ice cream', 'egg',
    'eggs', 'cottage cheese', 'sour cream', 'whipped cream', 'mozzarella',
    'cheddar', 'parmesan', 'brie', 'gouda', 'dairy', 'custard',
  ],
  drinks: [
    'water', 'juice', 'coffee', 'tea', 'soda', 'beer', 'wine', 'cocktail',
    'smoothie', 'milkshake', 'lemonade', 'cola', 'espresso', 'cappuccino',
    'latte', 'mocha', 'drink', 'beverage', 'bottle', 'glass', 'cup',
    'mug', 'can', 'champagne', 'whiskey', 'vodka', 'rum', 'gin',
    'tequila', 'sake', 'alcohol', 'liquor', 'bubble tea', 'boba',
  ],
  fast_food: [
    'burger', 'hamburger', 'cheeseburger', 'fries', 'french fries',
    'pizza', 'hot dog', 'taco', 'burrito', 'nachos', 'wrap', 'sandwich',
    'sub', 'kebab', 'shawarma', 'nuggets', 'fried chicken', 'wings',
    'fast food', 'quesadilla', 'pretzel',
  ],
  desserts: [
    'cake', 'pie', 'cookie', 'brownie', 'donut', 'doughnut', 'cupcake',
    'muffin', 'pastry', 'croissant', 'waffle', 'pancake', 'crepe',
    'pudding', 'mousse', 'tart', 'eclair', 'macaron', 'tiramisu',
    'cheesecake', 'dessert', 'biscuit', 'scone',
  ],
  sweets: [
    'candy', 'chocolate', 'lollipop', 'gummy', 'caramel', 'toffee',
    'marshmallow', 'jelly', 'jam', 'honey', 'syrup', 'sugar', 'sweet',
    'bonbon', 'fudge', 'nougat', 'licorice', 'cotton candy',
  ],
  grains: [
    'bread', 'rice', 'pasta', 'noodle', 'noodles', 'spaghetti', 'cereal',
    'oat', 'oats', 'wheat', 'flour', 'bagel', 'toast', 'baguette',
    'roll', 'cracker', 'tortilla', 'grain', 'quinoa', 'couscous',
    'barley', 'rye', 'corn', 'popcorn',
  ],
  pantry: [
    'salt', 'pepper', 'spice', 'oil', 'vinegar', 'sauce', 'ketchup',
    'mustard', 'mayonnaise', 'soy sauce', 'dressing', 'seasoning',
    'cinnamon', 'vanilla', 'baking', 'yeast', 'powder', 'can', 'jar',
    'tin', 'soup', 'broth', 'stock', 'nut', 'nuts', 'peanut', 'almond',
    'walnut', 'cashew', 'pistachio', 'hazelnut', 'seed', 'seeds',
    'sunflower', 'sesame', 'chia', 'flax', 'coconut oil', 'olive oil',
    'tofu', 'tempeh', 'bean', 'lentil', 'chickpea',
  ],
  prepared_food: [
    'plate', 'bowl', 'dish', 'meal', 'food', 'dinner', 'lunch',
    'breakfast', 'snack', 'appetizer', 'salad', 'soup', 'stew',
    'curry', 'risotto', 'paella', 'ramen', 'pho', 'dumpling',
    'spring roll', 'empanada', 'gyoza', 'dim sum', 'fried rice',
    'cooked', 'grilled', 'baked', 'roasted', 'steamed',
  ],
  kitchen_icons: [
    'fork', 'knife', 'spoon', 'chopstick', 'chopsticks', 'pan', 'pot',
    'cutting board', 'blender', 'mixer', 'oven', 'microwave', 'toaster',
    'kettle', 'refrigerator', 'fridge', 'stove', 'grill', 'spatula',
    'whisk', 'ladle', 'colander', 'peeler', 'grater', 'rolling pin',
    'kitchen', 'utensil', 'plate', 'bowl', 'tray', 'basket', 'timer',
    'scale', 'measuring', 'apron', 'chef', 'hat', 'recipe', 'cookbook',
  ],
};

const STOPWORDS = new Set([
  'a', 'an', 'the', 'of', 'with', 'and', 'on', 'in', 'is', 'it', 'to',
  'for', 'at', 'by', 'this', 'that', 'from', 'or', 'as', 'be', 'was',
  'are', 'were', 'been', 'has', 'have', 'had', 'do', 'does', 'did',
  'will', 'would', 'could', 'should', 'may', 'might', 'shall', 'can',
  'image', 'picture', 'photo', 'illustration', 'icon', 'emoji', 'cartoon',
  'drawing', 'graphic', 'clipart', 'vector', 'design', 'art', 'style',
  'colored', 'colorful', 'white', 'black', 'background', 'transparent',
  'small', 'large', 'big', 'little', 'single', 'one', 'two', 'three',
  'some', 'piece', 'pieces', 'whole', 'half', 'fresh', 'ripe',
]);

// ─── Helpers ──────────────────────────────────────────────────────────

function captionToLabel(caption: string): { label: string; aliases: string[]; category: string; confidence: number } {
  const lc = caption.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
  const words = lc.split(/\s+/).filter(w => w.length > 1 && !STOPWORDS.has(w));

  // Score each category
  let bestCategory = 'other';
  let bestScore = 0;
  let bestKeyword = '';

  for (const [cat, keywords] of Object.entries(CATEGORIES)) {
    for (const kw of keywords) {
      const kwWords = kw.split(/\s+/);
      // Check if keyword appears in caption
      if (kwWords.length === 1) {
        if (words.includes(kw)) {
          const score = kw.length; // longer keywords are more specific
          if (score > bestScore) {
            bestScore = score;
            bestCategory = cat;
            bestKeyword = kw;
          }
        }
      } else {
        // Multi-word keyword
        if (lc.includes(kw)) {
          const score = kw.length + 5; // bonus for multi-word match
          if (score > bestScore) {
            bestScore = score;
            bestCategory = cat;
            bestKeyword = kw;
          }
        }
      }
    }
  }

  // Label: use best keyword or first meaningful word
  const label = bestKeyword || words[0] || 'unknown';

  // Aliases: all meaningful words from caption (deduplicated)
  const aliases = [...new Set(words)].filter(w => w !== label).slice(0, 5);

  // Confidence: rough heuristic
  const confidence = bestScore > 0 ? Math.min(1.0, bestScore / 10) : 0.1;

  return { label, aliases, category: bestCategory, confidence };
}

interface DetectionResult {
  id: string;
  filename: string;
  label: string;
  aliases: string[];
  category: string;
  caption: string;
  confidence: number;
  flags: string[];
}

// ─── Main ─────────────────────────────────────────────────────────────

async function main() {
  console.log('=== Emoji Detection / Labeling Pipeline ===\n');

  // Load metrics
  if (!fs.existsSync(METRICS_PATH)) {
    console.error(`Missing ${METRICS_PATH}. Run emoji:normalize first.`);
    process.exit(1);
  }

  const metrics: Array<{
    id: string;
    filename: string;
    sourceFilename: string;
    flags: string[];
  }> = JSON.parse(fs.readFileSync(METRICS_PATH, 'utf-8'));

  // Filter out FAIL items (they're in needs_regen)
  const validItems = metrics.filter(m => !m.flags.includes('FAIL'));
  const failItems = metrics.filter(m => m.flags.includes('FAIL'));
  console.log(`Valid items: ${validItems.length}, Failed: ${failItems.length}\n`);

  // Try loading @xenova/transformers for captioning
  let pipeline: any = null;
  let captioner: any = null;

  try {
    console.log('Loading @xenova/transformers image captioning model...');
    console.log('(First run downloads ~350MB model – subsequent runs use cache)\n');

    const transformers = await import('@xenova/transformers');
    pipeline = transformers.pipeline;

    captioner = await pipeline('image-to-text', 'Xenova/vit-gpt2-image-captioning', {
      // Use default cache directory
    });
    console.log('Model loaded successfully.\n');
  } catch (err: any) {
    console.warn(`Could not load captioning model: ${err.message}`);
    console.warn('Falling back to filename-based detection.\n');
  }

  const results: DetectionResult[] = [];

  // Process valid items
  for (let i = 0; i < validItems.length; i++) {
    const item = validItems[i];
    const imgPath = path.join(NORM_DIR, item.filename);

    process.stdout.write(`[${i + 1}/${validItems.length}] ${item.filename} ... `);

    let caption = '';
    let confidence = 0;
    const flags: string[] = [];

    try {
      if (captioner) {
        // Use model for captioning
        const result = await captioner(imgPath);
        caption = (result?.[0]?.generated_text || '').trim();
      }
    } catch (err: any) {
      console.warn(`  caption error: ${err.message}`);
    }

    // If no caption, try filename-based (won't help with UUID names, but safe fallback)
    if (!caption) {
      // Try to extract something from sourceFilename (UUIDs won't help)
      caption = item.sourceFilename
        .replace(/\.png$/i, '')
        .replace(/[_-]/g, ' ')
        .replace(/[0-9A-F]{8}/gi, '') // remove UUID segments
        .trim();
    }

    const parsed = captionToLabel(caption);

    if (parsed.confidence < 0.3) {
      flags.push('LOW_CONFIDENCE');
    }

    if (parsed.label === 'unknown') {
      flags.push('LOW_CONFIDENCE');
    }

    results.push({
      id: item.id,
      filename: item.filename,
      label: parsed.label,
      aliases: parsed.aliases,
      category: parsed.category,
      caption,
      confidence: +parsed.confidence.toFixed(3),
      flags,
    });

    console.log(`"${caption}" → ${parsed.label} [${parsed.category}]${flags.length ? ' ' + flags.join(',') : ''}`);
  }

  // Add fail items with unknown labels
  for (const item of failItems) {
    results.push({
      id: item.id,
      filename: item.filename,
      label: 'unknown',
      aliases: [],
      category: 'other',
      caption: '',
      confidence: 0,
      flags: ['FAIL', 'LOW_CONFIDENCE'],
    });
  }

  // Sort by id
  results.sort((a, b) => a.id.localeCompare(b.id));

  // Write
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(results, null, 2));
  console.log(`\nWrote ${OUTPUT_PATH}`);

  // Summary
  const labeled = results.filter(r => r.label !== 'unknown').length;
  const lowConf = results.filter(r => r.flags.includes('LOW_CONFIDENCE')).length;
  console.log(`\n=== Summary ===`);
  console.log(`Total: ${results.length}`);
  console.log(`Labeled: ${labeled}`);
  console.log(`Low confidence: ${lowConf}`);
  console.log(`Unknown: ${results.length - labeled}`);

  // Category breakdown
  const catCounts: Record<string, number> = {};
  for (const r of results) {
    catCounts[r.category] = (catCounts[r.category] || 0) + 1;
  }
  console.log('\nCategory breakdown:');
  for (const [cat, count] of Object.entries(catCounts).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${cat}: ${count}`);
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
