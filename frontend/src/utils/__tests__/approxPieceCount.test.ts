/**
 * Tests for the approximate piece-count hint shown next to weight/volume
 * amounts in the Used Ingredients preview and the Quantity & Unit modal.
 *
 * Covers the pure conversion helper (getApproxPieceCountLabel) and the catalog
 * average-weight lookup (getAverageUnitInfoForKey) they combine to produce.
 */

import { getApproxPieceCountLabel } from '../amountSystem';
import { getAverageUnitInfoForKey } from '../../data/manualAddSuggestions';

const LABELS = { pc: 'pc', pcs: 'pcs' };

// Resolve a product's average from the catalog and format the hint, mirroring
// how the screen wires the two helpers together.
const hintFor = (key: string, value: number | null, unit: string): string | null => {
  const average = getAverageUnitInfoForKey(key);
  return getApproxPieceCountLabel(value, unit, average, LABELS);
};

describe('getAverageUnitInfoForKey', () => {
  it('returns realistic average weights for countable products', () => {
    expect(getAverageUnitInfoForKey('zucchini')).toEqual({ weightG: 200, volumeMl: undefined });
    expect(getAverageUnitInfoForKey('carrots')).toEqual({ weightG: 70, volumeMl: undefined });
    expect(getAverageUnitInfoForKey('garlic')).toEqual({ weightG: 5, volumeMl: undefined });
  });

  it('returns null for bulk/uncountable products', () => {
    expect(getAverageUnitInfoForKey('flour')).toBeNull();
    expect(getAverageUnitInfoForKey('rice')).toBeNull();
    expect(getAverageUnitInfoForKey('milk')).toBeNull();
    expect(getAverageUnitInfoForKey('oliveoil')).toBeNull();
    expect(getAverageUnitInfoForKey(null)).toBeNull();
  });
});

describe('getApproxPieceCountLabel — required cases', () => {
  it('zucchini 300 g → "≈ 1.5 pcs"', () => {
    expect(hintFor('zucchini', 300, 'g')).toBe('≈ 1.5 pcs');
  });

  it('carrot 70 g → "≈ 1 pc"', () => {
    expect(hintFor('carrots', 70, 'g')).toBe('≈ 1 pc');
  });

  it('garlic 3 g → "< 1 pc"', () => {
    expect(hintFor('garlic', 3, 'g')).toBe('< 1 pc');
  });

  it('flour 300 g → no hint', () => {
    expect(hintFor('flour', 300, 'g')).toBeNull();
  });

  it('countable product with pcs unit selected → no hint', () => {
    expect(hintFor('zucchini', 2, 'pcs')).toBeNull();
  });
});

describe('getApproxPieceCountLabel — units & rounding', () => {
  const zucchini = { weightG: 200 };

  it('converts kg to grams before estimating', () => {
    expect(getApproxPieceCountLabel(0.3, 'kg', zucchini, LABELS)).toBe('≈ 1.5 pcs');
  });

  it('supports volume products via averageUnitVolume (ml and L)', () => {
    const drink = { volumeMl: 250 };
    expect(getApproxPieceCountLabel(500, 'ml', drink, LABELS)).toBe('≈ 2 pcs');
    expect(getApproxPieceCountLabel(0.5, 'L', drink, LABELS)).toBe('≈ 2 pcs');
  });

  it('rounds to the nearest 0.5', () => {
    expect(getApproxPieceCountLabel(250, 'g', zucchini, LABELS)).toBe('≈ 1.5 pcs'); // 1.25 → 1.5
    expect(getApproxPieceCountLabel(150, 'g', zucchini, LABELS)).toBe('≈ 1 pc'); // 0.75 → 1
  });

  it('shows "< 1 pc" when the rounded estimate is below one whole piece', () => {
    expect(getApproxPieceCountLabel(100, 'g', zucchini, LABELS)).toBe('< 1 pc'); // 0.5
    expect(getApproxPieceCountLabel(20, 'g', zucchini, LABELS)).toBe('< 1 pc'); // 0.1 → 0
  });

  it('uses the singular label only for exactly 1 piece', () => {
    expect(getApproxPieceCountLabel(200, 'g', zucchini, LABELS)).toBe('≈ 1 pc');
    expect(getApproxPieceCountLabel(400, 'g', zucchini, LABELS)).toBe('≈ 2 pcs');
  });

  it('returns null for invalid/empty/non-positive amounts', () => {
    expect(getApproxPieceCountLabel(0, 'g', zucchini, LABELS)).toBeNull();
    expect(getApproxPieceCountLabel(-5, 'g', zucchini, LABELS)).toBeNull();
    expect(getApproxPieceCountLabel(NaN, 'g', zucchini, LABELS)).toBeNull();
    expect(getApproxPieceCountLabel(null, 'g', zucchini, LABELS)).toBeNull();
  });

  it('returns null when there is no average defined', () => {
    expect(getApproxPieceCountLabel(300, 'g', null, LABELS)).toBeNull();
    expect(getApproxPieceCountLabel(300, 'g', {}, LABELS)).toBeNull();
  });

  it('defaults to English pc/pcs labels when none provided', () => {
    expect(getApproxPieceCountLabel(300, 'g', zucchini)).toBe('≈ 1.5 pcs');
  });
});
