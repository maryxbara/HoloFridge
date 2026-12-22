/**
 * Recipes Routes
 * Recipe generation and management
 */

import { Router } from 'express';
import { recipesController } from '../controllers/recipesController.js';
import { recipeLibraryController } from '../controllers/recipeLibraryController.js';
import { recipeImportController } from '../controllers/recipeImportController.js';
import { authMiddleware } from '../middlewares/authMiddleware.js';
import {
  requireAiConsent,
  requireAiCostCap,
  requireFeature,
  requirePremium,
} from '../middlewares/entitlementMiddleware.js';
import { disabledInProduction } from '../middlewares/productionDisabledGuard.js';
import { RECIPE_IMAGE_GENERATION_ENABLED } from '../config/costGuard.js';

const router = Router();

// Recipe Library (Local Database - Welmi-style)
router.get('/library/filters', recipeLibraryController.getFilters);
router.get('/library/search', recipeLibraryController.searchRecipes);
router.get('/library/suggestions', recipeLibraryController.getSuggestions);
router.get('/library/count', recipeLibraryController.getRecipeCount);
router.get('/library/stats', recipeLibraryController.getTierStats);
router.get('/library/quality-sample', recipeLibraryController.getQualitySample);
router.get('/library/by-ids', recipeLibraryController.getRecipesByIds);
router.get('/library/allergen-safe', recipeLibraryController.getAllergenSafeIds);
router.get('/library/:id', recipeLibraryController.getRecipeById);
router.get('/library/:id/variants', recipeLibraryController.getClusterVariants);

/**
 * Recipe generation (legacy - for backwards compatibility)
 *
 * `isAi` so an entitlement lookup that fails refuses instead of waving the
 * request through. The key is the AI generation allowance and carries `isAi` in
 * the matrix, so a Supabase blip must not be the thing that decides these are
 * free: the counter is exactly what could not be read at that moment.
 *
 * Both handlers answer from the recipe library today (see recipesController:
 * `searchByIngredients` / `searchByTitle`, no model call), so the immediate
 * effect is on the refusal path rather than on spend. They keep the AI key and
 * the AI failure mode because that is the contract the key names, and either
 * handler regaining a model branch must not silently arrive unguarded.
 */
router.post('/generate', requireAiConsent('recipes.ai_generate_from_products'), requireFeature('recipes.ai_generate_from_products', { incrementAfter: true, isAi: true }), recipesController.generateRecipe);
router.post('/generate-from-query', requireAiConsent('recipes.ai_generate_from_products'), requireFeature('recipes.ai_generate_from_products', { incrementAfter: true, isAi: true }), recipesController.generateRecipeFromQuery);
router.post('/generate-custom', requireFeature('recipes.custom_manual', { incrementAfter: true }), recipesController.generateCustomRecipe);

/**
 * Deliberately ungated, and checked one handler at a time rather than by name.
 * Every route from here to `/patch` resolves out of the recipe library —
 * `recipeLibraryService` and `recipeSuggestionsService` for the reads,
 * `recipePatchService` and `manualSearchService` for the rest — and none of
 * those modules imports a model client. They answer `ai_provider: 'Library'`
 * because that is literally where the row came from.
 *
 * Their names are the leftovers of an earlier design in which they did call a
 * model. A cap on a database read buys nothing and costs availability, so the
 * generic rate limiter stays their only guard. If one of them gains a model
 * branch again, it needs a gate at that moment, not this comment.
 */
router.post('/generate-with-filters', recipesController.generateRecipesWithFilters);
router.post('/another', recipesController.generateAnotherRecipe);
router.post('/another-fast', recipesController.generateAnotherRecipeFast);
router.post('/suggestions', recipesController.getSuggestions);

// AI Suggestions (session-based, 5 new recipes per tap) - legacy endpoints
router.post('/suggestions/session', recipesController.createSuggestionSession);
router.post('/suggestions/next', recipesController.getNextSuggestions);

// AI Suggestions - simple random recipes from end of database (no session required)
router.post('/suggestions/random', recipesController.getRandomSuggestions);

// Find recipes by ingredients (for Home page "Make Recipe" button)
router.post('/find-by-ingredients', recipesController.findByIngredients);

// Recipe search (now uses library first, falls back to AI)
router.get('/search', recipesController.searchRecipes);

// Recipe patching (deterministic, no AI)
router.post('/patch', recipesController.patchRecipe);

/**
 * Custom recipes (user modifications)
 *
 * The two reads carry the AI cost cap because they translate on demand: a row
 * whose title is not already in the requested language is sent to
 * `recipeTranslationService.generateTranslation` and the result cached back onto
 * the row (recipesController.getCustomRecipes / getCustomRecipe). The cache
 * bounds it at one model call per recipe per language, but sixteen languages
 * across a full custom-recipe allowance is real money, so premium spend meets
 * the same monthly ceiling here as everywhere else.
 *
 * A plan gate would be wrong: these are the user's own saved recipes and every
 * plan may read them. Both handlers already answer 401 without a user, which is
 * what `requireAiCostCap` passing signed-out callers through relies on.
 */
/**
 * Localize stored recipes into the reader's language.
 *
 * Capped on AI spend, ungated on plan, for the same reason the custom reads
 * above are: this translates a recipe the caller already has in front of them.
 * A Standard member may belong to a family group, and refusing them here would
 * leave their shared cooking plan half in somebody else's language.
 */
/**
 * Consent gates `/localize` but deliberately not the two `/custom` reads below,
 * even though all three can reach the translation model. Asking to localize IS
 * the AI request; reading your own saved recipes is not, and translation is
 * something that happens to some of the rows on the way back. Gating the reads
 * would mean a user who declined AI could no longer open My Recipes at all.
 * Serving those rows untranslated instead is a change inside
 * `recipesController.getCustomRecipes`, not on this router.
 */
router.post('/localize', requireAiConsent('recipes.custom_manual'), requireAiCostCap('recipes.custom_manual'), recipesController.localizeRecipes);

// Import a recipe from any link: a draft only, saved by the user through POST /custom.
router.post('/import-url', authMiddleware, recipeImportController.importFromUrl);
router.post('/custom', recipesController.saveCustomRecipe);
router.get('/custom', requireAiCostCap('recipes.custom_manual'), recipesController.getCustomRecipes);
router.get('/custom/:id', requireAiCostCap('recipes.custom_manual'), recipesController.getCustomRecipe);
router.put('/custom/:id', recipesController.updateCustomRecipe);
router.delete('/custom/:id', recipesController.deleteCustomRecipe);

/**
 * HOLO Image Generation (DALL-E 3)
 *
 * The two POSTs draw a fresh 1024x1024 image per call, at roughly €0.04–0.07
 * each. This router is mounted under `optionalAuthMiddleware`, so until now they
 * were reachable with no account, no plan and no counter — the most expensive
 * unmetered path in the API, and the only one where a single request costs more
 * than a cent. `authMiddleware` therefore overrides the router's optional auth:
 * there has to be somebody to charge before an image is drawn.
 *
 * `requirePremium` rather than `requireFeature`: image generation has no row in
 * the entitlement matrix, and `requireFeature` would read a missing rule as
 * locked and refuse everyone. `isAi: true` so a plan lookup that fails refuses
 * as well — this is precisely the moment an unmetered image is most expensive.
 * `requireAiCostCap` behind it, because a plan gate is not a spend ceiling.
 *
 * The GET stays public and ungated: `getRecipeImage` calls
 * `getExistingRecipeImage` and answers 404 when there is nothing stored — it
 * cannot start a generation on a miss, so it reaches no model.
 *
 * And in production the two POSTs are off entirely: recipe photography comes from
 * our own library, no screen calls these, and an HD image is the most expensive
 * single request in the API. The gates below stay in front of the switch rather
 * than behind it, so turning it back on does not also turn off the metering.
 */
const requireImageGeneration = [
  disabledInProduction({
    feature: 'recipe image generation',
    enabled: RECIPE_IMAGE_GENERATION_ENABLED,
    envVar: 'RECIPE_IMAGE_GENERATION_ENABLED',
  }),
  authMiddleware,
  requireAiConsent('recipes.image_generate'),
  requirePremium('recipes.image_generate', { isAi: true }),
  requireAiCostCap('recipes.image_generate'),
];

router.get('/image/status', recipesController.getImageGenerationStatus);
router.get('/:id/image', recipesController.getRecipeImage);
router.post('/:id/image', requireImageGeneration, recipesController.generateRecipeImage);
router.post('/:id/image/regenerate', requireImageGeneration, recipesController.regenerateRecipeImage);

// Recipe CRUD
router.get('/', recipesController.getRecipes);
router.get('/:id', recipesController.getRecipe);

export default router;

