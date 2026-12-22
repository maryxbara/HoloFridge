/**
 * Products API Routes
 *
 * Server-side search over the full `products` table (Open Food Facts +
 * USDA FDC generic foods) powering the "Add manually" search:
 * - GET /search — ranked name search (exact > starts-with > contains)
 * - GET /base   — Holo's own product base (food_search_products, 2.66 M
 *                 packaged products with per-100 g nutrition, names in the
 *                 app's 15 languages). Every plan: unlike /api/foods/search
 *                 this calls no paid provider, so the Add manually, shopping
 *                 and product-editing screens can all offer the same base
 *                 (15 Oct: "our base of products should be available
 *                 everywhere around app").
 * - POST /localize-names — stored fridge / shopping names in the reader's
 *                 language (services/productNameLocalizer.ts)
 */

import { Router, type Response } from 'express';
import { z } from 'zod';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { supabase } from '../config/supabase.js';
import { rateLimiter } from '../middlewares/rateLimiter.js';
import { catalogEnglishTerms } from '../nutrition/catalog.js';
import { ATTRIBUTION } from '../nutrition/types.js';
import { foodDbName, searchFoodDb, type FoodDbProduct } from '../services/foodDbService.js';
import { LOCALIZE_MAX_NAMES, localizeProductNames } from '../services/productNameLocalizer.js';

const router = Router();

/**
 * Normalize a query the same way products.name_normalized is stored:
 * lowercase, diacritics stripped, whitespace collapsed. LIKE wildcards
 * are removed so user input can't alter the match pattern.
 */
function normalizeQuery(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[%_\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * GET /api/products/search
 *
 * Query params:
 * - q: search query (required, min 2 chars)
 * - limit: max results (default 30, max 50)
 */
router.get('/search', async (req: AuthRequest, res: Response) => {
  try {
    const { q, limit: limitStr } = req.query;

    if (!q || typeof q !== 'string') {
      return res.status(400).json({
        success: false,
        code: 'MISSING_QUERY',
        message: 'q query param is required',
      });
    }

    const query = normalizeQuery(q);
    if (query.length < 2) {
      return res.json({
        success: true,
        data: { products: [], count: 0 },
      });
    }

    const limit = Math.min(parseInt(limitStr as string, 10) || 30, 50);

    const { data, error } = await supabase.rpc('search_products_by_name', {
      p_query: query,
      p_limit: limit,
    });

    if (error) {
      throw new Error(error.message);
    }

    const products = (data ?? []).map((p: any) => ({
      id: p.id,
      name: p.name,
      name_i18n: p.name_i18n ?? {},
      category: p.category,
      kcal_per_100g: p.kcal_per_100g,
      protein_per_100g: p.protein_per_100g,
      fat_per_100g: p.fat_per_100g,
      carbs_per_100g: p.carbs_per_100g,
      source: p.source,
    }));

    return res.json({
      success: true,
      data: {
        products,
        count: products.length,
      },
    });
  } catch (error: any) {
    console.error('[ProductsRoutes] Search failed:', error);
    return res.status(500).json({
      success: false,
      code: 'PRODUCTS_SEARCH_ERROR',
      message: error.message || 'Failed to search products',
    });
  }
});

// ─── GET /api/products/base ──────────────────────────────────────────────────

const BASE_LIMIT_DEFAULT = 20;
const BASE_LIMIT_MAX = 50;

/** Per-user (or per-IP when signed out) burst guard for the debounced grids (200 ms, ≥2 chars). */
const baseLimiter = rateLimiter({
  windowSec: 60,
  max: 90,
  key: (req) => `products-base:${(req as AuthRequest).user?.id ?? req.ip ?? 'unknown'}`,
});

/** One product as the app's grids and nutrition lookup consume it. Numbers per 100 g / 100 ml. */
export interface BaseProduct {
  code: string;
  /** The name that matched, in the caller's language when the base has one. */
  name: string;
  product_name: string | null;
  brands: string | null;
  quantity: string | null;
  /** OFF category tags, most specific last ("en:yogurts"); the app maps them to fridge categories. */
  categories: string[] | null;
  emoji: string | null;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  fat_per_100g: number | null;
  carbs_per_100g: number | null;
  holo_grade: FoodDbProduct['holo_grade'];
}

export function toBaseProduct(row: FoodDbProduct, lang: string | undefined): BaseProduct | null {
  const name = row.match_name ?? foodDbName(row, lang);
  if (!name) return null;
  return {
    code: row.code,
    name,
    product_name: row.product_name,
    brands: row.brands,
    quantity: row.quantity,
    categories: row.categories,
    emoji: row.emoji,
    kcal_per_100g: row.energy_kcal,
    protein_per_100g: row.protein,
    fat_per_100g: row.fat,
    carbs_per_100g: row.carbs,
    holo_grade: row.holo_grade,
  };
}

/**
 * Holo's base in the caller's language; when that yields a short list the
 * catalog's aliases translate the word ("халумі" → "halloumi") and the
 * English search fills the rest — the same rule GET /api/foods/search applies.
 */
async function searchBase(q: string, lang: string | undefined, limit: number): Promise<FoodDbProduct[]> {
  let rows = await searchFoodDb(q, { language: lang, limit });
  if (lang && lang !== 'en' && rows.length < limit / 2) {
    const terms = await catalogEnglishTerms(q, { language: lang }).catch(() => [] as string[]);
    for (const term of terms) {
      const more = await searchFoodDb(term, { language: 'en', limit });
      rows = rows.concat(more.filter((m) => !rows.some((r) => r.code === m.code)));
      if (rows.length >= limit) break;
    }
  }
  return rows.slice(0, limit);
}

/**
 * GET /api/products/base
 *
 * Query params:
 * - q: search query (required, min 2 chars, max 80)
 * - lang: app locale ('ua', 'lt', 'de-DE'…; the RPC maps 'ua' to OFF 'uk')
 * - limit: max results (default 20, max 50)
 *
 * Never 500s on a database problem: the grids degrade to their local results.
 */
router.get('/base', baseLimiter, async (req: AuthRequest, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
  if (q.length < 2) {
    return res.json({ success: true, data: { products: [], count: 0, attribution: ATTRIBUTION.off } });
  }
  const langRaw = typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : '';
  const lang = /^[a-z]{2}([-_][a-z]{2,4})?$/.test(langRaw) ? langRaw.split(/[-_]/)[0] : undefined;
  const limit = Math.min(Math.max(parseInt(String(req.query.limit), 10) || BASE_LIMIT_DEFAULT, 1), BASE_LIMIT_MAX);

  const rows = await searchBase(q, lang, limit); // searchFoodDb never rejects
  const products = rows.flatMap((row) => {
    const p = toBaseProduct(row, lang);
    return p ? [p] : [];
  });
  return res.json({ success: true, data: { products, count: products.length, attribution: ATTRIBUTION.off } });
});

const localizeLimiter = rateLimiter({
  windowSec: 60,
  max: 20,
  key: (req) => `products-localize:${(req as AuthRequest).user?.id ?? req.ip ?? 'unknown'}`,
});

const localizeSchema = z.object({
  names: z.array(z.string().max(200)).min(1).max(LOCALIZE_MAX_NAMES),
  language: z.string().trim().min(2).max(10),
});

/**
 * POST /api/products/localize-names  { names, language } → { names: { [stored]: localized } }
 *
 * Fridge and shopping-list names (a family member's above all) in the
 * reader's language. Names the server cannot place are left out; the app
 * shows those as stored.
 */
router.post('/localize-names', localizeLimiter, async (req: AuthRequest, res: Response) => {
  const parsed = localizeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, code: 'INVALID_NAMES', message: 'names and language are required' });
  const names = await localizeProductNames(req.user!.id, parsed.data.names, parsed.data.language);
  return res.json({ success: true, data: { names } });
});

export default router;
