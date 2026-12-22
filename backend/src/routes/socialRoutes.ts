/**
 * Social Routes
 * Fridge sharing and social feed
 */

import { Router } from 'express';
import { socialController } from '../controllers/socialController.js';

const router = Router();

// Fridge sharing
router.post('/fridges/share', socialController.shareFridge);
router.delete('/fridges/share', socialController.unshareFridge);

// Fridge favorites
router.post('/fridges/favorite', socialController.favoriteFridge);
router.delete('/fridges/favorite/:fridgeShareId', socialController.unfavoriteFridge);

// Fridge awards
router.post('/fridges/award', socialController.awardFridge);
router.delete('/fridges/award/:fridgeShareId/:awardType', socialController.removeAward);

// Social feed
router.get('/feed', socialController.getFeed);
router.get('/feed/search', socialController.searchFridges);

// Get a shared fridge and its items
router.get('/fridges/:fridgeShareId', socialController.getFridgeShare);
router.get('/fridges/:fridgeShareId/items', socialController.getSharedFridgeItems);

// Legacy recipe endpoints (kept for backward compatibility)
router.post('/recipes/share', socialController.shareRecipe);
router.delete('/recipes/share/:recipeId', socialController.unshareRecipe);
router.post('/recipes/favorite', socialController.favoriteRecipe);
router.delete('/recipes/favorite/:recipeId', socialController.unfavoriteRecipe);
router.get('/users/:userId/recipes/shared', socialController.getUserSharedRecipes);
router.get('/users/:userId/recipes/favorites', socialController.getUserFavorites);

export default router;
