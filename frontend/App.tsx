/**
 * Holo Fridge App Entry Point
 */

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { RootNavigator } from '@/navigation/RootNavigator';
import { GlobalKeyboardDone } from '@/components/ui/KeyboardDoneAccessory';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { HoloLaunchScreen } from '@/components/ui/HoloLaunchScreen';
import { HoloComplimentOverlay } from '@/components/holo/HoloComplimentOverlay';
import { RankUpOverlay } from '@/components/achievements/RankUpOverlay';
import { AchievementMoments, ACHIEVEMENTS_V1_FLAG } from '@/components/achievements/AchievementMoments';
import { HoloToast } from '@/components/ui/HoloToast';
import { FilmLayerHost } from '@/components/films/filmLayer';
import { HoloPrompt } from '@/components/ui/HoloPrompt';
import { CheckinSheet } from '@/components/checkin/CheckinSheet';
import { ProductAddedCard } from '@/components/ui/ProductAddedCard';
import { BridgeGuide } from '@/components/academy/BridgeGuide';
import { TourOverlay } from '@/features/tour';
import { TrainerBanner } from '@/components/trainer/TrainerBanner';
import { AcademyCoachOverlay } from '@/components/academy/AcademyCoachOverlay';
import { FeedbackPrompt } from '@/components/feedback/FeedbackPrompt';
import { MonthlyExperienceSurvey } from '@/components/feedback/MonthlyExperienceSurvey';
import { CancellationSurvey } from '@/components/feedback/CancellationSurvey';
import { useFeedbackStore } from '@/store/useFeedbackStore';
import { registerForPushNotifications } from '@/services/pushNotificationService';
import { startNotificationScheduling } from '@/services/localNotificationService';
import { startChatSessionLifecycle } from '@/services/chatSessionLifecycle';
import { installPhoneWidgetTriggers } from '@/widgets/phone/triggers';
import { installScrollActivityGuard } from '@/hooks/scrollActivity';
import { installStreakTracker } from '@/streak/tracker';
import { AppState, Platform, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { preloadAssets } from '@/utils/assetPreloader';
import { hydrateStores } from '@/utils/storeHydration';
import { useAuthStore } from '@/store/useAuthStore';
import { installSettingsRetry, useUserStore } from '@/store/useUserStore';
import { installAppearanceSync } from '@/theme/appearanceSync';
import { useLanguageStore } from '@/store/useLanguageStore';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@/i18n'; // Initialize i18n; the language store drives it from here on
import { initSentry, wrapRoot } from '@/config/sentry';
import { installGlobalErrorHandlers } from '@/utils/globalErrorHandlers';
import { isFeatureEnabled, startFeatureFlags } from '@/services/featureFlags';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      retry: 2,
      refetchOnWindowFocus: false,
    },
  },
});

// Initialize Sentry before anything else
initSentry();

// Safety net for anything that escapes a try/catch, so an uncaught error or a
// stray promise rejection shows a recoverable message instead of freezing the UI.
installGlobalErrorHandlers();

// Initialization stages
const STAGE_STARTING = 0;
const STAGE_LOADING_SETTINGS = 1;
const STAGE_SYNCING_HOME = 2;
const STAGE_ALMOST_READY = 3;

const MIN_GREETING_DISPLAY_MS = 300;
// Longest the launch screen waits for the remote feature flags when none are saved.
const FLAGS_WAIT_MS = 3000;

function App() {
  const [isInitialized, setIsInitialized] = useState(false);
  const [showLaunchScreen, setShowLaunchScreen] = useState(true);
  const [initProgress, setInitProgress] = useState(0);
  const [initStage, setInitStage] = useState(STAGE_STARTING);
  const [initError, setInitError] = useState<string | null>(null);
  const [isReturningUser, setIsReturningUser] = useState(false);
  const initStartedRef = useRef(false);
  const startTimeRef = useRef<number>(0);

  // Initialize app
  const initializeApp = useCallback(async () => {
    // Prevent double initialization
    if (initStartedRef.current) return;
    initStartedRef.current = true;
    
    // Record start time for minimum display duration
    startTimeRef.current = Date.now();
    
    try {
      setInitError(null);
      
      // Stage 0: Starting (0-15%)
      setInitStage(STAGE_STARTING);
      setInitProgress(5);
      
      // Start hydrating stores + remote feature flags immediately
      const hydratePromise = hydrateStores().catch(err => {
        console.warn('Store hydration error:', err);
        return null;
      });
      // The flagged screens (Home v2, Kcal v2, …) read the flags synchronously
      // on first render, so the answer has to be in before the launch screen
      // goes. Flags any earlier launch saved are that answer, and the fetch
      // then lands in the background. Only a first launch waits for it, capped.
      const flagsPromise = startFeatureFlags(FLAGS_WAIT_MS);
      
      setInitProgress(15);
      
      // Stage 1: Loading settings (15-40%)
      setInitStage(STAGE_LOADING_SETTINGS);
      setInitProgress(20);
      
      setInitProgress(30);
      
      // Wait for hydration to complete
      await hydratePromise;

      // Settle the language exactly once, now that the stored choice is
      // actually in memory. Doing this before hydration is what let the
      // device's language show first and be replaced a moment later.
      try {
        useLanguageStore.getState().resolveInitialLanguage();
        setIsReturningUser(useLanguageStore.getState().languageChosenAt !== null);
      } catch {
        // Ignore - default to new user, English will be used
      }

      setInitProgress(40);
      
      // Stage 2: Syncing home (40-70%)
      setInitStage(STAGE_SYNCING_HOME);
      setInitProgress(50);
      
      // Preload assets in parallel
      const assetPromise = preloadAssets().catch(err => {
        console.warn('Asset preload error:', err);
        return null;
      });
      
      setInitProgress(60);
      
      // Wait for assets (and the feature flags, see above)
      await assetPromise;
      await flagsPromise;
      setInitProgress(70);
      
      // Stage 3: Almost ready (70-100%)
      setInitStage(STAGE_ALMOST_READY);
      setInitProgress(85);
      
      setInitProgress(100);
      
      // Calculate remaining time to meet minimum display duration
      const elapsed = Date.now() - startTimeRef.current;
      const remainingTime = Math.max(0, MIN_GREETING_DISPLAY_MS - elapsed);
      
      // Wait for minimum display time if init was fast
      if (remainingTime > 0) {
        await new Promise(resolve => setTimeout(resolve, remainingTime));
      }
      
      // Mark initialization complete
      setIsInitialized(true);
      
      // Begin fade out of launch screen
      setShowLaunchScreen(false);
      
    } catch (error) {
      console.error('Initialization error:', error);
      setInitError('Something went wrong. Please try again.');
      initStartedRef.current = false;
    }
  }, []);

  // Start initialization on mount
  useEffect(() => {
    initializeApp();
  }, [initializeApp]);

  // A chat conversation outlives the screen it is read on, so what retires it
  // is watched from here: only the app itself going away long enough ends it.
  useEffect(() => startChatSessionLifecycle(), []);

  // Holo upgrade S12: phone Home Screen widgets read an on-device snapshot that
  // the app rewrites on inventory, shopping, meal and goal changes, on going to
  // the background, and clears on sign-out. Nothing here fetches.
  useEffect(() => installPhoneWidgetTriggers(), []);
  useEffect(() => installScrollActivityGuard(), []);

  // Days in a row the app was opened; device only.
  useEffect(() => installStreakTracker(), []);

  // Registers a push token when permission is already granted. It does not ask —
  // see registerForPushNotifications.
  useEffect(() => {
    if (!isInitialized) return;
    const settings = useUserStore.getState().settings;
    if (settings?.notificationsEnabled) {
      registerForPushNotifications();
    }
  }, [isInitialized]);

  // Holo's own reminders (good morning, good night, expiry, meal ideas) are
  // scheduled on the device, ahead of time, so they still arrive once the app
  // is closed. The queue is rebuilt from settings and inventory as they change.
  useEffect(() => {
    if (!isInitialized) return;
    return startNotificationScheduling();
  }, [isInitialized]);

  // The monthly UX questionnaire, checked at launch and on each return to the
  // app; the store decides whether it is due (see maybeShowMonthlySurvey).
  useEffect(() => {
    if (!isInitialized) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        useFeedbackStore.getState().maybeShowMonthlySurvey();
      }, 1500);
    };
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [isInitialized]);

  // Ensure web has proper root styling
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const root = document.getElementById('root');
      if (root) {
        root.style.width = '100%';
        root.style.height = '100%';
        root.style.margin = '0';
        root.style.padding = '0';
        root.style.backgroundColor = '#F5F7FA';
      }
      const html = document.documentElement;
      html.style.width = '100%';
      html.style.height = '100%';
      html.style.margin = '0';
      html.style.padding = '0';
      const body = document.body;
      body.style.width = '100%';
      body.style.height = '100%';
      body.style.margin = '0';
      body.style.padding = '0';
      body.style.backgroundColor = '#F5F7FA';
    }
  }, []);

  // Native UI (share sheets, alerts, etc.) follows the appearance choice, and
  // "System" follows the phone — see theme/appearanceSync.
  useEffect(() => installAppearanceSync(), []);

  // A settings change made offline is sent again when the app is reopened.
  useEffect(() => installSettingsRetry(), []);

  // Handle retry on error
  const handleRetry = useCallback(() => {
    initStartedRef.current = false;
    setInitProgress(0);
    setInitStage(STAGE_STARTING);
    initializeApp();
  }, [initializeApp]);

  // Handle fade complete - remove launch screen from DOM
  const handleLaunchFadeComplete = useCallback(() => {
    // Launch screen fade animation finished
  }, []);

  // Show error state if initialization failed
  if (initError) {
    return (
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#F5F7FA', width: '100%' }}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorEmoji}>😔</Text>
          <Text style={styles.errorText}>{initError}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={handleRetry}>
            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      </GestureHandlerRootView>
    );
  }

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#F5F7FA', width: '100%' }}>
          {/* No preload: it focuses a hidden field at launch and blocks the main
              thread for over 2 s on older devices while iOS loads the keyboard. */}
          <KeyboardProvider preload={false}>
          <SafeAreaProvider>
            <StatusBar style="auto" />
            
            {/* Main app content - render once initialized */}
            {isInitialized && <RootNavigator />}

            {/* Global ✓ "Done" bar above the keyboard (iOS + Android) */}
            <GlobalKeyboardDone />
            
            {/* The global overlays below all render nothing until something on
                a screen asks for them, and no screen exists until the navigator
                does — so they mount with it rather than under the launch screen. */}
            {isInitialized && (
              <>
                {/* Ranks / XP / badges v2 (9 Oct): one calm level card, one badge
                    bubble. Behind `achievements_v1`; off = the legacy overlays. */}
                <AchievementMoments />
                {!isFeatureEnabled(ACHIEVEMENTS_V1_FLAG) && (
                  <>
                    {/* Achievement compliment overlay - shows globally */}
                    <HoloComplimentOverlay />

                    {/* Rank-up celebration overlay - shows globally */}
                    <RankUpOverlay />
                  </>
                )}

                {/* Holo toast - global Holo-branded notifications */}
                <HoloToast />

                {/* Holo prompt - global Holo-branded questions/confirmations (replaces native alerts) */}
                <HoloPrompt />

                {/* Evening check-in - "How did tonight go?", from the 19:30 notification or the header Holo */}
                <CheckinSheet />

                {/* Product-added confirmation card - premium bottom toast with View/Undo/Review */}
                <ProductAddedCard />

                {/* A lesson bridge's hint on the page it opened (renders nothing when idle) */}
                <BridgeGuide />

                {/* Guided tour overlay - Holo's plan-aware feature walkthrough (renders nothing when idle) */}
                <TourOverlay />

                {/* Academy guide - Holo on the real screen during a task day (renders nothing when idle) */}
                <AcademyCoachOverlay />

                {/* Coach Line: a new trainer message while the app is open (renders nothing when idle or with coach_line off) */}
                <TrainerBanner />

                {/* In-app feedback prompt - shown globally after key actions */}
                <FeedbackPrompt />

                {/* Monthly UX questionnaire - shown globally, at most once a month */}
                <MonthlyExperienceSurvey />

                {/* Cancellation survey - Manage subscription, or once after renewal is turned off */}
                <CancellationSurvey />

                {/* Holo's short films: one full-screen layer above everything, no native window (14 Dec 2026) */}
                <FilmLayerHost />
              </>
            )}
            
            {/* Launch screen overlay - shows during initialization */}
            <HoloLaunchScreen
              visible={showLaunchScreen}
              progress={initProgress}
              stageIndex={initStage}
              isReturningUser={isReturningUser}
              onFadeComplete={handleLaunchFadeComplete}
            />
          </SafeAreaProvider>
          </KeyboardProvider>
        </GestureHandlerRootView>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default wrapRoot(App);

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    backgroundColor: '#F5F7FA',
  },
  errorEmoji: {
    fontSize: 48,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    marginBottom: 24,
  },
  retryButton: {
    backgroundColor: '#32C0B5',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 12,
  },
  retryButtonText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '600',
  },
});
