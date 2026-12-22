/**
 * HOLO Scan Services Index
 * 
 * Exports all scan-related services for the ideal Add Item flow
 * 
 * ENHANCED: Now includes multi-stage AI pipeline for perfect photo recognition:
 * - Visual analysis with comprehensive product knowledge base
 * - Multi-source nutrition enrichment (KB → USDA → OFF → estimation)
 * - Works WITHOUT barcode - pure visual recognition
 */

// Main pipeline orchestrator
export {
  processScan,
  processPhotoScan,
  processBarcodeScan,
  processReceiptScan,
  processMultiPhotoScan,
} from './scanPipeline.js';

// ENHANCED: Vision extraction with knowledge base matching
export {
  extractProductFromPhoto,
  extractMultipleProductsFromPhoto,
  type ExtractedProduct,
  type MultiProductExtractionResult,
} from './enhancedVisionExtractor.js';

// ENHANCED: Product knowledge base
export {
  PRODUCT_DATABASE,
  findProductMatch,
  findProductByVisualFeatures,
  getProductsByCategory,
  getProductsByLocation,
  getNutritionFromKnowledgeBase,
  type ProductKnowledge,
} from './productKnowledgeBase.js';

// ENHANCED: Nutrition enrichment service
export {
  enrichNutrition,
  calculateTotalNutrition,
  quantityToGrams,
  type Nutrition100g,
} from './nutritionEnricher.js';

// Draft repair service
export {
  repairDraft,
  repairDraftRuleBased,
} from './draftRepairService.js';

// Unit normalization
export {
  normalizeToUiUnit,
  parseMultipack,
  parseAndNormalizeQuantity,
  formatQuantity,
  inferUnitFromName,
  type UiUnit,
} from './unitNormalizeUI.js';

// Location/Category classification
export {
  classifyLocationCategory,
  classifyWithValidation,
  classifyFromAiExtraction,
} from './locationCategoryClassifier.js';

// Receipt view building
export {
  buildReceiptView,
  mergeDuplicateItems,
  sortDraftsByLocationCategory,
  getReceiptStats,
} from './receiptViewBuilder.js';

// EXACT 1:1 MATCHING: Product catalog for barcode → product lookup
export {
  getProductByBarcode,
  existsInCatalog,
  upsertProduct,
  learnFromOpenFoodFacts,
  saveUserOverride,
  deleteUserOverride,
  getProductsByBarcodes,
  bulkUpsertProducts,
  type CatalogProduct,
  type CatalogUpsertData,
} from './productCatalogService.js';

