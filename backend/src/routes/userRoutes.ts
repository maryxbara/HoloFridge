/**
 * User Routes
 * User profile and social features
 */

import { Router } from 'express';
import { userController } from '../controllers/userController.js';
import type { AuthRequest } from '../middlewares/authMiddleware.js';
import { sendWelcomeEmailOnce } from '../services/welcomeEmailService.js';

const router = Router();

// Profile routes
router.get('/profile', userController.getProfile);
router.get('/profile/public', userController.getPublicProfile);
router.put('/profile', userController.updateProfile);

// Settings routes
// Welcome email (27 Nov 2026): the app asks after every sign-in; the server sends once, to a fresh account.
router.post('/welcome-email', async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false });
  const lang = typeof req.body?.language === 'string' ? req.body.language : null;
  const result = await sendWelcomeEmailOnce(userId, lang);
  return res.json({ success: true, data: { result } });
});

router.get('/settings', userController.getSettings);
router.put('/settings', userController.updateSettings);

// Language endpoint (quick upsert for Language Page)
router.post('/language', userController.setLanguage);
router.post('/signup-context', userController.recordSignupContext);

// Social routes
router.post('/follow', userController.followUser);
router.delete('/follow/:userId', userController.unfollowUser);
router.get('/followers/:userId?', userController.getFollowers);
router.get('/following/:userId?', userController.getFollowing);
router.get('/search', userController.searchUsers);

// Subscription routes
router.get('/subscription', userController.getSubscription);
router.post('/subscription/purchase-intent', userController.purchaseIntent);
router.post('/subscription/verify-receipt', userController.verifyReceipt);
router.post('/subscription/restore', userController.restorePurchases);

// Account / data deletion (required by App Store and Play Store policies).
// `DELETE /me`   — permanently delete the auth user + cascade all data.
// `DELETE /data` — wipe owned data but keep the account alive.
router.delete('/me', userController.deleteAccount);
router.delete('/data', userController.deleteData);

export default router;

