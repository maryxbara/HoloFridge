/**
 * OCR Validation Integration Tests
 * Tests acceptance criteria: JSON responses, proper status codes, error handling
 */

import request from 'supertest';
import app from '../server.js';

describe('OCR Validation Acceptance Tests', () => {
  // Test data
  const tinyPNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const validPNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAP0QAwFCWBrfAAAAAElFTkSuQmCCiVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAP0QAwFCWBrfAAAAAElFTkSuQmCCiVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAP0QAwFCWBrfAAAAAElFTkSuQmCCiVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAP0QAwFCWBrfAAAAAElFTkSuQmCCiVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAP0QAwFCWBrfAAAAAElFTkSuQmCCiVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAP0QAwFCWBrfAAAAAElFTkSuQmCCiVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAP0QAwFCWBrfAAAAAElFTkSuQmCCiVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAP0QAwFCWBrfAAAAAElFTkSuQmCC';

  describe('Health Checks', () => {
    it('GET /health should return 200 JSON', async () => {
      const response = await request(app)
        .get('/health')
        .expect('Content-Type', /json/)
        .expect(200);

      expect(response.body).toHaveProperty('status');
    });

    it('GET /healthcheck should return 200 JSON', async () => {
      const response = await request(app)
        .get('/healthcheck')
        .expect('Content-Type', /json/)
        .expect(200);

      expect(response.body).toHaveProperty('status');
    });
  });

  describe('Unknown Routes', () => {
    it('should return 404 JSON for unknown route', async () => {
      const response = await request(app)
        .get('/api/unknown/route')
        .expect('Content-Type', /json/)
        .expect(404);

      expect(response.body).toHaveProperty('success', false);
      expect(response.body).toHaveProperty('message');
    });
  });

  describe('Social Feed', () => {
    it('GET /api/social/feed should return JSON', async () => {
      const response = await request(app)
        .get('/api/social/feed')
        .expect('Content-Type', /json/);

      expect(response.body).toHaveProperty('success');
    });
  });

  describe('POST /api/ocr/scan-product-photo', () => {
    it('should return 422 JSON when image is missing', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-product-photo')
        .send({})
        .expect('Content-Type', /json/)
        .expect(422);

      expect(response.body).toMatchObject({
        success: false,
        code: 'BAD_REQUEST',
        message: expect.stringContaining('required')
      });
    });

    it('should return 422 JSON for invalid MIME type', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-product-photo')
        .send({ image: 'data:text/plain;base64,AAA' })
        .expect('Content-Type', /json/)
        .expect(422);

      expect(response.body).toMatchObject({
        success: false,
        code: 'BAD_REQUEST',
        message: expect.stringContaining('data:image/')
      });
    });

    it('should return 422 JSON for tiny image (<1KB)', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-product-photo')
        .send({ image: tinyPNG })
        .expect('Content-Type', /json/)
        .expect(422);

      expect(response.body).toMatchObject({
        success: false,
        code: 'IMAGE_TOO_SMALL',
        message: expect.stringContaining('too small')
      });
    });

    it('should return 200 JSON with empty labels for valid image', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-product-photo')
        .send({ image: validPNG })
        .expect('Content-Type', /json/)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: expect.objectContaining({
          product: expect.any(Object)
        }),
        meta: expect.objectContaining({
          userTier: expect.any(String),
          processingTimeMs: expect.any(Number)
        })
      });
    });

    it('should accept imageBase64 field (backward compatibility)', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-product-photo')
        .send({ imageBase64: validPNG })
        .expect('Content-Type', /json/)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: expect.any(Object)
      });
    });
  });

  describe('POST /api/ocr/scan-barcode', () => {
    it('should return 422 JSON when image is missing', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-barcode')
        .send({})
        .expect('Content-Type', /json/)
        .expect(422);

      expect(response.body).toMatchObject({
        success: false,
        code: 'BAD_REQUEST',
        message: expect.stringContaining('required')
      });
    });

    it('should return 422 JSON for invalid MIME type', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-barcode')
        .send({ image: 'data:text/plain;base64,AAA' })
        .expect('Content-Type', /json/)
        .expect(422);

      expect(response.body).toMatchObject({
        success: false,
        code: 'BAD_REQUEST',
        message: expect.stringContaining('data:image/')
      });
    });

    it('should return 422 JSON for tiny image (<1KB)', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-barcode')
        .send({ image: tinyPNG })
        .expect('Content-Type', /json/)
        .expect(422);

      expect(response.body).toMatchObject({
        success: false,
        code: 'IMAGE_TOO_SMALL',
        message: expect.stringContaining('too small')
      });
    });

    it('should return 200 JSON with empty barcode for valid image', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-barcode')
        .send({ image: validPNG })
        .expect('Content-Type', /json/)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: expect.objectContaining({
          barcode: expect.anything() // May be empty string or null
        }),
        meta: expect.objectContaining({
          userTier: expect.any(String),
          processingTimeMs: expect.any(Number)
        })
      });
    });

    it('should accept imageBase64 field (backward compatibility)', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-barcode')
        .send({ imageBase64: validPNG })
        .expect('Content-Type', /json/)
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        data: expect.any(Object)
      });
    });
  });

  describe('Additional OCR Endpoints', () => {
    it('POST /api/ocr/scan-receipt should return 422 for missing image', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-receipt')
        .send({})
        .expect('Content-Type', /json/)
        .expect(422);

      expect(response.body).toMatchObject({
        success: false,
        code: 'BAD_REQUEST'
      });
    });

    it('POST /api/ocr/ocr-image should return 422 for invalid format', async () => {
      const response = await request(app)
        .post('/api/ocr/ocr-image')
        .send({ image: 'not-a-data-url' })
        .expect('Content-Type', /json/)
        .expect(422);

      expect(response.body).toMatchObject({
        success: false,
        code: 'BAD_REQUEST'
      });
    });

    it('POST /api/ocr/scan-nutrition-label should return 422 for tiny image', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-nutrition-label')
        .send({ image: tinyPNG })
        .expect('Content-Type', /json/)
        .expect(422);

      expect(response.body).toMatchObject({
        success: false,
        code: 'IMAGE_TOO_SMALL'
      });
    });
  });

  describe('Error Response Format', () => {
    it('all errors should use consistent format', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-barcode')
        .send({})
        .expect(422);

      // Verify error format
      expect(response.body).toHaveProperty('success', false);
      expect(response.body).toHaveProperty('code');
      expect(response.body).toHaveProperty('message');
      expect(typeof response.body.code).toBe('string');
      expect(typeof response.body.message).toBe('string');
    });
  });

  describe('Success Response Format', () => {
    it('all successes should use consistent format', async () => {
      const response = await request(app)
        .post('/api/ocr/scan-barcode')
        .send({ image: validPNG })
        .expect(200);

      // Verify success format
      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('data');
      expect(response.body).toHaveProperty('meta');
      expect(response.body.meta).toHaveProperty('userTier');
      expect(response.body.meta).toHaveProperty('processingTimeMs');
    });
  });
});
