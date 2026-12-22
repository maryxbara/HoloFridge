import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '@/store/useAuthStore';
import { useLanguageStore } from '@/store/useLanguageStore';
import { getLocalizedRecipe, localizeRecipes } from '@/services/recipeLocalization';
import type { Recipe } from '@/store/useRecipeStore';

/**
 * Read the given recipes in the app's language, whatever language they were
 * stored in.
 *
 * For recipes that travel as a stored copy rather than as an id — a cooking-plan
 * entry keeps the whole recipe, and a shared plan is full of recipes somebody
 * else wrote — this is what stops a screen showing one recipe in two languages.
 *
 * `localizeRecipe` answers immediately with whatever is known: the stored text
 * on the first render, the resolved text once it arrives.
 */
export function useLocalizedRecipes(recipes: Recipe[]): {
  localizeRecipe: (recipe: Recipe) => Recipe;
} {
  const language = useLanguageStore((s) => s.language) || 'en';
  const token = useAuthStore((s) => s.session?.access_token);
  const [revision, setRevision] = useState(0);

  // Recipe text is what gets translated, so the title is what makes a request
  // worth repeating — not the array identity, which changes on every render.
  const requestKey = useMemo(
    () => recipes.map((r) => `${r?.id ?? ''}|${r?.title ?? ''}`).join(';'),
    [recipes],
  );

  useEffect(() => {
    if (!token || recipes.length === 0) return;
    let cancelled = false;
    localizeRecipes(recipes, language, token).then((resolved) => {
      if (resolved && !cancelled) setRevision((r) => r + 1);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, language, token]);

  return {
    localizeRecipe: useCallback(
      (recipe: Recipe) => getLocalizedRecipe(recipe, language),
      // `revision` is how a filled cache reaches the render that reads it.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [language, revision],
    ),
  };
}
