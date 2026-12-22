/**
 * Shared "22 min · 135 Kcal/100g" line for recipe cards, Holo bubbles and
 * streak unlock. Prefer per 100 g when we have it, otherwise the per-serving
 * figure with its own label. Number and unit never disagree.
 */

export function recipeTimeKcalMeta(
  t: (key: string, opts?: Record<string, unknown>) => string,
  parts: { minutes?: number | null; kcalPer100g?: number | null; kcal?: number | null },
): string {
  const minutes = parts.minutes ? t('recipesV2.hero.minutes', { count: parts.minutes }) : null;
  const kcal = parts.kcalPer100g
    ? `${parts.kcalPer100g} ${t('recipeDetailScreen.units.kcalPer100g')}`
    : parts.kcal
      ? t('recipesV2.hero.kcal', { count: parts.kcal })
      : null;
  return [minutes, kcal].filter((p): p is string => !!p).join(' · ');
}
