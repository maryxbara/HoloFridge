/**
 * Image Matching Service
 * 
 * Main entry point for the recipe image matching pipeline.
 * Exports all components for external use.
 */

// Types
export * from './types.js';

// Core components
export { buildImageIntent, buildSearchQueries, checkHardReject } from './imageIntentBuilder.js';
export { scoreCandidate, scoreCandidates, findBestMatch, getScoringThresholds } from './scoringEngine.js';
export { validateWithVision, batchValidateWithVision, isClipValidationEnabled } from './clipValidator.js';

// Providers
export {
  getAvailableProviders,
  getProvider,
  getConfiguredProviderNames,
  hasConfiguredProviders,
  PexelsAdapter,
  EnvatoAdapter,
} from './providers/index.js';

// Dish dictionary
export {
  DISH_DICTIONARY,
  GLOBAL_NEGATIVES,
  findDishByTitle,
  getAllDishKeys,
  getDishesByCategory,
  getDishesByCuisine,
} from '../../config/dishDictionary.js';
