/**
 * Image Processing Utility
 * Resize, optimize, and preprocess images before sending to AI services
 */

import sharp from 'sharp';
import { parseDataImage } from './image.js';

export interface ImageProcessingOptions {
  maxWidth?: number;
  maxHeight?: number;
  maxSizeBytes?: number;
  quality?: number;
  format?: 'jpeg' | 'png' | 'webp';
  enhanceContrast?: boolean;
}

const DEFAULT_OPTIONS: ImageProcessingOptions = {
  maxWidth: 2048,
  maxHeight: 2048,
  maxSizeBytes: 4 * 1024 * 1024, // 4MB
  quality: 85,
  format: 'jpeg',
  enhanceContrast: false,
};

/**
 * Process image from base64 string
 * Returns optimized base64 string
 */
export async function processImageBase64(
  base64Image: string,
  options: ImageProcessingOptions = {}
): Promise<string> {
  try {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    
    // Extract base64 data
    let base64Data = base64Image;
    if (base64Image.startsWith('data:')) {
      const commaIndex = base64Image.indexOf(',');
      if (commaIndex !== -1) {
        base64Data = base64Image.substring(commaIndex + 1);
      }
    }
    
    // Convert to buffer
    const inputBuffer = Buffer.from(base64Data, 'base64');
    
    // Process image
    const outputBuffer = await processImageBuffer(inputBuffer, opts);
    
    // Convert back to base64
    return outputBuffer.toString('base64');
  } catch (error) {
    console.error('Image processing error:', error);
    throw new Error('Failed to process image');
  }
}

/**
 * Process image from buffer
 * Returns optimized buffer
 */
export async function processImageBuffer(
  inputBuffer: Buffer,
  options: ImageProcessingOptions = {}
): Promise<Buffer> {
  try {
    const opts = { ...DEFAULT_OPTIONS, ...options };
    
    let pipeline = sharp(inputBuffer);
    
    // Get metadata
    const metadata = await pipeline.metadata();
    const { width = 0, height = 0 } = metadata;
    
    // Resize if needed
    if (width > opts.maxWidth! || height > opts.maxHeight!) {
      pipeline = pipeline.resize(opts.maxWidth, opts.maxHeight, {
        fit: 'inside',
        withoutEnlargement: true,
      });
    }
    
    // Enhance contrast for better OCR
    if (opts.enhanceContrast) {
      pipeline = pipeline.normalize();
    }
    
    // Convert format and compress
    let outputBuffer: Buffer;
    switch (opts.format) {
      case 'jpeg':
        outputBuffer = await pipeline
          .jpeg({ quality: opts.quality, mozjpeg: true })
          .toBuffer();
        break;
      case 'png':
        outputBuffer = await pipeline
          .png({ quality: opts.quality, compressionLevel: 9 })
          .toBuffer();
        break;
      case 'webp':
        outputBuffer = await pipeline
          .webp({ quality: opts.quality })
          .toBuffer();
        break;
      default:
        outputBuffer = await pipeline.toBuffer();
    }
    
    // Check size and reduce quality if needed
    if (opts.maxSizeBytes && outputBuffer.length > opts.maxSizeBytes) {
      console.log(`Image too large (${(outputBuffer.length / 1024 / 1024).toFixed(2)}MB), reducing quality...`);
      
      // Reduce quality progressively
      let quality = opts.quality! - 10;
      while (quality > 30 && outputBuffer.length > opts.maxSizeBytes) {
        pipeline = sharp(inputBuffer).resize(opts.maxWidth, opts.maxHeight, {
          fit: 'inside',
          withoutEnlargement: true,
        });
        
        if (opts.format === 'jpeg') {
          outputBuffer = await pipeline.jpeg({ quality, mozjpeg: true }).toBuffer();
        } else if (opts.format === 'webp') {
          outputBuffer = await pipeline.webp({ quality }).toBuffer();
        }
        
        quality -= 10;
      }
    }
    
    const finalSizeMB = outputBuffer.length / 1024 / 1024;
    console.log(`✅ Image processed: ${width}x${height} → ${(finalSizeMB).toFixed(2)}MB`);
    
    return outputBuffer;
  } catch (error) {
    console.error('Image buffer processing error:', error);
    throw new Error('Failed to process image buffer');
  }
}

/**
 * Process multiple images in parallel
 */
export async function processMultipleImages(
  images: string[],
  options: ImageProcessingOptions = {}
): Promise<string[]> {
  try {
    const promises = images.map(image => processImageBase64(image, options));
    return await Promise.all(promises);
  } catch (error) {
    console.error('Multiple image processing error:', error);
    throw new Error('Failed to process multiple images');
  }
}

/**
 * Validate image format and size
 */
export function validateImage(base64Image: string): { valid: boolean; error?: string } {
  try {
    // If it's a data URL, use parseDataImage for validation
    if (base64Image.startsWith('data:image/')) {
      try {
        const parsed = parseDataImage(base64Image);
        
        // Check minimum size (1KB)
        if (parsed.bytes < 1024) {
          return { valid: false, error: 'Image too small (minimum 1KB)' };
        }
        
        // Check maximum size (10MB)
        const sizeMB = parsed.bytes / 1024 / 1024;
        if (sizeMB > 10) {
          return { valid: false, error: 'Image too large (max 10MB)' };
        }
        
        return { valid: true };
      } catch (err: any) {
        return { valid: false, error: err.message || 'Invalid image data URL' };
      }
    }
    
    // Otherwise, validate as raw base64
    let base64Data = base64Image;
    
    // Check if valid base64
    if (!/^[A-Za-z0-9+/=]+$/.test(base64Data)) {
      return { valid: false, error: 'Invalid base64 format' };
    }
    
    // Convert to buffer and check size
    const buffer = Buffer.from(base64Data, 'base64');
    const sizeMB = buffer.length / 1024 / 1024;
    
    if (buffer.length < 1024) {
      return { valid: false, error: 'Image too small (minimum 1KB)' };
    }
    
    if (sizeMB > 10) {
      return { valid: false, error: 'Image too large (max 10MB)' };
    }
    
    if (buffer.length === 0) {
      return { valid: false, error: 'Empty image data' };
    }
    
    return { valid: true };
  } catch (error) {
    return { valid: false, error: 'Invalid image data' };
  }
}

/**
 * Optimize image for OCR (enhance contrast, convert to grayscale)
 */
export async function optimizeForOCR(base64Image: string): Promise<string> {
  return processImageBase64(base64Image, {
    maxWidth: 2048,
    maxHeight: 2048,
    quality: 90,
    format: 'jpeg',
    enhanceContrast: true,
  });
}

/**
 * Optimize image for AI analysis (balanced quality and size)
 */
export async function optimizeForAI(base64Image: string): Promise<string> {
  return processImageBase64(base64Image, {
    maxWidth: 1536,
    maxHeight: 1536,
    quality: 85,
    format: 'jpeg',
    enhanceContrast: false,
  });
}

/**
 * The most a photo sent to a vision model may measure. The model bills an image
 * by its area, about one token per 850 pixels: a phone portrait at
 * 1,024 × 1,365 read as ~1,650 tokens, the same photo at 768 × 1,024 as ~920.
 * Capping the area as well as the side keeps a square photo at the same ~920,
 * which is what lets a photo action stay inside 3,000 tokens in and out.
 */
export const VISION_MAX_SIDE = 1024;
export const VISION_MAX_PIXELS = 1024 * 768;

/** `image` as a JPEG within VISION_MAX_SIDE and VISION_MAX_PIXELS. Throws when it cannot be read. */
export async function fitBufferForVision(image: Buffer): Promise<Buffer> {
  const { width = 0, height = 0 } = await sharp(image).metadata();
  if (!width || !height) throw new Error('Unreadable image');
  const longest = Math.max(width, height);
  const side = Math.floor(Math.min(VISION_MAX_SIDE, longest * Math.sqrt(VISION_MAX_PIXELS / (width * height))));
  return processImageBuffer(image, { maxWidth: side, maxHeight: side, quality: 80, format: 'jpeg', enhanceContrast: false });
}

/** `base64Image` fitted by `fitBufferForVision`; unchanged when it cannot be read. */
export async function fitForVision(base64Image: string): Promise<string> {
  try {
    const data = base64Image.startsWith('data:') ? base64Image.slice(base64Image.indexOf(',') + 1) : base64Image;
    return (await fitBufferForVision(Buffer.from(data, 'base64'))).toString('base64');
  } catch {
    return base64Image;
  }
}

