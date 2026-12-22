/**
 * Notifications as Holo bubbles (9 Oct): which ones show, which icon, where a
 * tap goes.
 */

jest.mock('@/services/api', () => ({ apiClient: {} }));
jest.mock('@/store/useAuthStore', () => ({ useAuthStore: { getState: () => ({ session: null }) } }));
jest.mock('@/services/featureFlags', () => ({ isFeatureEnabled: (k: string) => k === 'home_v2' }));
jest.mock('@/health/flow', () => ({ openHealthConnection: jest.fn() }));

import { MAX_NOTIFICATION_BUBBLES, notificationIcon, notificationsForBubbles, openNotification } from '../notificationBubbles';
import type { AppNotification } from '@/store/useNotificationStore';

const NOW = Date.parse('2026-10-09T12:00:00Z');
const n = (id: string, over: Partial<AppNotification> = {}): AppNotification => ({
  id,
  type: 'holo_tip',
  title: `t${id}`,
  body: `b${id}`,
  data: {},
  read: false,
  created_at: new Date(NOW - 60_000).toISOString(),
  ...over,
});

describe('notificationsForBubbles', () => {
  it('keeps every unread one and the last day of read ones, newest first, at most three', () => {
    const list = [
      n('old-read', { read: true, created_at: new Date(NOW - 3 * 86_400_000).toISOString() }),
      n('old-unread', { created_at: new Date(NOW - 3 * 86_400_000).toISOString() }),
      n('today-read', { read: true, created_at: new Date(NOW - 3_600_000).toISOString() }),
      n('now-1'),
      n('now-2', { created_at: new Date(NOW - 30_000).toISOString() }),
    ];
    const out = notificationsForBubbles(list, NOW).map((x) => x.id);
    expect(out).toHaveLength(MAX_NOTIFICATION_BUBBLES);
    expect(out).toEqual(['now-2', 'now-1', 'today-read']);
    expect(notificationsForBubbles([list[0]], NOW)).toEqual([]);
    expect(notificationsForBubbles([list[1]], NOW).map((x) => x.id)).toEqual(['old-unread']);
  });
});

describe('notificationIcon', () => {
  it('picks the type icon, follows a trainer plan type, and falls back to the Holo tip', () => {
    expect(notificationIcon(n('a', { type: 'expiry_today' }))).toBe('flame-outline');
    expect(notificationIcon(n('b', { type: 'trainer_plan', data: { planType: 'meal' } }))).toBe('restaurant-outline');
    expect(notificationIcon(n('c', { type: 'trainer_plan' }))).toBe('barbell-outline');
    expect(notificationIcon(n('d', { type: 'something_new' }))).toBe('chatbubble-ellipses-outline');
  });
});

describe('openNotification', () => {
  const nav = () => ({ navigate: jest.fn() });

  it('goes where the notification centre went, with Achievements for the achievement ones', () => {
    let v = nav();
    expect(openNotification(n('a', { type: 'achievement_unlocked' }), v)).toBe(true);
    expect(v.navigate).toHaveBeenCalledWith('Achievements');
    v = nav();
    openNotification(n('b', { type: 'recipe_suggestion', data: { recipeId: 7 } }), v);
    expect(v.navigate).toHaveBeenCalledWith('RecipeDetail', { recipeId: '7' });
    v = nav();
    openNotification(n('c', { type: 'expiry_warning', data: { itemNames: ['Milk'] } }), v);
    expect(v.navigate).toHaveBeenCalledWith('RescueMission');
    v = nav();
    openNotification(n('d', { type: 'trainer_plan', data: { pendingPlanId: 'p1' } }), v);
    expect(v.navigate).toHaveBeenCalledWith('TrainerPlanDetail', { planId: 'p1' });
    v = nav();
    openNotification(n('e2', { type: 'trainer_message' }), v);
    expect(v.navigate).toHaveBeenCalledWith('TrainerThread');
  });

  it('opens the notification centre only for a deleted list that can still be restored; otherwise just closes', () => {
    let v = nav();
    expect(openNotification(n('e', { type: 'family_shopping_deleted', data: { restorableItems: [{ name: 'Eggs' }] } }), v)).toBe(true);
    expect(v.navigate).toHaveBeenCalledWith('Notifications');
    v = nav();
    expect(openNotification(n('f', { type: 'family_shopping_deleted', data: { restorableItems: [{ name: 'Eggs' }], restored: true } }), v)).toBe(false);
    expect(openNotification(n('g', { type: 'weekly_summary' }), v)).toBe(false);
    expect(v.navigate).not.toHaveBeenCalled();
  });
});
