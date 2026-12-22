/**
 * Debug Routes
 * Debugging and diagnostic endpoints
 */

import { Router } from 'express';
import { debugController } from '../controllers/debugController.js';
import { authMiddleware } from '../middlewares/authMiddleware.js';

const router = Router();

// Debug endpoints (require authentication but allow guest)
router.get('/full-loop', authMiddleware, debugController.fullLoopAudit);
router.get('/full-journey', authMiddleware, debugController.fullJourney);
router.get('/system-status', authMiddleware, debugController.systemStatus);
router.get('/search-ai', authMiddleware, debugController.searchAI);
router.get('/search-engine', authMiddleware, debugController.searchEngine);
router.get('/budget-cooking', authMiddleware, debugController.budgetCooking);
router.get('/budget-mealplan-loop', authMiddleware, debugController.budgetMealPlanLoop);
router.get('/allergy-ai', authMiddleware, debugController.allergyAI);
router.get('/allergy-budget-mealplan', authMiddleware, debugController.allergyBudgetMealPlan);
router.get('/multilingual-content', authMiddleware, debugController.multilingualContent);
router.get('/realtime-voice-cook', authMiddleware, debugController.realtimeVoiceCook);
router.get('/manual-search', authMiddleware, debugController.manualSearch);

export default router;
