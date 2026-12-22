import { englishBundle, pickCodeOf, pickName, variantOfPick, withEnglishVariants } from '../englishVariant';

describe('English variants (26 Nov 2026)', () => {
  const get = (b: any, path: string) => path.split('.').reduce((o, k) => o?.[k], b);
  it('changes only spelling and kitchen words', () => {
    expect(get(englishBundle('US'), 'products.aubergine')).toBe('Eggplant');
    expect(get(englishBundle('GB'), 'scan.productHint')).toBe('Centre the product in the frame');
    expect(get(englishBundle('US'), 'scan.productHint')).toBe(get(englishBundle('US'), 'scan.productHint'));
    const values = (b: any): string[] => (typeof b === 'string' ? [b] : b && typeof b === 'object' ? Object.values(b).flatMap(values) : []);
    expect(values(englishBundle('US')).filter((v) => /favourite/i.test(v))).toEqual([]);
    expect(values(englishBundle('GB')).filter((v) => /favorite/i.test(v.replace(/\{\{[^}]*\}\}/g, '')))).toEqual([]);
  });
  it('lists English as three entries and names them', () => {
    expect(withEnglishVariants(['lt', 'en', 'de'])).toEqual(['lt', 'en-GB', 'en-US', 'en-AU', 'de']);
    expect(pickCodeOf('en', 'AU')).toBe('en-AU');
    expect(pickCodeOf('en', null)).toBe('en-GB');
    expect(pickCodeOf('de', 'US')).toBe('de');
    expect(variantOfPick('en-us')).toBe('US');
    expect(variantOfPick('en')).toBeNull();
    expect(pickName('en-US', {})).toBe('English (US)');
    expect(pickName('de', { de: 'Deutsch' })).toBe('Deutsch');
  });
});
