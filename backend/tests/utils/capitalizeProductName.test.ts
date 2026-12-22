/**
 * Regression: the receipt-garbage suffix filter used to strip ANY trailing
 * word of 4+ letters, so every two-word product name lost its last word
 * ("Frozen fruits" -> "Frozen", "Ice cream" -> "Ice"). Only vowel-less
 * consonant clusters are garbage.
 */
import { capitalizeProductName, cleanProductName } from '../../src/utils/capitalizeProductName';

describe('capitalizeProductName — keeps real trailing words', () => {
  it.each([
    ['Frozen fruits mix pack', 'Frozen Fruits Mix Pack'],
    ['Frozen fruits', 'Frozen Fruits'],
    ['Frozen berries', 'Frozen Berries'],
    ['Frozen vegetables', 'Frozen Vegetables'],
    ['Frozen pizza', 'Frozen Pizza'],
    ['Frozen peas', 'Frozen Peas'],
    ['Frozen mango chunks', 'Frozen Mango Chunks'],
    ['Ice cream', 'Ice Cream'],
    ['Cherry tomatoes', 'Cherry Tomatoes'],
    ['Cottage cheese', 'Cottage Cheese'],
    ['Chicken breast', 'Chicken Breast'],
    ['Greek yogurt', 'Greek Yogurt'],
    ['Orange juice', 'Orange Juice'],
  ])('%s -> %s', (input, expected) => {
    expect(capitalizeProductName(input)).toBe(expected);
  });
});

describe('cleanProductName — still drops receipt garbage suffixes', () => {
  it.each([
    ['bananas b', 'bananas'],
    ['bananas jhkgjg', 'bananas'],
    ['cherry tomatoes lb', 'cherry tomatoes'],
    ['cottage cheese 5% lnb', 'cottage cheese 5%'],
  ])('%s -> %s', (input, expected) => {
    expect(cleanProductName(input)).toBe(expected);
  });
});
