/**
 * Image Audit Service
 * Vision-based image analysis: captioning, food-only classification, match scoring, phash computation.
 * Used by the audit script and replacement pipeline.
 */

import OpenAI from 'openai';
import sharp from 'sharp';

// --------------- Types ---------------

export interface VisionAnalysis {
  caption: string;
  isFood: boolean;
  isFoodScore: number;
  hasPeople: boolean;
  hasTextWatermark: boolean;
}

export interface AuditResult {
  recipeId: string;
  imageUrl: string;
  caption: string;
  matchScore: number;
  isFoodScore: number;
  isFood: boolean;
  hasPeople: boolean;
  hasTextWatermark: boolean;
  phash: string;
  decision: 'keep' | 'replace' | 'manual_review';
}

export interface RecipeRow {
  id: string;
  title: string;
  cuisine: string | null;
  meal_type: string | null;
  ingredients: any;
  image_url: string | null;
  image_locked: boolean | null;
}

// --------------- Keyword extraction (shared with matchers) ---------------

const FILLER = new Set([
  'healthy','easy','quick','simple','best','homemade','meal','prep','low','kcal','cal',
  'high','protein','gluten','free','no','sugar','added','fat','keto','vegan','vegetarian',
  'paleo','whole30','clean','light','lean','skinny','diet','macro','friendly','style',
  'inspired','classic','traditional','authentic','ultimate','perfect','delicious','gf','sf',
  'lf','hf','ii','iii','iv','v','with','and','the','a','an','of','in','on','for','from',
  'raw','fresh','organic','budget','filling','hearty','satisfying','warming','cooling',
  'heavy','veg','loaded','creamy','crispy','crunchy','tender','juicy','rich','savory',
  'sweet','spicy','mild','smoky','tangy','zesty','aromatic','fragrant',
]);

const SYNONYMS: Record<string, string> = {
  aubergine:'eggplant', courgette:'zucchini', garbanzo:'chickpea', rocket:'arugula',
  capsicum:'bell pepper', coriander:'cilantro', prawns:'shrimp', prawn:'shrimp',
  pak:'bok', choi:'choy',
};

const DIET_TAG_RE = /\b(no sugar|sugar free|gluten free|gf|sf|keto|paleo|vegan|vegetarian|high protein|low carb|low fat|whole30|pescatarian)\b/gi;

export function extractDishKeywords(title: string): string[] {
  return title.toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(DIET_TAG_RE, ' ')
    .replace(/[+–—"]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map(w => SYNONYMS[w] || w)
    .filter(w => w.length > 2 && !FILLER.has(w));
}

// --------------- Vision analysis via OpenAI ---------------

export async function analyzeImageWithVision(
  openai: OpenAI,
  imageUrl: string,
  model: string = 'gpt-4o-mini',
): Promise<VisionAnalysis> {
  const resp = await openai.chat.completions.create({
    model,
    messages: [
      {
        role: 'system',
        content: 'You are a food image classifier. Respond ONLY with valid JSON, no markdown.',
      },
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `Analyze this image and respond with JSON:
{
  "caption": "one short factual sentence describing what is in the image",
  "is_food_only": true/false (is this ONLY a photo of prepared food/dish? no people, no landscapes, no objects),
  "is_food_confidence": 0.0-1.0,
  "has_people": true/false (any people, hands, faces, body parts visible?),
  "has_text_watermark": true/false (any text, logos, watermarks, brand packaging visible?)
}`,
          },
          {
            type: 'image_url',
            image_url: { url: imageUrl, detail: 'low' },
          },
        ],
      },
    ],
    response_format: { type: 'json_object' },
    temperature: 0.1,
    max_tokens: 200,
  });

  const raw = resp.choices?.[0]?.message?.content?.trim() || '{}';
  try {
    const parsed = JSON.parse(raw);
    return {
      caption: parsed.caption || '',
      isFood: !!parsed.is_food_only,
      isFoodScore: typeof parsed.is_food_confidence === 'number' ? parsed.is_food_confidence : (parsed.is_food_only ? 0.9 : 0.1),
      hasPeople: !!parsed.has_people,
      hasTextWatermark: !!parsed.has_text_watermark,
    };
  } catch {
    return { caption: raw, isFood: false, isFoodScore: 0, hasPeople: false, hasTextWatermark: false };
  }
}

// --------------- Match scoring ---------------

export function computeMatchScore(caption: string, recipeTitle: string): number {
  const captionWords = new Set(
    caption.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 2),
  );
  const titleKeywords = extractDishKeywords(recipeTitle);
  if (titleKeywords.length === 0) return 0;

  let matches = 0;
  for (const kw of titleKeywords) {
    if (captionWords.has(kw)) matches++;
    // partial match for compound words
    for (const cw of captionWords) {
      if (cw !== kw && (cw.includes(kw) || kw.includes(cw)) && cw.length > 3) {
        matches += 0.5;
        break;
      }
    }
  }

  const ratio = matches / titleKeywords.length;
  return Math.min(100, Math.round(ratio * 100));
}

// --------------- Perceptual hash (dHash 8x8) ---------------

export async function computePhash(imageUrlOrBuffer: string | Buffer): Promise<string> {
  let inputBuffer: Buffer;

  if (typeof imageUrlOrBuffer === 'string') {
    const resp = await fetch(imageUrlOrBuffer);
    if (!resp.ok) throw new Error(`Failed to fetch image: ${resp.status}`);
    inputBuffer = Buffer.from(await resp.arrayBuffer());
  } else {
    inputBuffer = imageUrlOrBuffer;
  }

  // dHash: resize to 9x8 grayscale, compare adjacent pixels
  const { data, info } = await sharp(inputBuffer)
    .resize(9, 8, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let hash = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = data[y * info.width + x];
      const right = data[y * info.width + x + 1];
      hash += left < right ? '1' : '0';
    }
  }

  // Convert 64-bit binary string to 16-char hex
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(hash.substring(i, i + 4), 2).toString(16);
  }
  return hex;
}

export function hammingDistance(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  const aBin = BigInt('0x' + a);
  const bBin = BigInt('0x' + b);
  let xor = aBin ^ bBin;
  let dist = 0;
  while (xor > 0n) {
    dist += Number(xor & 1n);
    xor >>= 1n;
  }
  return dist;
}

// --------------- Decision logic ---------------

export function makeDecision(analysis: VisionAnalysis, matchScore: number): 'keep' | 'replace' | 'manual_review' {
  if (analysis.hasPeople) return 'replace';
  if (analysis.hasTextWatermark) return 'replace';
  if (analysis.isFoodScore < 0.5) return 'replace';
  if (matchScore < 30) return 'replace';

  if (analysis.isFoodScore >= 0.8 && matchScore >= 60) return 'keep';

  return 'manual_review';
}

// --------------- Duplicate clustering ---------------

export function clusterByPhash(
  items: Array<{ recipeId: string; phash: string }>,
  threshold: number = 5,
): Map<string, string[]> {
  const clusters = new Map<string, string[]>();
  const assigned = new Set<string>();
  let groupId = 0;

  for (let i = 0; i < items.length; i++) {
    if (assigned.has(items[i].recipeId)) continue;

    const group = [items[i].recipeId];
    assigned.add(items[i].recipeId);

    for (let j = i + 1; j < items.length; j++) {
      if (assigned.has(items[j].recipeId)) continue;
      if (hammingDistance(items[i].phash, items[j].phash) <= threshold) {
        group.push(items[j].recipeId);
        assigned.add(items[j].recipeId);
      }
    }

    if (group.length > 1) {
      const gid = `dup_${groupId++}`;
      clusters.set(gid, group);
    }
  }

  return clusters;
}

// --------------- Search query builder for Pexels ---------------

export function buildSearchQueries(title: string, cuisine?: string | null): string[] {
  const cleaned = title
    .replace(/\([^)]*\)/g, ' ')
    .replace(DIET_TAG_RE, ' ')
    .replace(/[+–—"]/g, ' ')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleaned.split(' ').filter(w => w.length > 1 && !FILLER.has(w.toLowerCase()));
  const keywords = extractDishKeywords(title);

  const CUISINES_SET = new Set([
    'thai','mexican','italian','korean','japanese','chinese','indian','mediterranean','greek',
    'french','german','american','british','spanish','vietnamese','moroccan','turkish','lebanese',
  ]);
  const PROTEINS_SET = new Set([
    'chicken','turkey','beef','pork','lamb','salmon','tuna','cod','shrimp','fish',
    'tofu','lentil','lentils','chickpea','chickpeas','egg','eggs','duck','steak',
  ]);
  const DISH_TYPES_SET = new Set([
    'salad','soup','stew','curry','bowl','pasta','noodles','rice','tacos','wrap',
    'burger','pizza','casserole','frittata','omelette','pancake','pancakes','risotto',
    'ramen','chili','kebab','sushi','pie','cake','muffin',
  ]);

  const cuisineTokens = keywords.filter(w => CUISINES_SET.has(w));
  const proteinTokens = keywords.filter(w => PROTEINS_SET.has(w));
  const dishTokens = keywords.filter(w => DISH_TYPES_SET.has(w));
  const otherTokens = keywords.filter(w => !CUISINES_SET.has(w) && !PROTEINS_SET.has(w) && !DISH_TYPES_SET.has(w));

  const queries: string[] = [];

  // Q1: full cleaned title + food
  queries.push(words.slice(0, 6).join(' ') + ' food');

  // Q2: cuisine + protein + dish type
  const q2Parts = [...cuisineTokens.slice(0, 1), ...proteinTokens.slice(0, 1), ...dishTokens.slice(0, 1)];
  if (q2Parts.length >= 2) {
    queries.push(q2Parts.join(' ') + ' dish');
  }

  // Q3: dish type + main ingredient
  if (dishTokens.length > 0 && (proteinTokens.length > 0 || otherTokens.length > 0)) {
    const mainIng = proteinTokens[0] || otherTokens[0];
    queries.push(`${dishTokens[0]} ${mainIng} food plate`);
  }

  // Q4: protein + dish type fallback
  if (proteinTokens.length > 0 && dishTokens.length > 0) {
    queries.push(`${proteinTokens[0]} ${dishTokens[0]} food`);
  }

  // Q5: cuisine fallback
  if (cuisine && !queries.some(q => q.toLowerCase().includes(cuisine.toLowerCase()))) {
    queries.push(`${cuisine} ${(dishTokens[0] || proteinTokens[0] || 'dish')} food`);
  }

  // Deduplicate
  const seen = new Set<string>();
  return queries.filter(q => {
    const k = q.toLowerCase().trim();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// --------------- AI image prompt builder ---------------

export function buildGenerationPrompt(title: string, ingredients: any[], cuisine?: string | null): string {
  const keywords = extractDishKeywords(title);
  const DISH_TYPES_SET = new Set([
    'salad','soup','stew','curry','bowl','pasta','noodles','rice','tacos','wrap',
    'burger','pizza','casserole','frittata','omelette','pancake','pancakes','risotto',
    'ramen','chili','kebab','sushi','pie','cake','muffin','skillet',
  ]);

  const dishType = keywords.find(w => DISH_TYPES_SET.has(w)) || 'dish';

  let keyIngs: string[] = [];
  if (Array.isArray(ingredients)) {
    keyIngs = ingredients
      .slice(0, 5)
      .map((ing: any) => (typeof ing === 'string' ? ing : ing?.name || ''))
      .filter(Boolean);
  }

  const angleMap: Record<string, string> = {
    soup: '45-degree angle', stew: '45-degree angle', bowl: 'overhead',
    salad: 'overhead', pizza: 'overhead', pasta: '45-degree angle',
    burger: 'eye-level', sandwich: 'eye-level', cake: '45-degree angle',
  };
  const angle = angleMap[dishType] || '45-degree angle';

  const plateMap: Record<string, string> = {
    soup: 'deep ceramic bowl', stew: 'rustic pot', bowl: 'wide shallow bowl',
    salad: 'large plate', pizza: 'wooden board', burger: 'plate with parchment',
  };
  const plate = plateMap[dishType] || 'elegant white plate';

  const cleanTitle = title.replace(/\([^)]*\)/g, '').replace(DIET_TAG_RE, '').replace(/\s+/g, ' ').trim();

  return [
    `Photorealistic editorial food photograph of ${cleanTitle}.`,
    keyIngs.length > 0 ? `Showing: ${keyIngs.join(', ')}.` : '',
    `Plating: ${dishType} served on a ${plate}.`,
    `Angle: ${angle}.`,
    `Lighting: soft natural daylight from the left.`,
    `Background: clean light marble surface.`,
    `Style: high-end food magazine, ultra-sharp, shallow depth of field.`,
    `Absolutely NO people, NO hands, NO text, NO logos, NO watermarks, NO packaging.`,
  ].filter(Boolean).join('\n');
}
