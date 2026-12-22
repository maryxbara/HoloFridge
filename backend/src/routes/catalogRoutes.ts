/**
 * Catalog API Routes
 * 
 * Endpoints for catalog packs (product bases):
 * - GET /stores           - List stores (by country or language)
 * - GET /base-pack        - Get base catalog pack products
 * - GET /store-pack       - Get store-learned products
 * 
 * IMPORTANT:
 * - We do NOT scrape retailer websites
 * - We only provide links to open in browser
 * - Product data comes from Open Food Facts + our receipt learning
 */

import { Router, type Response } from 'express';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { STORE_DIRECTORY, getStoresByLanguageGroup, getStoresByCountry, getStoreById } from '../config/storeDirectory.js';
import { getBasePackProducts, getBasePackCount, buildBasePackFromOFF } from '../services/catalog/basePackService.js';
import { getStorePackProducts, getStoreProductCount, getStoresFromDB, syncStoresToDatabase } from '../services/catalog/storePackService.js';
import { getCountryCodesForLanguage } from '../controllers/scanLang.js';
import { cached } from '../services/cacheService.js';

const router = Router();

// ============================================================
// STORES
// ============================================================

/**
 * GET /api/catalog/stores
 * 
 * Query params:
 * - country: Country code (e.g., "UA", "GB", "US")
 * - lang: Language group (e.g., "EN", "UA", "DE")
 * 
 * Returns list of stores with links (for opening in browser)
 */
router.get('/stores', async (req: AuthRequest, res: Response) => {
  try {
    const { country, lang } = req.query;
    
    let stores;
    
    if (country && typeof country === 'string') {
      stores = getStoresByCountry(country.toUpperCase());
    } else if (lang && typeof lang === 'string') {
      stores = getStoresByLanguageGroup(lang.toUpperCase());
    } else {
      stores = STORE_DIRECTORY;
    }
    
    // Return store info with links
    const result = stores.map(store => ({
      store_id: store.store_id,
      name: store.name,
      country_code: store.country_code,
      language_group: store.language_group,
      website_url: store.website_url,
      catalog_url: store.catalog_url,
      catalog_type: store.catalog_type,
      notes: store.notes,
    }));
    
    return res.json({
      success: true,
      data: {
        stores: result,
        count: result.length,
      },
    });
  } catch (error: any) {
    console.error('[CatalogRoutes] Get stores failed:', error);
    return res.status(500).json({
      success: false,
      code: 'CATALOG_ERROR',
      message: error.message || 'Failed to get stores',
    });
  }
});

/**
 * GET /api/catalog/stores/:storeId
 * 
 * Get single store info
 */
router.get('/stores/:storeId', async (req: AuthRequest, res: Response) => {
  try {
    const { storeId } = req.params;
    
    const store = getStoreById(storeId);
    
    if (!store) {
      return res.status(404).json({
        success: false,
        code: 'STORE_NOT_FOUND',
        message: `Store '${storeId}' not found`,
      });
    }
    
    return res.json({
      success: true,
      data: {
        store_id: store.store_id,
        name: store.name,
        country_code: store.country_code,
        language_group: store.language_group,
        website_url: store.website_url,
        catalog_url: store.catalog_url,
        catalog_type: store.catalog_type,
        notes: store.notes,
      },
    });
  } catch (error: any) {
    console.error('[CatalogRoutes] Get store failed:', error);
    return res.status(500).json({
      success: false,
      code: 'CATALOG_ERROR',
      message: error.message || 'Failed to get store',
    });
  }
});

// ============================================================
// BASE PACK (Country-level catalog from OFF)
// ============================================================

/**
 * GET /api/catalog/base-pack
 * 
 * Query params:
 * - country: Country code (required, e.g., "UA", "GB", "US")
 * - lang: Language code (required, e.g., "en", "uk", "de")
 * - limit: Max products to return (default 100, max 1000)
 * - offset: Pagination offset (default 0)
 * 
 * Returns NormalizedProduct[] from OFF
 */
router.get('/base-pack', async (req: AuthRequest, res: Response) => {
  try {
    const { country, lang, limit: limitStr, offset: offsetStr } = req.query;
    
    if (!country || typeof country !== 'string') {
      return res.status(400).json({
        success: false,
        code: 'MISSING_COUNTRY',
        message: 'country query param is required',
      });
    }
    
    if (!lang || typeof lang !== 'string') {
      return res.status(400).json({
        success: false,
        code: 'MISSING_LANG',
        message: 'lang query param is required',
      });
    }
    
    const countryCode = country.toUpperCase();
    const language = lang.toLowerCase();
    const limit = Math.min(parseInt(limitStr as string, 10) || 100, 1000);
    const offset = parseInt(offsetStr as string, 10) || 0;
    
    const cacheKey = `catalog:base:${countryCode}:${language}:${limit}:${offset}`;
    const { products, totalCount } = await cached(
      cacheKey,
      600,
      async () => {
        const p = await getBasePackProducts(countryCode, language, limit, offset);
        const t = await getBasePackCount(countryCode, language);
        return { products: p, totalCount: t };
      },
    );
    
    return res.json({
      success: true,
      data: {
        country_code: countryCode,
        language,
        products,
        count: products.length,
        total: totalCount,
        offset,
        limit,
      },
    });
  } catch (error: any) {
    console.error('[CatalogRoutes] Get base-pack failed:', error);
    return res.status(500).json({
      success: false,
      code: 'CATALOG_ERROR',
      message: error.message || 'Failed to get base pack',
    });
  }
});

/**
 * POST /api/catalog/base-pack/build
 * 
 * Admin endpoint to build/refresh a base pack from OFF
 * 
 * Body:
 * - country: Country code (required)
 * - lang: Language code (required)
 * - max_pages: Max pages to fetch (default 50)
 */
router.post('/base-pack/build', async (req: AuthRequest, res: Response) => {
  try {
    const { country, lang, max_pages } = req.body;
    
    if (!country || typeof country !== 'string') {
      return res.status(400).json({
        success: false,
        code: 'MISSING_COUNTRY',
        message: 'country is required',
      });
    }
    
    if (!lang || typeof lang !== 'string') {
      return res.status(400).json({
        success: false,
        code: 'MISSING_LANG',
        message: 'lang is required',
      });
    }
    
    const countryCode = country.toUpperCase();
    const language = lang.toLowerCase();
    const maxPages = Math.min(parseInt(max_pages, 10) || 50, 100);
    
    // Build pack (this can take a while)
    const result = await buildBasePackFromOFF(countryCode, language, maxPages);
    
    return res.json({
      success: true,
      data: {
        pack_id: result.packId,
        country_code: countryCode,
        language,
        total_products: result.totalProducts,
      },
    });
  } catch (error: any) {
    console.error('[CatalogRoutes] Build base-pack failed:', error);
    return res.status(500).json({
      success: false,
      code: 'CATALOG_ERROR',
      message: error.message || 'Failed to build base pack',
    });
  }
});

// ============================================================
// STORE PACK (Store-level catalog from receipt learning)
// ============================================================

/**
 * GET /api/catalog/store-pack
 * 
 * Query params:
 * - store_id: Store ID (required, e.g., "silpo", "tesco")
 * - lang: Language code (required, e.g., "en", "uk")
 * - limit: Max products to return (default 100, max 500)
 * - offset: Pagination offset (default 0)
 * 
 * Returns NormalizedProduct[] learned from receipts, enriched with OFF
 */
router.get('/store-pack', async (req: AuthRequest, res: Response) => {
  try {
    const { store_id, lang, limit: limitStr, offset: offsetStr } = req.query;
    
    if (!store_id || typeof store_id !== 'string') {
      return res.status(400).json({
        success: false,
        code: 'MISSING_STORE_ID',
        message: 'store_id query param is required',
      });
    }
    
    if (!lang || typeof lang !== 'string') {
      return res.status(400).json({
        success: false,
        code: 'MISSING_LANG',
        message: 'lang query param is required',
      });
    }
    
    // Verify store exists
    const store = getStoreById(store_id);
    if (!store) {
      return res.status(404).json({
        success: false,
        code: 'STORE_NOT_FOUND',
        message: `Store '${store_id}' not found`,
      });
    }
    
    const language = lang.toLowerCase();
    const limit = Math.min(parseInt(limitStr as string, 10) || 100, 500);
    const offset = parseInt(offsetStr as string, 10) || 0;
    
    // Get products
    const products = await getStorePackProducts(store_id, language, limit, offset);
    const totalCount = await getStoreProductCount(store_id);
    
    return res.json({
      success: true,
      data: {
        store_id,
        store_name: store.name,
        country_code: store.country_code,
        language,
        products,
        count: products.length,
        total: totalCount,
        offset,
        limit,
      },
    });
  } catch (error: any) {
    console.error('[CatalogRoutes] Get store-pack failed:', error);
    return res.status(500).json({
      success: false,
      code: 'CATALOG_ERROR',
      message: error.message || 'Failed to get store pack',
    });
  }
});

// ============================================================
// ADMIN: Sync stores to database
// ============================================================

/**
 * POST /api/catalog/sync-stores
 * 
 * Admin endpoint to sync store directory to database
 */
router.post('/sync-stores', async (req: AuthRequest, res: Response) => {
  try {
    const count = await syncStoresToDatabase();
    
    return res.json({
      success: true,
      data: {
        synced_count: count,
      },
    });
  } catch (error: any) {
    console.error('[CatalogRoutes] Sync stores failed:', error);
    return res.status(500).json({
      success: false,
      code: 'CATALOG_ERROR',
      message: error.message || 'Failed to sync stores',
    });
  }
});

// ============================================================
// LANGUAGE HELPER
// ============================================================

/**
 * GET /api/catalog/language-stores
 * 
 * Query params:
 * - lang: Language code (e.g., "en", "uk")
 * 
 * Returns stores for all countries that use this language
 */
router.get('/language-stores', async (req: AuthRequest, res: Response) => {
  try {
    const { lang } = req.query;
    
    if (!lang || typeof lang !== 'string') {
      return res.status(400).json({
        success: false,
        code: 'MISSING_LANG',
        message: 'lang query param is required',
      });
    }
    
    const language = lang.toLowerCase();
    const countryCodes = getCountryCodesForLanguage(language);
    
    // Get stores for all countries
    const stores = STORE_DIRECTORY.filter(s => 
      countryCodes.includes(s.country_code)
    );
    
    // Group by country
    const grouped: Record<string, typeof stores> = {};
    for (const store of stores) {
      if (!grouped[store.country_code]) {
        grouped[store.country_code] = [];
      }
      grouped[store.country_code].push(store);
    }
    
    return res.json({
      success: true,
      data: {
        language,
        country_codes: countryCodes,
        stores_by_country: grouped,
        total_stores: stores.length,
      },
    });
  } catch (error: any) {
    console.error('[CatalogRoutes] Get language stores failed:', error);
    return res.status(500).json({
      success: false,
      code: 'CATALOG_ERROR',
      message: error.message || 'Failed to get language stores',
    });
  }
});

export default router;

