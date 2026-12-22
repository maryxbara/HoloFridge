/**
 * Capitalize Product Name Utility
 * Ensures product names start with a capital letter
 */

/**
 * Capitalizes the first letter of a product name
 * Handles edge cases like empty strings, already capitalized, etc.
 * 
 * @param name - The product name to capitalize
 * @returns The product name with first letter capitalized
 * 
 * @example
 * capitalizeProductName('chocolate bar') // 'Chocolate bar'
 * capitalizeProductName('CHOCOLATE BAR') // 'Chocolate bar'
 * capitalizeProductName('') // ''
 * capitalizeProductName('  chocolate bar  ') // 'Chocolate bar'
 */
export const capitalizeProductName = (name: string): string => {
  if (!name || typeof name !== 'string') {
    return name || '';
  }

  // Trim whitespace
  const trimmed = name.trim();
  
  if (trimmed.length === 0) {
    return trimmed;
  }

  // Capitalize first letter, lowercase the rest
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
};

