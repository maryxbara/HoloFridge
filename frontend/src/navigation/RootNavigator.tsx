/**
 * Root Navigator
 * Main navigation structure with Stack and Bottom Tabs
 */

import React, { useEffect, useRef } from 'react';
import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { navigationRef, navigate, popTo, whenInApp, flushWhenInApp } from './navigationRef';
import { setupDeepLinks } from './deepLinks';
import { setupDevLinks } from './devLinks';
import { ScreenErrorBoundary, stackGoBack, type StackLayoutNavigation } from '@/components/ScreenErrorBoundary';
import { registerSentryNavigation } from '@/config/sentry';
import { createStackNavigator } from '@react-navigation/stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Text, View, StyleSheet, Easing } from 'react-native';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { MOTION_DURATION, SCREEN_RISE_DISTANCE } from '@/theme/motion';
import { useTranslation } from 'react-i18next';
import { getStorage } from '@/utils/storage';
import { useAuthStore } from '@/store/useAuthStore';
import { supabase } from '@/services/supabase';
import { STORAGE_KEYS } from '@/config/constants';
import { useLanguageStore } from '@/store/useLanguageStore';
import { useTheme } from '@/hooks/useTheme';
import type { RootStackParamList, MainTabParamList } from './types';
import { prefetchCommonData, prefetchForTab, cancelTabPrefetch } from '@/utils/prefetch';
import { LiquidGlassTabBar } from '@/components/navigation/LiquidGlassTabBar';
import { FreezeHiddenTab } from './FreezeHiddenTab';
import { setupNotificationListeners } from '@/services/pushNotificationService';

// Screens - direct imports for React Native (Metro handles code splitting)
import { LanguageSelectionScreen } from '@/screens/auth/LanguageSelectionScreen';
import { PrivacyConsentScreen } from '@/screens/auth/PrivacyConsentScreen';
import { startMeta } from '@/analytics/attribution';
import { configureRevenueCat, identifyRevenueCat } from '@/services/revenueCat';
import { AIConsentScreen } from '@/screens/auth/AIConsentScreen';
import { HealthConsentScreen } from '@/screens/auth/HealthConsentScreen';
import { HealthRationaleScreen } from '@/screens/health/HealthRationaleScreen';
import { PrivacyDataScreen } from '@/screens/profile/PrivacyDataScreen';
import { AboutScreen } from '@/screens/profile/AboutScreen';
import { OnboardingScreen } from '@/screens/onboarding/OnboardingScreen';
import { QuickFridgeScreen } from '@/screens/onboarding/QuickFridgeScreen';
import { LoginScreen } from '@/screens/auth/LoginScreen';
import { SetNewPasswordScreen } from '@/screens/auth/SetNewPasswordScreen';
import { HomeScreen } from '@/screens/home/HomeScreen';
import { RecipesScreen } from '@/screens/recipes/RecipesScreen';
import { HoloScreen } from '@/screens/holo/HoloScreen';
import { ShoppingListScreen } from '@/screens/shopping/ShoppingListScreen';
import { ProfileScreen } from '@/screens/profile/ProfileScreen';
import { InsightDetailScreen } from '@/screens/profile/InsightDetailScreen';
import { AnalyticsScreen } from '@/screens/analytics/AnalyticsScreen';
import { AnalyticsChatScreen } from '@/screens/analytics/AnalyticsChatScreen';
import { AnalyticsDetailsScreen } from '@/screens/analytics/AnalyticsDetailsScreen';
import { AnalyticsReportScreen } from '@/screens/analytics/AnalyticsReportScreen';
import { AnalyticsShareScreen } from '@/screens/analytics/AnalyticsShareScreen';
import { ActivityScreen } from '@/screens/activity/ActivityScreen';
import { ActivityReportScreen } from '@/screens/activity/ActivityReportScreen';
import { NotificationsScreen } from '@/screens/profile/NotificationsScreen';
import { UserProfileScreen } from '@/screens/social/UserProfileScreen';
import { SharedFridgeDetailScreen } from '@/screens/social/SharedFridgeDetailScreen';
import { MessagesScreen } from '@/screens/social/MessagesScreen';
import { AddItemScreen } from '@/screens/inventory/AddItemScreen';
import { AddManualSelectScreen } from '@/screens/inventory/AddManualSelectScreen';
import { AddManualReviewScreen } from '@/screens/inventory/AddManualReviewScreen';
import { AddShoppingItemScreen } from '@/screens/shopping/AddShoppingItemScreen';
import { AddShoppingManualSelectScreen } from '@/screens/shopping/AddShoppingManualSelectScreen';
import { AddShoppingManualReviewScreen } from '@/screens/shopping/AddShoppingManualReviewScreen';
import { ShoppingRecipePreviewScreen } from '@/screens/shopping/ShoppingRecipePreviewScreen';
import { AddToFridgeFromShoppingScreen } from '@/screens/shopping/AddToFridgeFromShoppingScreen';
import { CategoryItemsScreen } from '@/screens/inventory/CategoryItemsScreen';
import { RecentlyDeletedScreen } from '@/screens/inventory/RecentlyDeletedScreen';
import { ItemDetailScreen } from '@/screens/inventory/ItemDetailScreen';
import { RecipeDetailScreen } from '@/screens/recipes/RecipeDetailScreen';
import { CustomRecipeGeneratorScreen } from '@/screens/recipes/CustomRecipeGeneratorScreen';
import { MultiScanResultsScreen } from '@/screens/scan/MultiScanResultsScreen';
import { ScanScreen } from '@/screens/scan/ScanScreen';
import { HoloVoiceScreen } from '@/screens/inventory/HoloVoiceScreen';
import { UpdateInventoryScreen } from '@/screens/inventory/UpdateInventoryScreen';
import { UsedIngredientsScreen } from '@/screens/inventory/UsedIngredientsScreen';
import { RescueMissionScreen } from '@/screens/inventory/RescueMissionScreen';
import { FridgeCheckScreen } from '@/screens/inventory/FridgeCheckScreen';
import { CookNowScreen } from '@/screens/recipes/CookNowScreen';
import { AcademyPathScreen } from '@/screens/academy/AcademyPathScreen';
import { AcademyLessonScreen } from '@/screens/academy/AcademyLessonScreen';
import { AcademyTaskScreen } from '@/screens/academy/AcademyTaskScreen';
import { AcademyCookScreen } from '@/screens/academy/AcademyCookScreen';
import { AcademyDoneScreen } from '@/screens/academy/AcademyDoneScreen';
import { AcademyVideoScreen } from '@/screens/academy/AcademyVideoScreen';
import { AcademyGiftScreen } from '@/screens/academy/AcademyGiftScreen';
import { AcademyChapterScreen } from '@/screens/academy/AcademyChapterScreen';
import { AcademyRingScreen } from '@/screens/academy/AcademyRingScreen';
import { ChefsTableScreen } from '@/screens/recipes/ChefsTableScreen';
import { ShoppingChallengesScreen } from '@/screens/shopping/ShoppingChallengesScreen';
import { ChefsDishScreen } from '@/screens/recipes/ChefsDishScreen';
import { CookScreen } from '@/screens/recipes/CookScreen';
import { AcademySkillsScreen } from '@/screens/academy/AcademySkillsScreen';
import { AcademyAtlasScreen } from '@/screens/academy/AcademyAtlasScreen';
import { AcademyProductScreen } from '@/screens/academy/AcademyProductScreen';
import { AcademyExamResultScreen } from '@/screens/academy/AcademyExamResultScreen';
import { AcademyCertificateScreen } from '@/screens/academy/AcademyCertificateScreen';
import { AcademyWallScreen } from '@/screens/academy/AcademyWallScreen';
import { AcademyV2PreviewScreen } from '@/screens/academy/AcademyV2PreviewScreen';
import { AcademyTracksScreen } from '@/screens/academy/AcademyTracksScreen';
import { AcademyKnowledgeScreen } from '@/screens/academy/AcademyKnowledgeScreen';
import { AcademyArticlesScreen } from '@/screens/academy/AcademyArticlesScreen';
import { KnowledgeGameScreen } from '@/screens/academy/KnowledgeGameScreen';
import { AcademyLevelScreen } from '@/screens/academy/AcademyLevelScreen';
import { AcademyV3LessonScreen } from '@/screens/academy/AcademyV3LessonScreen';
import { CoachSpaceScreen } from '@/screens/coach/CoachSpaceScreen';
import { CoachWorkoutScreen } from '@/screens/coach/CoachWorkoutScreen';
import { CoachPreviewScreen } from '@/screens/coach/CoachPreviewScreen';
import { MyCoachScreen } from '@/screens/coach/MyCoachScreen';
import { HolosJarScreen } from '@/screens/jar/HolosJarScreen';
import { SavingsMonthScreen } from '@/screens/home/SavingsMonthScreen';
import { HolosFindScreen } from '@/screens/find/HolosFindScreen';
import { HoloChatHistoryScreen } from '@/screens/holo/HoloChatHistoryScreen';
import { MyRecipesScreen } from '@/screens/profile/MyRecipesScreen';
import { ProductSizesScreen } from '@/screens/profile/ProductSizesScreen';
import { EditHomeScreen } from '@/screens/home/EditHomeScreen';
import { EditQuickActionsScreen } from '@/screens/home/EditQuickActionsScreen';
import { StreakRecipesScreen } from '@/screens/home/StreakRecipesScreen';
import { FirstWeekScreen } from '@/screens/home/FirstWeekScreen';
import { InventoryScreen } from '@/screens/inventory/InventoryScreen';
import FridgeV2Screen from '@/screens/inventory/FridgeV2Screen';
import ItemV2Screen from '@/screens/inventory/ItemV2Screen';
import TrainingsScreen from '@/screens/trainings/TrainingsScreen';
import WorkoutScreen from '@/screens/trainings/WorkoutScreen';
import SavedRecipesScreen from '@/screens/recipes/SavedRecipesScreen';
import ImportRecipeScreen from '@/screens/recipes/ImportRecipeScreen';
import ChristmasRecipesScreen from '@/screens/recipes/ChristmasRecipesScreen';
import FastHealthyScreen from '@/screens/recipes/FastHealthyScreen';
import AdventScreen from '@/screens/season/AdventScreen';
import RecipeCollectionScreen from '@/screens/recipes/RecipeCollectionScreen';
import AllCollectionsScreen from '@/screens/recipes/AllCollectionsScreen';
import { KcalDayScreen } from '@/screens/kcal/KcalDayScreen';
import { LogMealScreen } from '@/screens/kcal/LogMealScreen';
import { KcalGoalScreen } from '@/screens/kcal/KcalGoalScreen';
import { EditMealScreen } from '@/screens/kcal/EditMealScreen';
import { PhotoMealScreen } from '@/screens/kcal/PhotoMealScreen';
import { HoloTopicChatScreen } from '@/screens/holo/HoloTopicChatScreen';
import { MealPlanWeekScreen } from '@/screens/plan/MealPlanWeekScreen';
import { AchievementsScreen } from '@/screens/profile/AchievementsScreen';
import { PrivacyPolicyScreen } from '@/screens/auth/PrivacyPolicyScreen';
import { PricingScreen } from '@/screens/subscription/PricingScreen';
import { isTrialOfferSource } from '@/features/subscription/trialOffer';
import { TrainerScreen } from '@/screens/trainer/TrainerScreen';
import { TrainerPlanDetailScreen } from '@/screens/trainer/TrainerPlanDetailScreen';
import { TrainerThreadScreen } from '@/screens/trainer/TrainerThreadScreen';
import { TrainerSharingScreen } from '@/screens/trainer/TrainerSharingScreen';

const Stack = createStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

const renderTabBar = (props: React.ComponentProps<typeof LiquidGlassTabBar>) => (
  <LiquidGlassTabBar {...props} />
);

const renderTabLayout = ({ children, route }: { children: React.ReactElement; route: { name: string } }) => (
  <FreezeHiddenTab>
    <ScreenErrorBoundary name={route.name}>{children}</ScreenErrorBoundary>
  </FreezeHiddenTab>
);

/** A screen that crashes shows a calm line in its own place; the rest of the app keeps running. */
const renderStackLayout = ({ children, route, navigation }: { children: React.ReactElement; route: { name: string }; navigation: StackLayoutNavigation }) => (
  <ScreenErrorBoundary name={route.name} onGoBack={stackGoBack(route.name, navigation)}>{children}</ScreenErrorBoundary>
);

/** Focus queues the tab's prefetch; leaving before it runs drops it. */
const tabPrefetchListeners = (tabName: string) => ({
  focus: () => prefetchForTab(tabName),
  blur: () => cancelTabPrefetch(tabName),
});

/**
 * Ease-out-quint. Pushed screens fade up through a short rise instead of a flat
 * cross-fade, which is what makes an open read as weighted rather than abrupt.
 * Only opacity and translateY are driven, so the whole transition stays on the
 * native driver.
 */
const SCREEN_EASING = Easing.bezier(0.22, 1, 0.36, 1);

const RISE_CARD_INTERPOLATOR = ({ current }: { current: { progress: any } }) => ({
  cardStyle: {
    opacity: current.progress,
    transform: [
      {
        translateY: current.progress.interpolate({
          inputRange: [0, 1],
          outputRange: [SCREEN_RISE_DISTANCE, 0],
        }),
      },
    ],
  },
});

const FADE_CARD_INTERPOLATOR = ({ current }: { current: { progress: any } }) => ({
  cardStyle: {
    opacity: current.progress,
  },
});

const RISE_TRANSITION_SPEC = {
  open: {
    animation: 'timing' as const,
    config: { duration: MOTION_DURATION.screenIn, easing: SCREEN_EASING },
  },
  close: {
    animation: 'timing' as const,
    config: { duration: 240, easing: SCREEN_EASING },
  },
};

const REDUCED_TRANSITION_SPEC = {
  open: {
    animation: 'timing' as const,
    config: { duration: MOTION_DURATION.reduced, easing: Easing.linear },
  },
  close: {
    animation: 'timing' as const,
    config: { duration: MOTION_DURATION.reduced, easing: Easing.linear },
  },
};

const TAB_SCREEN_OPTIONS = {
  headerShown: false,
  lazy: true,
  // No freezeOnBlur here: it freezes a tab before the tab renders its blur, so
  // focus-gated work never stops. Hidden tabs are frozen by FreezeHiddenTab.
} as const;

function MainTabs() {
  const { t } = useTranslation();

  return (
    <Tab.Navigator
      tabBar={renderTabBar}
      screenLayout={renderTabLayout}
      screenOptions={TAB_SCREEN_OPTIONS}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        listeners={tabPrefetchListeners('Home')}
        options={{
          tabBarLabel: t('nav.home'),
        }}
      />
      <Tab.Screen
        name="Recipes"
        component={RecipesScreen}
        listeners={tabPrefetchListeners('Recipes')}
        options={{
          tabBarLabel: t('nav.recipes'),
        }}
      />
      <Tab.Screen
        name="Holo"
        component={HoloScreen}
        options={{
          tabBarLabel: t('nav.holo'),
        }}
      />
      <Tab.Screen
        name="ShoppingList"
        component={ShoppingListScreen}
        listeners={tabPrefetchListeners('ShoppingList')}
        options={{
          tabBarLabel: t('nav.shopping'),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        listeners={tabPrefetchListeners('Profile')}
        options={{
          tabBarLabel: t('nav.profile'),
        }}
      />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const { t } = useTranslation();
  const pricingShownRef = useRef(false);
  const reduceMotion = useReduceMotion();

  // Prefetch common data once the navigator has finished coming up, so the
  // inventory and profile requests do not compete with the first frames. Same
  // deferral the per-tab prefetch already uses.
  React.useEffect(() => {
    const idleId = requestIdleCallback(() => {
      prefetchCommonData();
    });
    return () => cancelIdleCallback(idleId);
  }, []);

  // Post-login pricing redirect removed per UX feedback:
  // Users should discover the Pricing page organically via locked feature taps.

  useEffect(() => {
    const navigate = (screen: string, params?: any) => {
      if (navigationRef.current?.isReady()) {
        navigationRef.current.navigate(screen as any, params);
      }
    };
    return setupNotificationListeners({ navigate, popTo: (screen, params) => popTo(screen as any, params) }, whenInApp);
  }, []);

  // holo-fridge:// links wait for the tabs the same way (navigation/deepLinks).
  useEffect(() => setupDeepLinks(), []);
  useEffect(() => setupDevLinks(), []);
  
  const setUser = useAuthStore((s) => s.setUser);
  const setSession = useAuthStore((s) => s.setSession);
  const setLoading = useAuthStore((s) => s.setLoading);
  const theme = useTheme();
  const colors = theme?.colors || {
    background: '#F5F7FA',
    text: '#262626',
    textSecondary: '#666666',
    scheme: 'light' as const,
  };
  // Start as null so the navigator is NOT mounted until the route is resolved.
  // This prevents flashing the wrong screen for already-logged-in users.
  const [initialRoute, setInitialRoute] = React.useState<string | null>(null);
  const routeSetRef = React.useRef(false);

  useEffect(() => {
    // Safety fallback — only fires if checkInitialRoute truly hangs
    const timeoutId = setTimeout(() => {
      if (!routeSetRef.current) {
        console.warn('Initial route check timed out, defaulting to Login');
        setInitialRoute('Login');
        setLoading(false);
        routeSetRef.current = true;
      }
    }, 6000);

    checkInitialRoute();
    
    // Listen for auth changes
    let subscription: { unsubscribe: () => void } | null = null;
    try {
      const {
        data: { subscription: sub },
      } = supabase.auth.onAuthStateChange((event, session) => {
        try {
          // INITIAL_SESSION fires immediately on listener registration. At that
          // point Supabase may not yet have loaded its persisted session, so
          // session can be null even though the user IS authenticated (Zustand
          // already restored the session from its own persistence). Blindly
          // writing null would wipe the store. Skip it entirely — the module-
          // level listener in useAuthStore.ts already handles INITIAL_SESSION.
          if (event === 'INITIAL_SESSION') return;

          const currentState = useAuthStore.getState();
          const prevUserId = currentState.user?.id;

          if (event === 'SIGNED_OUT') {
            setSession(null);
            setUser(null);
          } else if (session) {
            setSession(session);
            setUser(session.user);
          }
          void identifyRevenueCat(event === 'SIGNED_OUT' ? null : session?.user?.id ?? null);

          // A recovery link hands over a real session, so nothing else would
          // stop the user landing inside the app with the old password still
          // in place. Send them to the password form instead.
          if (event === 'PASSWORD_RECOVERY') {
            navigate('SetNewPassword');
          }

          // User changed or signed out — clear stale data from other stores
          if (prevUserId && prevUserId !== session?.user?.id) {
            Promise.all([
              import('@/store/useInventoryStore').then(m => m.useInventoryStore.getState().setItems([])),
              import('@/store/useShoppingListStore').then(m => m.useShoppingListStore.getState().setLists([])),
              import('@/store/useInsightsStore').then(m => m.useInsightsStore.getState().reset()),
              import('@/store/useFamilyStore').then(m => m.useFamilyStore.getState().clearFamily()),
              import('@/store/useChatStore').then(m => m.useChatStore.getState().reset()),
              import('@/store/useRecipeStore').then(m => {
                const s = m.useRecipeStore.getState();
                if (typeof s.setRecipes === 'function') s.setRecipes([]);
                s.clearCache();
                s.favoriteRecipeIds?.clear?.();
              }),
              import('@/services/api').then(m => m.apiClient.clearCache()),
            ]).catch(() => {});
          }
        } catch (error) {
          console.warn('Error updating auth state:', error);
        }
      });
      subscription = sub;
    } catch (error) {
      console.warn('Error setting up auth listener:', error);
    }

    return () => {
      clearTimeout(timeoutId);
      if (subscription) {
        try {
          subscription.unsubscribe();
        } catch (error) {
          console.warn('Error unsubscribing from auth:', error);
        }
      }
    };
  }, []);

  const checkInitialRoute = async () => {
    try {
      const storage = getStorage();

      // Read onboarding flags (with safety timeout)
      const storageData = await Promise.race([
        Promise.allSettled([
          storage.getItem(STORAGE_KEYS.PRIVACY_CONSENT),
          storage.getItem(STORAGE_KEYS.ONBOARDING_COMPLETE),
        ]).then(results => ({
          privacyConsent: results[0].status === 'fulfilled' ? results[0].value : null,
          onboardingComplete: results[1].status === 'fulfilled' ? results[1].value : null,
        })),
        new Promise<{ privacyConsent: null; onboardingComplete: null }>(
          resolve => setTimeout(() => resolve({ privacyConsent: null, onboardingComplete: null }), 1000)
        ),
      ]);

      const { privacyConsent, onboardingComplete } = storageData as any;
      if (privacyConsent) startMeta();

      // The language store is hydrated before this runs (see storeHydration),
      // so a returning user always reports a choice here and is not sent back
      // through the language screen.
      const language = useLanguageStore.getState().languageChosenAt !== null;

      // --- Session resolution: Zustand first, then Supabase fallback ---
      const authState = useAuthStore.getState();

      let session = null;
      if (authState.session?.access_token && authState.user) {
        // Zustand already has a session from persist rehydration — trust it
        session = authState.session;
      } else {
        // Zustand empty — check Supabase's own persisted session (generous timeout)
        const sessionResult = await Promise.race([
          supabase.auth.getSession().catch(() => ({ data: { session: null } })),
          new Promise<{ data: { session: null } }>(
            resolve => setTimeout(() => resolve({ data: { session: null } }), 3000)
          ),
        ]);
        session = (sessionResult as any)?.data?.session ?? null;
      }

      // Sync store with resolved session
      if (session && session.user) {
        setSession(session);
        setUser(session.user);
      } else if (!session) {
        setSession(null);
        setUser(null);
      }
      configureRevenueCat(session?.user?.id ?? null);

      // Determine route
      let route: string;
      if (!language) {
        route = 'LanguageSelection';
      } else if (!privacyConsent) {
        route = 'PrivacyConsent';
      } else if (!onboardingComplete) {
        route = 'Onboarding';
      } else if (!session) {
        route = 'Login';
      } else {
        route = 'Main';
      }

      setInitialRoute(route);
      routeSetRef.current = true;
    } catch (error) {
      console.error('Error checking initial route:', error);
      setInitialRoute('Login');
      routeSetRef.current = true;
    } finally {
      setLoading(false);
    }
  };

  // Show loading only if route is still null (shouldn't happen with default)
  if (initialRoute === null) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <Text style={[styles.loadingText, { color: colors.text }]}>{t('common.loading')}</Text>
        <Text style={[styles.loadingSubtext, { color: colors.textSecondary }]}>{t('common.initializing')}</Text>
      </View>
    );
  }

  return (
    <NavigationContainer
      ref={navigationRef}
      onReady={() => {
        registerSentryNavigation(navigationRef);
        flushWhenInApp();
      }}
      onStateChange={flushWhenInApp}
      theme={{
        ...(colors.scheme === 'light' ? DefaultTheme : DarkTheme),
        colors: {
          ...(colors.scheme === 'light' ? DefaultTheme.colors : DarkTheme.colors),
          background: colors.background,
          card: colors.background,
        },
      }}
    >
      <Stack.Navigator
        initialRouteName={initialRoute as any}
        // Keep Main mounted under a pushed screen. Detaching it remounted the
        // tab tree on Back with card/tab opacity at 0 — a white page until the
        // user switched tabs and came back.
        detachInactiveScreens={false}
        screenLayout={renderStackLayout}
        screenOptions={{
          headerShown: false,
          cardStyle: { backgroundColor: colors.background, flex: 1 },
          // No freezeOnBlur here either. "Main" is one of these screens, so
          // pushing over it froze the whole tab tree, and popping back could
          // leave the tab underneath faded out and inert.
          cardStyleInterpolator: reduceMotion ? FADE_CARD_INTERPOLATOR : RISE_CARD_INTERPOLATOR,
          transitionSpec: reduceMotion ? REDUCED_TRANSITION_SPEC : RISE_TRANSITION_SPEC,
        }}
      >
        <Stack.Screen name="LanguageSelection" component={LanguageSelectionScreen} />
        <Stack.Screen name="PrivacyConsent" component={PrivacyConsentScreen} />
        <Stack.Screen name="Onboarding" component={OnboardingScreen} />
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="SetNewPassword" component={SetNewPasswordScreen} />
        <Stack.Screen name="Main" component={MainTabs} />
        <Stack.Screen 
          name="UserProfile" 
          component={UserProfileScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="SharedFridgeDetail" 
          component={SharedFridgeDetailScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="Messages"
          component={MessagesScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="AddItem" 
          component={AddItemScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="AddManualSelect" 
          component={AddManualSelectScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="AddManualReview" 
          component={AddManualReviewScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="AddManualCreateCustom" 
          component={AddItemScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="AddShoppingItem" 
          component={AddShoppingItemScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="AddShoppingManualSelect" 
          component={AddShoppingManualSelectScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="AddShoppingManualReview" 
          component={AddShoppingManualReviewScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="ShoppingRecipePreview" 
          component={ShoppingRecipePreviewScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="AddToFridgeFromShopping" 
          component={AddToFridgeFromShoppingScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="CategoryItems" 
          component={CategoryItemsScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="RecentlyDeleted" 
          component={RecentlyDeletedScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="RecipeDetail" 
          component={RecipeDetailScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="CustomRecipeGenerator" 
          component={CustomRecipeGeneratorScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="ItemDetail" 
          component={ItemV2Screen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="MultiScanResults" 
          component={MultiScanResultsScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="HoloVoice" 
          component={HoloVoiceScreen}
          options={{
            headerShown: false,
            presentation: 'modal',
          }}
        />
        <Stack.Screen
          name="HoloChatHistory"
          component={HoloChatHistoryScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="Scan" 
          component={ScanScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen name="UpdateInventory" component={UpdateInventoryScreen} options={{ headerShown: false }} />
        <Stack.Screen
          name="UsedIngredients"
          component={UsedIngredientsScreen}
          options={{ headerShown: false, presentation: 'transparentModal', animation: 'none' }}
        />
        <Stack.Screen 
          name="InsightDetail" 
          component={InsightDetailScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen name="Analytics" component={AnalyticsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AnalyticsChat" component={AnalyticsChatScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AnalyticsDetails" component={AnalyticsDetailsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AnalyticsReport" component={AnalyticsReportScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AnalyticsShare" component={AnalyticsShareScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Activity" component={ActivityScreen} options={{ headerShown: false }} />
        <Stack.Screen name="ActivityReport" component={ActivityReportScreen} options={{ headerShown: false }} />
        <Stack.Screen 
          name="MyRecipes" 
          component={MyRecipesScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="ProductSizes" 
          component={ProductSizesScreen}
          options={{
            headerShown: false,
          }}
        />
        {/* Home v3: Edit Home is a sheet over Home. */}
        <Stack.Screen
          name="EditHome"
          component={EditHomeScreen}
          options={{
            headerShown: false,
            presentation: 'transparentModal',
            cardStyle: { backgroundColor: 'transparent' },
          }}
        />
        <Stack.Screen name="EditQuickActions" component={EditQuickActionsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="StreakRecipes" component={StreakRecipesScreen} options={{ headerShown: false }} />
        <Stack.Screen name="RescueMission" component={RescueMissionScreen} options={{ headerShown: false }} />
        <Stack.Screen name="FridgeCheck" component={FridgeCheckScreen} options={{ headerShown: false }} />
        <Stack.Screen name="CookNow" component={CookNowScreen} options={{ headerShown: false }} />
        <Stack.Screen name="HolosJar" component={HolosJarScreen} options={{ headerShown: false }} />
        <Stack.Screen name="SavingsMonth" component={SavingsMonthScreen} options={{ headerShown: false }} />
        <Stack.Screen name="HolosFind" component={HolosFindScreen} options={{ headerShown: false }} />
        <Stack.Screen name="FirstWeek" component={FirstWeekScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyPath" component={AcademyPathScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyLesson" component={AcademyLessonScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyTask" component={AcademyTaskScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyCook" component={AcademyCookScreen} options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="AcademyDone" component={AcademyDoneScreen} options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="AcademySkills" component={AcademySkillsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyAtlas" component={AcademyAtlasScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyProduct" component={AcademyProductScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyVideo" component={AcademyVideoScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyGift" component={AcademyGiftScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyChapter" component={AcademyChapterScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyRing" component={AcademyRingScreen} options={{ headerShown: false }} />
        <Stack.Screen name="ChefsTable" component={ChefsTableScreen} options={{ headerShown: false }} />
        <Stack.Screen name="ShoppingChallenges" component={ShoppingChallengesScreen} options={{ headerShown: false }} />
        <Stack.Screen name="ChefsDish" component={ChefsDishScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Cook" component={CookScreen} options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="AcademyExamResult" component={AcademyExamResultScreen} options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="AcademyCertificate" component={AcademyCertificateScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyWall" component={AcademyWallScreen} options={{ headerShown: false }} />
        {__DEV__ ? <Stack.Screen name="AcademyV2Preview" component={AcademyV2PreviewScreen} options={{ headerShown: false }} /> : null}
        <Stack.Screen name="AcademyTracks" component={AcademyTracksScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyKnowledge" component={AcademyKnowledgeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyArticles" component={AcademyArticlesScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyKnowledgeGame" component={KnowledgeGameScreen} options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="AcademyLevel" component={AcademyLevelScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AcademyV3Lesson" component={AcademyV3LessonScreen} options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="Inventory" component={FridgeV2Screen} options={{ headerShown: false }} />
        <Stack.Screen name="ItemDetailFull" component={ItemDetailScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Trainings" component={TrainingsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="SavedRecipes" component={SavedRecipesScreen} options={{ headerShown: false }} />
        <Stack.Screen name="ImportRecipe" component={ImportRecipeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="ChristmasRecipes" component={ChristmasRecipesScreen} options={{ headerShown: false }} />
        <Stack.Screen name="FastHealthy" component={FastHealthyScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Advent" component={AdventScreen} options={{ headerShown: false }} />
        <Stack.Screen name="RecipeCollection" component={RecipeCollectionScreen} options={{ headerShown: false }} />
        <Stack.Screen name="AllCollections" component={AllCollectionsScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Workout" component={WorkoutScreen} options={{ headerShown: false, gestureEnabled: false }} />
        <Stack.Screen name="InventoryClassic" options={{ headerShown: false }}>
          {() => <InventoryScreen variant="inventory" />}
        </Stack.Screen>
        <Stack.Screen name="KcalDay" component={KcalDayScreen} options={{ headerShown: false }} />
        <Stack.Screen name="LogMeal" component={LogMealScreen} options={{ headerShown: false }} />
        <Stack.Screen name="KcalGoal" component={KcalGoalScreen} options={{ headerShown: false }} />
        <Stack.Screen name="EditMeal" component={EditMealScreen} options={{ headerShown: false }} />
        <Stack.Screen name="PhotoMeal" component={PhotoMealScreen} options={{ headerShown: false }} />
        <Stack.Screen name="HoloTopicChat" component={HoloTopicChatScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MealPlanWeek" component={MealPlanWeekScreen} options={{ headerShown: false }} />
        <Stack.Screen 
          name="Achievements" 
          component={AchievementsScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen 
          name="Notifications" 
          component={NotificationsScreen}
          options={{
            headerShown: false,
          }}
        />
        {/* The trial offer sheet sits over the screen it was opened from. */}
        <Stack.Screen 
          name="Pricing" 
          component={PricingScreen}
          options={({ route }) => ({
            headerShown: false,
            ...(isTrialOfferSource(route.params?.source) ? { presentation: 'transparentModal' as const } : null),
          })}
        />
        <Stack.Screen 
          name="PrivacyPolicyDetail" 
          component={PrivacyPolicyScreen}
          options={{
            headerShown: false,
          }}
        />
        {/* Deliberately absent from checkInitialRoute: the consent gate opens
            this over whatever the user was doing, so answering it returns them
            there instead of dropping them into a launch step. */}
        <Stack.Screen
          name="AIConsent"
          component={AIConsentScreen}
          options={{
            headerShown: false,
            presentation: 'modal',
          }}
        />
        <Stack.Screen name="QuickFridge" component={QuickFridgeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="ConsentHealth" component={HealthConsentScreen} options={{ headerShown: false, presentation: 'modal' }} />
        <Stack.Screen name="HealthRationale" component={HealthRationaleScreen} options={{ headerShown: false, presentation: 'modal' }} />
        <Stack.Screen name="PrivacyData" component={PrivacyDataScreen} options={{ headerShown: false }} />
        <Stack.Screen name="About" component={AboutScreen} options={{ headerShown: false }} />
        <Stack.Screen 
          name="ShoppingListFromAddItem" 
          component={ShoppingListScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="Trainer"
          component={TrainerScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen
          name="TrainerPlanDetail"
          component={TrainerPlanDetailScreen}
          options={{
            headerShown: false,
          }}
        />
        <Stack.Screen name="TrainerThread" component={TrainerThreadScreen} options={{ headerShown: false }} />
        <Stack.Screen name="TrainerSharing" component={TrainerSharingScreen} options={{ headerShown: false }} />
        <Stack.Screen name="CoachSpace" component={CoachSpaceScreen} options={{ headerShown: false }} />
        <Stack.Screen name="CoachWorkout" component={CoachWorkoutScreen} options={{ headerShown: false }} />
        <Stack.Screen name="MyCoach" component={MyCoachScreen} options={{ headerShown: false }} />
        {__DEV__ ? <Stack.Screen name="CoachPreview" component={CoachPreviewScreen} options={{ headerShown: false }} /> : null}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  loadingSubtext: {
    fontSize: 14,
  },
});

