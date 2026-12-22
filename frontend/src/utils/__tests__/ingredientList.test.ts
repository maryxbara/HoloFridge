jest.mock('i18next', () => ({ language: 'en' }));

import { ingredientInList, ingredientList } from '../ingredientList';

describe('ingredientList', () => {
  it('is sentence case in English too', () => {
    expect(ingredientList(['Lime Juice', 'Tomatoes, Diced', 'Red Onion'])).toBe('Lime juice, tomatoes, diced, red onion');
  });

  it('lowers Ukrainian and Russian title case the same way', () => {
    expect(ingredientList(['Сік Лайма', 'Помідори'], { language: 'ua' })).toBe('Сік лайма, помідори');
    expect(ingredientList(['Куриное Филе', 'Рис'], { language: 'ru' })).toBe('Куриное филе, рис');
  });

  it('leaves German as it is', () => {
    expect(ingredientList(['Limettensaft', 'Tomaten, Gewürfelt'], { language: 'de' })).toBe('Limettensaft, Tomaten, Gewürfelt');
  });

  it('keeps brands, acronyms, digits and mixed case', () => {
    expect(ingredientInList('Heinz Tomato Ketchup', 'en')).toBe('Heinz tomato ketchup');
    expect(ingredientInList('Coca-Cola Zero', 'en')).toBe('Coca-Cola zero');
    expect(ingredientInList('UHT Milk', 'en')).toBe('UHT milk');
    expect(ingredientInList('McCain Fries', 'en')).toBe('McCain fries');
    expect(ingredientInList('7Up', 'en')).toBe('7Up');
  });

  it('does not treat food words from the scan brand list as brands', () => {
    expect(ingredientList(['Rice', 'Basmati Rice'])).toBe('Rice, basmati rice');
  });

  it('inside a sentence or after a label the first letter stays low', () => {
    expect(ingredientList(['Cherry Tomatoes', 'Feta'], { start: false })).toBe('cherry tomatoes, feta');
  });

  it('joins with the separator given and skips empty names', () => {
    expect(ingredientList(['Eggs', ' ', 'Spinach'], { separator: ' · ' })).toBe('Eggs · spinach');
  });
});
