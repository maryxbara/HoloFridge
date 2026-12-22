/**
 * Barcode Detect Service
 * Lightweight extraction from existing OCR text or provided hint.
 */

const BARCODE_REGEX = /\b(\d{8}|\d{12,14})\b/;

export const barcodeDetectService = {
  detectFromText(text?: string): { barcode: string | null; confidence: number } {
    if (!text) return { barcode: null, confidence: 0 };
    const match = text.match(BARCODE_REGEX);
    if (!match) return { barcode: null, confidence: 0 };
    return { barcode: match[1], confidence: 0.6 };
  },
};
