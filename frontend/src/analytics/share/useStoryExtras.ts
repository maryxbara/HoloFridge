/**
 * What the share stories read from the device beyond the report: the fridge
 * as it is tonight, today's plate from the Kcal store, the latest badge from
 * the achievements summary. Everything is already on the phone — no request
 * is made for a picture — and nothing here computes nutrition; the plate shows
 * the totals the server stored for today.
 */

import { useMemo } from 'react';
import { useInventoryStore } from '@/store/useInventoryStore';
import { useKcalStore } from '@/kcal/useKcalStore';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';
import { useStreakStore } from '@/streak/useStreakStore';
import { badgeViews } from '@/achievements/progress';
import { RARITY_RIM } from '@/achievements/catalog';
import { getFullImageUrl } from '@/services/api';
import { localDateString } from '../summary';
import type { AnalyticsFormat } from '../useAnalyticsFormat';
import { FRIDGE_TILES, type StoryBadge, type StoryExtras, type StoryFridgeItem, type StoryPlate } from './storyCards';

/** Fridge items first, use-first first, one tile per product name; the other places fill in when the fridge alone has too few. */
export function pickFridgeItems<T extends { name: string; location: string; quantity: number; unit: string; use_first_score: number; expiration_date: string | null; emoji?: string | null }>(
  items: readonly T[],
  format: Pick<AnalyticsFormat, 'name' | 'amount'>,
  limit = FRIDGE_TILES,
): StoryFridgeItem[] {
  const byUseFirst = (a: T, b: T) => b.use_first_score - a.use_first_score || (a.expiration_date ?? '9999').localeCompare(b.expiration_date ?? '9999');
  const inFridge = items.filter((i) => i.location === 'fridge' && i.quantity > 0).sort(byUseFirst);
  const rest = items.filter((i) => i.location !== 'fridge' && i.quantity > 0).sort(byUseFirst);
  const picked = inFridge.length >= 3 ? inFridge : [...inFridge, ...rest];
  const seen = new Set<string>();
  const out: StoryFridgeItem[] = [];
  for (const i of picked) {
    const key = i.name.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: format.name(i.name), emoji: i.emoji ?? null, amount: format.amount({ qty: i.quantity, unit: i.unit }) });
    if (out.length === limit) break;
  }
  return out;
}

export function useStoryExtras(format: Pick<AnalyticsFormat, 'name' | 'amount'>): StoryExtras {
  const items = useInventoryStore((s) => s.items);
  const today = useKcalStore((s) => s.today);
  const achievements = useAchievementsV2((s) => s.data);
  const streakBest = useStreakStore((s) => s.best);

  return useMemo(() => {
    const date = localDateString(new Date());

    let plate: StoryPlate | null = null;
    if (today && today.date === date && today.meals.length) {
      const meals = [...today.meals].sort((a, b) => b.eaten_at.localeCompare(a.eaten_at));
      const withPhoto = meals.find((m) => m.recipe?.image_url);
      const names: string[] = [];
      for (const m of meals) {
        if (m.recipe?.title) names.push(m.recipe.title);
        else for (const it of m.items) names.push(format.name(it.name));
      }
      plate = {
        kcal: today.totals.kcal,
        target: today.target,
        proteinG: today.totals.protein_g,
        carbsG: today.totals.carbs_g,
        fatG: today.totals.fat_g,
        photo: withPhoto?.recipe?.image_url ? getFullImageUrl(withPhoto.recipe.image_url, 800) : null,
        items: names,
      };
    }

    let badge: StoryBadge | null = null;
    const earned = badgeViews(achievements, streakBest).filter((v) => v.earned && !v.hidden);
    const latest = earned[earned.length - 1];
    if (latest) badge = { key: latest.badge.key, icon: latest.badge.icon, rim: RARITY_RIM[latest.badge.rarity], rarity: latest.badge.rarity };

    return { fridge: pickFridgeItems(items, format), plate, badge, today: date };
  }, [items, today, achievements, streakBest, format]);
}
