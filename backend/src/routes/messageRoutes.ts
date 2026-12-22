/**
 * Message Routes
 * User-to-user messaging
 */

import { Router } from 'express';
import { messageController } from '../controllers/messageController.js';
import { authMiddleware } from '../middlewares/authMiddleware.js';

const router = Router();

router.post('/', authMiddleware, messageController.sendMessage);
router.get('/conversations', authMiddleware, messageController.getConversations);
router.get('/conversation/:userId', authMiddleware, messageController.getConversation);

export default router;

