/**
 * Admin Routes
 * 
 * Routes for admin operations including recipe image review.
 * These routes should be protected by admin authentication in production.
 */

import { Router } from 'express';
import {
  getReviewQueue,
  getCandidates,
  approveImage,
  rejectImage,
  uploadManualImage,
  getStats,
  rematchRecipe,
  getAuditReviewQueue,
  approveAuditImage,
  regenerateAuditImage,
  getAuditStats,
  getAdminReviewPage,
} from '../controllers/adminImageController.js';

const router = Router();

// Recipe Image Review Endpoints
// ============================================================================

/**
 * GET /api/admin/recipe-images/stats
 * Get image matching statistics
 */
router.get('/recipe-images/stats', getStats);

/**
 * GET /api/admin/recipe-images/review-queue
 * Get recipes needing image review
 * Query params:
 *   - limit: number (default 50)
 *   - offset: number (default 0)
 *   - status: string (default 'needs_review')
 */
router.get('/recipe-images/review-queue', getReviewQueue);

/**
 * GET /api/admin/recipe-images/:recipeId/candidates
 * Get all image candidates for a recipe
 */
router.get('/recipe-images/:recipeId/candidates', getCandidates);

/**
 * POST /api/admin/recipe-images/:recipeId/approve
 * Approve an image for a recipe
 * Body: { matchedImageId: string, reviewedBy?: string }
 */
router.post('/recipe-images/:recipeId/approve', approveImage);

/**
 * POST /api/admin/recipe-images/:recipeId/reject
 * Reject an image
 * Body: { matchedImageId: string, reviewedBy?: string, reason?: string }
 */
router.post('/recipe-images/:recipeId/reject', rejectImage);

/**
 * POST /api/admin/recipe-images/:recipeId/upload-manual
 * Upload a manual image for a recipe
 */
router.post('/recipe-images/:recipeId/upload-manual', uploadManualImage);

/**
 * POST /api/admin/recipe-images/:recipeId/rematch
 * Re-run matching for a recipe
 */
router.post('/recipe-images/:recipeId/rematch', rematchRecipe);

// ============================================================================
// Audit-based Image Review (Phase 6)
// ============================================================================

/** GET /api/admin/image-audit/stats — audit summary */
router.get('/image-audit/stats', getAuditStats);

/** GET /api/admin/image-audit/review — recipes needing manual review from audit */
router.get('/image-audit/review', getAuditReviewQueue);

/** POST /api/admin/image-audit/:recipeId/approve — approve current or new image, lock it */
router.post('/image-audit/:recipeId/approve', approveAuditImage);

/** POST /api/admin/image-audit/:recipeId/regenerate — trigger AI regeneration for a recipe */
router.post('/image-audit/:recipeId/regenerate', regenerateAuditImage);

/** GET /api/admin/image-review — serve admin review HTML page */
router.get('/image-review', getAdminReviewPage);

export default router;
