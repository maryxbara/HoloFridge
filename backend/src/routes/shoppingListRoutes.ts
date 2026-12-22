/**
 * Shopping List Routes
 * API endpoints for shopping list operations with AI processing
 */

import { Router } from 'express';
import { shoppingListController } from '../controllers/shoppingListController.js';
import { dishIngredientsController } from '../controllers/dishIngredientsController.js';
import { optionalAuthMiddleware } from '../middlewares/authMiddleware.js';
import { requireAiConsent, requireAiCostCap, requireFeature } from '../middlewares/entitlementMiddleware.js';

const router = Router();

/**
 * All three of these normalise their items through
 * `shoppingListService.normalizeShoppingItems`, which picks a model by tier —
 * Groq for guests, GPT-4o-mini or Gemini Flash above that. So they are model
 * calls on the app's busiest write path, and they carried no ceiling.
 *
 * `requireAiCostCap` and nothing stronger: `/process` is what the shopping list
 * store calls every time items are added, for every plan including guests, so a
 * plan gate or a quota here would break adding to the list. The cap is a premium
 * ceiling, so everyone else passes untouched.
 */
router.post('/process', optionalAuthMiddleware, requireAiCostCap('shopping.normalize'), shoppingListController.processItems);

/**
 * Add items from recipe. Standard+ in the matrix, so unlike `/process` above
 * this one does carry a plan gate: the free tier builds its list by hand, and
 * pulling a recipe's missing ingredients into it is what the paid tier sells.
 * The cost cap stays on top, because the items still normalise through a model.
 */
router.post('/add-from-recipe', optionalAuthMiddleware, requireFeature('shopping.add_from_recipe', { incrementAfter: true }), requireAiCostCap('shopping.normalize'), shoppingListController.addFromRecipe);

// Add items from scan (photo/barcode/receipt)
router.post('/add-from-scan', optionalAuthMiddleware, requireAiCostCap('shopping.normalize'), shoppingListController.addFromScan);

// AI-powered shopping list suggestions. `isAi` because this one really does
// reach OpenAI (shoppingListService.generateAISuggestions), so an entitlement
// lookup that fails has to refuse rather than hand out a free suggestion run.
//
// The only endpoint on this router that asking for is asking for AI, and so the
// only one consent gates. The three normalising writes above reach a model too,
// but what the user asked for there was "add these items to my list" — gating
// them would stop a declined user adding anything at all. Normalising without a
// model is a change inside `shoppingListService.normalizeShoppingItems`.
router.post('/ai-suggestions', optionalAuthMiddleware, requireAiConsent('shopping.ai_suggestions'), requireFeature('shopping.ai_suggestions', { incrementAfter: true, isAi: true }), shoppingListController.aiSuggestions);

/**
 * "What do you want to cook?" (Shopping N2, 7 Dec 2026): the ingredient list of
 * a dish the recipe library does not have. A model call, so it carries the same
 * consent and Premium allowance as the suggestions above (Free and Standard
 * never reach it); the library match before it is free for everyone and lives
 * on GET /api/recipes/search.
 */
router.post('/dish-ingredients', optionalAuthMiddleware, requireAiConsent('shopping.ai_suggestions'), requireFeature('shopping.ai_suggestions', { incrementAfter: true, isAi: true }), dishIngredientsController.create);

/**
 * Estimate total cost of shopping list items.
 *
 * Named AI-powered and gated by an `isAi` key, but `estimateShoppingList` lives
 * in `priceResolverService` and resolves prices from the price tables and the FX
 * rates — no model. Deliberately left failing open for that reason: refusing a
 * database lookup to protect a counter costs availability for nothing. The key
 * keeps its cap, which is what the plan sells.
 */
router.post('/estimate', optionalAuthMiddleware, requireFeature('shopping.budget_price_counting', { incrementAfter: true }), shoppingListController.estimateTotal);

// Delete family members' shopping list items (enforces the family delete permission)
router.post('/family/delete', optionalAuthMiddleware, shoppingListController.deleteFamilyItems);

// Put back items a family member deleted, from the notification that reported it
router.post('/family/restore', optionalAuthMiddleware, shoppingListController.restoreFamilyItems);

export default router;

