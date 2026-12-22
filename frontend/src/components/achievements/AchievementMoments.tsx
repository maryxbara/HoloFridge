/**
 * The two quiet moments of the ranks / XP / badges system (proposal §7),
 * mounted once with the navigator: one calm card per new level, one small
 * bubble per new badge; a new rank that keeps a recipe opens it from the card.
 * Behind `achievements_v1`; while it is off the legacy
 * compliment and rank-up overlays keep showing. Fetches the server summary
 * when the app starts and whenever it comes back to the foreground.
 */

import React, { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuthStore } from '@/store/useAuthStore';
import { isFeatureEnabled } from '@/services/featureFlags';
import { useAchievementsV2 } from '@/achievements/useAchievementsV2';
import { BADGES, rankForLevel } from '@/achievements/catalog';
import { rankRecipe } from '@/achievements/rankRecipes';
import { rewardRecipeId } from '@/streak/rewards';
import { useAvoided } from '@/streak/useAvoided';
import { navigate } from '@/navigation/navigationRef';
import { requestStoreReview } from '@/store/useFeedbackStore';
import { LevelUpCard } from './LevelUpCard';
import { BadgeEarnedBubble } from './BadgeEarnedBubble';

export const ACHIEVEMENTS_V1_FLAG = 'achievements_v1';

export const AchievementMoments: React.FC = () => {
  const session = useAuthStore((s) => s.session);
  const pendingLevel = useAchievementsV2((s) => s.pendingLevel);
  const pendingFrom = useAchievementsV2((s) => s.pendingFrom);
  const pendingBadges = useAchievementsV2((s) => s.pendingBadges);
  const fetch = useAchievementsV2((s) => s.fetch);
  const dismissLevel = useAchievementsV2((s) => s.dismissLevel);
  const dismissBadge = useAchievementsV2((s) => s.dismissBadge);
  const on = isFeatureEnabled(ACHIEVEMENTS_V1_FLAG);
  const avoided = useAvoided();
  const kept = pendingLevel ? rankRecipe(rankForLevel(pendingLevel).key) : null;
  const recipeId = kept ? rewardRecipeId(kept, avoided) : null;
  const openRecipe = useCallback(
    (id: string) => {
      dismissLevel();
      navigate('RecipeDetail', { recipeId: id });
    },
    [dismissLevel],
  );

  // A savings badge earned is a good moment for the store rating, asked once the bubble is gone.
  const onBadgeDismiss = useCallback(() => {
    const key = pendingBadges[0];
    dismissBadge();
    if (BADGES.find((b) => b.key === key)?.family === 'savings') requestStoreReview();
  }, [pendingBadges, dismissBadge]);

  useEffect(() => {
    if (!on || !session) return;
    void fetch();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void fetch();
    });
    return () => sub.remove();
  }, [on, session, fetch]);

  if (!on || !session) return null;
  if (pendingLevel) return <LevelUpCard level={pendingLevel} from={pendingFrom} recipeId={recipeId} onOpenRecipe={openRecipe} onDismiss={dismissLevel} />;
  if (pendingBadges.length > 0) return <BadgeEarnedBubble badgeKey={pendingBadges[0]} onDismiss={onBadgeDismiss} />;
  return null;
};
