/**
 * unitSize resolution tests.
 *
 * Covers the defaults table, the stored -> defaults -> bulk priority, receipt
 * package-size detection, and the end-to-end interaction with the Just Used
 * formula for the scenarios in the product spec.
 */

import { getDefaultUnitSize, resolveUnitSize, detectUnitSizeFromText } from '../unitSize';
import { computeJustUsedConsumption } from '../justUsedFormula';

describe('getDefaultUnitSize', () => {
  it('countable products default to 1 pc', () => {
    expect(getDefaultUnitSize('Eggs', 'pcs')).toBe(1);
    expect(getDefaultUnitSize('Carrots', 'pcs')).toBe(1);
  });

  it('milk without an explicit size resolves to 1000 ml from the defaults table', () => {
    expect(getDefaultUnitSize('Milk', 'ml')).toBeCloseTo(1000, 6);
  });

  it('milk stored in litres resolves to 1 L (same unit)', () => {
    expect(getDefaultUnitSize('Milk', 'L')).toBeCloseTo(1, 6);
  });

  it('returns null for unknown products', () => {
    expect(getDefaultUnitSize('Totally Unknown Xyz', 'g')).toBeNull();
  });
});

describe('resolveUnitSize priority', () => {
  it('uses the stored unit_size when present', () => {
    expect(
      resolveUnitSize({ name: 'Milk', unit: 'ml', quantity: 2000, unit_size: 1000 }),
    ).toBe(1000);
  });

  it('falls back to the defaults table when unit_size is null', () => {
    expect(
      resolveUnitSize({ name: 'Milk', unit: 'ml', quantity: 2000, unit_size: null }),
    ).toBeCloseTo(1000, 6);
  });

  it('countables resolve to 1 regardless of the defaults table', () => {
    expect(
      resolveUnitSize({ name: 'Eggs', unit: 'pcs', quantity: 12, unit_size: null }),
    ).toBe(1);
  });

  it('bulk fallback: unknown product with null unit_size uses the whole amount', () => {
    expect(
      resolveUnitSize({ name: 'Totally Unknown Xyz', unit: 'g', quantity: 300, unit_size: null }),
    ).toBe(300);
  });

  it('migration: legacy items (undefined unit_size) keep working via bulk fallback', () => {
    expect(
      resolveUnitSize({ name: 'Totally Unknown Xyz', unit: 'g', quantity: 300 }),
    ).toBe(300);
  });
});

describe('detectUnitSizeFromText', () => {
  it('detects "2 × 1L" -> 1000 ml', () => {
    expect(detectUnitSizeFromText('Milk 2 × 1L', 'ml')).toBeCloseTo(1000, 6);
  });

  it('detects "6x330ml" -> 330 ml', () => {
    expect(detectUnitSizeFromText('Soda 6x330ml', 'ml')).toBeCloseTo(330, 6);
  });

  it('detects size-first "1L x 2" -> 1000 ml', () => {
    expect(detectUnitSizeFromText('Water 1L x 2', 'ml')).toBeCloseTo(1000, 6);
  });

  it('returns null for countable units', () => {
    expect(detectUnitSizeFromText('Eggs 2 x 6', 'pcs')).toBeNull();
  });

  it('returns null when no package size is present', () => {
    expect(detectUnitSizeFromText('Bananas', 'g')).toBeNull();
  });
});

describe('resolveUnitSize + Just Used formula (spec scenarios)', () => {
  it('milk 2000 ml, unit_size 1000, use 200 ml -> Just Used 800, 1 sealed bottle stays', () => {
    const item = { name: 'Milk', unit: 'ml', quantity: 2000, unit_size: 1000 };
    const r = computeJustUsedConsumption({
      unitSize: resolveUnitSize(item),
      usedAmount: 200,
      sealedStock: item.quantity,
    });
    expect(r.justUsedAmount).toBeCloseTo(800, 6);
    expect(r.sealedStock).toBeCloseTo(1000, 6);
  });

  it('same product with unit_size null -> bulk fallback: Just Used 1800', () => {
    const item = { name: 'Milk', unit: 'ml', quantity: 2000, unit_size: null };
    // Bulk fallback treats the whole 2000 ml as one open unit.
    const r = computeJustUsedConsumption({
      unitSize: item.quantity,
      usedAmount: 200,
      sealedStock: item.quantity,
    });
    expect(r.justUsedAmount).toBeCloseTo(1800, 6);
    expect(r.sealedStock).toBe(0);
  });

  it('eggs unit_size 1 pc, use 3 -> Just Used 0, inventory -3', () => {
    const item = { name: 'Eggs', unit: 'pcs', quantity: 12, unit_size: 1 };
    const r = computeJustUsedConsumption({
      unitSize: resolveUnitSize(item),
      usedAmount: 3,
      sealedStock: item.quantity,
    });
    expect(r.justUsedAmount).toBe(0);
    expect(r.sealedStock).toBeCloseTo(9, 6);
  });
});
