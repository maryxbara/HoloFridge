/**
 * Recipe Photo Generation Service (recipes_core)
 *
 * Generates premium 16:9 recipe photos in a single consistent style and verifies
 * they match the intended dish + key components.
 *
 * Flow per recipe:
 * - Build strict prompt (A-F template)
 * - Generate image (DALL-E 3 by default) -> crop/resize to 2048x1152 webp
 * - Verify with OpenAI vision (GPT-5.2 class model via Responses API)
 * - Upload to Supabase Storage (public bucket)
 * - Update recipe_assets + recipes_core.image_url (cache-busted)
 */

import crypto from 'crypto';
import sharp from 'sharp';
import OpenAI from 'openai';
import { installAiBilling } from '../utils/aiBilling.js';
import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';
import { ensureRecipeImageVariants } from './recipeImageVariants.js';

export type RecipeCoreForImage = {
  id: string;
  title: string;
  description: string | null;
  cuisine: string | null;
  meal_type: string | null;
  diet_type: string | null;
  ingredients: any[];
  steps: any[];
  image_url: string | null;
};

export type GenerateOptions = {
  force: boolean;
  styleVersion: string;
  bucket: string;
  batchId: string;
  batchPosition: number;
  maxAttempts: number;
};

type VerificationResult = {
  ok: boolean;
  issues: string[];
  strongerConstraints?: string[];
  notThis?: string[];
};

const STYLE_REFERENCE = {
  version: 'style-2026-01-14-white-studio-gpt-image-1',
  // Derived from the user-provided reference image:
  // - High-key studio lighting
  // - Clean seamless white background
  // - Centered composition, minimal/no props, product-photo feel
  // - Crisp, natural textures, realistic food photo (not illustration)
  description:
    'high-key studio food photography on a seamless pure white background, soft diffused lighting with gentle soft shadows, centered dish, no props, premium commercial product-photo look, slight overhead/3-4 angle, sharp focus on food textures, natural colors, no visible table surface',
};

// Final output: 1920x1080 (16:9 Full HD) - standard video/display resolution
const IMAGE_TARGET = { width: 1920, height: 1080, format: 'webp' as const };

// Negative prompt elements to avoid in generated images
const NEGATIVE_PROMPT_ELEMENTS = [
  'no people',
  'no hands',
  'no text',
  'no watermark',
  'no tableware',
  'no kitchen background',
  'no dark background',
  'no extra objects',
  'no distorted food',
  'no unrealistic colors',
];

function mustGetEnv(name: string): string {
  // Prefer validated env (loads .env automatically), fallback to raw process.env for runtime overrides.
  const v = (env as any)[name] || process.env[name];
  if (!v) throw new Error(`Missing required env var: ${name}`);
  return v;
}

function getOptionalEnv(name: string): string | undefined {
  const v = (env as any)[name] || process.env[name];
  return v || undefined;
}

function isProviderBillingInactiveError(message: string): boolean {
  const m = (message || '').toLowerCase();
  return (
    m.includes('account is not active') ||
    m.includes('billing') ||
    m.includes('payment') ||
    m.includes("doesn't have any credits") ||
    m.includes('no credits') ||
    m.includes('credits or licenses') ||
    m.includes('purchase those on') ||
    m.includes('does not have permission to execute')
  );
}

function toSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function pickKeyComponents(recipe: RecipeCoreForImage): string[] {
  const raw = (recipe.ingredients || [])
    .map((i: any) => (i?.canonical_name || i?.name || '').toString().trim())
    .filter((s: string) => s.length > 0);

  // Filter out low-signal / typically non-visual ingredients that cause false QA failures
  const nonVisual = new Set(
    [
      'salt',
      'pepper',
      'black pepper',
      'white pepper',
      'water',
      'oil',
      'vegetable oil',
      'olive oil',
      'canola oil',
      'flour',
      'all-purpose flour',
      'wheat flour',
      'sugar',
      'brown sugar',
      'baking powder',
      'baking soda',
      'vanilla',
      'vanilla extract',
      'butter',
      'margarine',
      'milk',
      'cream',
      'egg',
      'eggs',
    ].map((s) => s.toLowerCase())
  );

  const filteredRaw = raw.filter((s: string) => !nonVisual.has(s.toLowerCase()));

  // De-dup preserving order
  const seen = new Set<string>();
  const dedup: string[] = [];
  for (const s of filteredRaw) {
    const k = s.toLowerCase();
    if (!seen.has(k)) {
      seen.add(k);
      dedup.push(s);
    }
    if (dedup.length >= 12) break;
  }

  // Bias toward visually distinct ingredients
  const visualBias = [
    'basil',
    'tomato',
    'mozzarella',
    'cheese',
    'potato',
    'potatoes',
    'onion',
    'chicken',
    'beef',
    'salmon',
    'shrimp',
    'egg',
    'avocado',
    'rice',
    'noodles',
    'pasta',
    'tortilla',
    'beans',
    'mushroom',
    'spinach',
    'chocolate',
    'strawberry',
    'blueberry',
  ];

  const prioritized: string[] = [];
  for (const bias of visualBias) {
    const found = dedup.find((x) => x.toLowerCase().includes(bias));
    if (found && !prioritized.includes(found)) prioritized.push(found);
  }

  for (const x of dedup) {
    if (!prioritized.includes(x)) prioritized.push(x);
    if (prioritized.length >= 8) break;
  }

  return prioritized.slice(0, 8);
}

function detectDishFormat(title: string, mealType?: string | null): string {
  const t = (title || '').toLowerCase();
  const m = (mealType || '').toLowerCase();

  const rules: Array<[RegExp, string]> = [
    [/taco|tacos/, 'tacos in tortillas'],
    [/pizza/, 'round pizza with sliced wedges'],
    [/ramen|pho|noodle soup/, 'noodle soup in a bowl'],
    [/soup|stew|chowder/, 'soup in a bowl'],
    [/salad/, 'salad in a bowl'],
    [/burger/, 'burger stacked in a bun'],
    [/sandwich|panini|toast/, 'sandwich/toast, cut to show filling'],
    [/pasta|spaghetti|penne|lasagna|ravioli|gnocchi/, 'pasta in a bowl or plate'],
    [/curry/, 'curry in a bowl'],
    [/sushi/, 'sushi rolls arranged neatly'],
    // Desserts vary widely; avoid forcing slice-only to reduce false mismatches
    [/cake|brownie|pie|tart|cookie|cookies/, 'dessert presentation that matches the dish (slice, whole, or pieces as appropriate)'],
    [/pancake|pancakes/, 'stack of pancakes'],
    [/waffle|waffles/, 'waffles plated'],
    [/omelet|omelette/, 'folded omelette'],
    [/kugel/, 'baked casserole/loaf slice with a golden-brown crust (kugel), served as a square or wedge slice'],
  ];

  for (const [re, fmt] of rules) {
    if (re.test(t)) return fmt;
  }
  if (m === 'dessert') return 'dessert plated as a slice/piece';
  if (m === 'breakfast') return 'breakfast plate/bowl';
  return 'plated dish, format must match the dish name';
}

function isAmbiguousDishName(title: string): boolean {
  const t = (title || '').toLowerCase().trim();
  if (!t) return true;

  // If it contains "style" but lacks a recognizable food anchor, treat as ambiguous.
  const hasStyle = /\bstyle\b/.test(t) || /\ba la\b/.test(t) || /\bà la\b/.test(t);

  const foodAnchors = [
    'salad',
    'soup',
    'stew',
    'curry',
    'pizza',
    'pasta',
    'noodle',
    'rice',
    'cake',
    'pie',
    'tart',
    'cookie',
    'bread',
    'pudding',
    'toast',
    'sandwich',
    'burger',
    'taco',
    'omelet',
    'omelette',
    'steak',
    'chicken',
    'fish',
    'salmon',
    'shrimp',
    'wings',
  ];
  const hasFoodAnchor = foodAnchors.some((a) => t.includes(a));

  // Very short titles that are not food anchors are ambiguous (e.g., "Favorite", "Classic").
  const words = t.split(/\s+/).filter(Boolean);
  const tooGenericShort = words.length <= 2 && !hasFoodAnchor;

  return (hasStyle && !hasFoodAnchor) || tooGenericShort;
}

/**
 * Build the strict prompt for gpt-image-1 model
 * Uses the template specified in the task requirements for consistent white-background studio photography
 */
export function buildStrictPrompt(recipe: RecipeCoreForImage, styleVersion: string): { prompt: string; keyComponents: string[]; dishFormat: string } {
  const dishName = recipe.title;
  const components = pickKeyComponents(recipe);
  const dishFormat = detectDishFormat(recipe.title, recipe.meal_type);
  const description = (recipe.description || '').toString().trim().slice(0, 220);
  const ambiguous = isAmbiguousDishName(recipe.title);
  const t = (recipe.title || '').toLowerCase();
  const avoidLookalikes: string[] = [];
  if (t.includes('kugel')) {
    avoidLookalikes.push('pasta', 'lasagna', 'spaghetti casserole', 'mac and cheese');
  }

  // Build prompt using the new gpt-image-1 template for consistent white-background studio photography
  const promptParts = [
    `Professional studio food photography of ${dishName}.`,
    'Single dish only.',
    'Golden baked texture, fresh ingredients, realistic food details.',
    'One portion slightly separated if applicable (e.g. slice pulled out, cheese stretch).',
    'Clean pure white background.',
    'Centered composition.',
    'Soft diffused studio lighting.',
    'No people, no hands, no text, no props, no plates, no table.',
    'Ultra-realistic, high-detail food photography.',
    'Shot on 85mm lens, shallow depth of field.',
    'Horizontal composition.',
    '16:9 aspect ratio.',
  ];

  // Add key components visibility requirement
  if (components.length > 0) {
    promptParts.push(`Must clearly show: ${components.join(', ')}.`);
  }

  // Add dish format requirement
  promptParts.push(`Dish format: ${dishFormat}.`);

  // Add context from description if available
  if (description) {
    promptParts.push(`Context: ${description}.`);
  }

  // Add ambiguity hint if needed
  if (ambiguous) {
    promptParts.push('Note: prioritize depicting a finished plated dish consistent with the description and key components.');
  }

  // Add lookalike avoidance
  if (avoidLookalikes.length > 0) {
    promptParts.push(`This is NOT: ${avoidLookalikes.join(', ')}.`);
  }

  // Add negative prompt elements
  promptParts.push(`Avoid: ${NEGATIVE_PROMPT_ELEMENTS.join(', ')}.`);

  const prompt = promptParts.join('\n');
  return { prompt, keyComponents: components, dishFormat };
}

function sha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function cropResizeToTarget(input: Buffer): Promise<Buffer> {
  // Ensure final output is exact 2048x1152 WEBP.
  // If input isn't 16:9, center-crop to 16:9 then resize.
  const img = sharp(input);
  const meta = await img.metadata();
  const w = meta.width || 0;
  const h = meta.height || 0;
  if (!w || !h) throw new Error('Unable to read image dimensions');

  const targetRatio = IMAGE_TARGET.width / IMAGE_TARGET.height; // 16:9
  const currentRatio = w / h;

  let pipeline = img;
  if (Math.abs(currentRatio - targetRatio) > 0.01) {
    if (currentRatio > targetRatio) {
      // Too wide -> crop width
      const newW = Math.round(h * targetRatio);
      const left = Math.max(0, Math.floor((w - newW) / 2));
      pipeline = pipeline.extract({ left, top: 0, width: newW, height: h });
    } else {
      // Too tall -> crop height
      const newH = Math.round(w / targetRatio);
      const top = Math.max(0, Math.floor((h - newH) / 2));
      pipeline = pipeline.extract({ left: 0, top, width: w, height: newH });
    }
  }

  return pipeline
    .resize(IMAGE_TARGET.width, IMAGE_TARGET.height, { fit: 'fill' })
    .webp({ quality: 92 })
    .toBuffer();
}

function createOpenAIClient(): OpenAI {
  const apiKey = mustGetEnv('OPENAI_API_KEY');
  const baseURL = process.env.OPENAI_BASE_URL || env.OPENAI_BASE_URL;
  const timeout = Number(process.env.OPENAI_TIMEOUT_MS || 120000); // 2 minutes
  // A fresh client per call, so billing is installed per call too. Image
  // generation is the most expensive thing here by an order of magnitude.
  return installAiBilling(new OpenAI({ apiKey, baseURL, timeout }), 'openai')!;
}

async function generateWithDalle(prompt: string): Promise<Buffer> {
  const openai = createOpenAIClient();
  // Use gpt-image-1 as default for high-quality food photography
  const model = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1';

  // Model-specific configurations:
  // gpt-image-1: sizes 1024x1024, 1024x1536, 1536x1024, auto; quality: low, medium, high, auto
  // dall-e-3: sizes 1024x1024, 1024x1792, 1792x1024; quality: standard, hd
  let size: string;
  let quality: string;
  
  if (model === 'gpt-image-1') {
    size = '1536x1024'; // Landscape, will be cropped to 16:9 (2048x1152)
    quality = 'high';
  } else {
    // dall-e-3
    size = '1792x1024'; // Landscape, closer to 16:9
    quality = 'hd';
  }

  // Build request parameters
  const requestParams: any = {
    model,
    prompt,
    size,
    quality,
    n: 1,
  };
  
  // Only add response_format for models that support it (not gpt-image-1)
  if (model !== 'gpt-image-1') {
    requestParams.response_format = 'b64_json';
  }

  console.log(`[IMAGE_GEN] Calling OpenAI images.generate with model=${model}, size=${size}, quality=${quality}`);
  
  const res = await openai.images.generate(requestParams);

  // gpt-image-1 returns b64_json by default, other models return based on response_format
  const b64 = (res as any)?.data?.[0]?.b64_json;
  if (!b64) {
    throw new Error('Image generation returned no b64 payload');
  }
  return Buffer.from(b64, 'base64');
}

async function verifyImageMatches(
  imageWebp: Buffer,
  dishName: string,
  keyComponents: string[],
  dishFormat: string
): Promise<VerificationResult> {
  const openai = createOpenAIClient();
  const visionModel = process.env.OPENAI_VERIFY_MODEL || process.env.OPENAI_RESPONSES_MODEL || 'gpt-5.2';

  const imgB64 = imageWebp.toString('base64');
  const ambiguous = isAmbiguousDishName(dishName);
  const content = [
    {
      type: 'input_text',
      text:
        'You are a strict QA checker for recipe photos. ' +
        'Decide whether the image clearly depicts the intended dish and correct dish format (tacos vs burrito, soup vs pasta, etc). ' +
        'Do NOT require invisible ingredients (salt, flour, water, oils) to be visible. ' +
        (ambiguous
          ? 'The dish name may be non-descriptive; in that case, pass if this is clearly a finished plated dish (not an ingredient flat-lay) that plausibly matches the key components and format. '
          : 'Only fail if the dish identity or format is clearly wrong or unclear. ') +
        'If mismatch/unclear, list issues and propose stronger constraints for a retry, and list 1-3 common wrong dishes in notThis. ' +
        'Respond as JSON only with keys: ok (boolean), issues (string[]), strongerConstraints (string[]), notThis (string[]).',
    },
    {
      type: 'input_text',
      text: `Intended dish name: ${dishName}\nDish format requirement: ${dishFormat}\nKey components that must be visible (as applicable): ${keyComponents.join(', ')}`,
    },
    {
      type: 'input_image',
      image_url: `data:image/webp;base64,${imgB64}`,
    },
  ];

  const resp = await (openai as any).responses.create({
    model: visionModel,
    input: [{ role: 'user', content }],
    // New Responses API format: JSON output is specified via text.format (response_format is deprecated)
    text: { format: { type: 'json_object' } },
  });

  const text: string =
    resp?.output_text ||
    resp?.output?.[0]?.content?.find((c: any) => c.type === 'output_text')?.text ||
    '';
  if (!text) {
    return { ok: false, issues: ['Verification produced empty output'] };
  }

  try {
    const parsed = JSON.parse(text);
    return {
      ok: !!parsed.ok,
      issues: Array.isArray(parsed.issues) ? parsed.issues : [],
      strongerConstraints: Array.isArray(parsed.strongerConstraints) ? parsed.strongerConstraints : [],
      notThis: Array.isArray(parsed.notThis) ? parsed.notThis : [],
    };
  } catch {
    return { ok: false, issues: ['Verification output was not valid JSON'] };
  }
}

async function ensureBucket(supabase: any, bucket: string): Promise<void> {
  const { data: buckets, error } = await supabase.storage.listBuckets();
  if (error) throw new Error(`Failed to list buckets: ${error.message}`);
  const exists = (buckets || []).some((b: any) => b.name === bucket);
  if (exists) return;
  const { error: createError } = await supabase.storage.createBucket(bucket, {
    public: true,
    fileSizeLimit: 10 * 1024 * 1024,
    allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
  });
  if (createError) throw new Error(`Failed to create bucket ${bucket}: ${createError.message}`);
}

async function uploadToStorage(supabase: any, bucket: string, path: string, body: Buffer): Promise<string> {
  const { error: uploadError } = await supabase.storage.from(bucket).upload(path, body, {
    upsert: true,
    contentType: 'image/webp',
    cacheControl: '31536000', // 1 year
  });
  if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);

  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  if (!data?.publicUrl) throw new Error('Could not get public URL');
  return data.publicUrl;
}

export async function generateAndAttachRecipePhoto(
  recipe: RecipeCoreForImage,
  options: GenerateOptions
): Promise<{
  ok: boolean;
  imageUrl?: string;
  storagePath?: string;
  promptUsed?: string;
  modelUsed?: string;
  attempts: number;
  verified: boolean;
  lastError?: string;
  verificationNotes?: string;
  verificationJson?: any;
  imageSha?: string;
  keyComponents?: string[];
}> {
  const supabaseUrl = mustGetEnv('SUPABASE_URL');
  const supabaseServiceKey = mustGetEnv('SUPABASE_SERVICE_ROLE_KEY');
  const supabase = createClient(supabaseUrl, supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  await ensureBucket(supabase, options.bucket);

  const { prompt, keyComponents, dishFormat } = buildStrictPrompt(recipe, options.styleVersion);

  let attempts = 0;
  let lastError = '';
  let promptUsed = prompt;
  let verificationJson: any = null;
  let verificationNotes = '';
  let verified = false;

  // OpenAI is the only image provider (xAI was removed 12 Oct 2026). Default
  // to gpt-image-1 for high-quality food photography.
  const openaiModel = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-1';

  console.log(`[IMAGE_GEN] OpenAI model: ${openaiModel}`);

  while (attempts < options.maxAttempts) {
    attempts++;
    try {
      if (!getOptionalEnv('OPENAI_API_KEY')) throw new Error('Image generation requires OPENAI_API_KEY');
      const providers: Array<{ name: string; fn: (p: string) => Promise<Buffer> }> = [
        { name: openaiModel, fn: generateWithDalle },
      ];

      let raw: Buffer | null = null;
      let chosenModelUsed = openaiModel;
      let lastProviderError = '';
      for (const p of providers) {
        try {
          chosenModelUsed = p.name;
          raw = await p.fn(promptUsed);
          lastProviderError = '';
          break;
        } catch (e: any) {
          lastProviderError = e?.message || String(e);
          // If provider is billing-inactive, immediately try next provider.
          if (isProviderBillingInactiveError(lastProviderError)) continue;
          // Non-billing errors may still be transient; try next provider as well.
          continue;
        }
      }
      if (!raw) throw new Error(lastProviderError || 'Image generation failed (no provider succeeded)');

      const webp = await cropResizeToTarget(raw);

      const verify = await verifyImageMatches(webp, recipe.title, keyComponents, dishFormat);
      verificationJson = verify;
      verificationNotes = verify.issues?.join(' | ') || '';

      if (!verify.ok) {
        lastError = `Verification failed: ${verificationNotes || 'mismatch/unclear dish'}`;
        const notThis = (verify.notThis || []).slice(0, 3);
        const stronger = (verify.strongerConstraints || []).slice(0, 6);
        const extraLines: string[] = [];
        if (notThis.length > 0) extraLines.push(`This is NOT: ${notThis.join(', ')}.`);
        if (stronger.length > 0) extraLines.push(...stronger.map((s) => `Constraint: ${s}`));
        // Strengthen prompt for next attempt
        promptUsed = `${prompt}\n${extraLines.join('\n')}\nStrictly ensure it is exactly: ${recipe.title}.`;
        continue;
      }

      verified = true;
      const now = new Date();
      const ts = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(
        now.getUTCDate()
      ).padStart(2, '0')}-${String(now.getUTCHours()).padStart(2, '0')}${String(now.getUTCMinutes()).padStart(
        2,
        '0'
      )}${String(now.getUTCSeconds()).padStart(2, '0')}`;

      const titleSlug = toSlug(recipe.title);
      const storagePath = `recipes_core/${recipe.id}/${options.styleVersion}/${ts}-${titleSlug}.webp`;
      const publicUrl = await uploadToStorage(supabase, options.bucket, storagePath, webp);

      // These variants are not an optimisation — they are how the photo is
      // displayed at all. While RECIPE_VARIANTS_READY is true (see
      // frontend/src/services/api.ts) the client addresses this fixed ladder of
      // pre-generated sizes instead of the billed transformation endpoint, and
      // it derives their URLs by string manipulation with no way to probe for a
      // missing object. A photo whose variants are missing therefore renders
      // broken rather than merely unoptimised.
      //
      // Failing here is logged rather than thrown, because the photo itself is
      // already stored and discarding a verified generation would cost more
      // than a repairable gap. To repair one: re-run the backfill, which is
      // idempotent and writes only what is absent (it is a dry run without
      // --apply, so the first form shows what it would do).
      //
      //   npx tsx src/scripts/backfillRecipeImageVariants.ts --bucket recipe-images
      //   npx tsx src/scripts/backfillRecipeImageVariants.ts --bucket recipe-images --apply
      try {
        const variants = await ensureRecipeImageVariants(
          supabase,
          options.bucket,
          storagePath,
          webp,
        );
        if (variants.failed.length > 0) {
          console.error(
            `[IMAGE_GEN] ${variants.failed.length} variant(s) failed for ${storagePath}:`,
            variants.failed.map((f) => `${f.key}: ${f.error}`).join('; '),
          );
        }
      } catch (variantError: any) {
        console.error(
          `[IMAGE_GEN] Variant generation failed for ${storagePath}: ${variantError?.message || variantError}`,
        );
      }
      const cacheBusted = `${publicUrl}?v=${encodeURIComponent(options.styleVersion)}-${ts}`;

      const imageSha = sha256(webp);

      return {
        ok: true,
        imageUrl: cacheBusted,
        storagePath,
        promptUsed,
        modelUsed: chosenModelUsed,
        attempts,
        verified: true,
        verificationNotes,
        verificationJson,
        imageSha,
        keyComponents,
      };
    } catch (err: any) {
      lastError = err?.message || String(err);
      // Provider account/billing inactive is not recoverable via retries inside this function.
      if (isProviderBillingInactiveError(lastError)) {
        return {
          ok: false,
          attempts,
          verified,
          lastError,
          promptUsed,
          modelUsed: openaiModel,
          verificationNotes,
          verificationJson,
          keyComponents,
        };
      }
    }
  }

  return {
    ok: false,
    attempts,
    verified,
    lastError: lastError || 'Unknown failure',
    promptUsed,
    modelUsed: openaiModel,
    verificationNotes,
    verificationJson,
    keyComponents,
  };
}

