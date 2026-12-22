/**
 * Meal Plan Routes
 * Premium meal planning endpoints
 */

import { Router } from 'express';
import { authMiddleware } from '../middlewares/authMiddleware.js';
import { aiRateLimit } from '../middlewares/rateLimiter.js';
import { requireAiCostCap, requireAiConsent, requirePremium } from '../middlewares/entitlementMiddleware.js';
import * as mealPlanController from '../controllers/mealPlanController.js';
import { mealPlanWeekRoutes } from './mealPlanWeekRoutes.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);
router.use(aiRateLimit);

// These endpoints predate the meal planning that ships in Holo chat and no
// client calls them any more, but they are mounted and reachable, and
// /generate spends real model budget. Until the cleanup decision is made they
// are premium-only, so they are at least no cheaper than the feature they
// duplicate. /generate additionally falls under the strict per-user AI limit
// (`aiRateLimit`, see AI_PREFIXES in rateLimiter.ts); the plan CRUD below
// touches no model and keeps the general limit.
router.use(requirePremium('mealplan.legacy'));

/**
 * The three handlers here that reach a model, all under the same key: premium
 * was the only thing in their way, and premium is not a spend ceiling.
 *
 * /generate           -> mealPlanService -> budgetAIService
 * /:planId/meals/:mealId/complete
 *                     -> inventoryDeductionService, which matches the meal's
 *                        ingredients against the fridge with a model
 * /debug/budget-ai    -> budgetAIService directly
 *
 * The plan CRUD and /:id/shopping-list are left alone: they read and aggregate
 * rows, and `generateShoppingListFromMealPlan` calls no model despite the name.
 */
const requireMealPlanAi = [requireAiConsent('mealplan.legacy'), requireAiCostCap('mealplan.legacy')];

// Meal plan v2 (S21): /week, /today, /:id/slots/:slot/log — mounted before
// '/:id' so 'week' and 'today' are not read as plan ids. Premium applies above;
// the AI consent and cost-cap guards for /week live inside the sub-router.
router.use(mealPlanWeekRoutes);

// Generate meal plan (premium)
router.post('/generate', requireMealPlanAi, mealPlanController.generateMealPlan);

// Get all user meal plans
router.get('/', mealPlanController.getUserMealPlans);

// Get specific meal plan
router.get('/:id', mealPlanController.getMealPlan);

// Update meal plan
router.put('/:id', mealPlanController.updateMealPlan);

// Delete meal plan
router.delete('/:id', mealPlanController.deleteMealPlan);

// Generate shopping list from meal plan (premium)
router.post('/:id/shopping-list', mealPlanController.generateShoppingList);

// Complete a meal (triggers auto-deduction)
router.post('/:planId/meals/:mealId/complete', requireMealPlanAi, mealPlanController.completeMeal);

// Debug endpoint for Budget AI
router.get('/debug/budget-ai', requireMealPlanAi, mealPlanController.debugBudgetAI);

export default router;

