/**
 * Catalog Services
 * 
 * Exports for Base Pack and Store Pack services
 */

// Base Pack (Country-level catalogs from Open Food Facts)
export {
  // Types
  type NormalizedProduct,
  type Nutriments,
  NormalizedProductSchema,
  NutrimentSchema,
  
  // API Functions
  fetchOFFProductsByCountry,
  fetchOFFProductByBarcode,
  enrichWithUSDA,
  
  // Database Functions
  getOrCreateBasePack,
  saveToBasePack,
  getBasePackProducts,
  getBasePackCount,
  buildBasePackFromOFF,
} from './basePackService.js';

// Store Pack (Store-level catalogs from receipt learning)
export {
  // Types
  type StoreProduct,
  type StoreProductEnriched,
  
  // Store Detection
  detectStoreFromText,
  
  // Database Functions
  recordStoreProduct,
  recordReceiptProducts,
  getStoreProducts,
  getStorePackProducts,
  getStoreProductCount,
  getPopularProductsByCountry,
  
  // Stores Table
  syncStoresToDatabase,
  getStoresFromDB,
  getStoreInfoFromDB,
} from './storePackService.js';

