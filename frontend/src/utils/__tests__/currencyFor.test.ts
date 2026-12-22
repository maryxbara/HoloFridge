import { currencyFor } from '../currencyFor';

describe('currencyFor', () => {
  it('Profile choice first, then the country, then the language', () => {
    expect(currencyFor('PLN', 'ua', 'LT')).toBe('PLN');
    expect(currencyFor(null, 'ua', 'LT')).toBe('EUR');
    expect(currencyFor(null, 'ua', null)).toBe('UAH');
    expect(currencyFor(undefined, 'sv', undefined)).toBe('SEK');
    expect(currencyFor(null, 'en', 'xx')).toBe('USD');
  });
});
