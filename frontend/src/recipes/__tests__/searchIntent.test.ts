import { parseSearchIntent, matchesIntent } from '../searchIntent';

describe('recipe search words', () => {
  it('turns meal and speed words into filters and keeps the dish', () => {
    expect(parseSearchIntent('easy breakfast')).toMatchObject({ text: '', mealType: 'breakfast', maxTime: 30, matched: true });
    expect(parseSearchIntent('fast dinner with chicken')).toMatchObject({ text: 'chicken', mealType: 'dinner', maxTime: 20 });
    expect(parseSearchIntent('Oats')).toMatchObject({ text: 'oats', matched: false });
  });
  it('reads "no sugar" as a filter, not the ingredient', () => {
    const i = parseSearchIntent('no sugar pancakes');
    expect(i).toMatchObject({ noSugar: true, text: 'pancakes' });
    expect(matchesIntent({ ingredients: [{ name: 'Honey' }] }, i, 200)).toBe(false);
    expect(matchesIntent({ ingredients: [{ name: 'Oats' }] }, i, 200)).toBe(true);
  });
  it('light keeps dishes up to 120 kcal per 100 g', () => {
    const i = parseSearchIntent('light lunch');
    expect(i).toMatchObject({ light: true, mealType: 'lunch' });
    expect(matchesIntent({}, i, 150)).toBe(false);
    expect(matchesIntent({}, i, 90)).toBe(true);
  });
  it('works in Ukrainian and keeps sweet potato a dish', () => {
    expect(parseSearchIntent('швидкий сніданок')).toMatchObject({ mealType: 'breakfast', maxTime: 20 });
    expect(parseSearchIntent('sweet potato')).toMatchObject({ text: 'sweet potato', matched: false });
  });
});
