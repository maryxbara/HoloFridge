/**
 * Notification Controller
 * Handles notification listing, reading, clearing, and push token management.
 */

import { Response } from 'express';
import { AuthRequest } from '../middlewares/authMiddleware.js';
import {
  getNotifications,
  markNotificationRead,
  markAllRead,
  clearAllNotifications,
  registerPushToken,
  unregisterPushToken,
} from '../services/notificationService.js';

export const notificationController = {
  list: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;
      const result = await getNotifications(userId, limit, offset);
      res.json({ success: true, ...result });
    } catch (error: any) {
      console.error('[Notifications] list error:', error.message);
      res.status(500).json({ success: false, message: 'Failed to fetch notifications' });
    }
  },

  markRead: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const { notificationId } = req.params;
      await markNotificationRead(userId, notificationId);
      res.json({ success: true });
    } catch (error: any) {
      console.error('[Notifications] markRead error:', error.message);
      res.status(500).json({ success: false, message: 'Failed to mark notification' });
    }
  },

  markAllRead: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      await markAllRead(userId);
      res.json({ success: true });
    } catch (error: any) {
      console.error('[Notifications] markAllRead error:', error.message);
      res.status(500).json({ success: false, message: 'Failed to mark all' });
    }
  },

  clearAll: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      await clearAllNotifications(userId);
      res.json({ success: true });
    } catch (error: any) {
      console.error('[Notifications] clearAll error:', error.message);
      res.status(500).json({ success: false, message: 'Failed to clear' });
    }
  },

  registerToken: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const { token, platform } = req.body;
      if (!token || !platform) {
        return res.status(400).json({ success: false, message: 'token and platform required' });
      }
      await registerPushToken(userId, token, platform);
      res.json({ success: true });
    } catch (error: any) {
      console.error('[Notifications] registerToken error:', error.message);
      res.status(500).json({ success: false, message: 'Failed to register token' });
    }
  },

  unregisterToken: async (req: AuthRequest, res: Response) => {
    try {
      const userId = req.user!.id;
      const { token } = req.body;
      if (!token) {
        return res.status(400).json({ success: false, message: 'token required' });
      }
      await unregisterPushToken(userId, token);
      res.json({ success: true });
    } catch (error: any) {
      console.error('[Notifications] unregisterToken error:', error.message);
      res.status(500).json({ success: false, message: 'Failed to unregister token' });
    }
  },
};
