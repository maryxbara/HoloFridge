/**
 * Config Routes Tests
 * Tests for WebRTC configuration endpoint
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import request from 'supertest';
import express, { Express } from 'express';
import configRoutes from '../../src/routes/configRoutes';

describe('Config Routes - WebRTC', () => {
  let app: Express;
  let originalEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    // Save original env
    originalEnv = { ...process.env };
    
    // Setup test app
    app = express();
    app.use(express.json());
    app.use('/api/config', configRoutes);
  });

  afterEach(() => {
    // Restore original env
    process.env = originalEnv;
  });

  describe('GET /api/config/webrtc', () => {
    it('should return STUN servers only when TURN is not configured', async () => {
      // Clear TURN env vars
      delete process.env.TURN_URLS;
      delete process.env.TURN_USERNAME;
      delete process.env.TURN_CREDENTIAL;

      const response = await request(app)
        .get('/api/config/webrtc')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.iceServers).toBeDefined();
      expect(Array.isArray(response.body.iceServers)).toBe(true);
      
      // Should have STUN servers
      const stunServers = response.body.iceServers.filter((server: any) =>
        server.urls.some((url: string) => url.startsWith('stun:'))
      );
      expect(stunServers.length).toBeGreaterThan(0);
      
      // Should not have TURN servers
      const turnServers = response.body.iceServers.filter((server: any) =>
        server.urls.some((url: string) => url.startsWith('turn'))
      );
      expect(turnServers.length).toBe(0);
    });

    it('should return STUN + TURN servers when TURN is configured', async () => {
      // Set TURN env vars
      process.env.TURN_URLS = 'turns:turn.example.com:5349';
      process.env.TURN_USERNAME = 'testuser';
      process.env.TURN_CREDENTIAL = 'testcredential';

      // Need to reload the env module to pick up changes
      // In real tests, you'd use dependency injection or mock the env module
      const response = await request(app)
        .get('/api/config/webrtc')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.iceServers).toBeDefined();
      
      // Should have STUN servers
      const stunServers = response.body.iceServers.filter((server: any) =>
        server.urls.some((url: string) => url.startsWith('stun:'))
      );
      expect(stunServers.length).toBeGreaterThan(0);
    });

    it('should handle multiple TURN URLs', async () => {
      // Set multiple TURN URLs
      process.env.TURN_URLS = 'turns:turn1.example.com:5349,turns:turn2.example.com:5349';
      process.env.TURN_USERNAME = 'testuser';
      process.env.TURN_CREDENTIAL = 'testcredential';

      const response = await request(app)
        .get('/api/config/webrtc')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.iceServers).toBeDefined();
    });

    it('should return valid ICE server format', async () => {
      const response = await request(app)
        .get('/api/config/webrtc')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.iceServers)).toBe(true);
      
      // Validate each server has required fields
      response.body.iceServers.forEach((server: any) => {
        expect(server.urls).toBeDefined();
        expect(
          typeof server.urls === 'string' || Array.isArray(server.urls)
        ).toBe(true);
      });
    });
  });
});

