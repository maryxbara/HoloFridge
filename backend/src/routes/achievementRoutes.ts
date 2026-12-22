/**
 * Achievement Routes
 */

import { Router } from 'express';
import { achievementController } from '../controllers/achievementController.js';

const router = Router();

router.get('/', achievementController.list);
router.post('/evaluate', achievementController.evaluate);
router.get('/progress', achievementController.progress);
// Ranks, XP and badges v2 (9 Oct 2026): read-only summary computed from existing events.
router.get('/v2/progress', achievementController.v2);
router.patch('/:achievementId/seen', achievementController.markSeen);
router.post('/:achievementId/seen', achievementController.markSeen);

export default router;
