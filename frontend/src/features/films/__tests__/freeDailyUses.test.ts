jest.mock('@/utils/storage', () => ({ zustandStorage: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
import { freeUsesLeft, takeFreeUse, useFreeDailyUses } from '../freeDailyUses';
import { setFilmBonus } from '../filmBonus';

describe('Free daily uses (3 Dec 2026)', () => {
  beforeEach(() => {
    useFreeDailyUses.setState({ day: '2000-01-01', used: {} });
    setFilmBonus({});
  });
  it('gives Free its 5 matches a day, then stops', () => {
    for (let i = 0; i < 5; i++) expect(takeFreeUse('recipes.base_match_from_products')).toBe(true);
    expect(takeFreeUse('recipes.base_match_from_products')).toBe(false);
  });
  it('a watched film opens 5 more', () => {
    for (let i = 0; i < 5; i++) takeFreeUse('recipes.base_match_from_products');
    setFilmBonus({ 'recipes.base_match_from_products': 5 });
    expect(freeUsesLeft('recipes.base_match_from_products')).toBe(5);
    expect(takeFreeUse('recipes.base_match_from_products')).toBe(true);
  });
});
