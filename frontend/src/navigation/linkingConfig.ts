/**
 * Which screen each `holo-fridge://` path opens. The phone Home Screen widgets
 * open the same pages as their in-app widgets (widgets/links.ts).
 */
export const LINKING_CONFIG = {
  screens: {
    RecipeDetail: 'recipe/:recipeId',
    Main: {
      screens: {
        Home: 'inventory',
        ShoppingList: 'shopping',
      },
    },
    KcalDay: 'kcal',
    Pricing: 'pricing',
    Scan: 'scan',
    MealPlanWeek: 'meal-plan',
    Analytics: 'analytics',
    // The Tonight widget (14 Dec 2026).
    CookNow: 'cook-now',
    QuickFridge: 'quick-fridge',
  },
};
