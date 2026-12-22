/**
 * In-app notifications as Holo bubbles (Mariia, 9 Oct: no bell on Profile;
 * "all notifications should appear like bubble from Holo"). Pure helpers the
 * header bubbles use: which notifications to show, which tile icon, and where
 * a tap goes — the same destinations the notification centre used.
 */

import type React from 'react';
import type { Ionicons } from '@expo/vector-icons';
import { canRestoreShoppingItems, type AppNotification } from '@/store/useNotificationStore';
type IconName = React.ComponentProps<typeof Ionicons>['name'];

export const MAX_NOTIFICATION_BUBBLES = 3;
/** A read notification stays in the bubbles this long after it arrived. */
export const NOTIFICATION_BUBBLE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Everything unread plus the last day's read ones, newest first, at most three. */
export function notificationsForBubbles(list: readonly AppNotification[], now = Date.now()): AppNotification[] {
  return list
    .filter((n) => {
      if (!n.read) return true;
      const at = Date.parse(n.created_at);
      return !Number.isNaN(at) && now - at < NOTIFICATION_BUBBLE_WINDOW_MS;
    })
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .slice(0, MAX_NOTIFICATION_BUBBLES);
}

const TYPE_ICON: Record<string, IconName> = {
  expiry_warning: 'alert-circle-outline',
  expiry_today: 'flame-outline',
  achievement_unlocked: 'trophy-outline',
  recipe_suggestion: 'restaurant-outline',
  shopping_reminder: 'cart-outline',
  streak_milestone: 'flame-outline',
  holo_tip: 'chatbubble-ellipses-outline',
  social_activity: 'people-outline',
  weekly_summary: 'stats-chart-outline',
  family_inventory_deleted: 'trash-outline',
  family_shopping_deleted: 'cart-outline',
  trainer_message: 'chatbubble-ellipses-outline',
};

/** Tile icon per notification type; a trainer plan follows the plan's own type. */
export function notificationIcon(n: AppNotification): IconName {
  if (n.type === 'trainer_plan') {
    const planType = (n.data as { planType?: string } | null)?.planType;
    return planType === 'meal' ? 'restaurant-outline' : 'barbell-outline';
  }
  if (n.type === 'trainer_message') {
    const cardType = (n.data as { cardType?: string } | null)?.cardType;
    if (cardType === 'recipe') return 'restaurant-outline';
    if (cardType === 'meal_plan') return 'calendar-outline';
    return TYPE_ICON.trainer_message;
  }
  return TYPE_ICON[n.type] ?? TYPE_ICON.holo_tip;
}

/**
 * Where a notification bubble goes. From the Profile the achievement ones
 * open Achievements; a deleted-list notification that can still be restored
 * opens the notification centre, where Restore lives. Returns false when the
 * notification has nowhere to go, so the bubble only closes.
 */
export function openNotification(n: AppNotification, navigation: { navigate: (...args: any[]) => void }): boolean {
  const data = (n.data ?? {}) as Record<string, any>;
  if (n.type === 'achievement_unlocked' || n.type === 'streak_milestone') {
    navigation.navigate('Achievements');
    return true;
  }
  if (n.type === 'recipe_suggestion' && data.recipeId) {
    navigation.navigate('RecipeDetail', { recipeId: String(data.recipeId) });
    return true;
  }
  if ((n.type === 'expiry_warning' || n.type === 'expiry_today') && data.itemNames) {
    navigation.navigate('RescueMission');
    return true;
  }
  if (n.type === 'trainer_plan' && data.pendingPlanId) {
    navigation.navigate('TrainerPlanDetail', { planId: String(data.pendingPlanId) });
    return true;
  }
  if (n.type === 'trainer_message') {
    navigation.navigate('TrainerThread');
    return true;
  }
  if (canRestoreShoppingItems(n)) {
    navigation.navigate('Notifications');
    return true;
  }
  return false;
}
