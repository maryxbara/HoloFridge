/**
 * Photos reach the vision model at most VISION_MAX_SIDE on their longest side
 * and VISION_MAX_PIXELS in area: a 1280-px phone photo costs ~1,650 image
 * tokens, the same photo at 1024 ~920, which keeps a photo action inside 3,000
 * tokens in and out together.
 */

import sharp from 'sharp';
import { VISION_MAX_PIXELS, VISION_MAX_SIDE, fitForVision } from '../../src/utils/imageProcessor';

async function photo(width: number, height: number): Promise<string> {
  const buffer = await sharp({ create: { width, height, channels: 3, background: { r: 200, g: 120, b: 40 } } }).jpeg().toBuffer();
  return buffer.toString('base64');
}

async function sizeOf(base64: string): Promise<{ width?: number; height?: number }> {
  return sharp(Buffer.from(base64, 'base64')).metadata();
}

describe('fitForVision', () => {
  it('shrinks a portrait phone photo to VISION_MAX_SIDE on its longest side', async () => {
    const { width, height } = await sizeOf(await fitForVision(await photo(960, 1280)));
    expect(height).toBe(VISION_MAX_SIDE);
    expect(width).toBe(768);
  });

  it('shrinks a landscape photo the same way', async () => {
    const { width, height } = await sizeOf(await fitForVision(await photo(2000, 1500)));
    expect(width).toBe(VISION_MAX_SIDE);
    expect(height).toBe(768);
  });

  it('holds a square photo to the same area as a 4:3 one', async () => {
    const { width = 0, height = 0 } = await sizeOf(await fitForVision(await photo(1200, 1200)));
    expect(width).toBe(height);
    expect(width * height).toBeLessThanOrEqual(VISION_MAX_PIXELS);
    expect(width * height).toBeGreaterThan(VISION_MAX_PIXELS * 0.98);
  });

  it('never enlarges a small photo', async () => {
    const { width, height } = await sizeOf(await fitForVision(await photo(640, 480)));
    expect(width).toBe(640);
    expect(height).toBe(480);
  });

  it('hands back what it cannot read unchanged', async () => {
    expect(await fitForVision('not-an-image')).toBe('not-an-image');
  });
});
