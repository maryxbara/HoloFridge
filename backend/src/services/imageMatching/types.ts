/**
 * Image Matching Types
 * 
 * Shared types for the recipe image matching pipeline.
 */

import { DishFormat, DishCategory } from '../../config/dishDictionary.js';

/**
 * Recipe data needed for image matching
 */
export interface RecipeForMatching {
  id: string;
  title: string;
  description: string | null;
  cuisine: string | null;
  mealType: string | null;
  dietType: string | null;
  ingredients: Array<{
    name?: string;
    canonical_name?: string;
    quantity?: number;
    unit?: string;
  }>;
  tags?: string[];
}

/**
 * Image search intent built from recipe metadata
 */
export interface ImageIntent {
  recipeId: string;
  recipeTitle: string;
  canonicalDish: string | null;
  canonicalDishKey: string | null;
  positiveTokens: string[];
  negativeTokens: string[];
  optionalTokens: string[];
  cuisine: string;
  mealType: string;
  dishFormat: DishFormat | null;
  dishCategory: DishCategory | null;
  searchQuery: string;
  topIngredients: string[];
}

/**
 * Image candidate from a provider
 */
export interface ImageCandidate {
  providerId: string;
  providerAssetId: string;
  urlFull: string;
  urlThumb: string;
  width: number;
  height: number;
  tags: string[];
  altText: string;
  description: string;
  authorName: string;
  sourceUrl: string;
  licenseType: string;
  licenseUrl: string;
  attributionRequired: boolean;
  rawMetadata: Record<string, unknown>;
}

/**
 * Scoring result for a candidate
 */
export interface ScoringResult {
  score: number;
  status: 'approved' | 'needs_review' | 'rejected';
  debug: MatchDebug;
}

/**
 * Debug information for match scoring
 */
export interface MatchDebug {
  titleTokens: string[];
  ingredientTokens: string[];
  cuisine: string;
  negativesHit: string[];
  queryUsed: string;
  topCandidates: CandidateScore[];
  textRelevanceScore: number;
  ingredientAlignScore: number;
  cuisineAlignScore: number;
  negativePenalty: number;
  clipSimilarity?: number;
  hardReject: boolean;
  hardRejectReason?: string;
}

/**
 * Score breakdown for a single candidate
 */
export interface CandidateScore {
  providerAssetId: string;
  provider: string;
  totalScore: number;
  textRelevance: number;
  ingredientAlign: number;
  cuisineAlign: number;
  negativePenalty: number;
  matchedTokens: string[];
  matchedIngredients: string[];
  negativesHit: string[];
}

/**
 * License information for a provider
 */
export interface LicenseInfo {
  type: string;
  url: string;
  attributionRequired: boolean;
  commercialUse: boolean;
}

/**
 * Image provider adapter interface
 */
export interface ImageProviderAdapter {
  name: string;
  isConfigured(): boolean;
  search(query: string, limit: number): Promise<ImageCandidate[]>;
  getLicenseInfo(): LicenseInfo;
}

/**
 * Matched image record for database
 */
export interface MatchedImageRecord {
  recipeId: string;
  imageProvider: string;
  providerAssetId: string;
  urlFull: string;
  urlThumb: string | null;
  width: number;
  height: number;
  aspectRatio: string;
  licenseType: string;
  licenseUrl: string | null;
  authorName: string | null;
  sourceUrl: string;
  attributionRequired: boolean;
  matchScore: number;
  matchDebug: MatchDebug;
  status: 'approved' | 'rejected' | 'needs_review' | 'pending';
}

/**
 * Batch processing result
 */
export interface BatchProcessingResult {
  processed: number;
  approved: number;
  needsReview: number;
  rejected: number;
  noMatch: number;
  errors: number;
  details: Array<{
    recipeId: string;
    recipeTitle: string;
    status: string;
    matchScore?: number;
    error?: string;
  }>;
}

/**
 * Processing options
 */
export interface ProcessingOptions {
  batchSize?: number;
  dryRun?: boolean;
  recipeId?: string;
  minScore?: number;
  reviewThreshold?: number;
  providersToUse?: string[];
  candidatesPerProvider?: number;
  enableClipValidation?: boolean;
}

/**
 * Queue statistics
 */
export interface MatchingQueueStats {
  total: number;
  pending: number;
  processing: number;
  matched: number;
  needsReview: number;
  noMatch: number;
  manual: number;
}
