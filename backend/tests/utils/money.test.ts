import {
  toMinor,
  fromMinor,
  money,
  addMoney,
  multiplyMoney,
  convertMoney,
  formatMoney,
  roundHalfUp,
  decimalsFor,
  ZERO,
} from '../../src/utils/money';

describe('money utilities', () => {
  describe('roundHalfUp', () => {
    it('rounds 0.5 up', () => expect(roundHalfUp(2.5)).toBe(3));
    it('rounds 0.4 down', () => expect(roundHalfUp(2.4)).toBe(2));
    it('handles negative', () => expect(roundHalfUp(-1.5)).toBe(-1));
    it('handles zero', () => expect(roundHalfUp(0)).toBe(0));
  });

  describe('decimalsFor', () => {
    it('returns 2 for USD', () => expect(decimalsFor('USD')).toBe(2));
    it('returns 0 for RUB', () => expect(decimalsFor('RUB')).toBe(0));
    it('defaults to 2 for unknown', () => expect(decimalsFor('XYZ')).toBe(2));
  });

  describe('toMinor / fromMinor', () => {
    it('converts $1.50 to 150 cents', () => expect(toMinor(1.50, 'USD')).toBe(150));
    it('converts 150 cents to $1.50', () => expect(fromMinor(150, 'USD')).toBe(1.50));
    it('handles RUB (0 decimals)', () => expect(toMinor(96, 'RUB')).toBe(96));
    it('handles UAH', () => expect(toMinor(41.50, 'UAH')).toBe(4150));
    it('rounds fractional cents', () => expect(toMinor(1.999, 'USD')).toBe(200));
  });

  describe('money', () => {
    it('creates a Money object', () => {
      const m = money(150, 'USD');
      expect(m).toEqual({ amount: 150, currency: 'USD' });
    });
  });

  describe('addMoney', () => {
    it('adds two same-currency values', () => {
      const result = addMoney(money(100, 'USD'), money(250, 'USD'));
      expect(result).toEqual({ amount: 350, currency: 'USD' });
    });
    it('throws on currency mismatch', () => {
      expect(() => addMoney(money(100, 'USD'), money(100, 'EUR'))).toThrow();
    });
  });

  describe('multiplyMoney', () => {
    it('multiplies by integer quantity', () => {
      const result = multiplyMoney(money(250, 'USD'), 3);
      expect(result).toEqual({ amount: 750, currency: 'USD' });
    });
    it('multiplies by fractional quantity and rounds', () => {
      const result = multiplyMoney(money(100, 'USD'), 1.5);
      expect(result).toEqual({ amount: 150, currency: 'USD' });
    });
  });

  describe('convertMoney', () => {
    it('converts USD to EUR', () => {
      const result = convertMoney(money(1000, 'USD'), 'EUR', 0.92);
      expect(result.currency).toBe('EUR');
      expect(result.amount).toBe(920);
    });
    it('converts USD to UAH', () => {
      const result = convertMoney(money(100, 'USD'), 'UAH', 41.5);
      expect(result.currency).toBe('UAH');
      expect(result.amount).toBe(4150);
    });
    it('converts USD to RUB (0 decimals)', () => {
      const result = convertMoney(money(100, 'USD'), 'RUB', 96);
      expect(result.currency).toBe('RUB');
      expect(result.amount).toBe(96);
    });
  });

  describe('formatMoney', () => {
    it('formats USD', () => expect(formatMoney(money(1550, 'USD'))).toBe('$15.50'));
    it('formats EUR', () => expect(formatMoney(money(920, 'EUR'))).toBe('9.20€'));
    it('formats UAH', () => expect(formatMoney(money(4150, 'UAH'))).toBe('41.50₴'));
    it('formats RUB (no decimals)', () => expect(formatMoney(money(96, 'RUB'))).toBe('96 ₽'));
    it('formats PLN with space', () => expect(formatMoney(money(405, 'PLN'))).toBe('4.05 zł'));
    it('formats GBP', () => expect(formatMoney(money(80, 'GBP'))).toBe('£0.80'));
    it('formats unknown currency', () => expect(formatMoney(money(100, 'XYZ'))).toBe('1.00 XYZ'));
  });

  describe('ZERO', () => {
    it('returns zero money', () => {
      expect(ZERO('USD')).toEqual({ amount: 0, currency: 'USD' });
    });
  });
});
