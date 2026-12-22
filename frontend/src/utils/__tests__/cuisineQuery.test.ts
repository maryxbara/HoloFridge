import { cuisineDishQuery, cuisineOnlyQuery } from '../cuisineQuery';

const CUISINES = [
  { key: 'lithuanian', labels: ['Lithuanian', 'Литовська', 'Lietuviška'] },
  { key: 'american', labels: ['American'] },
  { key: 'latin_american', labels: ['Latin American'] },
  { key: 'french', labels: ['French'] },
  { key: 'turkish', labels: ['Turkish'] },
  { key: 'middle_eastern', labels: ['Middle Eastern', 'Близькосхідна'] },
];

const detect = (q: string) => cuisineOnlyQuery(q, CUISINES);

describe('cuisineOnlyQuery', () => {
  it('reads a bare cuisine word in any listed language', () => {
    expect(detect('lithuanian')).toBe('lithuanian');
    expect(detect('Lithuanian food')).toBe('lithuanian');
    expect(detect('литовська кухня')).toBe('lithuanian');
    expect(detect('литовські страви')).toBe('lithuanian');
    expect(detect('lietuviški patiekalai')).toBe('lithuanian');
  });

  it('prefers the longer cuisine name', () => {
    expect(detect('latin american')).toBe('latin_american');
    expect(detect('american')).toBe('american');
    expect(detect('middle eastern dishes')).toBe('middle_eastern');
  });

  it('leaves dish names and other searches alone', () => {
    expect(detect('french toast')).toBeNull();
    expect(detect('lithuanian soup')).toBeNull();
    expect(detect('turkey')).toBeNull();
    expect(detect('chicken')).toBeNull();
    expect(detect('recipes')).toBeNull();
    expect(detect('')).toBeNull();
  });
});

describe('cuisineDishQuery', () => {
  const dish = (q: string) => cuisineDishQuery(q, CUISINES);

  it('keeps the cuisine and the leftover dish words', () => {
    expect(dish('lithuanian soup')).toEqual({ key: 'lithuanian', query: 'soup' });
    expect(dish('литовський борщ')).toEqual({ key: 'lithuanian', query: 'борщ' });
    expect(dish('middle eastern salad')).toEqual({ key: 'middle_eastern', query: 'salad' });
    expect(dish('latin american stew')).toEqual({ key: 'latin_american', query: 'stew' });
  });

  it('does not treat a cuisine-only search as a dish', () => {
    expect(dish('lithuanian')).toBeNull();
    expect(dish('Lithuanian food')).toBeNull();
    expect(dish('литовська кухня')).toBeNull();
    expect(dish('chicken')).toBeNull();
  });
});
