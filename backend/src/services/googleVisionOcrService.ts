/**
 * Google Vision OCR Service (document mode)
 * Reuses existing OCR pipeline for now.
 */

import { ocrService } from './ocrService.js';
import type { UserTier } from '../utils/userTier.js';

export const googleVisionOcrService = {
  async extractDocumentText(image: string, userTier: UserTier = 'guest'): Promise<{ text: string }> {
    const text = await ocrService.ocrImage(image, userTier);
    return { text };
  },
};
