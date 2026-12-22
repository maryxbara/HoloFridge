import type { ScanResponse } from '../types/scanSchema.js';

export const storageRecommender = {
  recommend(category: ScanResponse['product']['category']): { recommended: 'fridge' | 'freezer' | 'pantry'; section: string | null; confidence: number } {
    if (category === 'frozen') return { recommended: 'freezer', section: 'Frozen', confidence: 0.8 };
    if (['dairy', 'meat', 'fish'].includes(category)) return { recommended: 'fridge', section: 'Chilled', confidence: 0.7 };
    return { recommended: 'pantry', section: 'Shelf', confidence: 0.6 };
  },
};
