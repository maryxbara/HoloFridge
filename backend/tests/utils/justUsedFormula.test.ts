import {
  computeJustUsedConsumption,
  JUST_USED_EPSILON,
} from '../../src/utils/justUsedFormula';

describe('computeJustUsedConsumption', () => {
  describe('countable products (unitSize = 1)', () => {
    it('8 pcs, use 0.5 pc -> Just Used 0.5, inventory 7 (NOT 7.5)', () => {
      const r = computeJustUsedConsumption({ unitSize: 1, usedAmount: 0.5, sealedStock: 8 });
      expect(r.justUsedAmount).toBeCloseTo(0.5, 6);
      expect(r.sealedStock).toBeCloseTo(7, 6);
      expect(r.fullyConsumed).toBe(false);
    });

    it('8 pcs, use 2 pcs exactly -> Just Used 0, inventory 6', () => {
      const r = computeJustUsedConsumption({ unitSize: 1, usedAmount: 2, sealedStock: 8 });
      expect(r.justUsedAmount).toBe(0);
      expect(r.sealedStock).toBeCloseTo(6, 6);
      expect(r.fullyConsumed).toBe(false);
    });

    it('8 pcs, use 2.3 pcs -> Just Used 0.7, inventory 5', () => {
      const r = computeJustUsedConsumption({ unitSize: 1, usedAmount: 2.3, sealedStock: 8 });
      expect(r.justUsedAmount).toBeCloseTo(0.7, 6);
      expect(r.sealedStock).toBeCloseTo(5, 6);
    });
  });

  describe('packaged goods (bottles / bags)', () => {
    it('3 x 1000 ml bottles, use 200 ml -> Just Used 800 ml, 2 sealed bottles remain', () => {
      const r = computeJustUsedConsumption({ unitSize: 1000, usedAmount: 200, sealedStock: 3000 });
      expect(r.justUsedAmount).toBeCloseTo(800, 6);
      expect(r.sealedStock).toBeCloseTo(2000, 6); // 2 sealed bottles
    });

    it('open bottle has 800 ml, use 300 ml -> Just Used 500 ml, sealed untouched', () => {
      const r = computeJustUsedConsumption({
        unitSize: 1000,
        usedAmount: 300,
        openRemainder: 800,
        sealedStock: 2000,
      });
      expect(r.justUsedAmount).toBeCloseTo(500, 6);
      expect(r.sealedStock).toBeCloseTo(2000, 6);
    });

    it('open bottle has 200 ml, use 500 ml -> empties open bottle, opens one new: Just Used 700 ml, sealed -1', () => {
      const r = computeJustUsedConsumption({
        unitSize: 1000,
        usedAmount: 500,
        openRemainder: 200,
        sealedStock: 2000,
      });
      expect(r.justUsedAmount).toBeCloseTo(700, 6);
      expect(r.sealedStock).toBeCloseTo(1000, 6); // one sealed bottle opened
    });
  });

  describe('full consumption', () => {
    it('usedAmount == total remaining -> Just Used 0, fully consumed', () => {
      const r = computeJustUsedConsumption({ unitSize: 1, usedAmount: 8, sealedStock: 8 });
      expect(r.justUsedAmount).toBe(0);
      expect(r.sealedStock).toBe(0);
      expect(r.fullyConsumed).toBe(true);
    });

    it('usedAmount > total remaining -> capped, Just Used 0, fully consumed', () => {
      const r = computeJustUsedConsumption({ unitSize: 1, usedAmount: 10, sealedStock: 8 });
      expect(r.justUsedAmount).toBe(0);
      expect(r.sealedStock).toBe(0);
      expect(r.consumed).toBeCloseTo(8, 6);
      expect(r.fullyConsumed).toBe(true);
    });

    it('consuming the entire open remainder with no sealed stock -> fully consumed', () => {
      const r = computeJustUsedConsumption({
        unitSize: 1,
        usedAmount: 0.5,
        openRemainder: 0.5,
        sealedStock: 0,
      });
      expect(r.justUsedAmount).toBe(0);
      expect(r.sealedStock).toBe(0);
      expect(r.fullyConsumed).toBe(true);
    });
  });

  describe('bulk / uncountable items (no packaging)', () => {
    it('300 g ginger, use 120 g -> Just Used 180 g (unitSize = total)', () => {
      const r = computeJustUsedConsumption({ unitSize: 300, usedAmount: 120, sealedStock: 300 });
      expect(r.justUsedAmount).toBeCloseTo(180, 6);
      expect(r.sealedStock).toBe(0);
    });

    it('unitSize <= 0 falls back to bulk behavior (whole product opened)', () => {
      const r = computeJustUsedConsumption({ unitSize: 0, usedAmount: 120, sealedStock: 300 });
      expect(r.justUsedAmount).toBeCloseTo(180, 6);
      expect(r.sealedStock).toBe(0);
    });
  });

  describe('rounding tolerance (EPSILON)', () => {
    it('sub-EPSILON remainder is treated as 0 (no phantom crumbs)', () => {
      // Using 1.995 of unit-size 1 would naively leave 0.005 in Just Used.
      const r = computeJustUsedConsumption({ unitSize: 1, usedAmount: 1.995, sealedStock: 8 });
      expect(r.justUsedAmount).toBe(0);
      expect(r.sealedStock).toBeCloseTo(6, 6);
    });

    it('a sub-EPSILON overage past a unit boundary does not open an extra unit', () => {
      const r = computeJustUsedConsumption({
        unitSize: 1,
        usedAmount: 2 + JUST_USED_EPSILON / 2,
        sealedStock: 8,
      });
      expect(r.justUsedAmount).toBe(0);
      expect(r.sealedStock).toBeCloseTo(6, 6);
    });
  });

  describe('guards', () => {
    it('never returns negative sealed stock', () => {
      const r = computeJustUsedConsumption({ unitSize: 1, usedAmount: 999, sealedStock: 3 });
      expect(r.sealedStock).toBe(0);
      expect(r.justUsedAmount).toBe(0);
    });

    it('zero usage leaves everything untouched', () => {
      const r = computeJustUsedConsumption({
        unitSize: 1,
        usedAmount: 0,
        openRemainder: 0.5,
        sealedStock: 7,
      });
      expect(r.justUsedAmount).toBeCloseTo(0.5, 6);
      expect(r.sealedStock).toBeCloseTo(7, 6);
      expect(r.fullyConsumed).toBe(false);
    });
  });
});
