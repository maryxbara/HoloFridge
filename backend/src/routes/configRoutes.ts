/**
 * Configuration Routes
 * Provides client configuration for WebRTC and other runtime settings
 */

import { Router, Request, Response } from 'express';
import { env } from '../config/env.js';

const router = Router();

/**
 * GET /api/config/webrtc
 * Returns ICE server configuration for WebRTC connections
 * Includes STUN servers by default, and TURN servers if configured
 */
router.get('/webrtc', (req: Request, res: Response) => {
  try {
    const iceServers: RTCIceServer[] = [
      { urls: ['stun:stun.l.google.com:19302'] },
      { urls: ['stun:stun1.l.google.com:19302'] },
    ];

    // TURN credentials are only included for authenticated users
    const isAuthenticated = !!(req as any).user?.id;
    if (isAuthenticated && env.TURN_URLS && env.TURN_USERNAME && env.TURN_CREDENTIAL) {
      const turnUrls = env.TURN_URLS.split(',').map(url => url.trim());
      iceServers.push({
        urls: turnUrls,
        username: env.TURN_USERNAME,
        credential: env.TURN_CREDENTIAL,
      });
    }

    res.json({
      success: true,
      iceServers,
    });
  } catch (error: any) {
    // WebRTC config fetch error
    res.status(500).json({
      success: false,
      message: 'Failed to fetch WebRTC configuration',
      error: error.message,
    });
  }
});

// TypeScript interface for ICE server configuration
interface RTCIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export default router;

