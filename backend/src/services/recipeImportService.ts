/**
 * Import a recipe from a link (any recipe site, a blog, a social post).
 *
 * 1. Fetch the page safely: http(s) only, public hosts only (every DNS answer
 *    and every redirect is checked, so a link cannot reach our own network),
 *    10 s, 2 MB.
 * 2. Read the schema.org Recipe the page publishes (JSON-LD, which nearly every
 *    recipe site has). No model call: the recipe is the site's own data.
 * 3. Only when there is none (an Instagram or TikTok post, a plain blog) and the
 *    user has given AI consent, the model reads the page text and returns only
 *    what is written there. Nothing is invented: no amount that is not on the
 *    page, no nutrition.
 *
 * The result is a draft. Nothing is saved here: the app shows it and the user
 * saves it to My recipes (POST /api/recipes/custom).
 */

import { lookup } from 'dns/promises';
import net from 'net';

export interface ImportedIngredient {
  name: string;
  quantity: number;
  unit: string;
  /** The line as the page wrote it. */
  original: string;
}

export interface ImportedRecipe {
  title: string;
  description: string | null;
  image_url: string | null;
  servings: number | null;
  prep_time: number | null;
  cook_time: number | null;
  calories: number | null;
  ingredients: ImportedIngredient[];
  steps: { number: number; description: string }[];
  cuisine: string | null;
  source_url: string;
  source_host: string;
  /** 'schema' = the site's own structured recipe; 'ai' = read from the page text. */
  method: 'schema' | 'caption' | 'ai';
}

export class RecipeImportError extends Error {
  constructor(public code: 'INVALID_URL' | 'BLOCKED_HOST' | 'FETCH_FAILED' | 'NOT_A_RECIPE' | 'AI_CONSENT_REQUIRED', message?: string) {
    super(message ?? code);
  }
}

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 4;
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

// ---------------------------------------------------------------- safe fetch

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v === '::1' || v === '::') return true;
  if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7));
  return v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb') || v.startsWith('ff');
}

export function parseImportUrl(raw: string): URL {
  const text = String(raw ?? '').trim();
  // A shared caption often carries the link inside other words: take the first URL.
  const found = text.match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? text;
  let url: URL;
  try {
    url = new URL(found);
  } catch {
    throw new RecipeImportError('INVALID_URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new RecipeImportError('INVALID_URL');
  if (url.username || url.password) throw new RecipeImportError('INVALID_URL');
  return url;
}

async function assertPublicHost(url: URL): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
    throw new RecipeImportError('BLOCKED_HOST');
  }
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => {
    throw new RecipeImportError('FETCH_FAILED');
  });
  if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) throw new RecipeImportError('BLOCKED_HOST');
}

export async function fetchPage(start: URL, fetchImpl: typeof fetch = fetch): Promise<{ html: string; finalUrl: URL }> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetchImpl(url.toString(), {
        redirect: 'manual',
        signal: ctrl.signal,
        headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en,uk;q=0.8,*;q=0.5' },
      });
    } catch {
      clearTimeout(timer);
      throw new RecipeImportError('FETCH_FAILED');
    }
    if (res.status >= 300 && res.status < 400) {
      clearTimeout(timer);
      const loc = res.headers.get('location');
      if (!loc) throw new RecipeImportError('FETCH_FAILED');
      url = new URL(loc, url);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new RecipeImportError('INVALID_URL');
      continue;
    }
    if (!res.ok || !res.body) {
      clearTimeout(timer);
      throw new RecipeImportError('FETCH_FAILED');
    }
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) {
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
    } catch {
      throw new RecipeImportError('FETCH_FAILED');
    } finally {
      clearTimeout(timer);
    }
    return { html: Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8'), finalUrl: url };
  }
  throw new RecipeImportError('FETCH_FAILED');
}

// ---------------------------------------------------------------- parsing helpers

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", deg: '°', frac12: '½', frac14: '¼', frac34: '¾', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z0-9#]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

export function cleanText(s: unknown): string {
  if (typeof s !== 'string') return '';
  return decodeEntities(s.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/** ISO 8601 duration ("PT1H30M") to minutes. */
export function isoMinutes(v: unknown): number | null {
  if (typeof v !== 'string') return null;
  const m = v.match(/^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+)S)?)?$/i);
  if (!m) return null;
  const mins = Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) + Math.round(Number(m[4] ?? 0) / 60);
  return mins > 0 ? Math.round(mins) : null;
}

function firstNumber(v: unknown): number | null {
  const s = Array.isArray(v) ? v.map(String).join(' ') : v == null ? '' : String(v);
  const m = s.match(/\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(',', '.')) : null;
}

const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅕': 0.2 };

const UNITS: Record<string, string> = {
  g: 'g', gr: 'g', gram: 'g', grams: 'g', gramme: 'g', grammes: 'g', г: 'g', гр: 'g',
  kg: 'kg', kilogram: 'kg', kilograms: 'kg', кг: 'kg',
  mg: 'mg',
  ml: 'ml', milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml', мл: 'ml',
  l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l', л: 'l',
  dl: 'dl', cl: 'cl',
  tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', 'ч.л.': 'tsp', 'ч.л': 'tsp',
  tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tbs: 'tbsp', tbl: 'tbsp', 'ст.л.': 'tbsp', 'ст.л': 'tbsp',
  cup: 'cup', cups: 'cup', склянка: 'cup', склянки: 'cup',
  oz: 'oz', ounce: 'oz', ounces: 'oz',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  pinch: 'pinch', pinches: 'pinch', clove: 'clove', cloves: 'clove',
  pcs: 'pcs', pc: 'pcs', piece: 'pcs', pieces: 'pcs', шт: 'pcs',
  can: 'can', cans: 'can', slice: 'slice', slices: 'slice', bunch: 'bunch', handful: 'handful',
};

/** "200 g flour", "1 ½ cups milk", "2 large eggs" → name / quantity / unit. A line with no amount keeps quantity 0. */
export function parseIngredientLine(raw: string): ImportedIngredient {
  const original = cleanText(raw);
  let rest = original;
  let qty = 0;
  const F = '½¼¾⅓⅔⅛⅕';
  let m: RegExpMatchArray | null;
  if ((m = rest.match(/^(\d+)\s+(\d+)\/(\d+)/)) && Number(m[3]) > 0) qty = Number(m[1]) + Number(m[2]) / Number(m[3]);
  else if ((m = rest.match(/^(\d+)\/(\d+)/)) && Number(m[2]) > 0) qty = Number(m[1]) / Number(m[2]);
  else if ((m = rest.match(new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*([${F}])?`)))) qty = Number(m[1].replace(',', '.')) + (m[2] ? FRACTIONS[m[2]] : 0);
  else if ((m = rest.match(new RegExp(`^([${F}])`)))) qty = FRACTIONS[m[1]];
  if (m && qty > 0) {
    rest = rest.slice(m[0].length).trim();
    // a range "2-3": keep the first value
    rest = rest.replace(/^[-–]\s*\d+(?:[.,]\d+)?\s*/, '');
  }
  let unit = '';
  const um = rest.match(/^([a-zа-яіїєґ.]+)\.?(?=\s|$|\))/i);
  if (um && qty > 0) {
    const key = um[1].toLowerCase().replace(/\.$/, '');
    const mapped = UNITS[key] ?? UNITS[um[1].toLowerCase()];
    if (mapped) {
      unit = mapped;
      rest = rest.slice(um[0].length).trim();
    }
  }
  rest = rest.replace(/^of\s+/i, '').replace(/^\(([^)]*)\)\s*/, '').trim();
  const name = rest || original;
  return { name: name.charAt(0).toUpperCase() + name.slice(1), quantity: Math.round(qty * 100) / 100, unit: qty > 0 ? unit || 'pcs' : '', original };
}

function asArray<T = unknown>(v: unknown): T[] {
  return v == null ? [] : Array.isArray(v) ? (v as T[]) : [v as T];
}

function isRecipeNode(n: any): boolean {
  return n && typeof n === 'object' && asArray<string>(n['@type']).some((t) => String(t).toLowerCase() === 'recipe');
}

/** Every JSON-LD block on the page, flattened through @graph and arrays. */
export function findSchemaRecipe(html: string): any | null {
  const re = /<script[^>]*type=["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    let data: any;
    try {
      data = JSON.parse(m[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, ''));
    } catch {
      continue;
    }
    const stack = asArray<any>(data);
    while (stack.length) {
      const n = stack.shift();
      if (!n || typeof n !== 'object') continue;
      if (isRecipeNode(n)) return n;
      if (n['@graph']) stack.push(...asArray(n['@graph']));
      if (n.mainEntity) stack.push(...asArray(n.mainEntity));
    }
  }
  return null;
}

function imageOf(v: unknown): string | null {
  for (const i of asArray<any>(v)) {
    if (typeof i === 'string' && /^https?:/.test(i)) return i;
    if (i && typeof i === 'object' && typeof i.url === 'string') return i.url;
  }
  return null;
}

function stepsOf(v: unknown): string[] {
  const out: string[] = [];
  const walk = (n: any) => {
    if (n == null) return;
    if (typeof n === 'string') {
      const t = cleanText(n);
      // One long string with numbered lines or line breaks: split it.
      const parts = n.includes('\n') ? n.split(/\n+/) : t.split(/\s(?=\d+[.)]\s)/);
      for (const p of parts) {
        const c = cleanText(p).replace(/^\d+[.)]\s*/, '');
        if (c) out.push(c);
      }
      return;
    }
    if (Array.isArray(n)) return n.forEach(walk);
    if (typeof n === 'object') {
      if (n.itemListElement) return walk(n.itemListElement);
      const t = cleanText(n.text ?? n.name ?? '');
      if (t) out.push(t);
    }
  };
  walk(v);
  return out;
}

export function recipeFromSchema(node: any, sourceUrl: URL): ImportedRecipe | null {
  const title = cleanText(node.name ?? node.headline);
  const lines = asArray<string>(node.recipeIngredient ?? node.ingredients).map(cleanText).filter(Boolean);
  const steps = stepsOf(node.recipeInstructions);
  if (!title || lines.length === 0) return null;
  const cuisine = asArray<string>(node.recipeCuisine).map(cleanText).filter(Boolean)[0] ?? null;
  return {
    title,
    description: cleanText(node.description) || null,
    image_url: imageOf(node.image),
    servings: firstNumber(node.recipeYield),
    prep_time: isoMinutes(node.prepTime),
    cook_time: isoMinutes(node.cookTime) ?? (isoMinutes(node.totalTime) && !isoMinutes(node.prepTime) ? isoMinutes(node.totalTime) : null),
    calories: firstNumber(node.nutrition?.calories),
    ingredients: lines.map(parseIngredientLine),
    steps: steps.map((description, i) => ({ number: i + 1, description })),
    cuisine,
    source_url: sourceUrl.toString(),
    source_host: sourceUrl.hostname.replace(/^www\./, ''),
    method: 'schema',
  };
}

function meta(html: string, prop: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, 'i');
  const m = html.match(re);
  return m ? decodeEntities(m[1] ?? m[2] ?? '').trim() || null : null;
}

/** What the model may read: title, social caption, then the visible text. */
export function pageTextForModel(html: string): { text: string; title: string | null; image: string | null } {
  const title = meta(html, 'og:title') ?? cleanText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '') ?? null;
  const caption = meta(html, 'og:description') ?? meta(html, 'description') ?? '';
  const body = cleanText(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<(nav|footer|header|aside)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/(p|li|h\d|div|br)>/gi, '\n'),
  );
  const text = [title ? `TITLE: ${title}` : '', caption ? `CAPTION: ${caption}` : '', `PAGE: ${body}`].filter(Boolean).join('\n').slice(0, 14000);
  return { text, title, image: meta(html, 'og:image') };
}

// ------------------------------------------------- social captions, no AI (26 Nov 2026)

/** The caption of a social post: Instagram's og:description is `N likes … - user on <date>: "<caption>"`. */
export function captionOf(html: string): string {
  const raw =
    html.match(/<meta[^>]+(?:property|name)="og:description"[^>]*content="([^"]*)"/i)?.[1] ??
    html.match(/<meta[^>]+content="([^"]*)"[^>]*(?:property|name)="og:description"/i)?.[1] ??
    html.match(/<meta[^>]+name="description"[^>]*content="([^"]*)"/i)?.[1] ??
    '';
  let text = decodeEntities(decodeEntities(raw)).replace(/\r/g, '');
  const quoted = text.match(/^[^\n]{0,200}?:\s*["“]([\s\S]*)["”]\s*\.?\s*$/);
  if (quoted) text = quoted[1];
  return text.trim();
}

const ING_HEAD = /^(?:ingredients?|інгредієнти|ингредиенты|продукти|продукты|склад|zutaten|ingrédients|ingredientes|ingredienti|składniki|ingredientai|ingrediënten|ingredienser|ainekset|ingrediente|what you need|you(?:'|’)ll need|вам (?:понадобится|знадобиться)|нам (?:понадобится|знадобиться)|потрібно|понадобится)(?=[\s:：(]|$)/i;
const STEP_HEAD = /^(?:method|instructions?|directions?|steps?|preparation|how to (?:make|cook)|приготування|приготовление|спосіб приготування|способ приготовления|як приготувати|как приготовить|zubereitung|préparation|preparación|preparazione|przygotowanie|gaminimas|bereiding|gör så här|tilberedning|valmistus|mod de preparare)(?=[\s:：(]|$)/i;
const BULLET = /^\s*(?:[-–—•▪▫◦●○*✔✓☑➤►▶︎→]|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]️?)\s*/u;
const NUMBERED = /^\s*(?:(?:шаг|крок|step|schritt|étape|paso|passo|krok)\s*)?(\d{1,2})\s*[.)\-:]\s+/i;
const HASHTAGS = /(?:^|\s)#[^\s#]+/g;

function stripDecor(line: string): string {
  return line.replace(BULLET, '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}️]/gu, '').replace(/\s+/g, ' ').trim();
}

/** "Креветки - 1 кг", "Соль: щепотка", "200 г сыра", "• 2 eggs" → one ingredient. */
export function parseCaptionIngredient(line: string): ImportedIngredient | null {
  const text = stripDecor(line).replace(/(ч|ст)\.\s+л\./gi, '$1.л.').replace(/[.;]$/, '').trim();
  if (!text || text.length > 90) return null;
  const pair = text.match(/^(.+?)\s*(?:[-–—:]|\s{2,})\s*(.+)$/);
  if (pair && !/^\d/.test(pair[1])) {
    const amount = pair[2].trim();
    if (/^\d|^[½¼¾⅓⅔⅛]/.test(amount)) {
      const p = parseIngredientLine(amount);
      return { name: cap(pair[1].trim()), quantity: p.quantity, unit: p.unit, original: text };
    }
    return { name: cap(pair[1].trim()), quantity: 0, unit: '', original: text };
  }
  const p = parseIngredientLine(text);
  return { ...p, original: text };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * A recipe read from a post's caption with rules only: the ingredient and
 * method headings in all 15 languages, bullets, numbered steps. No language
 * model is asked. Null when the caption does not hold a recipe this way.
 */
export function recipeFromCaption(html: string, sourceUrl: URL): ImportedRecipe | null {
  const caption = captionOf(html);
  if (caption.length < 30) return null;
  const lines = caption
    .split(/\n+/)
    .map((l) => l.replace(HASHTAGS, '').trim())
    .filter((l) => l && !/^[.\s•·]+$/.test(l));
  const head: string[] = [];
  const ings: ImportedIngredient[] = [];
  const steps: string[] = [];
  let mode: 'head' | 'ing' | 'step' = 'head';
  for (const raw of lines) {
    const plain = stripDecor(raw);
    const bare = plain.replace(/[:：]\s*$/, '').trim();
    if (ING_HEAD.test(bare) && bare.length < 40) {
      mode = 'ing';
      const rest = plain.replace(ING_HEAD, '').replace(/^[\s:：(]*(?:на [^:]*:)?\s*/i, '').trim();
      if (rest && /\d/.test(rest)) for (const part of rest.split(/,\s*/)) { const i = parseCaptionIngredient(part); if (i) ings.push(i); }
      continue;
    }
    if (STEP_HEAD.test(bare) && bare.length < 40) {
      mode = 'step';
      continue;
    }
    const numbered = raw.match(NUMBERED);
    if (mode === 'ing') {
      if (numbered && plain.length > 60) {
        mode = 'step';
      } else if (!numbered && plain.length > 90 && ings.length >= 2) {
        mode = 'step';
      } else {
        const i = parseCaptionIngredient(raw);
        if (i) ings.push(i);
        continue;
      }
    }
    if (mode === 'head') {
      // No heading: bulleted short lines are ingredients, numbered lines are steps.
      if (BULLET.test(raw) && plain.length <= 90 && !numbered) {
        const i = parseCaptionIngredient(raw);
        if (i) ings.push(i);
        continue;
      }
      if (numbered && ings.length >= 2) mode = 'step';
      else {
        head.push(plain);
        continue;
      }
    }
    const step = stripDecor(raw.replace(NUMBERED, ''));
    if (step.length >= 3) steps.push(step);
  }
  if (ings.length < 2) return null;
  // A caption that never names its steps keeps the sentences after the list.
  const title =
    head.map((h) => h.replace(/[!.]+$/, '')).find((h) => h.length >= 3 && h.length <= 90) ??
    (meta(html, 'og:title') ?? '').replace(/\s+on Instagram.*$/i, '').trim() ??
    sourceUrl.hostname;
  const description = head.find((h) => h !== title && h.length > 15 && h.length <= 200) ?? null;
  const all = caption;
  const mins = all.match(/(\d{1,3})\s*(?:min|мин|хв|minut|minuten|minutes|minutos|minuti|minuter|minutter|minuuttia)/i);
  const serves = all.match(/(?:serves|servings|порці[йяї]|порци[йия]|portion(?:en|s)?|porcj[ie]|porcij)\D{0,4}(\d{1,2})|(\d{1,2})\s*(?:порці[йяї]|порци[йия]|servings|portions)/i);
  return {
    title: title || sourceUrl.hostname,
    description,
    image_url: meta(html, 'og:image'),
    servings: serves ? Number(serves[1] ?? serves[2]) || null : null,
    prep_time: null,
    cook_time: mins ? Number(mins[1]) : null,
    calories: null,
    ingredients: ings,
    steps: steps.map((description, i) => ({ number: i + 1, description })),
    cuisine: null,
    source_url: sourceUrl.toString(),
    source_host: sourceUrl.hostname.replace(/^www\./, ''),
    method: 'caption',
  };
}

const AI_SYSTEM = [
  'You extract a cooking recipe from a web page or social media caption.',
  'Use ONLY what is written in the text. Never invent ingredients, amounts, times, or steps.',
  'If an amount is not written, use quantity 0 and unit "". Keep the language of the page.',
  'If the text does not contain a recipe, answer {"recipe": null}.',
  'Answer JSON only: {"recipe": {"title": string, "description": string|null, "servings": number|null, "prep_time": number|null, "cook_time": number|null, "ingredients": [{"name": string, "quantity": number, "unit": string, "original": string}], "steps": [string]}}',
].join('\n');

export async function recipeFromModel(
  html: string,
  sourceUrl: URL,
  callModel: (prompt: string, system: string) => Promise<string>,
): Promise<ImportedRecipe | null> {
  const page = pageTextForModel(html);
  if (page.text.length < 40) return null;
  const raw = await callModel(page.text, AI_SYSTEM);
  let parsed: any;
  try {
    parsed = JSON.parse(raw.replace(/^```(?:json)?|```$/g, '').trim());
  } catch {
    return null;
  }
  const r = parsed?.recipe;
  if (!r || typeof r.title !== 'string' || !Array.isArray(r.ingredients) || r.ingredients.length === 0) return null;
  const ingredients: ImportedIngredient[] = r.ingredients
    .map((i: any) => ({
      name: cleanText(i?.name),
      quantity: Number.isFinite(Number(i?.quantity)) && Number(i.quantity) > 0 ? Number(i.quantity) : 0,
      unit: cleanText(i?.unit),
      original: cleanText(i?.original ?? i?.name),
    }))
    .filter((i: ImportedIngredient) => i.name);
  const steps = asArray<string>(r.steps).map(cleanText).filter(Boolean);
  if (ingredients.length === 0) return null;
  const pos = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : null);
  return {
    title: cleanText(r.title) || page.title || sourceUrl.hostname,
    description: cleanText(r.description) || null,
    image_url: page.image,
    servings: pos(r.servings),
    prep_time: pos(r.prep_time),
    cook_time: pos(r.cook_time),
    calories: null,
    ingredients,
    steps: steps.map((description, i) => ({ number: i + 1, description })),
    cuisine: null,
    source_url: sourceUrl.toString(),
    source_host: sourceUrl.hostname.replace(/^www\./, ''),
    method: 'ai',
  };
}

export interface ImportDeps {
  fetchImpl?: typeof fetch;
  allowAi: boolean;
  callModel: (prompt: string, system: string) => Promise<string>;
  /** The app language (en, ua, ru, lt, pl, de, fr, es, it, nl, pt, ro, sv, da, fi). */
  lang?: string;
  /** DeepL API key (DEEPL_API_KEY). Translation is machine translation, never the model. */
  deeplKey?: string;
  /** The model reads a page no rule could (IMPORT_AI_FALLBACK=1). Off by default. */
  aiFallback?: boolean;
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English', ua: 'Ukrainian', uk: 'Ukrainian', ru: 'Russian', lt: 'Lithuanian', pl: 'Polish', de: 'German',
  fr: 'French', es: 'Spanish', it: 'Italian', nl: 'Dutch', pt: 'Portuguese', ro: 'Romanian', sv: 'Swedish',
  da: 'Danish', fi: 'Finnish',
};

/**
 * One line per ingredient: drops exact repeats and lines that are really a
 * step ("At the end, drizzle with lime juice."), which posts often mix in.
 */
export function tidyIngredients(list: ImportedIngredient[]): ImportedIngredient[] {
  const seen = new Set<string>();
  const out: ImportedIngredient[] = [];
  for (const i of list) {
    const key = (i.original || i.name).trim().toLowerCase().replace(/\s+/g, ' ');
    if (!key || seen.has(key)) continue;
    const words = key.split(' ').length;
    const looksLikeStep = words >= 7 && /[.!]$/.test(key) && !/\d/.test(key);
    if (looksLikeStep) continue;
    seen.add(key);
    out.push(i);
  }
  return out;
}

const TRANSLATE_SYSTEM = `You translate a recipe into the target language for a cooking app.
Return JSON only: {"title":string,"description":string|null,"ingredients":[{"name":string,"original":string}],"steps":[string]}.
Keep every number, unit, temperature and time exactly. Keep the same number and order of ingredients and steps.
Translate naturally, short and clear, as a native cook would write. If the text is already in the target language, return it unchanged.
Do not add, remove or invent anything.`;

/** The recipe in the person's language; on any model trouble the original comes back as it was. */
export async function translateImported(recipe: ImportedRecipe, lang: string | undefined, callModel: ImportDeps['callModel']): Promise<ImportedRecipe> {
  const target = lang ? LANGUAGE_NAMES[lang.toLowerCase()] : undefined;
  if (!target) return recipe;
  const payload = {
    target_language: target,
    title: recipe.title,
    description: recipe.description,
    ingredients: recipe.ingredients.map((i) => ({ name: i.name, original: i.original })),
    steps: recipe.steps.map((s) => s.description),
  };
  try {
    const raw = await callModel(JSON.stringify(payload), TRANSLATE_SYSTEM);
    const t = JSON.parse(raw.replace(/^```(?:json)?|```$/g, '').trim());
    if (!t || typeof t.title !== 'string' || !Array.isArray(t.ingredients) || !Array.isArray(t.steps)) return recipe;
    if (t.ingredients.length !== recipe.ingredients.length || t.steps.length !== recipe.steps.length) return recipe;
    return {
      ...recipe,
      title: t.title.trim() || recipe.title,
      description: typeof t.description === 'string' && t.description.trim() ? t.description.trim() : recipe.description,
      ingredients: recipe.ingredients.map((i, k) => ({
        ...i,
        name: typeof t.ingredients[k]?.name === 'string' && t.ingredients[k].name.trim() ? t.ingredients[k].name.trim() : i.name,
        original: typeof t.ingredients[k]?.original === 'string' && t.ingredients[k].original.trim() ? t.ingredients[k].original.trim() : i.original,
      })),
      steps: recipe.steps.map((s, k) => ({ ...s, description: typeof t.steps[k] === 'string' && t.steps[k].trim() ? t.steps[k].trim() : s.description })),
    };
  } catch {
    return recipe;
  }
}

/** DeepL target codes for the app's 15 languages. */
const DEEPL_TARGET: Record<string, string> = {
  en: 'EN-US', ua: 'UK', uk: 'UK', ru: 'RU', lt: 'LT', pl: 'PL', de: 'DE', fr: 'FR', es: 'ES', it: 'IT',
  nl: 'NL', pt: 'PT-PT', ro: 'RO', sv: 'SV', da: 'DA', fi: 'FI',
};

/**
 * 26 Nov 2026 (Mariia: "no AI"): the imported recipe in the person's language
 * through DeepL machine translation (API Free: 500,000 characters a month at
 * no cost). No language model is asked. Without a key, or on any DeepL trouble,
 * the recipe comes back exactly as it was.
 */
export async function translateWithDeepL(
  recipe: ImportedRecipe,
  lang: string | undefined,
  key: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<ImportedRecipe> {
  const target = lang ? DEEPL_TARGET[lang.toLowerCase()] : undefined;
  if (!target || !key) return recipe;
  const units = recipe.ingredients.map((i) => i.unit || '');
  const texts: string[] = [
    recipe.title,
    recipe.description || '',
    ...recipe.ingredients.map((i) => i.name || ''),
    ...recipe.ingredients.map((i) => i.original || ''),
    ...units,
    ...recipe.steps.map((s) => s.description || ''),
  ];
  const endpoint = key.trim().endsWith(':fx') ? 'https://api-free.deepl.com/v2/translate' : 'https://api.deepl.com/v2/translate';
  const out: string[] = [];
  try {
    for (let k = 0; k < texts.length; k += 50) {
      const chunk = texts.slice(k, k + 50);
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { Authorization: `DeepL-Auth-Key ${key.trim()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: chunk.map((t) => t || ' '), target_lang: target, preserve_formatting: true }),
      });
      if (!res.ok) return recipe;
      const json: any = await res.json();
      const got = Array.isArray(json?.translations) ? json.translations.map((t: any) => (typeof t?.text === 'string' ? t.text : '')) : [];
      if (got.length !== chunk.length) return recipe;
      out.push(...got);
    }
  } catch {
    return recipe;
  }
  const n = recipe.ingredients.length;
  let at = 0;
  const take = (orig: string) => {
    const t = (out[at++] || '').trim();
    return orig.trim() ? t || orig : orig;
  };
  const title = take(recipe.title);
  const description = recipe.description ? take(recipe.description) : (at++, recipe.description);
  const names = recipe.ingredients.map((i) => take(i.name || ''));
  const originals = recipe.ingredients.map((i) => take(i.original || ''));
  const unitsT = units.map((u) => take(u));
  const steps = recipe.steps.map((s) => take(s.description || ''));
  void n;
  return {
    ...recipe,
    title,
    description,
    ingredients: recipe.ingredients.map((i, k) => ({ ...i, name: names[k], original: originals[k], unit: unitsT[k] })),
    steps: recipe.steps.map((s, k) => ({ ...s, description: steps[k] })),
  };
}

export async function importRecipeFromUrl(rawUrl: string, deps: ImportDeps): Promise<ImportedRecipe> {
  const url = parseImportUrl(rawUrl);
  const { html, finalUrl } = await fetchPage(url, deps.fetchImpl);
  const node = findSchemaRecipe(html);
  const fromSchema = node ? recipeFromSchema(node, url) : null;
  let recipe: ImportedRecipe;
  if (fromSchema) {
    recipe = { ...fromSchema, image_url: fromSchema.image_url ? new URL(fromSchema.image_url, finalUrl).toString() : null };
  } else {
    // 26 Nov 2026 (Mariia: "no AI"): a post's caption is read by rules first.
    const fromCaption = recipeFromCaption(html, url);
    if (fromCaption) recipe = fromCaption;
    else {
      // The model is only a last resort, and off unless IMPORT_AI_FALLBACK=1.
      if (!deps.aiFallback) throw new RecipeImportError('NOT_A_RECIPE');
      if (!deps.allowAi) throw new RecipeImportError('AI_CONSENT_REQUIRED');
      const fromModel = await recipeFromModel(html, url, deps.callModel);
      if (!fromModel) throw new RecipeImportError('NOT_A_RECIPE');
      recipe = fromModel;
    }
  }
  recipe = { ...recipe, ingredients: tidyIngredients(recipe.ingredients) };
  // 26 Nov 2026 (Mariia): the recipe arrives in the app's language already in the
  // preview, by DeepL machine translation, never the model ("no AI").
  if (deps.lang) recipe = await translateWithDeepL(recipe, deps.lang, deps.deeplKey, deps.fetchImpl);
  return recipe;
}
