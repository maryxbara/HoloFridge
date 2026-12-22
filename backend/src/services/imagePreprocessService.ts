/**
 * Image Preprocess Service
 * Placeholder for ROI crop/rotate/denoise. Currently returns input as-is.
 */

export const imagePreprocessService = {
  async preprocess(base64Image: string): Promise<{ processed: string }> {
    if (!base64Image || typeof base64Image !== 'string') {
      throw new Error('Invalid image input');
    }
    // TODO: implement crop/rotation/glare reduction
    return { processed: base64Image };
  },
};
