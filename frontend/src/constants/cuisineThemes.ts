/**
 * Cuisine Theme Configuration
 * Visual configs per cuisine for the themed Holo loading overlay:
 * floating emoji icons, accent gradient colors, and i18n loading-text key.
 */

export interface CuisineTheme {
  emojis: string[];
  gradient: {
    light: [string, string, string];
    dark: [string, string, string];
  };
  accent: string;
  loadingKey: string; // i18n key under recipe.loading.cuisine.*
}

export const CUISINE_THEMES: Record<string, CuisineTheme> = {
  italian: {
    emojis: ['🍝', '🍕', '🍷', '🫒', '🧀'],
    gradient: { light: ['#FFF5F0', '#FDE8E0', '#F5EDE8'], dark: ['#2A1A14', '#201510', '#2E1E18'] },
    accent: '#D4523B',
    loadingKey: 'recipe.loading.cuisine.italian',
  },
  asian: {
    emojis: ['🥢', '🍜', '🥟', '🍚', '🫖'],
    gradient: { light: ['#FFF8F0', '#FDECD8', '#FFF5E6'], dark: ['#2A2014', '#201A10', '#2E2418'] },
    accent: '#D4883B',
    loadingKey: 'recipe.loading.cuisine.asian',
  },
  american: {
    emojis: ['🍔', '🌽', '🥧', '🍟', '🥩'],
    gradient: { light: ['#FFF5F5', '#FDE0D8', '#FFF0EC'], dark: ['#2A1414', '#201010', '#2E1818'] },
    accent: '#C44D3F',
    loadingKey: 'recipe.loading.cuisine.american',
  },
  mexican: {
    emojis: ['🌮', '🥑', '🌶️', '🌯', '🍋'],
    gradient: { light: ['#FFFAF0', '#FDE8D0', '#F0F5E8'], dark: ['#2A2010', '#1A1A08', '#1E2A14'] },
    accent: '#D97B2A',
    loadingKey: 'recipe.loading.cuisine.mexican',
  },
  mediterranean: {
    emojis: ['🫒', '🍋', '🧀', '🐟', '🌿'],
    gradient: { light: ['#F0F8FF', '#E0F0F8', '#F0F5F0'], dark: ['#142028', '#101820', '#182A22'] },
    accent: '#3B8EA5',
    loadingKey: 'recipe.loading.cuisine.mediterranean',
  },
  indian: {
    emojis: ['🍛', '🫓', '🌶️', '🪷', '☕'],
    gradient: { light: ['#FFF8F0', '#FFE8CC', '#FFF0D8'], dark: ['#2A2010', '#281A08', '#2E2414'] },
    accent: '#D4883B',
    loadingKey: 'recipe.loading.cuisine.indian',
  },
  thai: {
    emojis: ['🍜', '🥥', '🌶️', '🍋', '🌿'],
    gradient: { light: ['#F0FFF5', '#E0F8E8', '#F5FFF0'], dark: ['#102A18', '#082010', '#142E1A'] },
    accent: '#3BAD6E',
    loadingKey: 'recipe.loading.cuisine.thai',
  },
  french: {
    emojis: ['🥐', '🥖', '🍷', '🧁', '🧀'],
    gradient: { light: ['#FFF5F8', '#FDE0E8', '#FFF0F5'], dark: ['#2A1420', '#201018', '#2E1824'] },
    accent: '#A83B6E',
    loadingKey: 'recipe.loading.cuisine.french',
  },
  chinese: {
    emojis: ['🥡', '🥟', '🍜', '🫖', '🥮'],
    gradient: { light: ['#FFF5F0', '#FFE0D0', '#FFF0E8'], dark: ['#2A1A10', '#201408', '#2E1E14'] },
    accent: '#C44D3F',
    loadingKey: 'recipe.loading.cuisine.chinese',
  },
  japanese: {
    emojis: ['🍣', '🍱', '🌸', '🍵', '🍙'],
    gradient: { light: ['#FFF5F8', '#FFE8F0', '#FFF0F0'], dark: ['#2A1420', '#1E1018', '#241420'] },
    accent: '#D4708B',
    loadingKey: 'recipe.loading.cuisine.japanese',
  },
  greek: {
    emojis: ['🫒', '🧀', '🥗', '🍇', '🐙'],
    gradient: { light: ['#F0F5FF', '#E0E8FF', '#F0F0FF'], dark: ['#141A2E', '#10142A', '#181E32'] },
    accent: '#3B5AD4',
    loadingKey: 'recipe.loading.cuisine.greek',
  },
  spanish: {
    emojis: ['🥘', '🫒', '🍷', '🦐', '🍊'],
    gradient: { light: ['#FFF5F0', '#FFE4D4', '#FFF0E0'], dark: ['#2A1A10', '#241408', '#2E1E12'] },
    accent: '#D45A3B',
    loadingKey: 'recipe.loading.cuisine.spanish',
  },
  korean: {
    emojis: ['🥬', '🍚', '🥢', '🫕', '🥟'],
    gradient: { light: ['#FFF5F0', '#FFE0D8', '#FFECE4'], dark: ['#2A1810', '#201208', '#2E1C14'] },
    accent: '#C44D3F',
    loadingKey: 'recipe.loading.cuisine.korean',
  },
  vietnamese: {
    emojis: ['🍜', '🥖', '🌿', '🍋', '🥢'],
    gradient: { light: ['#F0FFF5', '#E0F8E0', '#F0FFF0'], dark: ['#102A14', '#082010', '#142E18'] },
    accent: '#3BAD5E',
    loadingKey: 'recipe.loading.cuisine.vietnamese',
  },
  german: {
    emojis: ['🥨', '🍺', '🌭', '🥩', '🥬'],
    gradient: { light: ['#FFF8F0', '#FFF0D8', '#FFF5E0'], dark: ['#2A2410', '#201C08', '#2E2814'] },
    accent: '#B8860B',
    loadingKey: 'recipe.loading.cuisine.german',
  },
  british: {
    emojis: ['☕', '🫖', '🥧', '🍞', '🐟'],
    gradient: { light: ['#F5F5FF', '#E8E8F5', '#F0F0FA'], dark: ['#1A1A28', '#141420', '#1E1E2E'] },
    accent: '#5A5AAD',
    loadingKey: 'recipe.loading.cuisine.british',
  },
  middle_eastern: {
    emojis: ['🧆', '🫓', '🫖', '🌰', '🥙'],
    gradient: { light: ['#FFF8F0', '#FFE8CC', '#FFF0D8'], dark: ['#2A2010', '#281A08', '#2E2414'] },
    accent: '#D4993B',
    loadingKey: 'recipe.loading.cuisine.middle_eastern',
  },
  african: {
    emojis: ['🍠', '🥭', '🌶️', '🥜', '🍌'],
    gradient: { light: ['#FFF8F0', '#FFECD4', '#FFF5E0'], dark: ['#2A2010', '#241A08', '#2E2414'] },
    accent: '#C47D2A',
    loadingKey: 'recipe.loading.cuisine.african',
  },
  caribbean: {
    emojis: ['🥥', '🍍', '🌶️', '🐟', '🍌'],
    gradient: { light: ['#F0FFFA', '#D8FFF0', '#E8FFF5'], dark: ['#102A22', '#082018', '#142E20'] },
    accent: '#2AA5A0',
    loadingKey: 'recipe.loading.cuisine.caribbean',
  },
  latin_american: {
    emojis: ['🫔', '🥑', '🌽', '🍋', '🌶️'],
    gradient: { light: ['#FFFAF0', '#FFE8CC', '#F5F0E0'], dark: ['#2A2210', '#201A08', '#2E2614'] },
    accent: '#D4883B',
    loadingKey: 'recipe.loading.cuisine.latin_american',
  },
  international: {
    emojis: ['🌍', '🍴', '🥘', '🍜', '🥗'],
    gradient: { light: ['#F0F8F7', '#E8F4F2', '#F5FAFA'], dark: ['#1A2634', '#152028', '#1E3040'] },
    accent: '#32C0B5',
    loadingKey: 'recipe.loading.cuisine.international',
  },
  ukrainian: {
    emojis: ['🥟', '🍲', '🌻', '🍞', '🥬'],
    gradient: { light: ['#F0F5FF', '#E0E8F5', '#FFF8E0'], dark: ['#141A28', '#101420', '#2A2410'] },
    accent: '#3B6ED4',
    loadingKey: 'recipe.loading.cuisine.ukrainian',
  },
  lithuanian: {
    emojis: ['🥔', '🍞', '🧀', '🫕', '🍯'],
    gradient: { light: ['#F5FFF0', '#E8F5E0', '#FFF8E8'], dark: ['#1A2A14', '#142010', '#2A2410'] },
    accent: '#4A8C3B',
    loadingKey: 'recipe.loading.cuisine.lithuanian',
  },
  turkish: {
    emojis: ['🧆', '🫓', '☕', '🍢', '🌶️'],
    gradient: { light: ['#FFF5F0', '#FFE0D0', '#FFF0E0'], dark: ['#2A1A10', '#201408', '#2E1E12'] },
    accent: '#C44D3F',
    loadingKey: 'recipe.loading.cuisine.turkish',
  },
  moroccan: {
    emojis: ['🫖', '🌶️', '🍋', '🥜', '🫒'],
    gradient: { light: ['#FFF8F0', '#FFE8CC', '#FFF0D0'], dark: ['#2A2010', '#281808', '#2E2414'] },
    accent: '#D4883B',
    loadingKey: 'recipe.loading.cuisine.moroccan',
  },
  portuguese: {
    emojis: ['🐟', '🍷', '🥚', '🍮', '🫒'],
    gradient: { light: ['#F0F5FF', '#E0E8F0', '#FFF5F0'], dark: ['#141A28', '#101420', '#2A1A14'] },
    accent: '#3B6EA5',
    loadingKey: 'recipe.loading.cuisine.portuguese',
  },
  lebanese: {
    emojis: ['🧆', '🥙', '🫓', '🌿', '🍋'],
    gradient: { light: ['#FFF8F0', '#FFE8D4', '#F0F5E8'], dark: ['#2A2010', '#241A08', '#1E2A14'] },
    accent: '#C47D2A',
    loadingKey: 'recipe.loading.cuisine.lebanese',
  },
  swedish: {
    emojis: ['🐟', '🍞', '🫐', '🥩', '🧁'],
    gradient: { light: ['#F0F5FF', '#E0E8FA', '#FFF8E0'], dark: ['#141A2A', '#101420', '#2A2410'] },
    accent: '#3B7ED4',
    loadingKey: 'recipe.loading.cuisine.swedish',
  },
  polish: {
    emojis: ['🥟', '🥩', '🥬', '🍲', '🍞'],
    gradient: { light: ['#FFF5F5', '#FFE0E0', '#FFF8F0'], dark: ['#2A1414', '#201010', '#2E1E14'] },
    accent: '#C44D4D',
    loadingKey: 'recipe.loading.cuisine.polish',
  },
  romanian: {
    emojis: ['🍲', '🌽', '🧀', '🥩', '🍇'],
    gradient: { light: ['#F0F5FF', '#E0E8F0', '#FFF5E0'], dark: ['#141A28', '#101418', '#2A2410'] },
    accent: '#3B5AA5',
    loadingKey: 'recipe.loading.cuisine.romanian',
  },
  ethiopian: {
    emojis: ['🫓', '🌶️', '☕', '🥬', '🍯'],
    gradient: { light: ['#FFF8F0', '#FFECD4', '#F0F8E8'], dark: ['#2A2010', '#241A08', '#1A2A14'] },
    accent: '#8C6B2A',
    loadingKey: 'recipe.loading.cuisine.ethiopian',
  },
  georgian: {
    emojis: ['🧀', '🥟', '🍷', '🍞', '🌿'],
    gradient: { light: ['#FFF5F0', '#FFE4D8', '#F5F0FF'], dark: ['#2A1A14', '#201410', '#1E1A2E'] },
    accent: '#8C3B5A',
    loadingKey: 'recipe.loading.cuisine.georgian',
  },
  peruvian: {
    emojis: ['🐟', '🌽', '🥑', '🌶️', '🍋'],
    gradient: { light: ['#FFF8F0', '#FFE8D0', '#F0FFF5'], dark: ['#2A2010', '#201A08', '#142A1A'] },
    accent: '#C47D3B',
    loadingKey: 'recipe.loading.cuisine.peruvian',
  },
};

export const getCuisineTheme = (cuisine?: string): CuisineTheme | null => {
  if (!cuisine) return null;
  const key = cuisine.toLowerCase().replace(/\s+/g, '_');
  return CUISINE_THEMES[key] ?? null;
};
