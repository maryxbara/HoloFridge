import { sentenceCaseTitle } from '../recipeTitle';

describe('sentenceCaseTitle', () => {
  it('sentence-cases a Ukrainian Title Case title and keeps all-caps tokens', () => {
    expect(sentenceCaseTitle('Турецька Яєчня з Перцем в Стилі Менемен (Без Цукру, GF)', 'ua')).toBe(
      'Турецька яєчня з перцем в стилі менемен (Без цукру, GF)',
    );
  });

  it('lowers single-letter prepositions but keeps acronyms and tokens with digits', () => {
    expect(sentenceCaseTitle('Салат В Стилі BBQ З 5-Хвилинним Соусом XL', 'ua')).toBe(
      'Салат в стилі BBQ з 5-Хвилинним соусом XL',
    );
  });

  it('handles hyphens, apostrophes and mixed-case words', () => {
    expect(sentenceCaseTitle('Чилі-Кон-Карне З М’ясом Та McFlurry', 'uk')).toBe('Чилі-кон-карне з м’ясом та McFlurry');
  });

  it('capitalises the first letter even when the title starts lower case', () => {
    expect(sentenceCaseTitle('паста ( Карбонара Класична)', 'ru')).toBe('Паста ( Карбонара класична)');
    expect(sentenceCaseTitle('makaron Z Serem', 'pl-PL')).toBe('Makaron z serem');
  });

  it('leaves English and German titles untouched', () => {
    expect(sentenceCaseTitle('Creamy Garlic Chicken (Gluten Free)', 'en')).toBe('Creamy Garlic Chicken (Gluten Free)');
    expect(sentenceCaseTitle('Kartoffelsalat Mit Speck', 'de')).toBe('Kartoffelsalat Mit Speck');
  });

  it('returns empty input as-is', () => {
    expect(sentenceCaseTitle('', 'ua')).toBe('');
  });
});
