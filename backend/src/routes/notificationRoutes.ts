/**
 * Notification Routes
 */

import { Router } from 'express';
import { notificationController } from '../controllers/notificationController.js';

const router = Router();

router.get('/', notificationController.list);
router.patch('/:notificationId/read', notificationController.markRead);
router.post('/mark-all-read', notificationController.markAllRead);
router.delete('/clear', notificationController.clearAll);
router.post('/register-token', notificationController.registerToken);
router.post('/unregister-token', notificationController.unregisterToken);

export default router;
