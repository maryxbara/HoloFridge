/**
 * Push Notification Service
 * Handles Expo push token registration, foreground notification toasts, and deep linking.
 */

import { Platform } from 'react-native';
import { loadNotifications, type NotificationsModule } from '@/services/expoNotifications';
import { apiClient } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { useNotificationStore } from '@/store/useNotificationStore';
import { useCheckinStore } from '@/checkin/useCheckinStore';
import { isFeatureEnabled } from '@/services/featureFlags';
type ExpoNotificationResponse = import('expo-notifications').NotificationResponse;

let handlerInstalled = false;

/**
 * How a notification that arrives in the foreground is shown. Installed on the
 * first use of this service rather than at import, because the module behind it
 * is loaded lazily (see services/expoNotifications).
 */
function notifications(): NotificationsModule | null {
  const Notifications = loadNotifications();
  if (Notifications && !handlerInstalled) {
    handlerInstalled = true;
    Notifications.setNotificationHandler({
      handleNotification: async (notification) => {
        // Coach Line: a trainer message in the foreground shows as the in-app banner instead.
        const quiet = isTrainerMessage(notification.request.content.data) && isFeatureEnabled('coach_line');
        return {
          shouldShowAlert: !quiet,
          shouldPlaySound: !quiet,
          shouldSetBadge: !quiet,
          shouldShowBanner: !quiet,
          shouldShowList: true,
        };
      },
    });
  }
  return Notifications;
}

const isTrainerMessage = (data: unknown): boolean =>
  (data as Record<string, unknown> | undefined)?.type === 'trainer_message';

let pushToken: string | null = null;

export async function registerForPushNotifications(): Promise<string | null> {
  // Skip on web — push tokens are only available on native devices
  if (Platform.OS === 'web') {
    console.log('[Push] Web platform, skipping push registration');
    return null;
  }

  const Notifications = notifications();
  if (!Notifications) {
    console.log('[Push] Notifications unavailable in this runtime, skipping registration');
    return null;
  }

  // Read, never ask. This runs on launch, and a prompt here arrives before the
  // user has done anything that needs a notification — which is what App Review
  // 5.1.1 objected to. The two places that do ask are the Notifications toggle in
  // Settings and the first item saved with an expiry date; a token registers on
  // the first launch after either of them is granted.
  const { status } = await Notifications.getPermissionsAsync();

  if (status !== 'granted') {
    console.log('[Push] Permission not granted, skipping registration');
    return null;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Default',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#32C0B5',
    });
  }

  try {
    const Constants = await import('expo-constants').then(m => m.default).catch(() => null);
    const projectId = Constants?.expoConfig?.extra?.eas?.projectId;

    if (!projectId || projectId === 'your-project-id') {
      console.log('[Push] No valid EAS projectId configured, skipping push registration');
      return null;
    }

    const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
    pushToken = tokenData.data;

    const token = useAuthStore.getState().session?.access_token;
    if (token && pushToken) {
      await apiClient.post('/api/notifications/register-token', {
        token: pushToken,
        platform: Platform.OS,
      }, token);
    }

    return pushToken;
  } catch (err) {
    console.log('[Push] Push token registration skipped:', (err as Error).message);
    return null;
  }
}

export async function unregisterPushToken(): Promise<void> {
  if (!pushToken) return;

  const token = useAuthStore.getState().session?.access_token;
  if (token) {
    try {
      await apiClient.post('/api/notifications/unregister-token', { token: pushToken }, token);
    } catch {
      // silent
    }
  }
  pushToken = null;
}

/**
 * How a tap moves. Tabs are reached through Main with popTo, so a tap from a
 * screen above the tabs goes back to them instead of stacking a second Main.
 */
export type NotificationNav = {
  navigate: (screen: string, params?: any) => void;
  popTo: (screen: string, params?: any) => void;
};

let lastOpenedId: string | undefined;

/**
 * `deliver` decides when a tap runs; the navigator passes one that waits until
 * the tabs are mounted. A tap is opened once, whether it comes from the listener
 * or from the response that launched the app.
 */
export function setupNotificationListeners(nav: NotificationNav, deliver: (go: () => void) => void = (go) => go()) {
  const { navigate } = nav;
  const openTab = (screen: string, params?: any) => nav.popTo('Main', { screen, params });
  const Notifications = notifications();
  if (!Notifications) return () => {};

  const foregroundSub = Notifications.addNotificationReceivedListener((notification) => {
    const data = notification.request.content.data as Record<string, any> | undefined;
    const title = notification.request.content.title ?? '';
    const body = notification.request.content.body ?? '';

    useNotificationStore.getState().addLocal({
      id: notification.request.identifier,
      type: (data?.type as string) ?? 'holo_tip',
      title,
      body,
      data: data ?? {},
      read: false,
      created_at: new Date().toISOString(),
    });
    // The in-app banner reads the bubble store's snapshot: fetch it now.
    if (isTrainerMessage(data) && isFeatureEnabled('coach_line')) {
      const { useTrainerBubbleStore } = require('@/store/useTrainerBubbleStore');
      void useTrainerBubbleStore.getState().refresh(true);
    }
  });

  const open = (response: ExpoNotificationResponse) => {
    const id = response.notification.request.identifier;
    if (id && id === lastOpenedId) return;
    lastOpenedId = id;
    const data = response.notification.request.content.data as Record<string, any> | undefined;
    if (!data) return;
    deliver(() => route(data));
  };

  const route = (data: Record<string, any>) => {
    // The Evening Brief's expiry variants open the Rescue mission, which acts on
    // each product; with nothing left within two days it links to the expiring list.
    if (data.type === 'expiry' || data.type === 'expiry_warning' || data.type === 'expiry_today') {
      navigate('RescueMission');
    } else if (data.type === 'dinner') {
      openTab('Recipes');
    } else if (data.type === 'recipe_suggestion' && data.recipeId) {
      navigate('RecipeDetail', { recipeId: data.recipeId });
    } else if (data.type === 'recipe_suggestion' && Array.isArray(data.productNames)) {
      // Holo's meal suggestion names a real product, so open recipe ideas for it.
      openTab('Recipes', { selectedItems: data.productNames });
    } else if (data.type === 'trainer_plan' && data.pendingPlanId) {
      // Straight to the offer: the whole notification is "there is a decision
      // waiting", and the decision only exists on that screen.
      navigate('TrainerPlanDetail', { planId: data.pendingPlanId });
    } else if (data.type === 'trainer_message') {
      navigate('TrainerThread');
    } else if (data.type === 'trainer_checkin') {
      // Sunday's check-in reminder: Coach Today, where the check-in card is.
      navigate('CoachSpace', { tab: 'today' });
    } else if (data.type === 'achievement_unlocked') {
      openTab('Profile');
    } else if (data.type === 'analytics') {
      // A report's 8:00 tip opens the page it came from.
      navigate(data.source === 'activity' ? 'Activity' : 'Analytics');
    } else if (data.type === 'checkin') {
      // Opens over whatever screen is up; the sheet is mounted at the app root.
      useCheckinStore.getState().openSheet(typeof data.day === 'string' ? data.day : undefined);
    } else if (data.type === 'fridge_check') {
      navigate('FridgeCheck');
    } else if (data.type === 'savings') {
      // Sunday's savings line opens the month behind Home's ring.
      navigate('SavingsMonth');
    } else if (data.type === 'academy') {
      navigate('AcademyPath');
    } else if (data.type === 'academy_gift') {
      navigate('AcademyGift');
    } else if (data.holoType === 'goodMorning') {
      openTab('Home');
    } else {
      navigate('Notifications');
    }
  };

  const responseSub = Notifications.addNotificationResponseReceivedListener(open);
  // A tap that cold-starts the app can land before this listener exists.
  Notifications.getLastNotificationResponseAsync?.()
    .then((response) => {
      if (response) open(response);
    })
    .catch(() => {});

  return () => {
    foregroundSub.remove();
    responseSub.remove();
  };
}
