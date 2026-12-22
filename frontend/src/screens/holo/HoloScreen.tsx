/**
 * Holo Assistant Screen
 * 3D avatar with chat interface
 * Shows Free Chat for non-premium users, Premium AI Chat for premium users
 */

import React from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  Platform,
  TextInput,
  Animated as RNAnimated,
  ScrollView as RNScrollView,
  TouchableOpacity as RNTouchableOpacity,
  Dimensions,
  ActivityIndicator,
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { holoAlert } from '@/store/useHoloPromptStore';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { useComposerAboveKeyboard } from '@/features/holoRecipeChat/useComposerAboveKeyboard';
import { recipeTitle } from '@/utils/recipeTitle';

// Use native TouchableOpacity everywhere — gesture handler variant swallows taps on Android
const TouchableOpacity = RNTouchableOpacity;
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation, useScrollToTop, useIsFocused } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { Ionicons } from '@expo/vector-icons';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { holoToast } from '@/store/useHoloToastStore';
import { requestFeedback } from '@/store/useFeedbackStore';
import { useRecipeStore, Recipe } from '@/store/useRecipeStore';
import { useCookingPlanStore, PLAN_DAYS, type PlanDay } from '@/store/useCookingPlanStore';
import type { RootStackParamList } from '@/navigation/types';
import { Audio } from '@/services/voiceAudio';
import * as FileSystem from 'expo-file-system/legacy';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { AnimatedTabScreen } from '@/components/animations/AnimatedTabScreen';
import { RecipeMessageCard } from '@/components/holo/RecipeMessageCard';
import { ExpiringItemsCard } from '@/components/holo/ExpiringItemsCard';
import { InventoryListCard } from '@/components/holo/InventoryListCard';
import { InventorySummaryCard } from '@/components/holo/InventorySummaryCard';
import { ActionCard } from '@/components/holo/ActionCard';
import { QuickReplyChips, generateQuickReplies } from '@/components/holo/QuickReplyChips';
import { AnswerText } from '@/components/holo/AnswerText';
import {
  HoloQuickActions,
  deriveQuickActions,
  useHoloQuickActionRunner,
  type HoloQuickAction,
  type HoloQuickActionScope,
} from '@/components/holo/HoloQuickActions';
import { PlanModeChoiceCard } from '@/components/holo/PlanModeChoiceCard';
import { TopicGrid } from '@/components/holo/TopicGrid';
import { TourAnchor } from '@/features/tour/TourAnchor';
import { useTopicFacts } from '@/holo/useTopicFacts';
import { useChatPhotoAttachment } from '@/features/holoChatPhoto/useChatPhotoAttachment';
import { chatV2Palette } from '@/components/holo/chatV2/palette';
import { HoloDisc } from '@/components/holo/chatV2/HoloDisc';
import { ChatComposerV2 } from '@/components/holo/chatV2/ChatComposerV2';
import { FollowUpChips } from '@/components/holo/chatV2/FollowUpChips';
import { MessageBubbleV2, type ChatV2Message } from '@/components/holo/chatV2/MessageBubbleV2';
import { ProductRuleAnswerCard } from '@/components/holo/chatV2/ProductRuleAnswerCard';
import { resolveAlwaysHaveIntent } from '@/holo/freeChat/intents';
import { alwaysHaveSentence } from '@/holo/freeChat/answers';
import { isFeatureEnabled } from '@/services/featureFlags';
import { useTheme } from '@/hooks/useTheme';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { spacing as spacingImport, layout as layoutImport, textStyles as textStylesImport, shadows } from '@/theme';
import { BlurView } from 'expo-blur';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useMessageBubbleAnimation, useCardAnimation, useCardItemAnimation, useButtonPressAnimation } from '@/utils/chatAnimations';
import { getGlassmorphicStyle, getEnhancedShadow, getChatCardStyle, getChatBubbleStyle, getGlassmorphicItemStyle, getGlassmorphicButtonStyle } from '@/utils/glassmorphism';
import * as Haptics from 'expo-haptics';
import { presentReportAiDialog } from '@/utils/reportAiContent';

// Defensive fallbacks for theme values to prevent crashes during module initialization
const spacing = spacingImport ?? {
  xs: 4, sm: 8, md: 12, base: 16, lg: 20, xl: 24, '2xl': 32, '3xl': 40, '4xl': 48, '5xl': 64
};
const layout = layoutImport ?? {
  cardPadding: 24, cardPaddingLarge: 32, sectionSpacing: 40, holoSpacing: 64,
  screenPadding: 16, screenPaddingLarge: 24, componentSpacing: 12, componentSpacingLarge: 24
};
const textStyles = textStylesImport ?? {
  display: { fontSize: 48, fontWeight: '700', lineHeight: 67 },
  hero: { fontSize: 38, fontWeight: '700', lineHeight: 53 },
  h1: { fontSize: 30, fontWeight: '600', lineHeight: 42 },
  h2: { fontSize: 24, fontWeight: '600', lineHeight: 34 },
  h3: { fontSize: 20, fontWeight: '500', lineHeight: 28 },
  bodyLarge: { fontSize: 18, fontWeight: '400', lineHeight: 25 },
  body: { fontSize: 16, fontWeight: '400', lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: '400', lineHeight: 18 },
  micro: { fontSize: 11, fontWeight: '400', lineHeight: 15 },
};
import { useShallow } from 'zustand/react/shallow';
import { useHoloStore } from '@/store/useHoloStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useInventoryStore, getProductMergeKey } from '@/store/useInventoryStore';
import { useFamilyStore } from '@/store/useFamilyStore';
import {
  collectMissingPlanIngredients,
  type PlanShoppingIngredient,
} from '@/utils/planShoppingIngredients';
import { getShoppingCategoryFromIngredient } from '@/utils/shoppingCategory';
import { toShoppingQuantity } from '@/utils/recipeShoppingQuantity';
import { cleanIngredientName } from '@/utils/cleanIngredientName';
import { useJustAddedStore, type JustAddedItem } from '@/store/useJustAddedStore';
import { resolveSectionKey } from '@/utils/sectionPlacement';
import { useUserStore } from '@/store/useUserStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useShoppingLimitGate } from '@/features/subscription/useShoppingLimitGate';
import { useGiftOpens } from '@/features/subscription/useEntitlement';
import { useLanguageStore } from '@/store/useLanguageStore';
import { useChatStore, ChatMessage } from '@/store/useChatStore';
import { chatService, type PlanBuildMode } from '@/services/chatService';
import { apiClient, resolveImageUrl, getCoverThumbnailImageUrl } from '@/services/api';
import { toLimitAwareError, isLimitRefusedError } from '@/services/limitErrorToast';
import { useProductTranslation } from '@/hooks/useProductTranslation';
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { withScrollActivity } from '@/hooks/scrollActivity';
import { getHoloChefImage, getHoloChefContentPosition } from '@/utils/holoChefImages';
import { PORTION_GRAMS, recipeKcalPer100g, recipePortionNutrition } from '@/utils/mealNutrition';
import { recipeTimeKcalMeta } from '@/utils/recipeCardMeta';
// The plan rows crop a 1200×669 artwork into a 44px square, and Holo does not
// stand in the middle of it. Only expo-image can offset the crop, which is how
// every other surface in the app keeps him in frame.
import { Image as PositionedImage } from 'expo-image';
import { ingredientName, parseIngredientAmount } from '@/utils/ingredientAmount';
import { HoloChatComposer } from '@/features/holoRecipeChat/HoloChatComposer';
import i18n from '@/i18n';

// Import Free Chat Screen for non-premium users
import { HoloFreeChatScreen } from './HoloFreeChatScreen';
import { greetingPart } from '@/mood/holoMood';
import { useWinterOn } from '@/season/winter';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const HOLO_WINTER_ART: number = require('@/assets/holo/holo_winter.png');

// Prompt keys for premium users
const PROMPT_KEYS = ['expiresSoon', 'recipesFromFridge', 'storageAdvice', 'mealPlan'] as const;

// Absolute cap (not a percentage) so long messages wrap inside the bubble
// instead of overflowing a content-sized parent and getting clipped.
const MESSAGE_BUBBLE_MAX_WIDTH = Math.round(Dimensions.get('window').width * 0.78);

// Helper to translate quantity strings like "4 pcs", "500 ml", "1 loaf"
const UNIT_MAP: Record<string, string> = {
  pcs: 'inventory.units.pcs',
  pc: 'inventory.units.pcs',
  pieces: 'inventory.units.pieces',
  piece: 'inventory.units.pcs',
  g: 'inventory.units.g',
  kg: 'inventory.units.kg',
  ml: 'inventory.units.ml',
  l: 'inventory.units.L',
  L: 'inventory.units.L',
  cups: 'inventory.units.cups',
  cup: 'inventory.units.cups',
  tbsp: 'inventory.units.tbsp',
  tsp: 'inventory.units.tsp',
  lb: 'inventory.units.lb',
  oz: 'inventory.units.oz',
  loaf: 'inventory.units.pcs',
  loaves: 'inventory.units.pcs',
  bunch: 'inventory.units.pcs',
  can: 'inventory.units.pcs',
  cans: 'inventory.units.pcs',
  bottle: 'inventory.units.pcs',
  bottles: 'inventory.units.pcs',
  pack: 'inventory.units.pcs',
  packs: 'inventory.units.pcs',
};
const translateQty = (qty: string, t: (key: string, opts?: any) => string): string => {
  const match = qty.match(/^([\d.,]+)\s*(.+)$/);
  if (!match) return qty;
  const amount = match[1];
  const unit = match[2].trim().toLowerCase();
  const translationKey = UNIT_MAP[unit];
  if (translationKey) {
    return `${amount} ${t(translationKey)}`;
  }
  return qty;
};


export const ThinkingDots: React.FC<{ color: string }> = ({ color }) => {
  const dotAnims = React.useRef([0, 1, 2].map(() => new RNAnimated.Value(0))).current;
  const isFocused = useIsFocused();
  const reduceMotion = useReduceMotion();

  // Under Reduce Motion the three dots rest, still.
  React.useEffect(() => {
    if (!isFocused || reduceMotion) {
      return;
    }
    
    const loops = dotAnims.map((anim, idx) =>
      RNAnimated.loop(
        RNAnimated.sequence([
          RNAnimated.delay(idx * 120),
          RNAnimated.timing(anim, { toValue: 1, duration: 350, useNativeDriver: true }),
          RNAnimated.timing(anim, { toValue: 0, duration: 350, useNativeDriver: true }),
        ])
      )
    );
    loops.forEach(loop => loop.start());
    return () => loops.forEach(loop => loop.stop());
  }, [dotAnims, isFocused, reduceMotion]);

  React.useEffect(() => {
    if (reduceMotion) dotAnims.forEach((a) => a.setValue(0));
  }, [dotAnims, reduceMotion]);

  return (
    <View style={styles.dotsContainer}>
      {dotAnims.map((anim, idx) => (
        <RNAnimated.View
          key={idx}
          style={[
            styles.dot,
            {
              backgroundColor: color,
              opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }),
              transform: [
                {
                  translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }),
                },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
};

/**
 * The tier split happens here, before any chat hook runs. The premium body
 * below subscribes to the chat, holo and composer stores and owns a dozen
 * effects; this tab never unmounts, so for a Free user all of that used to
 * run and re-render on every store tick only to return the free screen.
 */
export const HoloScreen: React.FC = () => {
  const planId = useSubscriptionStore((s) => s.planId);
  const chatGift = useGiftOpens('chat.premium_holo');
  return planId === 'premium' || chatGift ? <HoloPremiumChat /> : <HoloFreeChatScreen />;
};

const HoloPremiumChat: React.FC = () => {
  /* 25 Nov 2026 (Mariia): in winter mood the chat's Holo wears the scarf. */
  const winterHolo: number | undefined = useWinterOn().mood ? HOLO_WINTER_ART : undefined;
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const chipSurface = isLight ? 'rgba(0, 0, 0, 0.15)' : 'rgba(255, 255, 255, 0.12)';
  const accentSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';
  const holoBubbleColor = isLight ? 'rgba(166, 245, 232, 0.45)' : 'rgba(166, 245, 232, 0.2)';
  const userBubbleColor = isLight ? 'rgba(255, 255, 255, 0.65)' : 'rgba(0, 0, 0, 0.45)';
  
  const scrollMetricsRef = React.useRef({ offsetY: 0 });

  const [message, setMessage] = React.useState('');
  const [isRecording, setIsRecording] = React.useState(false);
  const [recordingDuration, setRecordingDuration] = React.useState(0);
  const scrollViewRef = React.useRef<RNScrollView>(null);
  // Tap the active bottom-tab icon again to scroll back to top
  useScrollToTop(scrollViewRef);
  const inputRef = React.useRef<TextInput>(null);
  const recordingRef = React.useRef<Audio.Recording | null>(null);
  const recordingTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  // Same jump the tab makes when it opens on an empty chat, without the
  // animation: used wherever the transcript goes away under a scroll position
  // that was measured against it.
  const resetToTop = React.useCallback(() => {
    scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    scrollMetricsRef.current.offsetY = 0;
  }, []);

  // Track the scroll position for the composer's keyboard lift.
  const handleScroll = React.useCallback((event: any) => {
    scrollMetricsRef.current.offsetY = Math.max(0, event.nativeEvent.contentOffset.y);
  }, []);

  // The drag / momentum phases also report scroll activity so the holograms
  // (the tab bar's included) rest while the transcript moves.
  const scrollPhaseProps = React.useMemo(
    () =>
      withScrollActivity<NativeSyntheticEvent<NativeScrollEvent>>({
        onScrollBeginDrag: handleScroll,
        onScrollEndDrag: handleScroll,
        onMomentumScrollEnd: handleScroll,
      }),
    [handleScroll],
  );

  // The library's own scroll-into-view leaves the composer under the keyboard on
  // this screen, so the lift is done the same way the scoped chats do it — see
  // `useComposerAboveKeyboard`, and `enabled={false}` on the scroll view below so
  // the two do not fight over the offset.
  const { composerRef, onComposerLayout, keyboardSpacerHeight } = useComposerAboveKeyboard({
    scrollViewRef,
    getScrollOffset: () => scrollMetricsRef.current.offsetY,
  });

  
  // Shallow slices, not whole stores: this tab never unmounts, and subscribing
  // to each store wholesale re-rendered the entire chat (hero, transcript,
  // composer) whenever any unrelated field in them changed from another tab.
  const { 
    personality, 
    animationState, 
    setAnimationState, 
    startListening, 
    stopListening, 
    getVoice,
    voiceModeEnabled,
    setVoiceModeEnabled,
    isPlayingAudio,
    setIsPlayingAudio,
  } = useHoloStore(useShallow((s) => ({
    personality: s.personality,
    animationState: s.animationState,
    setAnimationState: s.setAnimationState,
    startListening: s.startListening,
    stopListening: s.stopListening,
    getVoice: s.getVoice,
    voiceModeEnabled: s.voiceModeEnabled,
    setVoiceModeEnabled: s.setVoiceModeEnabled,
    isPlayingAudio: s.isPlayingAudio,
    setIsPlayingAudio: s.setIsPlayingAudio,
  })));
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const { session, user } = useAuthStore(useShallow((s) => ({ session: s.session, user: s.user })));
  const settings = useUserStore((s) => s.settings);
  const planId = useSubscriptionStore((s) => s.planId);
  // S19: hero copy + four topic cards instead of the prompt chips. Flag off = today's screen.
  const chatTopics = isFeatureEnabled('chat_topics');
  const isPremium = planId === 'premium';
  // The Day 21 gift opens the chat itself; voice mode stays Premium.
  const chatGift = useGiftOpens('chat.premium_holo');
  const premiumChat = isPremium || chatGift;
  const {
    messages,
    isSending,
    error: chatError,
    canSendMessage,
    recordMessageSent,
    addOptimisticMessage,
    confirmMessage,
    failMessage,
    updateMessage,
    removeMessage,
    setSending,
    setError,
  } = useChatStore(useShallow((s) => ({
    messages: s.messages,
    isSending: s.isSending,
    error: s.error,
    canSendMessage: s.canSendMessage,
    recordMessageSent: s.recordMessageSent,
    addOptimisticMessage: s.addOptimisticMessage,
    confirmMessage: s.confirmMessage,
    failMessage: s.failMessage,
    updateMessage: s.updateMessage,
    removeMessage: s.removeMessage,
    setSending: s.setSending,
    setError: s.setError,
  })));
  const soundRef = React.useRef<Audio.Sound | null>(null);

  // An assistant message is empty while its first token is still in flight, and
  // that placeholder has no bubble of its own.
  const visibleMessages = React.useMemo(
    () => messages.filter((msg) => msg.role !== 'assistant' || msg.content.trim() !== ''),
    [messages],
  );

  // Opening the tab resumes whatever conversation is going: leaving the screen
  // is not leaving the chat, and only the app spending long enough in the
  // background retires one. Recording, which cannot survive the trip, is not.
  useFocusEffect(
    React.useCallback(() => {
      if (!isPremium) return;

      // Cleanup recording state
      setMessage('');
      setIsRecording(false);
      setRecordingDuration(0);
      
      // Stop any active recording
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch(console.error);
        recordingRef.current = null;
      }
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }

      // The tab opens on the greeting, not in the composer: a field left focused
      // when the tab was last left would raise the keyboard again and hold the
      // scroll down at the input. An empty chat also goes back to the top so the
      // hologram and the prompt chips are what shows.
      inputRef.current?.blur();
      Keyboard.dismiss();
      if (useChatStore.getState().messages.length === 0) {
        resetToTop();
      }

      return () => {
        // Leaving with the keyboard up is what makes the tab come back in
        // typing mode, so the field never keeps focus across a tab switch.
        inputRef.current?.blur();
        Keyboard.dismiss();
      };
    }, [isPremium, resetToTop])
  );

  // Holo's spoken replies have to be audible with the ringer off, and nothing on
  // the playback path sets that itself, so the mode is configured on mount.
  //
  // Recording is deliberately not part of it. `allowsRecordingIOS` puts the
  // session in play-and-record, which makes iOS ask for the microphone — on a
  // screen the user may only ever read. The mic press handler below turns it on
  // and asks, at the moment it is used.
  React.useEffect(() => {
    if (!isPremium) return;
    (async () => {
      try {
        if (Audio && Audio.setAudioModeAsync) {
          await Audio.setAudioModeAsync({
            allowsRecordingIOS: false,
            playsInSilentModeIOS: true,
          });
        }
      } catch (error) {
        console.error('Error configuring audio playback mode:', error);
      }
    })();
    
    return () => {
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch(console.error);
      }
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(console.error);
      }
    };
  }, [isPremium]);

  // Auto-scroll to bottom when new messages arrive
  React.useEffect(() => {
    if (!premiumChat) return;
    if (messages.length === 0) return;
    const timer = setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 100);
    // A conversation retired inside this window is gone before the scroll lands,
    // which would send an empty greeting to the end of content that no longer
    // exists.
    return () => clearTimeout(timer);
  }, [premiumChat, messages]);

  // A session retired for idling empties the transcript from an AppState
  // listener, with this screen still mounted and still focused — coming back to
  // the app is not a navigation event, so the focus effect above never runs. The
  // ScrollView keeps the offset it was given at the bottom of the conversation
  // that just went away, and the greeting, which is always-present content above
  // the messages, ends up off the top of the screen.
  const previousMessageCountRef = React.useRef(messages.length);
  React.useEffect(() => {
    const previousCount = previousMessageCountRef.current;
    previousMessageCountRef.current = messages.length;
    if (!premiumChat) return;
    if (messages.length === 0 && previousCount > 0) {
      resetToTop();
    }
  }, [premiumChat, messages.length, resetToTop]);

  // Declared above the premium gate below, not next to the handler it wraps.
  // `planId` starts at its persisted value and is re-read from the server on
  // every sign-in, so a premium render can be followed by a free one; hooks
  // placed after that gate would then not run at all and React would abort the
  // tree with "Rendered fewer hooks than expected".
  const planModeSelectRef = React.useRef<
    ((choiceMessageId: string, mode: PlanBuildMode) => Promise<boolean>) | null
  >(null);
  // Every bubble in the transcript takes this as a prop, and MessageBubble is
  // memoized, so it has to keep the same identity across renders — a fresh
  // closure here would re-render the whole conversation on every keystroke.
  const handlePlanModeSelect = React.useCallback(
    (choiceMessageId: string, mode: PlanBuildMode): Promise<boolean> =>
      planModeSelectRef.current?.(choiceMessageId, mode) ?? Promise.resolve(false),
    []
  );

  // Quick-action chips under every answer. Same ref trick as above: the runner
  // must keep one identity for the memoized bubbles, and sendChatMessage is
  // defined further down.
  const sendChatMessageRef = React.useRef<((text: string) => Promise<void>) | null>(null);
  const sendQuickReply = React.useCallback(
    (text: string) => sendChatMessageRef.current?.(text) ?? Promise.resolve(),
    []
  );
  const runQuickAction = useHoloQuickActionRunner({ send: sendQuickReply });

  // Chat v2 (mockups docs/mockups/chat, 9 Oct) — everything below renders only
  // while `chat_topics` is on. Hooks stay unconditional so the free render that
  // can follow a premium one keeps the same hook order.
  const v2 = React.useMemo(() => chatV2Palette(colors), [colors]);
  const topicFacts = useTopicFacts();
  const profile = useUserStore((s) => s.profile);
  const greeting = React.useMemo(() => {
    const part = greetingPart(new Date().getHours());
    const name = (profile?.fullName ?? '').trim().split(/\s+/)[0];
    return name && name !== 'User' ? t(`holoChatV2.greeting.${part}`, { name }) : t('holoTopics.hero.title');
  }, [profile?.fullName, t]);
  // The newest answer's follow-ups, shown once above the composer (no chip row under every bubble).
  const lastAnswer = React.useMemo(
    () => [...visibleMessages].reverse().find((m) => m.role === 'assistant' && !m.pending) ?? null,
    [visibleMessages]
  );
  const followUps = React.useMemo<HoloQuickAction[]>(
    () => (chatTopics && lastAnswer ? deriveQuickActions({ message: lastAnswer, scope: 'main', isLast: true, t }) : []),
    [chatTopics, lastAnswer, t]
  );
  const renderLegacyCard = React.useCallback(
    (message: ChatV2Message) =>
      renderLegacyChatCard(message, { isLight, holoTextColor: isLight ? '#0D3B3C' : '#FFFFFF', onPlanModeSelect: handlePlanModeSelect }),
    [isLight, handlePlanModeSelect]
  );
  // The composer's camera: a photo attached to the next question, not the
  // photo-meal flow (that is reached from the card Holo answers with).
  const photo = useChatPhotoAttachment();

  // Free users are routed to HoloFreeChatScreen by HoloScreen above, before
  // any of this component's hooks run. The guard stays as a safety net for a
  // plan that downgrades while this tab is mounted.
  if (!premiumChat) {
    return <HoloFreeChatScreen />;
  }


  const playTTSAudio = async (text: string) => {
    // STRICT PREMIUM CHECK: Voice Mode is Premium-only
    if (!isPremium || !voiceModeEnabled) {
      console.log('[Voice Mode] Disabled - Premium required');
      return;
    }

    try {
      if (!session?.access_token) {
        console.warn('[Voice Mode] No session token');
        return;
      }
      
      // Check if Audio is available
      if (!Audio || !Audio.Sound || !Audio.Sound.createAsync) {
        console.warn('[Voice Mode] Audio not available, skipping TTS playback');
        return;
      }
      
      const voice = getVoice();
      const personality = useHoloStore.getState().personality;
      
      // Stop any currently playing audio
      if (soundRef.current) {
        try {
          await soundRef.current.stopAsync();
          await soundRef.current.unloadAsync();
        } catch (e) {
          console.warn('[Voice Mode] Error stopping previous audio:', e);
        }
        soundRef.current = null;
      }
      
      setIsPlayingAudio(true);
      setAnimationState('talking');
      
      // Request TTS audio from backend with emotion/personality
      const response = await apiClient.post<{ 
        audio: string;
        engine?: string;
        fallbackUsed?: boolean;
      }>(
        '/api/voice/tts',
        { 
          text, 
          voice,
          personality, // Backend will map personality to emotion
        },
        session.access_token
      );
      
      if (response.success && response.data?.audio) {
        // Convert base64 to audio file
        const audioUri = `${FileSystem.cacheDirectory}holo_tts_${Date.now()}.mp3`;
        await FileSystem.writeAsStringAsync(audioUri, response.data.audio, {
          encoding: FileSystem.EncodingType.Base64,
        });
        
        // Play audio
        const { sound } = await Audio.Sound.createAsync(
          { uri: audioUri },
          { shouldPlay: true }
        );
        
        soundRef.current = sound;
        
        // Wait for playback to finish with proper cleanup
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => {
            console.warn('[Voice Mode] Playback timeout');
            resolve();
          }, 60000); // 60 second timeout
          
          sound.setOnPlaybackStatusUpdate((status) => {
            if (status.isLoaded && status.didJustFinish) {
              clearTimeout(timeout);
              resolve();
            }
          });
        });
        
        // Cleanup
        try {
          await sound.unloadAsync();
        } catch (e) {
          console.warn('[Voice Mode] Error unloading sound:', e);
        }
        soundRef.current = null;
        
        // Delete temporary file
        await FileSystem.deleteAsync(audioUri, { idempotent: true }).catch(() => {});
      } else if (response.code === 'PREMIUM_REQUIRED' || response.upgradeRequired) {
        // Premium required - show upgrade message
        holoAlert(
          t('alerts.voiceModePremium', 'Voice Mode - Premium Required'),
          t('alerts.voiceModePremiumMessage', 'Voice Mode is a Premium-only feature that provides high-quality text-to-speech with emotional expression. Please upgrade to Premium to access this feature.'),
          [{ text: t('alerts.ok', 'OK') }]
        );
      }
    } catch (error: any) {
      console.error('[Voice Mode] Error playing TTS audio:', error);
      
      // Check if it's a premium requirement error
      if (error.message?.includes('Premium') || error.message?.includes('upgrade')) {
        holoAlert(
          t('alerts.voiceModePremium', 'Voice Mode - Premium Required'),
          t('alerts.voiceModePremiumShort', 'Voice Mode is available only in Premium. Please upgrade to access high-quality TTS.'),
          [{ text: t('alerts.ok', 'OK') }]
        );
      }
    } finally {
      setIsPlayingAudio(false);
      setAnimationState('idle');
    }
  };

  const handleVoiceModeToggle = () => {
    // Check premium status
    if (!isPremium) {
      holoAlert(
        t('alerts.voiceModePremium', 'Voice Mode - Premium Required'),
        t('alerts.voiceModeInfo', 'Voice Mode is a Premium-only feature that provides:\n\n• High-quality neural TTS (ElevenLabs)\n• Emotional voice expression\n• Natural, synchronized animations\n• Step-by-step recipe reading\n\nUpgrade to Premium to unlock Voice Mode.'),
        [
          { text: t('alerts.cancel', 'Cancel'), style: 'cancel' },
          { 
            text: t('alerts.learnMore', 'Learn More'), 
            onPress: () => {
              // Navigate to premium upgrade screen or show upgrade modal
              // For now, just show an alert
              holoAlert(t('alerts.premiumFeatures', 'Premium Features'), t('alerts.premiumUpgradeMessage', 'Upgrade to Premium to unlock Voice Mode and other advanced features.'));
            }
          }
        ]
      );
      return;
    }

    // Toggle voice mode for Premium users
    setVoiceModeEnabled(!voiceModeEnabled);
  };

  const sendChatMessage = async (
    messageText: string,
    options?: {
      /**
       * How a requested meal plan should be built. Set when this send answers
       * the plan-mode question rather than being something the user typed.
       */
      planMode?: PlanBuildMode;
      /**
       * Holo's opening line, shown in place of echoing the request as a user
       * bubble. Used by the plan-mode buttons: the request is already on screen,
       * and what the user needs to see is that their choice was taken.
       */
      holoPrelude?: string;
    }
  ) => {
    // A photo waiting in the composer goes with this send; a button-driven
    // resend (plan mode) never takes it. With no text the photo goes with
    // Holo's standing question, and the bubble shows only the picture.
    const typed = messageText.trim();
    const attached = options?.planMode ? null : photo.attachment;
    if ((!typed && !attached) || isSending) return;

    const displayText = typed || t('holoChatV2.photo.defaultQuestion');
    const prelude = options?.holoPrelude?.trim();
    const photoMeta = attached ? { image_uri: attached.uri } : undefined;

    // A staple sentence ("I always have salt at home", 13 Oct) is answered on
    // the device, the way the free chat answers it: the answer is a Product
    // rule, the card opens its editor, and no model is asked. A photo or a plan
    // rebuild is never one of these.
    if (typed && !attached && !options?.planMode) {
      const staple = resolveAlwaysHaveIntent(typed);
      if (staple) {
        const userTempId = addOptimisticMessage(typed, 'user');
        updateMessage(userTempId, { pending: false });
        const holoTempId = addOptimisticMessage(alwaysHaveSentence(staple.productKey, staple.name, t), 'assistant');
        updateMessage(holoTempId, {
          pending: false,
          deterministic: true,
          metadata: staple.name ? { type: 'product_rule', data: { productKey: staple.productKey, name: staple.name } } : undefined,
        });
        return;
      }
    }

    // Check for "read aloud" command
    const lowerMessage = messageText.trim().toLowerCase();
    const isReadAloudCommand = lowerMessage.includes('read') && 
      (lowerMessage.includes('aloud') || lowerMessage.includes('out loud') || lowerMessage.includes('voice'));
    
    // If it's a read aloud command, find the last assistant message and read it
    if (isReadAloudCommand && messages.length > 0) {
      const lastAssistantMessage = [...messages].reverse().find(msg => msg.role === 'assistant');
      if (lastAssistantMessage) {
        if (!isPremium) {
          holoAlert(
            t('alerts.voiceModePremium', 'Voice Mode - Premium Required'),
            t('alerts.voiceModePremiumShort', 'Voice Mode is available only in Premium. Please upgrade to access high-quality TTS.'),
            [{ text: t('alerts.ok', 'OK') }]
          );
          return;
        }
        if (!voiceModeEnabled) {
          holoAlert(
            t('alerts.voiceModeDisabled', 'Voice Mode Disabled'),
            t('alerts.voiceModeDisabledMessage', 'Please enable Voice Mode to hear responses.'),
            [{ text: t('alerts.ok', 'OK') }]
          );
          return;
        }
        await playTTSAudio(lastAssistantMessage.content);
        return;
      } else {
        holoAlert(
          t('alerts.noMessageToRead', 'No Message to Read'),
          t('alerts.noMessageToReadMessage', 'There are no previous messages to read aloud.'),
          [{ text: t('alerts.ok', 'OK') }]
        );
        return;
      }
    }
    
    // Check rate limits
    const rateLimitCheck = canSendMessage();
    if (!rateLimitCheck.allowed) {
      holoAlert(
        t('alerts.rateLimit', 'Rate Limit'),
        rateLimitCheck.reason || t('alerts.rateLimitMessage', 'Please wait before sending another message.')
      );
      return;
    }

    // Stop any currently playing audio when sending a new message
    if (soundRef.current && isPlayingAudio) {
      try {
        await soundRef.current.stopAsync();
        await soundRef.current.unloadAsync();
        soundRef.current = null;
        setIsPlayingAudio(false);
        setAnimationState('idle');
      } catch (e) {
        console.warn('[Voice Mode] Error stopping audio on new message:', e);
      }
    }

    // Add optimistic user message (bubble shows only what the user typed). A
    // send driven by a button has no new user message: the request it answers is
    // already in the transcript, so Holo's line takes the place of the echo.
    const tempId = prelude ? null : addOptimisticMessage(typed, 'user');
    if (tempId && photoMeta) updateMessage(tempId, { metadata: photoMeta });
    if (prelude) {
      const preludeId = addOptimisticMessage(prelude, 'assistant');
      // Said and done — this line is not waiting on the server, so it must not
      // sit there wearing the streaming state.
      updateMessage(preludeId, { pending: false });
    }
    setSending(true);
    setAnimationState('thinking');
    recordMessageSent();

    // Add temporary assistant message for streaming
    const assistantTempId = addOptimisticMessage('', 'assistant');
    let streamedContent = '';

    try {
      let uploaded: { path: string } | null = null;
      if (attached) {
        uploaded = await photo.upload();
        if (!uploaded) {
          // Told why already; the photo stays in the composer for a retry.
          if (tempId) removeMessage(tempId);
          removeMessage(assistantTempId);
          setMessage(typed);
          setSending(false);
          setAnimationState('idle');
          return;
        }
        photo.clear();
      }
      const response = await chatService.sendMessage(
        {
          message: displayText,
          personality,
          screenContext: {
            screen: 'holo',
          },
          planMode: options?.planMode,
          photo: uploaded ?? undefined,
        },
        // Streaming callback
        (chunk: string) => {
          streamedContent += chunk;
          // Update the assistant message with streamed content
          updateMessage(assistantTempId, {
            content: streamedContent,
            pending: false,
          });
          
          // Change animation to talking when first chunk arrives
          if (streamedContent.length > 0 && animationState === 'thinking') {
            setAnimationState('idle');
          }
        }
      );

      // Confirm user message — keep the visible bubble as the user's own text,
      // not the context-augmented payload that was sent to the AI.
      if (tempId) confirmMessage(tempId, { ...response.message, content: typed, metadata: { ...response.message.metadata, ...photoMeta } });
      
      // Confirm assistant message with final content (the photo rides along so
      // the card can open the result screen with the same picture).
      confirmMessage(
        assistantTempId,
        photoMeta ? { ...response.assistantMessage, metadata: { ...response.assistantMessage.metadata, ...photoMeta } } : response.assistantMessage
      );
      
      setAnimationState('idle');
      setError(null);

      // Holo added a product to the fridge on the server. Pull the new row into
      // the local store, then surface the same premium confirmation card +
      // Home highlights the other add methods use (so it's clear where it went).
      if (response.action?.type === 'pantry_add' && user?.id) {
        try {
          await useInventoryStore.getState().fetchItems(user.id);
          const payload = (response.action.payload || {}) as Record<string, unknown>;
          const itemId = payload.itemId as string | undefined;
          const row = itemId
            ? useInventoryStore.getState().items.find((i) => i.id === itemId)
            : undefined;
          if (row) {
            const justAdded: JustAddedItem = {
              itemId: row.id,
              name: row.name,
              emoji: row.emoji ?? null,
              category: row.category,
              location: row.location,
              sectionKey: resolveSectionKey(row.category, row.location),
              addedQuantity: row.quantity,
              previousQuantity: 0,
              merged: false,
            };
            useJustAddedStore.getState().noteHighlight(justAdded);
            useJustAddedStore.getState().confirm([justAdded]);
          }
        } catch {
          // Non-fatal: the chat reply already confirms the add in text.
        }
      }
      
      // Play TTS audio for Holo's response if Voice Mode is enabled (Premium only)
      if (voiceModeEnabled && isPremium) {
        // Use setTimeout to avoid blocking the UI update
        setTimeout(() => {
          playTTSAudio(response.assistantMessage.content).catch((err) => {
            console.error('[Voice Mode] Error in background TTS:', err);
          });
        }, 100);
      }
    } catch (error: any) {
      console.error('Error sending message:', error);
      if (tempId) failMessage(tempId, error.message || t('holo.alerts.sendFailed'));
      else setError(error.message || t('holo.alerts.sendFailed'));
      
      // Remove failed assistant message
      removeMessage(assistantTempId);
      
      setAnimationState('idle');
      
      // Show error alert for non-fallback errors
      if (!error.message?.includes('fallback')) {
        holoAlert(
          t('holo.alerts.errorTitle', 'Error'),
          error.message || t('alerts.failedToSendMessage', 'Failed to send message. Please try again.')
        );
      }
    } finally {
      setSending(false);
    }
  };

  const handleSendMessage = async () => {
    const currentMessage = message.trim();
    if (!currentMessage && !photo.attachment) return;
    
    setMessage('');
    await sendChatMessage(currentMessage);
  };

  /**
   * Build the plan the way the tapped button says.
   *
   * The request itself is not repeated: it is the message the question was
   * asked about, found by walking back from the question rather than taking the
   * last thing typed, so a user who kept talking while the buttons sat there
   * still gets a plan for what they actually asked for.
   */
  const planModeSelect = async (
    choiceMessageId: string,
    mode: PlanBuildMode
  ): Promise<boolean> => {
    const { messages: transcript, isSending: busy } = useChatStore.getState();
    // Read fresh rather than from this render: the tap may land a while after
    // the buttons were drawn, and a send that is refused has to be reported so
    // the buttons come back rather than dimming for nothing.
    if (busy) return false;

    const askedAt = transcript.findIndex(
      (msg) => msg.id === choiceMessageId || msg.temp_id === choiceMessageId
    );
    if (askedAt < 0) return false;

    const request = transcript
      .slice(0, askedAt)
      .reverse()
      .find((msg) => msg.role === 'user' && msg.content.trim().length > 0);
    if (!request) return false;

    await sendChatMessage(request.content, {
      planMode: mode,
      holoPrelude: t(`holo.planMode.building.${mode}`),
    });
    return true;
  };

  planModeSelectRef.current = planModeSelect;
  sendChatMessageRef.current = (text) => sendChatMessage(text);

  const handlePromptPress = (prompt: string) => {
    if (isSending) return;
    setMessage('');
    sendChatMessage(prompt);
  };

  const handleOpenHistory = () => {
    navigation.navigate('HoloChatHistory');
  };

  /**
   * Throw this conversation away for good.
   *
   * A trash icon has to mean gone, so the stored conversation goes with the
   * transcript on screen — leaving it in the history list would make the button
   * look broken. A chat that was never answered has nothing stored yet, so it
   * just clears.
   */
  const handleDeleteCurrentChat = () => {
    holoAlert(
      t('holo.history.deleteTitle'),
      t('holo.history.deleteMessage'),
      [
        { text: t('holo.history.cancel'), style: 'cancel' },
        {
          text: t('holo.history.delete'),
          style: 'destructive',
          onPress: async () => {
            const stored = useChatStore.getState().currentConversationId;
            if (!stored) {
              useChatStore.getState().startNewChat();
              return;
            }
            try {
              // Deleting the open conversation resets the screen from inside
              // chatService, so there is nothing to clear here on success.
              const deleted = await chatService.deleteConversation(stored);
              if (!deleted) {
                holoAlert(t('holo.history.deleteFailedTitle'), t('holo.history.deleteFailed'));
              }
            } catch {
              holoAlert(t('holo.history.deleteFailedTitle'), t('holo.history.deleteFailed'));
            }
          },
        },
      ],
      { cancelable: true }
    );
  };

  const startRecording = async () => {
    try {
      // Check if Audio is available
      if (!Audio || !Audio.Recording || !Audio.Recording.createAsync) {
        holoAlert(
          t('holo.alerts.errorTitle', 'Error'),
          t('alerts.voiceNotAvailablePlatform', 'Voice recording is not available on this platform. Please type your message instead.')
        );
        return;
      }

      // Request permissions if not already granted
      const { status } = await Audio.requestPermissionsAsync();
      if (status !== 'granted') {
        holoAlert(
          t('holo.alerts.permissionTitle', 'Permission Required'),
          t('holo.alerts.microphonePermission', 'Microphone permission is required to record voice messages.')
        );
        return;
      }

      // Configure audio mode
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      // Start recording
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      
      recordingRef.current = recording;
      setIsRecording(true);
      setRecordingDuration(0);
      startListening();
      
      // Start timer for recording duration
      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);
    } catch (error: any) {
      console.error('Error starting recording:', error);
      holoAlert(
        t('holo.alerts.errorTitle', 'Error'),
        error.message || t('holo.alerts.recordingFailed', 'Failed to start recording. Please try again.')
      );
      setIsRecording(false);
      stopListening();
    }
  };

  const stopRecording = async () => {
    let recordingUri: string | null = null;
    
    try {
      if (!recordingRef.current) return;

      // Stop timer
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }

      // Stop recording
      await recordingRef.current.stopAndUnloadAsync();
      recordingUri = recordingRef.current.getURI();
      setIsRecording(false);
      stopListening();
      setRecordingDuration(0);
      recordingRef.current = null;

      if (!recordingUri) {
        throw new Error('No recording URI available');
      }

      // Send to backend for transcription
      if (!session) {
        holoAlert(
          t('holo.alerts.errorTitle', 'Error'),
          t('holo.alerts.authRequired', 'Please log in to use voice recording.')
        );
        return;
      }

      // Check backend health before attempting to send audio
      setSending(true);
      setAnimationState('thinking');

      const isBackendHealthy = await apiClient.checkHealth();
      if (!isBackendHealthy) {
        throw new Error(
          'Backend server is not available. Please ensure the backend server is running.\n\n' +
          'To start the backend:\n' +
          'cd backend && npm run dev'
        );
      }

      // Convert audio to base64
      const base64Audio = await FileSystem.readAsStringAsync(recordingUri, {
        encoding: 'base64',
      });

      // Get selected language for STT
      const { language: appLanguage } = useLanguageStore.getState();

      const response = await apiClient.post<{ text: string }>(
        '/api/voice/stt',
        { audio: base64Audio, language: appLanguage },
        session.access_token,
        undefined,
        { userAction: true }
      );

      // A successful call that carries no transcript is silence, not a failure:
      // the service answers 200 with an empty string when a provider heard
      // nothing. Emptiness is therefore checked inside the success branch, so
      // that a request which actually failed still reports as a failure.
      if (response.success) {
        const transcribedText = response.data?.text?.trim() ?? '';
        if (transcribedText) {
          setMessage('');
          await sendChatMessage(transcribedText);
        } else {
          holoAlert(
            t('holo.alerts.errorTitle', 'Error'),
            t('holo.alerts.noSpeechDetected', 'No speech detected. Please try again.')
          );
        }
      } else {
        throw toLimitAwareError(
          response,
          t('holo.alerts.transcriptionFailed', 'Failed to transcribe audio. Please try again.')
        );
      }
    } catch (error: any) {
      console.error('Error stopping recording:', error);

      // If the recorder timed out stopping, continue gracefully without alerting.
      // A refusal is already on screen as a translated toast, and the server's
      // own message is English, so it must not be alerted on top.
      const timedOut = error?.message?.toLowerCase?.().includes('request timed out');
      if (!timedOut && !isLimitRefusedError(error)) {
        // Provide more helpful error messages
        let errorMessage = error.message || t('holo.alerts.transcriptionFailed', 'Failed to transcribe audio. Please try again.');
        
        // Check if it's a network/connection error
        if (error.message?.includes('Network request failed') || 
            error.message?.includes('Unable to connect') ||
            error.message?.includes('Backend server is not available')) {
          errorMessage = error.message;
        }
        
        holoAlert(
          t('holo.alerts.errorTitle', 'Error'),
          errorMessage
        );
      }
      setAnimationState('idle');
    } finally {
      setSending(false);
      
      // Clean up recording file
      if (recordingUri) {
        FileSystem.deleteAsync(recordingUri, { idempotent: true }).catch(console.error);
      }
      if (recordingRef.current) {
        const uri = recordingRef.current.getURI();
        if (uri) {
          FileSystem.deleteAsync(uri, { idempotent: true }).catch(console.error);
        }
        recordingRef.current = null;
      }
    }
  };

  const handleVoicePress = async () => {
    if (isRecording) {
      await stopRecording();
    } else {
      await startRecording();
    }
  };

  const handlePlaceholderPress = () => {
    // An empty chat keeps its greeting: the field is focused and the keyboard
    // handler lifts the composer into view by itself, so there is no reason to
    // scroll the hologram and the prompt chips off the top to reach it.
    if (messages.length === 0) {
      inputRef.current?.focus();
      return;
    }
    // Scroll to input button and focus it
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
      setTimeout(() => {
        inputRef.current?.focus();
      }, 300);
    }, 100);
  };

  return (
      <AnimatedTabScreen>
        <ScreenBackground variant="hero">
          <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <KeyboardAwareScrollView
              ref={scrollViewRef}
              // Keyboard avoidance is handled by `useComposerAboveKeyboard`: the
              // library's own left the composer 116pt under the keyboard here.
              enabled={false}
              contentContainerStyle={styles.content}
              showsVerticalScrollIndicator={false}
              bounces={Platform.OS === 'ios'}
              overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
              scrollEnabled={true}
              nestedScrollEnabled={true}
              onScroll={handleScroll}
              {...scrollPhaseProps}
              scrollEventThrottle={16}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
      <View style={styles.header}>
            <View style={styles.headerLeft}>
              {/* F1 (17 Nov): the hub has no page title, only the hero; the
                  label stays for screen readers. */}
              {chatTopics ? (
                <Text accessibilityRole="header" style={styles.srOnly}>
                  {t('holo.title')}
                </Text>
              ) : (
              <View>
              <Text style={[styles.kicker, { color: colors.mintTeal }]}>
                {t('holo.kicker')}
              </Text>
        <Text style={[styles.title, { color: colors.text }]}>
          {t('holo.title')}
        </Text>
              </View>
              )}
            </View>
            <View style={styles.headerRight}>
              {/* Always available: past conversations are reachable even from
                  an empty chat, which is what the tab always opens on. */}
              <TouchableOpacity
                style={chatTopics ? [styles.headerButtonV2, { backgroundColor: v2.surface, borderColor: v2.surfaceBorder }] : [styles.clearButton, { backgroundColor: accentSurface }]}
                onPress={handleOpenHistory}
                accessibilityRole="button"
                accessibilityLabel={t('holo.history.title')}
                testID="holo-history"
              >
                <Ionicons name="time-outline" size={chatTopics ? 20 : 18} color={chatTopics ? colors.text : colors.deepTurquoise} />
                <TourAnchor id="chat.history" />
              </TouchableOpacity>
              {messages.length > 0 && (
                <TouchableOpacity
                  style={chatTopics ? [styles.headerButtonV2, { backgroundColor: v2.surface, borderColor: v2.surfaceBorder }] : [styles.clearButton, { backgroundColor: accentSurface }]}
                  onPress={handleDeleteCurrentChat}
                  accessibilityRole="button"
                  accessibilityLabel={t('holo.history.delete')}
                >
                  <Ionicons name="trash-outline" size={chatTopics ? 20 : 18} color={chatTopics ? colors.text : colors.deepTurquoise} />
                </TouchableOpacity>
              )}
            </View>
      </View>

          {chatTopics ? (
            <View style={styles.heroCardV2} testID="holo-hero-v2">
              <HoloDisc size={120} animated animationState={animationState} glow imageSource={winterHolo} />
              <Text style={[styles.heroTitleV2, { color: colors.text }]}>{greeting}</Text>
              <TouchableOpacity onPress={handlePlaceholderPress} activeOpacity={0.7}>
                <Text style={[styles.heroSubtitleV2, { color: v2.muted }]}>{t('holoTopics.hero.subtitle')}</Text>
              </TouchableOpacity>
            </View>
          ) : (
          <Card style={styles.heroCard} padding={spacing['3xl']}>
            <View
              style={[
                styles.avatarRing,
                { backgroundColor: accentSurface, borderColor: accentSurface },
              ]}
            >
              <HoloHologram
                size={140}
                intensity={1.0}
                interactive={true}
                animationState={animationState}
                imageSource={winterHolo}
              />
            </View>
            <Text style={[styles.heroTitle, { color: colors.text }]}>
            {t('holo.welcome')}
          </Text>
            <TouchableOpacity
              onPress={handlePlaceholderPress}
              activeOpacity={0.7}
            >
              <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]}>
                {t('holo.placeholder')}
              </Text>
            </TouchableOpacity>
        </Card>
          )}

          {messages.length === 0 && chatTopics && (
            <TopicGrid onOpen={(topic) => navigation.navigate('HoloTopicChat', { topic })} facts={topicFacts} tourAnchorId="chat.topics" onTrainings={() => navigation.navigate('Trainings')} />
          )}

          {messages.length === 0 && !chatTopics && (
            <View style={styles.promptGrid}>
              {[PROMPT_KEYS.slice(0, 2), PROMPT_KEYS.slice(2, 4)].map((row, rowIdx) => (
                <View key={rowIdx} style={styles.promptGridRow}>
                  {row.map((key) => {
                    const prompt = t(`holo.prompts.${key}`);
                    return (
                      <View key={key} style={styles.promptChipWrapper}>
                        <TouchableOpacity
                          style={[
                            styles.promptChip,
                            { backgroundColor: chipSurface },
                          ]}
                          onPress={() => handlePromptPress(prompt)}
                        >
                          <Text
                            style={[styles.promptText, { color: '#FFFFFF' }]}
                            numberOfLines={3}
                          >
                            {prompt}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          )}

          {chatTopics && messages.length > 0 && (
            <View style={styles.transcriptV2} testID="holo-transcript-v2">
              {visibleMessages.map((msg) => (
                <MessageBubbleV2
                  key={msg.id}
                  message={msg}
                  onQuickAction={runQuickAction}
                  onSend={sendQuickReply}
                  renderLegacyCard={renderLegacyCard}
                />
              ))}
              {isSending && <MessageBubbleV2 message={{ id: 'sending', role: 'assistant', content: '', pending: true }} testID="holo-typing" />}
            </View>
          )}

          {chatTopics ? null : (
          <Card style={styles.chatCard} padding={spacing['2xl']}>
            {/* No history spinner any more: the chat opens empty rather than
                fetching a transcript, and an opened past conversation arrives
                already loaded from the history screen. */}
            {messages.length === 0 ? (
              <View style={styles.emptyContainer}>
                <Ionicons name="chatbubbles-outline" size={48} color={colors.textSecondary} />
                <View style={styles.emptyTitleContainer}>
                  <FitText 
                    style={[styles.emptyText, { color: colors.text }]}
                    numberOfLines={2}
                    textBreakStrategy="simple"
                  >
                    {t('holo.states.emptyTitle')}
                  </FitText>
                </View>
                <Text style={[styles.emptySubtext, { color: colors.textSecondary, opacity: 0.8 }]}>
                  {t('holo.states.emptySubtitle')}
                </Text>
              </View>
            ) : (
              <View style={styles.messagesContainer}>
                {visibleMessages
                  .map((msg, index) => (
                    <MessageBubble
                      key={msg.id}
                      message={msg}
                      holoBubbleColor={holoBubbleColor}
                      userBubbleColor={userBubbleColor}
                      textColor={colors.text}
                      isLight={isLight}
                      index={index}
                      onPlanModeSelect={handlePlanModeSelect}
                      onQuickAction={runQuickAction}
                      isLast={index === visibleMessages.length - 1}
                    />
                  ))}
                {isSending && (
                  <View
                    style={[
                      styles.messageBubble,
                      styles.holoBubble,
                      {
                        ...getEnhancedShadow(),
                        ...getChatBubbleStyle(isLight),
                      },
                    ]}
                  >
                    <ThinkingDots color={isLight ? '#0D3B3C' : '#FFFFFF'} />
                  </View>
                )}
              </View>
            )}
          </Card>
          )}

          {/* Scrollable input button - always visible in the same place */}
          <View
            ref={(node) => {
              (composerRef as React.MutableRefObject<View | null>).current = node;
            }}
            onLayout={onComposerLayout}
            collapsable={false}
          >
          {chatTopics ? (
            <View style={styles.composerV2}>
              {followUps.length > 0 && !isSending ? (
                <FollowUpChips
                  chips={followUps.map((a) => ({ id: a.id, label: a.label }))}
                  onPress={(chip) => {
                    const action = followUps.find((a) => a.id === chip.id);
                    if (action) void runQuickAction(action);
                  }}
                />
              ) : null}
              <ChatComposerV2
                value={message}
                onChangeText={setMessage}
                onSend={handleSendMessage}
                placeholder={t('holoTopics.composer')}
                inputRef={inputRef}
                isSending={isSending}
                sendDisabled={(!message.trim() && !photo.attachment) || isSending}
                isRecording={isRecording}
                recordingDuration={recordingDuration}
                onVoicePress={handleVoicePress}
                onCameraPress={photo.pick}
                attachment={photo.attachment ? { uri: photo.attachment.uri, onRemove: photo.clear } : null}
                tourAnchorId="chat.input"
                testID="holo-composer"
              />
            </View>
          ) : (
          <HoloChatComposer
            value={message}
            onChangeText={setMessage}
            onSend={handleSendMessage}
            placeholder={t('holo.placeholder')}
            inputRef={inputRef}
            isSending={isSending}
            sendDisabled={!message.trim() || isSending}
            isRecording={isRecording}
            recordingDuration={recordingDuration}
            onVoicePress={handleVoicePress}
            tourAnchorId="chat.input"
          />
          )}
          </View>

          {/* Scroll range for the lift above the keyboard; 0 while it is closed,
              so nothing moves until the keyboard is actually up. */}
          {keyboardSpacerHeight > 0 && <View style={{ height: keyboardSpacerHeight }} />}

        </KeyboardAwareScrollView>
          </SafeAreaView>
      </ScreenBackground>
    </AnimatedTabScreen>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    // SafeAreaView already handles the device inset, so only small breathing room is needed.
    paddingTop: spacing.md,
    paddingBottom: spacing['4xl'],
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing['2xl'],
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  clearButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachmentBlock: {
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  attachmentHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  attachmentHintAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  attachmentHintText: {
    ...textStyles.caption,
    fontSize: 13,
    flex: 1,
  },
  attachmentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  attachmentThumb: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(50, 192, 181, 0.08)',
  },
  attachmentInfo: {
    flex: 1,
    minWidth: 0,
  },
  attachmentLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  attachmentTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 1,
  },
  attachmentRemove: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceModeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.xs,
  },
  kicker: {
    ...textStyles.caption,
    textTransform: 'uppercase',
    letterSpacing: 2.5,
    marginBottom: spacing.xs / 2,
    fontWeight: '600',
    opacity: 0.85,
  },
  title: {
    ...textStyles.h2,
    fontSize: 22,
  },
  // Chat v2 (chat_topics on): mockups docs/mockups/chat, 9 Oct.
  // Title stays at the shared tab-header scale (h2 22/600, as Recipes / Profile /
  // Shopping); the mockup's 28 pt is not used (9 Oct, one style across tabs).
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  // 40 pt like the Shopping filter button and the Profile header Holo.
  headerButtonV2: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // F1 (17 Nov): no card behind the hero, the glow is the frame.
  heroCardV2: {
    alignItems: 'center',
    paddingTop: spacing.xs,
    paddingBottom: spacing.xl,
    marginTop: -spacing.lg,
  },
  heroTitleV2: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '600',
    letterSpacing: -0.3,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  heroSubtitleV2: {
    fontSize: 15,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 6,
  },
  transcriptV2: {
    width: '100%',
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
  },
  composerV2: {
    marginBottom: 100,
  },
  modeBadge: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
    borderRadius: 999,
  },
  modeText: {
    ...textStyles.caption,
    fontSize: 13,
    letterSpacing: 1,
  },
  heroCard: {
    marginBottom: spacing['2xl'],
    alignItems: 'center',
    borderRadius: 36,
  },
  avatarRing: {
    width: 160,
    height: 160,
    borderRadius: 80,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
    borderWidth: 1,
  },
  heroTitle: {
    ...textStyles.h2,
    fontSize: 22,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  heroSubtitle: {
    ...textStyles.body,
    fontSize: 14,
    textAlign: 'center',
    marginBottom: spacing.lg,
  },
  statusRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  } as any,
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    gap: spacing.xs,
  },
  statusText: {
    ...textStyles.caption,
    fontSize: 13,
    lineHeight: 16,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  promptGrid: {
    marginBottom: spacing['2xl'],
    gap: Platform.OS === 'android' ? spacing.xs : spacing.sm,
  },
  promptGridRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  promptChipWrapper: {
    flex: 1,
    minHeight: Platform.OS === 'android' ? 90 : 80,
  },
  promptChip: {
    flex: 1,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: Platform.OS === 'android' ? 'stretch' : 'center',
  },
  promptText: {
    fontSize: Platform.OS === 'android' ? 14.5 : 13,
    lineHeight: Platform.OS === 'android' ? 20 : 18,
    textAlign: 'center',
    fontWeight: '600',
    ...(Platform.OS === 'android' && {
      includeFontPadding: false,
      textAlignVertical: 'center',
    }),
  },
  chatCard: {
    borderRadius: 28,
    marginBottom: spacing['2xl'],
    minHeight: 200,
  },
  messagesContainer: {
    gap: spacing.base,
    width: '100%',
    paddingVertical: spacing.sm,
  },
  structuredMessageContainer: {
    width: '100%',
    marginTop: spacing.xs,
    marginBottom: spacing.md,
    alignSelf: 'flex-start',
  },
  structuredMessageStack: {
    gap: spacing.md,
  },
  messageBubble: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: 24,
    maxWidth: MESSAGE_BUBBLE_MAX_WIDTH,
    flexShrink: 1,
    overflow: 'hidden',
  },
  messageText: {
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: -0.2,
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  emptyContainer: {
    padding: spacing['2xl'],
    alignItems: 'center',
    gap: spacing.sm,
  },
  emptyTitleContainer: {
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  emptyText: {
    ...textStyles.h2,
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 28,
  },
  emptySubtext: {
    ...textStyles.body,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: spacing.xs,
    opacity: 0.9,
  },
  emptyInputContainer: {
    marginTop: spacing.lg,
    width: '100%',
  },
  scrollableInputWrapper: {
    marginBottom: 100,
    position: 'relative',
  },
  glowLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 999,
  },
  scrollableInputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    position: 'relative',
    zIndex: 1,
  },
  holoBubble: {
    alignSelf: 'flex-start',
  },
  userBubble: {
    alignSelf: 'flex-end',
  },
  fallbackCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  } as any,
  fallbackText: {
    ...textStyles.caption,
    fontSize: 13,
  },
  inputContainer: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingBottom: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: 'transparent',
  },
  inputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
  },
  inputIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: spacing.sm,
    minWidth: 40,
  },
  recordingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  recordingTime: {
    ...textStyles.caption,
    fontSize: 11,
    fontWeight: '600',
  },
  dotsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs / 1.5,
    paddingVertical: spacing.xs / 2,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  input: {
    flex: 1,
    fontSize: 15,
    minHeight: 20,
    maxHeight: 100,
    paddingVertical: 0,
    paddingHorizontal: spacing.sm,
  },
});

interface StatusPillProps {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}

const StatusPill: React.FC<StatusPillProps> = React.memo(({ label, icon, color }) => {
  const theme = useTheme();
  const isLight = theme.colors.scheme === 'light';
  const backgroundColor = isLight ? 'rgba(255, 255, 255, 0.6)' : 'rgba(0, 0, 0, 0.45)';

  return (
    <View style={[styles.statusPill, { backgroundColor }]}>
      <Ionicons name={icon} size={14} color={color} style={{ marginTop: 1 }} />
      <Text style={[styles.statusText, { color }]}>{label}</Text>
    </View>
  );
});

// Recipe Card for HOLO Chat structured responses
interface RecipeCardProps {
  recipe: {
    recipe_id?: string;
    image_url?: string;
    title: string;
    time_min: number;
    difficulty: string;
    servings?: number;
    calories?: number | null;
    calories_per_100g?: number | null;
    total_weight_g?: number | null;
    protein?: number | null;
    carbs?: number | null;
    fats?: number | null;
    why_this?: string;
    ingredients_have: string[];
    ingredients_need_to_buy: string[];
    steps_short: string[];
    tips?: string[];
  };
  isLight: boolean;
  holoTextColor: string;
}

const RecipeCard: React.FC<RecipeCardProps> = React.memo(({ recipe, isLight, holoTextColor }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const { lists, addItem, createList, fetchLists, fetchListItems, setCurrentList } = useShoppingListStore(useShallow((s) => ({
    lists: s.lists, addItem: s.addItem, createList: s.createList, fetchLists: s.fetchLists, fetchListItems: s.fetchListItems, setCurrentList: s.setCurrentList,
  })));
  const setCurrentRecipe = useRecipeStore((s) => s.setCurrentRecipe);
  const user = useAuthStore((s) => s.user);
  const { format } = useMeasurementSystem();
  const handleShoppingLimit = useShoppingLimitGate();

  const recipeImageUrl = React.useMemo(() => {
    if (!recipe.image_url) return null;
    return resolveImageUrl(recipe.image_url);
  }, [recipe.image_url]);

  // If the remote image fails to load, fall back to the Holo chef image
  const [remoteImageFailed, setRemoteImageFailed] = React.useState(false);
  React.useEffect(() => {
    setRemoteImageFailed(false);
  }, [recipeImageUrl]);

  // For AI-generated recipes without a DB image, show a deterministic Holo chef image
  const holoChefImageKey = recipe.recipe_id || recipe.title || 'default';
  const holoChefImage = React.useMemo(() => {
    return getHoloChefImage(holoChefImageKey);
  }, [holoChefImageKey]);

  // Translate ingredient names. The strings carry their amount ("Chickpeas (400 g)"),
  // which the product dictionary has no entry for, so translate the bare name and
  // put the amount back afterwards.
  const allIngredients = React.useMemo(() => [
    ...(recipe.ingredients_have || []),
    ...(recipe.ingredients_need_to_buy || []),
  ].map(ingredientName), [recipe.ingredients_have, recipe.ingredients_need_to_buy]);
  const { getTranslatedName } = useProductTranslation(allIngredients);
  const displayIngredient = React.useCallback((ingredient: string): string => {
    const { name, quantity, unit } = parseIngredientAmount(ingredient);
    const translated = getTranslatedName(name);
    if (!quantity) return translated;
    // The model writes amounts as raw converted floats ("Chicken (22.93 oz)"), so
    // the number goes through the app's canonical formatter rather than being
    // printed verbatim: it rounds, scales g↔kg, and localizes the unit label.
    const measured = format(quantity, unit || 'pcs');
    return `${translated} (${measured.displayValue} ${measured.displayUnit})`;
  }, [getTranslatedName, format]);
  
  // Card entrance animation
  const cardAnimatedStyle = useCardAnimation(0);
  
  // Button press animations
  const { buttonAnimatedStyle: button1AnimatedStyle, handlePressIn: handlePressIn1, handlePressOut: handlePressOut1 } = useButtonPressAnimation();
  const { buttonAnimatedStyle: button2AnimatedStyle, handlePressIn: handlePressIn2, handlePressOut: handlePressOut2 } = useButtonPressAnimation();

  const glassCardStyle = getChatCardStyle(isLight);
  const shadowStyle = getEnhancedShadow();
  const glassItemStyle = getGlassmorphicItemStyle(isLight);
  const glassButtonStyle = getGlassmorphicButtonStyle(isLight, true);
  const glassButtonSecondaryStyle = getGlassmorphicButtonStyle(isLight, false);
  
  const sectionBg = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.18)';
  const buttonBg = colors.deepTurquoise;

  // Defensive: ensure recipe and its arrays are valid
  if (!recipe || typeof recipe !== 'object') {
    return null;
  }
  
  // Normalize arrays with defaults
  const ingredientsHave = recipe.ingredients_have || [];
  const ingredientsNeedToBuy = recipe.ingredients_need_to_buy || [];
  const stepsShort = recipe.steps_short || [];
  const tips = recipe.tips || [];

  const handleCookNow = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // Convert Holo recipe card to full Recipe object
    const fullRecipe: Recipe = {
      id: holoChefImageKey,
      title: recipe.title || t('common.recipe'),
      description: recipe.why_this || '',
      image_url: recipeImageUrl || '',
      servings: recipe.servings || 2,
      calories: recipe.calories ?? null,
      calories_per_100g: recipe.calories_per_100g ?? null,
      total_weight_g: recipe.total_weight_g ?? null,
      protein: recipe.protein ?? null,
      carbs: recipe.carbs ?? null,
      fats: recipe.fats ?? null,
      prep_time: recipe.time_min || 0,
      cook_time: 0,
      // quantity 0 means the card gave no amount. Passing it through keeps the
      // detail screen honest: it prints a bare name instead of inventing "(1)".
      ingredients: [...ingredientsHave, ...ingredientsNeedToBuy].map(parseIngredientAmount),
      steps: stepsShort.map((desc, idx) => ({ number: idx + 1, description: desc })),
      instructions: stepsShort,
      tags: [],
    };
    
    // Set as current recipe and navigate to recipe detail
    setCurrentRecipe(fullRecipe);
    navigation.navigate('RecipeDetail', { recipeId: fullRecipe.id, source: 'chat' });
  };

  const handleAddToShoppingList = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const toastId = holoToast.loading(t('holoToast.shopping.adding', 'Holo is adding to your shopping list'));
    try {
      // Get or create a shopping list
      const userId = user?.id;
      let listId = lists[0]?.id;
      
      if (!listId) {
        // Create a default list if none exists (pass userId for authenticated users)
        listId = await createList(t('alerts.myShoppingList') || 'My Shopping List', userId);
      }
      
      if (!listId) {
        holoToast.error(t('alerts.couldNotCreateShoppingList'), { id: toastId, title: t('holoToast.title.error', 'Oops') });
        return;
      }
      
      // Set as current list
      setCurrentList(listId);
      
      const recipeTitle = recipe.title || '';
      const shortRecipeName = recipeTitle.length > 22 ? recipeTitle.slice(0, 20).trimEnd() + '…' : recipeTitle;
      const recipeRefId = recipe.recipe_id || null;

      for (const ingredient of ingredientsNeedToBuy) {
        const parsed = parseIngredientAmount(ingredient);
        await addItem(listId, {
          name: parsed.name,
          // You always buy at least one of something, even when the recipe is vague.
          quantity: parsed.quantity || 1,
          unit: parsed.unit || 'pcs',
          is_checked: false,
          aisle_category: 'other',
          source: 'recipe',
          recipe_id: recipeRefId,
          recipe_name: shortRecipeName || null,
        });
      }
      
      // Refresh the store data so shopping list screen sees the new items
      if (userId) {
        await fetchLists(userId);
      }
      await fetchListItems(listId);
      
      holoToast.success(
        t('holoToast.shopping.added', { count: ingredientsNeedToBuy.length, defaultValue: '{{count}} items added to your shopping list' }),
        { id: toastId, title: t('holoToast.title.success', 'All set!') },
      );
    } catch (error) {
      if (handleShoppingLimit(error, { toastId, returnRoute: 'Main', returnParams: { screen: 'Holo' } })) return;
      console.error('Failed to add to shopping list:', error);
      holoToast.error(t('holoToast.shopping.failed', "Holo couldn't add to your shopping list"), { id: toastId, title: t('holoToast.title.error', 'Oops') });
    }
  };

  return (
    <Animated.View style={[cardAnimatedStyle, { alignSelf: 'flex-start', marginBottom: spacing.sm }]}>
      <BlurView
        intensity={isLight ? 90 : 70}
        tint={isLight ? 'light' : 'dark'}
        style={[
          holoCardStyles.card,
          {
            ...glassCardStyle,
            ...shadowStyle,
          },
        ]}
      >
      {recipeImageUrl && !remoteImageFailed ? (
        <Image
          source={{ uri: recipeImageUrl }}
          style={holoCardStyles.recipeImage}
          resizeMode="cover"
          onError={() => setRemoteImageFailed(true)}
        />
      ) : (
        <Image
          source={holoChefImage}
          style={holoCardStyles.recipeImage}
          resizeMode="cover"
        />
      )}
      <View style={holoCardStyles.header}>
        <Ionicons name="restaurant-outline" size={20} color={colors.deepTurquoise} />
        <Text style={[holoCardStyles.title, { color: holoTextColor }]}>{recipeTitle(recipe.title) || t('common.recipe')}</Text>
      </View>
      
      <View style={holoCardStyles.metaRow}>
        <View style={[holoCardStyles.metaBadge, { ...glassItemStyle, backgroundColor: sectionBg }]}>
          <Ionicons name="time-outline" size={14} color={colors.deepTurquoise} />
          <Text style={[holoCardStyles.metaText, { color: colors.deepTurquoise }]}>
            {recipeTimeKcalMeta(t, {
              minutes: recipe.time_min,
              kcalPer100g: recipeKcalPer100g({
                calories: recipe.calories,
                servings: recipe.servings,
                total_weight_g: recipe.total_weight_g,
              }) ?? (Number(recipe.calories_per_100g) > 0 ? Math.round(Number(recipe.calories_per_100g)) : null),
              kcal: recipe.calories && recipe.calories > 0 ? Math.round(recipe.calories) : null,
            }) || `${recipe.time_min || 0} ${t('holo.recipeCard.min')}`}
          </Text>
        </View>
        <View style={[holoCardStyles.metaBadge, { ...glassItemStyle, backgroundColor: sectionBg }]}>
          <Ionicons name="speedometer-outline" size={14} color={colors.deepTurquoise} />
          <Text style={[holoCardStyles.metaText, { color: colors.deepTurquoise }]}>{t(`holo.recipeCard.difficulty.${(recipe.difficulty || 'easy').toLowerCase()}`, { defaultValue: recipe.difficulty || t('holo.recipeCard.difficulty.easy') })}</Text>
        </View>
      </View>
      
      {recipe.why_this && (
        <Text style={[holoCardStyles.whyThis, { color: colors.textSecondary }]}>{recipe.why_this}</Text>
      )}
      
      {ingredientsHave.length > 0 && (
        <View style={holoCardStyles.section}>
          <View style={holoCardStyles.sectionTitleRow}>
            <Ionicons name="checkmark-circle" size={16} color={colors.deepTurquoise} />
            <Text style={[holoCardStyles.sectionTitle, { color: colors.deepTurquoise }]}>{t('holo.recipeCard.youHave')}</Text>
          </View>
          {ingredientsHave.map((ing, i) => (
            <Text key={i} style={[holoCardStyles.listItem, { color: holoTextColor }]}>{displayIngredient(ing)}</Text>
          ))}
        </View>
      )}
      
      {ingredientsNeedToBuy.length > 0 && (
        <View style={holoCardStyles.section}>
          <View style={holoCardStyles.sectionTitleRow}>
            <Ionicons name="cart-outline" size={16} color="#E67E22" />
            <Text style={[holoCardStyles.sectionTitle, { color: '#E67E22' }]}>{t('holo.recipeCard.needToBuy')}</Text>
          </View>
          {ingredientsNeedToBuy.map((ing, i) => (
            <Text key={i} style={[holoCardStyles.listItem, { color: holoTextColor }]}>{displayIngredient(ing)}</Text>
          ))}
        </View>
      )}
      
      <View style={holoCardStyles.section}>
        <Text style={[holoCardStyles.sectionTitle, { color: colors.deepTurquoise }]}>{t('holo.recipeCard.steps')}</Text>
        {stepsShort.map((step, i) => {
          const cleanStep = step.replace(/^\d+[\.\)\-:]\s*/, '');
          return (
          <View key={i} style={holoCardStyles.stepRow}>
            <View style={[holoCardStyles.stepNumber, { backgroundColor: sectionBg }]}>
              <Text style={[holoCardStyles.stepNumberText, { color: colors.deepTurquoise }]}>{i + 1}</Text>
            </View>
            <Text style={[holoCardStyles.stepItem, { color: holoTextColor }]}>{cleanStep}</Text>
          </View>
          );
        })}
      </View>
      
      {tips.length > 0 && (
        <View style={[holoCardStyles.tipsSection, { backgroundColor: sectionBg }]}>
          <View style={holoCardStyles.sectionTitleRow}>
            <Ionicons name="bulb-outline" size={16} color={colors.deepTurquoise} />
            <Text style={[holoCardStyles.sectionTitle, { color: colors.deepTurquoise }]}>
              {t('holo.tips')}
            </Text>
          </View>
          {tips.map((tip, i) => (
            <Text key={i} style={[holoCardStyles.listItem, { color: holoTextColor }]}>{tip}</Text>
          ))}
        </View>
      )}
      
      {/* Action Buttons */}
      <View style={holoCardStyles.actionButtons}>
        <Animated.View style={button1AnimatedStyle}>
        <TouchableOpacity
            style={[
              holoCardStyles.actionButton,
              {
                ...glassButtonStyle,
                ...shadowStyle,
              },
            ]}
          onPress={handleCookNow}
            onPressIn={handlePressIn1}
            onPressOut={handlePressOut1}
            activeOpacity={0.9}
        >
          <Ionicons name="flame-outline" size={18} color="#FFFFFF" />
          <Text style={holoCardStyles.actionButtonText}>{t('recipeDetail.cookNow')}</Text>
        </TouchableOpacity>
        </Animated.View>
        
        {ingredientsNeedToBuy.length > 0 && (
          <Animated.View style={button2AnimatedStyle}>
          <TouchableOpacity
              style={[
                holoCardStyles.actionButton,
                holoCardStyles.actionButtonSecondary,
                {
                  ...glassButtonSecondaryStyle,
                  borderColor: buttonBg,
                  ...shadowStyle,
                },
              ]}
            onPress={handleAddToShoppingList}
              onPressIn={handlePressIn2}
              onPressOut={handlePressOut2}
              activeOpacity={0.9}
          >
            <Ionicons name="cart-outline" size={18} color={buttonBg} />
            <Text style={[holoCardStyles.actionButtonText, { color: buttonBg }]}>{t('shopping.addToList')}</Text>
          </TouchableOpacity>
          </Animated.View>
        )}
      </View>
      </BlurView>
    </Animated.View>
  );
});

// Shopping List Card for HOLO Chat structured responses
interface ShoppingListCardProps {
  shoppingList: {
    title: string;
    groups: Array<{ group: string; items: Array<{ name: string; qty?: string; note?: string }> }>;
    budget_tip?: string;
  };
  isLight: boolean;
  holoTextColor: string;
}

const ShoppingListCard: React.FC<ShoppingListCardProps> = React.memo(({ shoppingList, isLight, holoTextColor }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const { lists, addItem, createList, fetchLists, fetchListItems, setCurrentList } = useShoppingListStore(useShallow((s) => ({
    lists: s.lists, addItem: s.addItem, createList: s.createList, fetchLists: s.fetchLists, fetchListItems: s.fetchListItems, setCurrentList: s.setCurrentList,
  })));
  const user = useAuthStore((s) => s.user);
  const handleShoppingLimit = useShoppingLimitGate();
  
  // Card entrance animation
  const cardAnimatedStyle = useCardAnimation(0);
  const { buttonAnimatedStyle, handlePressIn, handlePressOut } = useButtonPressAnimation();

  const glassCardStyle = getChatCardStyle(isLight);
  const shadowStyle = getEnhancedShadow();
  const glassItemStyle = getGlassmorphicItemStyle(isLight);
  const glassButtonStyle = getGlassmorphicButtonStyle(isLight, true);
  
  const sectionBg = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.18)';
  const buttonBg = colors.deepTurquoise;

  const totalItems = shoppingList.groups.reduce((sum, g) => sum + g.items.length, 0);

  // Product translation
  const productNames = React.useMemo(() => {
    return shoppingList.groups.flatMap(g => g.items.map(item => item.name));
  }, [shoppingList.groups]);
  const { getTranslatedName } = useProductTranslation(productNames);

  // Helper to parse quantity and unit from string like "500 g", "2 kg", "3 pcs"
  const parseQtyAndUnit = (qtyStr?: string): { quantity: number; unit: string } => {
    if (!qtyStr) return { quantity: 1, unit: 'pcs' };
    const match = qtyStr.match(/^([\d.]+)\s*(.*)$/);
    if (match) {
      return {
        quantity: parseFloat(match[1]) || 1,
        unit: match[2]?.trim() || 'pcs',
      };
    }
    return { quantity: 1, unit: 'pcs' };
  };

  const handleAddAllToShoppingList = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const toastId = holoToast.loading(t('holoToast.shopping.adding', 'Holo is adding to your shopping list'));
    try {
      // Get or create a shopping list
      const userId = user?.id;
      let listId = lists[0]?.id;
      
      if (!listId) {
        // Create a default list if none exists (pass userId for authenticated users)
        listId = await createList(t('alerts.myShoppingList') || 'My Shopping List', userId);
      }
      
      if (!listId) {
        holoToast.error(t('alerts.couldNotCreateShoppingList'), { id: toastId, title: t('holoToast.title.error', 'Oops') });
        return;
      }
      
      setCurrentList(listId);
      
      let addedCount = 0;
      for (const group of shoppingList.groups) {
        for (const item of group.items) {
          const { quantity, unit } = parseQtyAndUnit(item.qty);
          await addItem(listId, {
            name: item.name,
            quantity,
            unit,
            is_checked: false,
            aisle_category: group.group,
          });
          addedCount++;
        }
      }
      
      if (userId) {
        await fetchLists(userId);
      }
      await fetchListItems(listId);
      
      holoToast.success(
        t('holoToast.shopping.added', { count: addedCount, defaultValue: '{{count}} items added to your shopping list' }),
        { id: toastId, title: t('holoToast.title.success', 'All set!') },
      );
    } catch (error) {
      if (handleShoppingLimit(error, { toastId, returnRoute: 'Main', returnParams: { screen: 'Holo' } })) return;
      console.error('Failed to add to shopping list:', error);
      holoToast.error(t('holoToast.shopping.failed', "Holo couldn't add to your shopping list"), { id: toastId, title: t('holoToast.title.error', 'Oops') });
    }
  };

  return (
    <Animated.View style={[cardAnimatedStyle, { alignSelf: 'flex-start', marginBottom: spacing.sm }]}>
      <BlurView
        intensity={isLight ? 90 : 70}
        tint={isLight ? 'light' : 'dark'}
        style={[
          holoCardStyles.card,
          {
            ...glassCardStyle,
            ...shadowStyle,
          },
        ]}
      >
      <View style={holoCardStyles.header}>
        <Ionicons name="cart-outline" size={20} color={colors.deepTurquoise} />
        {/*
          The title claims most of the row before the count badge gets a say. A
          badge sized first left the title a column narrower than a single long
          word, and the word then broke across lines mid-way; with a floor on the
          title the badge wraps underneath instead.
        */}
        <Text
          style={[holoCardStyles.title, { color: holoTextColor, minWidth: '62%' }]}
          textBreakStrategy="simple"
        >
          {shoppingList.title}
        </Text>
          <View style={[holoCardStyles.metaBadge, { ...glassItemStyle, backgroundColor: sectionBg, marginLeft: 'auto', flexShrink: 0 }]}>
          <Text style={[holoCardStyles.metaText, { color: colors.deepTurquoise }]}>{totalItems} {totalItems === 1 ? t('holo.shoppingCard.item') : t('holo.shoppingCard.items')}</Text>
        </View>
      </View>
      
      {shoppingList.groups.map((group, gi) => {
        const categoryKey = group.group.toLowerCase().replace(/\s*[&,]\s*/g, '_').replace(/\s+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
        const translatedCategory = t(`holo.shoppingCard.categories.${categoryKey}`, { defaultValue: group.group });
        return (
        <View key={gi} style={holoCardStyles.section}>
          <Text style={[holoCardStyles.groupTitle, { color: colors.textSecondary }]}>{translatedCategory.toUpperCase()}</Text>
          {group.items.map((item, ii) => (
            <View key={ii} style={[holoCardStyles.shoppingItem, { ...glassItemStyle, backgroundColor: sectionBg }]}>
              <Ionicons name="checkbox-outline" size={18} color={colors.deepTurquoise} />
              <View style={{ flex: 1, marginLeft: spacing.sm }}>
                <Text style={[holoCardStyles.itemName, { color: holoTextColor }]}>{getTranslatedName(item.name)}</Text>
                {item.qty && <Text style={[holoCardStyles.itemQty, { color: colors.textSecondary }]}>{translateQty(item.qty, t)}</Text>}
              </View>
            </View>
          ))}
        </View>
        );
      })}
      
      {shoppingList.budget_tip && (
        <View style={[holoCardStyles.tipsSection, { backgroundColor: sectionBg }]}>
          <View style={holoCardStyles.sectionTitleRow}>
            <Ionicons name="cash-outline" size={16} color={colors.deepTurquoise} />
            <Text style={[holoCardStyles.listItem, { color: holoTextColor }]}>{shoppingList.budget_tip}</Text>
          </View>
        </View>
      )}
      
      {/* Action Button */}
      <View style={holoCardStyles.actionButtons}>
        <Animated.View style={buttonAnimatedStyle}>
        <TouchableOpacity
            style={[
              holoCardStyles.actionButton,
              {
                ...glassButtonStyle,
                ...shadowStyle,
              },
            ]}
          onPress={handleAddAllToShoppingList}
            onPressIn={handlePressIn}
            onPressOut={handlePressOut}
            activeOpacity={0.9}
        >
          <Ionicons name="add-circle-outline" size={20} color="#FFFFFF" />
          <FitText style={[holoCardStyles.actionButtonText, { lineHeight: 22 }]} numberOfLines={2}>
            {t('shopping.addAllToList')}
          </FitText>
        </TouchableOpacity>
        </Animated.View>
      </View>
      </BlurView>
    </Animated.View>
  );
});

// Storage Card for HOLO Chat structured responses
interface StorageCardProps {
  storage: {
    product: string;
    best_place: string;
    container: string;
    do: string[];
    avoid: string[];
    estimated_life: string;
    based_on_user_state?: string;
  };
  isLight: boolean;
  holoTextColor: string;
}

const StorageCard: React.FC<StorageCardProps> = React.memo(({ storage, isLight, holoTextColor }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  
  // Card entrance animation
  const cardAnimatedStyle = useCardAnimation(0);
  const glassCardStyle = getChatCardStyle(isLight);
  const shadowStyle = getEnhancedShadow();
  const glassItemStyle = getGlassmorphicItemStyle(isLight);
  
  const sectionBg = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.18)';

  const placeIcon = storage.best_place === 'fridge' ? 'snow-outline' : 
                    storage.best_place === 'freezer' ? 'snow' : 
                    (storage.best_place === 'counter' || storage.best_place === 'room_temperature' || storage.best_place === 'room temperature') ? 'home-outline' : 'albums-outline';

  return (
    <Animated.View style={[cardAnimatedStyle, { alignSelf: 'flex-start', marginBottom: spacing.sm }]}>
      <BlurView
        intensity={isLight ? 90 : 70}
        tint={isLight ? 'light' : 'dark'}
        style={[
          holoCardStyles.card,
          {
            ...glassCardStyle,
            ...shadowStyle,
          },
        ]}
      >
      <View style={holoCardStyles.header}>
        <Ionicons name="cube-outline" size={20} color={colors.deepTurquoise} />
        <Text style={[holoCardStyles.title, { color: holoTextColor }]}>{t('holo.storageCard.storage')}: {storage.product}</Text>
      </View>
      
      <View style={holoCardStyles.metaRow}>
          <View style={[holoCardStyles.metaBadge, { ...glassItemStyle, backgroundColor: sectionBg }]}>
          <Ionicons name={placeIcon} size={14} color={colors.deepTurquoise} />
          <Text style={[holoCardStyles.metaText, { color: colors.deepTurquoise }]}>{t(`inventory.locations.${storage.best_place === 'room_temperature' || storage.best_place === 'room temperature' || storage.best_place === 'counter' ? 'pantry' : storage.best_place}`, { defaultValue: storage.best_place })}</Text>
        </View>
          <View style={[holoCardStyles.metaBadge, { ...glassItemStyle, backgroundColor: sectionBg }]}>
          <Ionicons name="time-outline" size={14} color={colors.deepTurquoise} />
          <Text style={[holoCardStyles.metaText, { color: colors.deepTurquoise }]}>{storage.estimated_life}</Text>
        </View>
      </View>
      
      <View style={holoCardStyles.containerRow}>
        <Ionicons name="cube-outline" size={16} color={colors.deepTurquoise} />
        <Text style={[holoCardStyles.containerText, { color: holoTextColor }]}>{t(`holo.storageCard.containers.${storage.container.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z_]/g, '')}`, { defaultValue: storage.container })}</Text>
      </View>
      
      {storage.do.length > 0 && (
        <View style={holoCardStyles.section}>
          <View style={holoCardStyles.sectionTitleRow}>
            <Ionicons name="checkmark-circle" size={16} color="#27AE60" />
            <Text style={[holoCardStyles.sectionTitle, { color: '#27AE60' }]}>{t('holo.storageCard.do')}</Text>
          </View>
          {storage.do.map((item, i) => (
            <Text key={i} style={[holoCardStyles.listItem, { color: holoTextColor }]}>{item}</Text>
          ))}
        </View>
      )}
      
      {storage.avoid.length > 0 && (
        <View style={holoCardStyles.section}>
          <View style={holoCardStyles.sectionTitleRow}>
            <Ionicons name="close-circle" size={16} color="#E74C3C" />
            <Text style={[holoCardStyles.sectionTitle, { color: '#E74C3C' }]}>{t('holo.storageCard.avoid')}</Text>
          </View>
          {storage.avoid.map((item, i) => (
            <Text key={i} style={[holoCardStyles.listItem, { color: holoTextColor }]}>{item}</Text>
          ))}
        </View>
      )}
      
      {storage.based_on_user_state && (
        <View style={holoCardStyles.contextNoteRow}>
          <Ionicons name="information-circle-outline" size={16} color={colors.textSecondary} />
          <Text style={[holoCardStyles.contextNote, { color: colors.textSecondary }]}>{storage.based_on_user_state}</Text>
        </View>
      )}
      </BlurView>
    </Animated.View>
  );
});

// HowTo Card for HOLO Chat structured responses
interface HowToCardProps {
  howto: {
    title: string;
    time_min: number;
    steps_short: string[];
    seasoning_options?: string[];
    common_mistakes?: string[];
    equipment_used?: string[];
  };
  isLight: boolean;
  holoTextColor: string;
}

const HowToCard: React.FC<HowToCardProps> = React.memo(({ howto, isLight, holoTextColor }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  
  // Card entrance animation
  const cardAnimatedStyle = useCardAnimation(0);
  const glassCardStyle = getChatCardStyle(isLight);
  const shadowStyle = getEnhancedShadow();
  const glassItemStyle = getGlassmorphicItemStyle(isLight);
  
  const sectionBg = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.18)';

  return (
    <Animated.View style={[cardAnimatedStyle, { alignSelf: 'flex-start', marginBottom: spacing.sm }]}>
      <BlurView
        intensity={isLight ? 90 : 70}
        tint={isLight ? 'light' : 'dark'}
        style={[
          holoCardStyles.card,
          {
            ...glassCardStyle,
            ...shadowStyle,
          },
        ]}
      >
      <View style={holoCardStyles.header}>
        <Ionicons name="school-outline" size={20} color={colors.deepTurquoise} />
        <Text style={[holoCardStyles.title, { color: holoTextColor }]}>{howto.title}</Text>
      </View>
      
      <View style={holoCardStyles.metaRow}>
        <View style={[holoCardStyles.metaBadge, { backgroundColor: sectionBg }]}>
          <Ionicons name="time-outline" size={14} color={colors.deepTurquoise} />
          <Text style={[holoCardStyles.metaText, { color: colors.deepTurquoise }]}>{howto.time_min} {t('holo.howToCard.min')}</Text>
        </View>
        {howto.equipment_used && howto.equipment_used.length > 0 && (
          <View style={[holoCardStyles.metaBadge, { backgroundColor: sectionBg }]}>
            <Ionicons name="construct-outline" size={14} color={colors.deepTurquoise} />
            <Text style={[holoCardStyles.metaText, { color: colors.deepTurquoise }]}>{howto.equipment_used.join(', ')}</Text>
          </View>
        )}
      </View>
      
      <View style={holoCardStyles.section}>
        <Text style={[holoCardStyles.sectionTitle, { color: colors.deepTurquoise }]}>{t('holo.howToCard.steps')}</Text>
        {howto.steps_short.map((step, i) => {
          const cleanStep = step.replace(/^\d+[\.\)\-:]\s*/, '');
          return (
          <View key={i} style={holoCardStyles.stepRow}>
            <View style={[holoCardStyles.stepNumber, { backgroundColor: sectionBg }]}>
              <Text style={[holoCardStyles.stepNumberText, { color: colors.deepTurquoise }]}>{i + 1}</Text>
            </View>
            <Text style={[holoCardStyles.stepItem, { color: holoTextColor }]}>{cleanStep}</Text>
          </View>
          );
        })}
      </View>
      
      {howto.seasoning_options && howto.seasoning_options.length > 0 && (
        <View style={holoCardStyles.section}>
          <View style={holoCardStyles.sectionTitleRow}>
            <Ionicons name="restaurant-outline" size={16} color={colors.deepTurquoise} />
            <Text style={[holoCardStyles.sectionTitle, { color: colors.deepTurquoise }]}>{t('holo.howToCard.seasoningOptions')}</Text>
          </View>
          {howto.seasoning_options.map((opt, i) => (
            <Text key={i} style={[holoCardStyles.listItem, { color: holoTextColor }]}>{opt}</Text>
          ))}
        </View>
      )}
      
      {howto.common_mistakes && howto.common_mistakes.length > 0 && (
        <View style={[holoCardStyles.tipsSection, { backgroundColor: sectionBg }]}>
          <View style={holoCardStyles.sectionTitleRow}>
            <Ionicons name="warning-outline" size={16} color="#E67E22" />
            <Text style={[holoCardStyles.sectionTitle, { color: '#E67E22' }]}>{t('holo.howToCard.commonMistakes')}</Text>
          </View>
          {howto.common_mistakes.map((mistake, i) => (
            <Text key={i} style={[holoCardStyles.listItem, { color: holoTextColor }]}>{mistake}</Text>
          ))}
        </View>
      )}
      </BlurView>
    </Animated.View>
  );
});

// Styles for HOLO Chat cards
// Week Plan Card for HOLO Chat structured responses
interface WeekPlanMeal {
  day: PlanDay;
  slot: 'breakfast' | 'lunch' | 'dinner';
  /**
   * Where the recipe came from. Never shown: it decides whether the planner
   * entry can point at a real recipe id or has to carry its own snapshot.
   */
  source: 'base' | 'generated';
  recipe_id?: string;
  image_url?: string;
  title: string;
  time_min: number;
  difficulty: string;
  servings?: number;
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fats?: number | null;
  /**
   * Cooked batch weight, for meals drawn from the recipe base. What puts the
   * calories on a per-100 g footing; absent for meals the model wrote, which
   * have no weighed batch behind them and stay on their per-serving figure.
   */
  total_weight_g?: number | null;
  ingredients_have?: string[];
  ingredients_need_to_buy?: string[];
  steps_short?: string[];
}

interface WeekPlanCardProps {
  weekPlan: {
    title: string;
    meals: WeekPlanMeal[];
  };
  isLight: boolean;
  holoTextColor: string;
}

const SLOT_ORDER: Array<WeekPlanMeal['slot']> = ['breakfast', 'lunch', 'dinner'];

/** A planner id for a meal: the real recipe for base meals, a stable one for the rest. */
function weekPlanRecipeId(meal: WeekPlanMeal): string {
  if (meal.recipe_id) return meal.recipe_id;
  const slug = (meal.title || 'recipe')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}-]/gu, '')
    .slice(0, 48);
  return `holo_week_${slug || 'recipe'}`;
}

/**
 * The meal's two ingredient lists as one, with each product mentioned once.
 *
 * They are meant to be disjoint — the generator is told that anything not in the
 * fridge goes in "need to buy" and never in "have" — but nothing stops a model
 * writing the same product into both, and joining them then counts it twice.
 * Summed across a week of meals, that is what turns a chicken breast into 4.6 kg.
 *
 * The first mention wins, the same rule `mergeRecipeIngredients` already applies
 * to everything else about a duplicated product. A line we cannot get a name out
 * of is kept as it is, rather than collapsing every unnamed line into one.
 */
function weekPlanMealIngredients(have: string[], needToBuy: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const entry of [...have, ...needToBuy]) {
    const name = cleanIngredientName(ingredientName(entry));
    const key = name ? getProductMergeKey(name) || name.toLowerCase() : '';
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    unique.push(entry);
  }

  return unique;
}

/**
 * The full recipe behind a plan row.
 *
 * Both planning the whole plan and opening a single row need it, and they must
 * build the same thing: the recipe the planner stores has to be the recipe the
 * user just looked at.
 */
function weekPlanMealToRecipe(meal: WeekPlanMeal): Recipe {
  const have = meal.ingredients_have || [];
  const needToBuy = meal.ingredients_need_to_buy || [];
  const steps = meal.steps_short || [];
  return {
    id: weekPlanRecipeId(meal),
    title: meal.title || i18n.t('common.recipe'),
    description: '',
    image_url: meal.image_url ? resolveImageUrl(meal.image_url) || '' : '',
    servings: meal.servings || 2,
    calories: meal.calories ?? null,
    protein: meal.protein ?? null,
    carbs: meal.carbs ?? null,
    fats: meal.fats ?? null,
    prep_time: meal.time_min || 0,
    cook_time: 0,
    ingredients: weekPlanMealIngredients(have, needToBuy).map(parseIngredientAmount),
    steps: steps.map((description, index) => ({ number: index + 1, description })),
    instructions: steps,
    tags: [],
  } as Recipe;
}

/** Calories worth showing: a real, positive figure or nothing at all. */
function weekPlanKcal(value: number | null | undefined): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/**
 * The three numbers the nutrition helpers read off a meal. A plan meal is not a
 * Recipe, but it carries the same batch figures, so it can be quoted on the same
 * basis rather than inventing a second one for plans.
 */
function weekPlanMealBasis(meal: WeekPlanMeal) {
  return {
    calories: meal.calories,
    servings: meal.servings,
    total_weight_g: meal.total_weight_g,
  };
}

/**
 * One PORTION_GRAMS plate of a meal. This, not the per-100 g density, is what a
 * day's total can be summed from: densities of different dishes do not add, and
 * plates do.
 */
function weekPlanMealPortionKcal(meal: WeekPlanMeal): number | null {
  const portion = recipePortionNutrition(weekPlanMealBasis(meal));
  return portion ? portion.kcal : null;
}

const WeekPlanCard: React.FC<WeekPlanCardProps> = React.memo(({ weekPlan, isLight, holoTextColor }) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const colors = theme.colors;
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const setCurrentRecipe = useRecipeStore((s) => s.setCurrentRecipe);
  const planDays = useCookingPlanStore((s) => s.planDays);
  const user = useAuthStore((s) => s.user);
  const defaultServings = useUserStore((s) => s.settings.defaultServings);
  const { addItems, createList, fetchLists, fetchListItems, setCurrentList } = useShoppingListStore(useShallow((s) => ({
    addItems: s.addItems, createList: s.createList, fetchLists: s.fetchLists, fetchListItems: s.fetchListItems, setCurrentList: s.setCurrentList,
  })));
  const handleShoppingLimit = useShoppingLimitGate();
  const { getTranslatedName } = useProductTranslation([]);
  const { formatWithUnit } = useMeasurementSystem();
  const [status, setStatus] = React.useState<'idle' | 'planning' | 'planned' | 'error'>('idle');
  const [shopStatus, setShopStatus] = React.useState<
    'idle' | 'adding' | 'added' | 'nothing' | 'error'
  >('idle');

  const cardAnimatedStyle = useCardAnimation(0);
  const { buttonAnimatedStyle, handlePressIn, handlePressOut } = useButtonPressAnimation();

  const glassCardStyle = getChatCardStyle(isLight);
  const shadowStyle = getEnhancedShadow();
  const glassItemStyle = getGlassmorphicItemStyle(isLight);
  const glassButtonStyle = getGlassmorphicButtonStyle(isLight, true);
  const sectionBg = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.18)';

  // Held in state rather than read straight off the card, because a swapped-in
  // recipe has to stay on the row it replaced.
  const [meals, setMeals] = React.useState<WeekPlanMeal[]>(() =>
    Array.isArray(weekPlan?.meals) ? weekPlan.meals : []
  );
  const [swappingKey, setSwappingKey] = React.useState<string | null>(null);

  // Grouped into the same weekday order the planner uses, so the block reads
  // exactly like the plan the user is about to get. Each day carries its own
  // calorie total, summed only over meals that actually have the figure — a
  // day of recipes we have no nutrition for shows no total rather than a low one.
  const days = React.useMemo(
    () =>
      PLAN_DAYS.map((day) => {
        const dayMeals = meals
          .filter((meal) => meal.day === day)
          .sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
        // A day totals up plates where every one of its meals can be weighed
        // out, and the recipes' own servings otherwise. Never a mixture: adding
        // a 250 g plate to somebody's idea of a serving gives a number that
        // means nothing, so the whole day stays on one basis or shows nothing.
        const plates = dayMeals.map(weekPlanMealPortionKcal);
        const onPlateBasis = plates.every((k): k is number => k !== null);
        const servings = dayMeals.map((meal) => weekPlanKcal(meal.calories));
        const known = (onPlateBasis ? plates : servings).filter((k): k is number => k !== null);
        return {
          day,
          meals: dayMeals,
          totalKcal: known.length === dayMeals.length && known.length > 0
            ? known.reduce((sum, k) => sum + k, 0)
            : null,
          totalIsPlateBasis: onPlateBasis,
        };
      }).filter((entry) => entry.meals.length > 0),
    [meals]
  );

  const handleOpenMeal = React.useCallback(
    (meal: WeekPlanMeal) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const recipe = weekPlanMealToRecipe(meal);
      setCurrentRecipe(recipe);
      navigation.navigate('RecipeDetail', { recipeId: recipe.id, source: 'chat' });
    },
    [navigation, setCurrentRecipe]
  );

  /**
   * Write the plan for `days`, clearing whatever `replace` already holds.
   * Every meal becomes a full recipe first, so the planner stores a snapshot it
   * can open later exactly like any other recipe — that is what lets a recipe
   * Holo wrote for this plan behave like one from the base.
   */
  const commitPlan = React.useCallback(
    async (days: PlanDay[], replace: PlanDay[]) => {
      if (days.length === 0) {
        setStatus('idle');
        return;
      }
      setStatus('planning');
      try {
        const wanted = new Set(days);
        const { failedDays } = await planDays(
          meals
            .filter((meal) => wanted.has(meal.day))
            .map((meal) => ({ day: meal.day, recipe: weekPlanMealToRecipe(meal) })),
          { replace }
        );
        setStatus(failedDays.length > 0 ? 'error' : 'planned');
      } catch (error) {
        console.warn('[WeekPlan] could not plan the days:', error);
        setStatus('error');
      }
    },
    [meals, planDays]
  );

  // Still tappable once planned: the confirmation below is what protects the
  // planner now, so a second tap is a re-plan the user can make deliberately
  // rather than a dead button.
  const handlePlanWeek = React.useCallback(() => {
    if (status === 'planning') return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const targetDays = [...new Set(meals.map((meal) => meal.day))];
    // Read at tap time rather than subscribing: the card does not need to
    // re-render every time anything anywhere touches the plan.
    const conflicts = useCookingPlanStore.getState().getConflictingDays(targetDays);

    if (conflicts.length === 0) {
      void commitPlan(targetDays, []);
      return;
    }

    // Those days already hold recipes. Adding on top is how a plan quietly grew
    // to a dozen dinners on one Wednesday, so the choice is the user's.
    holoAlert(
      t('holo.weekPlan.replaceTitle'),
      t('holo.weekPlan.replaceMessage', {
        days: conflicts.map((day) => t(`recipesScreen.mealPlan.days.${day}`)).join(', '),
      }),
      [
        {
          text: t('holo.weekPlan.keep'),
          style: 'cancel',
          onPress: () => {
            const untouched = targetDays.filter((day) => !conflicts.includes(day));
            void commitPlan(untouched, []);
          },
        },
        {
          text: t('holo.weekPlan.replace'),
          style: 'destructive',
          onPress: () => void commitPlan(targetDays, conflicts),
        },
      ],
      // "Залишити" is an answer, not an escape — it still plans the days that
      // are free. So this dialog also offers a way out that plans nothing at
      // all: the "✕", the backdrop and Android back all leave the plan alone.
      { cancelable: true, showClose: true }
    );
  }, [commitPlan, meals, status, t]);

  /**
   * Put the confirmed items onto the shopping list, in one write.
   *
   * The amounts arrive already scaled to each recipe's servings and aggregated
   * across the week, so they only need converting to the whole units the list
   * stores — the same conversion the Plan tab and the recipe page use, so a
   * week's worth cannot collapse to "×1".
   *
   * The lists themselves are read from the server first. This tab never loads
   * them — only the Shopping tab does — so on a cold start the store holds a
   * persisted list id whose list is not in memory, and writing straight into it
   * either fails outright or quietly starts a second list beside the one the
   * user is actually looking at. That is the difference between a phone opened
   * on this chat and a simulator that has already been through the shopping
   * screen.
   */
  const performAddMissing = React.useCallback(
    async (missing: PlanShoppingIngredient[]) => {
      setShopStatus('adding');
      const toastId = holoToast.loading(
        t('holoToast.shopping.adding', 'Holo is adding to your shopping list')
      );
      try {
        const userId = user?.id;
        // A failed fetch leaves the cached lists in place rather than stopping
        // the add.
        if (userId) await fetchLists(userId);

        // Read after the fetch: the values captured when this card rendered
        // predate it.
        const store = useShoppingListStore.getState();
        let listId =
          store.currentListId && store.lists.some((list) => list.id === store.currentListId)
            ? store.currentListId
            : store.lists[0]?.id;
        if (!listId) {
          listId = await createList(t('alerts.myShoppingList') || 'My Shopping List', userId);
        }
        if (!listId) throw new Error('no shopping list');
        // The list that received the products is the list the Shopping tab opens.
        setCurrentList(listId);

        await addItems(
          listId,
          missing.map((ing) => {
            const name = cleanIngredientName(ing.name);
            const aisle = getShoppingCategoryFromIngredient(name);
            const amount = toShoppingQuantity(name, ing.quantity, ing.unit, aisle);
            return {
              name,
              quantity: amount.quantity,
              unit: amount.unit,
              aisle_category: aisle,
              is_checked: false,
              source: 'recipe' as const,
              recipe_id: ing.recipeId ?? null,
              recipe_name: ing.recipeName ?? null,
            };
          })
        );
        await fetchListItems(listId);
        setShopStatus('added');
        holoToast.success(
          t('holoToast.shopping.added', {
            count: missing.length,
            defaultValue: '{{count}} items added to your shopping list',
          }),
          { id: toastId, title: t('holoToast.title.success', 'All set!') }
        );
      } catch (error) {
        if (handleShoppingLimit(error, { toastId, returnRoute: 'Main', returnParams: { screen: 'Holo' } })) {
          setShopStatus('idle');
          return;
        }
        // Loud on purpose: this write happens behind a dialog that has already
        // closed, so a swallowed failure looks exactly like success.
        console.error('[WeekPlan] could not add the missing products:', error);
        // Back to a state the button accepts, so the user can simply tap again.
        setShopStatus('error');
        holoToast.error(
          t('holoToast.shopping.failed', "Holo couldn't add to your shopping list"),
          { id: toastId, title: t('holoToast.title.error', 'Oops') }
        );
      }
    },
    [
      addItems,
      createList,
      fetchListItems,
      fetchLists,
      handleShoppingLimit,
      setCurrentList,
      t,
      user?.id,
    ]
  );

  /**
   * Work out what the plan needs and the household does not have, then ask
   * before writing any of it.
   *
   * A week of meals can be dozens of products landing on a list the whole
   * family shares, so the user sees the count and the amounts first — the same
   * confirmation the Plan tab shows for its own week add.
   *
   * The ingredients are recomputed against live inventory rather than reusing
   * the card's own "need to buy" lists: those were true when the plan was
   * written, and the fridge has had time to change since.
   */
  const handleAddMissing = React.useCallback(async () => {
    if (shopStatus === 'adding' || shopStatus === 'added') return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setShopStatus('adding');
    try {
      // A family member's products count as owned even when the recipes page
      // has the family view switched off: that toggle is about what you look
      // at, not about what the household already has in a fridge.
      await useFamilyStore.getState().fetchFamilyInventory().catch(() => {});
      const inventoryNames = useInventoryStore.getState().items.map((item) => item.name);
      const familyNames = useFamilyStore.getState().familyItems.map((item) => item.name);

      // No per-entry servings to pass: nothing here has been planned yet, so
      // every meal scales to the Default Servings setting — the very count the
      // plan entries will resolve to once planned.
      const missing = collectMissingPlanIngredients(
        meals.map((meal) => ({ recipe: weekPlanMealToRecipe(meal) })),
        inventoryNames,
        familyNames,
        defaultServings
      );
      if (missing.length === 0) {
        setShopStatus('nothing');
        return;
      }

      // Back to idle while the question is open, so cancelling leaves the
      // button exactly as the user found it.
      setShopStatus('idle');

      // Each line carries its scaled amount, so the list the user approves is
      // the list that gets added.
      const preview = missing
        .map((ing) => {
          const label = getTranslatedName(ing.name);
          return ing.quantity && ing.unit
            ? `• ${label} (${formatWithUnit(ing.quantity, ing.unit)})`
            : `• ${label}`;
        })
        .join('\n');
      const message = t('recipesScreen.mealPlan.confirmShoppingMessage', {
        count: missing.length,
      });

      holoAlert(
        t('recipesScreen.mealPlan.confirmShoppingTitleWeek'),
        preview ? `${message}\n\n${preview}` : message,
        [
          { text: t('recipesScreen.mealPlan.confirmShoppingCancel'), style: 'cancel' },
          {
            text: t('recipesScreen.mealPlan.confirmShoppingConfirm'),
            onPress: () => void performAddMissing(missing),
          },
        ]
      );
    } catch (error) {
      console.warn('[WeekPlan] could not work out the missing products:', error);
      setShopStatus('error');
    }
  }, [
    defaultServings,
    formatWithUnit,
    getTranslatedName,
    meals,
    performAddMissing,
    shopStatus,
    t,
  ]);

  /**
   * Trade one meal for another that fits the same day, slot and calorie budget.
   *
   * Only this row changes: the rest of the plan is what the user already
   * accepted, and rebuilding it to replace one dinner would take that away.
   */
  const handleSwap = React.useCallback(
    async (meal: WeekPlanMeal) => {
      const key = `${meal.day}-${meal.slot}`;
      if (swappingKey) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setSwappingKey(key);
      try {
        const replacement = await chatService.swapPlanMeal({
          day: meal.day,
          slot: meal.slot,
          kcal: weekPlanKcal(meal.calories),
          personal: meal.source === 'generated',
          excludeTitles: meals.map((m) => m.title).filter(Boolean),
          excludeRecipeIds: meals
            .map((m) => m.recipe_id)
            .filter((id): id is string => !!id),
        });

        if (!replacement || !replacement.title) {
          holoToast.info(t('holo.weekPlan.swapNone'));
          return;
        }

        setMeals((prev) =>
          prev.map((m) =>
            m.day === meal.day && m.slot === meal.slot
              ? { ...(replacement as WeekPlanMeal), day: meal.day, slot: meal.slot }
              : m
          )
        );
        // The plan on screen is no longer the plan that was written to the
        // planner, so the button has to offer to write it again.
        setStatus('idle');
        setShopStatus('idle');
      } catch (error) {
        console.warn('[WeekPlan] could not swap the meal:', error);
        holoToast.error(t('holo.weekPlan.swapError'));
      } finally {
        setSwappingKey(null);
      }
    },
    [meals, swappingKey, t]
  );

  if (days.length === 0) return null;

  const isPlanned = status === 'planned';
  const isFullWeek = days.length >= PLAN_DAYS.length;

  return (
    <Animated.View style={[cardAnimatedStyle, { alignSelf: 'stretch', marginBottom: spacing.sm }]}>
      {/* Width is pinned to the 85% the percentage clamps used to settle on. A
          content-sized parent left those clamps unresolved while the labels were
          measured, so two-line buttons grew past the frame and were clipped. */}
      <BlurView
        intensity={isLight ? 90 : 70}
        tint={isLight ? 'light' : 'dark'}
        style={[holoCardStyles.card, { width: '85%', ...glassCardStyle, ...shadowStyle }]}
      >
        <View style={holoCardStyles.header}>
          <Ionicons name="calendar-outline" size={20} color={colors.deepTurquoise} />
          <Text style={[holoCardStyles.title, { color: holoTextColor }]} textBreakStrategy="simple">
            {t('holo.weekPlan.title')}
          </Text>
        </View>

        {days.map(({ day, meals: dayMeals, totalKcal, totalIsPlateBasis }) => (
          <View key={day} style={holoCardStyles.section}>
            <View style={holoWeekPlanStyles.dayHeader}>
              <Text style={[holoCardStyles.groupTitle, { color: colors.deepTurquoise }]}>
                {t(`recipesScreen.mealPlan.days.${day}`)}
              </Text>
              {totalKcal !== null && (
                <Text style={[holoCardStyles.groupTitle, { color: colors.textSecondary }]}>
                  {t('holo.weekPlan.kcal', { value: totalKcal })}
                  {/* Names the plate the total was summed over, so it is not read
                      as the whole day's cooking. Non-breaking space keeps the
                      amount and its unit on one line. */}
                  {totalIsPlateBasis
                    ? ` (${PORTION_GRAMS}\u00A0${t('recipeDetailScreen.units.gShort')})`
                    : ''}
                </Text>
              )}
            </View>
            {dayMeals.map((meal, index) => {
              // Per 100 g of finished dish, the basis every recipe surface uses,
              // falling back to the per-serving figure for meals the model wrote.
              const per100g = recipeKcalPer100g(weekPlanMealBasis(meal));
              const kcal = per100g ?? weekPlanKcal(meal.calories);
              const kcalUnit =
                per100g != null
                  ? t('recipeDetailScreen.units.kcalPer100g')
                  : null;
              // 44pt square row thumbnail — ask the CDN for that box instead of
              // decoding the full-resolution hero for every meal in the week.
              const remoteImage = meal.image_url
                ? getCoverThumbnailImageUrl(meal.image_url, 44)
                : null;
              // Same key the planner entry will use, so the row and the planner
              // card fall back to the same artwork.
              const mascotKey = weekPlanRecipeId(meal);
              const isSwapping = swappingKey === `${meal.day}-${meal.slot}`;
              return (
                <TouchableOpacity
                  key={`${day}-${meal.slot}-${index}`}
                  style={[holoWeekPlanStyles.mealRow, { ...glassItemStyle, backgroundColor: sectionBg }]}
                  onPress={() => handleOpenMeal(meal)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={meal.title}
                >
                  {remoteImage ? (
                    <PositionedImage
                      source={{ uri: remoteImage }}
                      style={holoWeekPlanStyles.mealImage}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      recyclingKey={`${mascotKey}-${meal.image_url}`}
                    />
                  ) : (
                    <PositionedImage
                      source={getHoloChefImage(mascotKey)}
                      style={holoWeekPlanStyles.mealImage}
                      contentFit="cover"
                      contentPosition={getHoloChefContentPosition(mascotKey, 1)}
                      cachePolicy="memory-disk"
                      recyclingKey={mascotKey}
                    />
                  )}
                  <View style={holoWeekPlanStyles.mealBody}>
                    <Text style={[holoCardStyles.groupTitle, { color: colors.deepTurquoise }]}>
                      {t(`holoCards.mealPlan.${meal.slot}`)}
                    </Text>
                    <Text
                      style={[holoWeekPlanStyles.mealTitle, { color: holoTextColor }]}
                      numberOfLines={2}
                      ellipsizeMode="tail"
                      textBreakStrategy="simple"
                    >
                      {recipeTitle(meal.title)}
                    </Text>
                    <Text style={[holoWeekPlanStyles.mealMeta, { color: colors.textSecondary }]}>
                      {meal.time_min} {t('holo.recipeCard.min')}
                      {kcal !== null
                        ? ` · ${kcalUnit ? `${kcal} ${kcalUnit}` : t('holo.weekPlan.kcal', { value: kcal })}`
                        : ''}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleSwap(meal)}
                    disabled={swappingKey !== null}
                    style={holoWeekPlanStyles.swapButton}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel={t('holo.weekPlan.swap')}
                  >
                    {isSwapping ? (
                      <ActivityIndicator size="small" color={colors.deepTurquoise} />
                    ) : (
                      <Ionicons
                        name="swap-horizontal"
                        size={16}
                        color={swappingKey ? colors.textSecondary : colors.deepTurquoise}
                      />
                    )}
                  </TouchableOpacity>
                  <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
                </TouchableOpacity>
              );
            })}
          </View>
        ))}

        <View style={holoCardStyles.actionButtons}>
          <Animated.View style={buttonAnimatedStyle}>
            <TouchableOpacity
              style={[holoCardStyles.actionButton, { ...glassButtonStyle, ...shadowStyle }]}
              onPress={handlePlanWeek}
              onPressIn={handlePressIn}
              onPressOut={handlePressOut}
              disabled={status === 'planning'}
              activeOpacity={0.9}
            >
              <Ionicons
                name={isPlanned ? 'checkmark-circle' : 'calendar-outline'}
                size={18}
                color="#FFFFFF"
              />
              <FitText style={holoCardStyles.actionButtonText} numberOfLines={2}>
                {isPlanned
                  ? t('holo.weekPlan.planned')
                  : isFullWeek
                    ? t('holo.weekPlan.planWeek')
                    : t('holo.weekPlan.planDays')}
              </FitText>
            </TouchableOpacity>
          </Animated.View>

          <TouchableOpacity
            style={[
              holoCardStyles.actionButton,
              holoCardStyles.actionButtonSecondary,
              { borderColor: colors.deepTurquoise },
            ]}
            onPress={handleAddMissing}
            disabled={shopStatus === 'adding' || shopStatus === 'added'}
            activeOpacity={0.9}
          >
            {shopStatus === 'adding' ? (
              <ActivityIndicator size="small" color={colors.deepTurquoise} />
            ) : (
              <Ionicons
                name={shopStatus === 'added' ? 'checkmark-circle' : 'cart-outline'}
                size={18}
                color={colors.deepTurquoise}
              />
            )}
            <FitText
              style={[holoCardStyles.actionButtonText, { color: colors.deepTurquoise }]}
              numberOfLines={2}
            >
              {shopStatus === 'added'
                ? t('holo.weekPlan.missingAdded')
                : shopStatus === 'nothing'
                  ? t('holo.weekPlan.nothingMissing')
                  : t('holo.weekPlan.addMissing')}
            </FitText>
          </TouchableOpacity>

          {status === 'error' && (
            <Text style={[holoWeekPlanStyles.errorText, { color: colors.textSecondary }]}>
              {t('holo.weekPlan.error')}
            </Text>
          )}
          {shopStatus === 'error' && (
            <Text style={[holoWeekPlanStyles.errorText, { color: colors.textSecondary }]}>
              {t('holo.weekPlan.missingError')}
            </Text>
          )}
        </View>
      </BlurView>
    </Animated.View>
  );
});

const holoWeekPlanStyles = StyleSheet.create({
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  mealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
    padding: spacing.sm,
    borderRadius: 16,
    overflow: 'hidden',
  },
  mealImage: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(50, 192, 181, 0.15)',
  },
  mealBody: {
    flex: 1,
    // Without this a long unbroken word stretches the row instead of wrapping,
    // which is what pushed titles into breaking mid-word.
    minWidth: 0,
  },
  mealTitle: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 20,
    letterSpacing: -0.1,
    marginTop: 2,
  },
  mealMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  swapButton: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: {
    fontSize: 13,
    textAlign: 'center',
    letterSpacing: -0.1,
  },
});

const holoCardStyles = StyleSheet.create({
  card: {
    borderRadius: 24,
    padding: spacing.lg,
    maxWidth: '90%',
    minWidth: '85%',
    overflow: 'hidden',
  },
  recipeImage: {
    width: '100%',
    height: 160,
    borderRadius: 16,
    marginBottom: spacing.md,
    backgroundColor: 'rgba(50, 192, 181, 0.06)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
    flex: 1,
    letterSpacing: -0.3,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 16,
    overflow: 'hidden',
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
  },
  whyThis: {
    fontSize: 14,
    fontStyle: 'italic',
    marginBottom: spacing.md,
  },
  section: {
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: spacing.xs,
    letterSpacing: -0.1,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  containerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  contextNoteRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  stepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepNumberText: {
    fontSize: 12,
    fontWeight: '600',
  },
  groupTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: spacing.xs,
  },
  listItem: {
    fontSize: 14,
    lineHeight: 21,
    marginBottom: spacing.xs,
    paddingLeft: spacing.xs,
    letterSpacing: -0.1,
  },
  stepItem: {
    fontSize: 14,
    lineHeight: 20,
    flex: 1,
    letterSpacing: -0.1,
  },
  shoppingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: 10,
    marginBottom: spacing.xs,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '500',
  },
  itemQty: {
    fontSize: 12,
    marginTop: 2,
  },
  containerText: {
    fontSize: 14,
    lineHeight: 20,
    flex: 1,
    letterSpacing: -0.1,
  },
  contextNote: {
    fontSize: 13,
    fontStyle: 'italic',
    lineHeight: 18,
    flex: 1,
    letterSpacing: -0.1,
  },
  tipsSection: {
    padding: spacing.md,
    borderRadius: 12,
    marginTop: spacing.sm,
  },
  actionButtons: {
    flexDirection: 'column',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(128, 128, 128, 0.2)',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 16,
    minWidth: 0,
    width: '100%',
  },
  actionButtonSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
  },
  actionButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
    flex: 1,
  },
});

// Memoized message bubble for better performance
interface MessageBubbleProps {
  message: ChatMessage;
  holoBubbleColor: string;
  userBubbleColor: string;
  textColor: string;
  isLight: boolean;
  index?: number;
  /**
   * Render assistant responses as plain text bubbles only, suppressing every
   * structured card (recipe suggestions, storage, how-to, etc.). Used by the
   * recipe-scoped chat, which must only answer about the attached recipe in
   * text — never surface a separate recipe card or other rich cards.
   */
  plainTextOnly?: boolean;
  /**
   * Build a meal plan the way this message's buttons were tapped. Absent in the
   * scoped chats, which never ask the question.
   */
  onPlanModeSelect?: (
    choiceMessageId: string,
    mode: PlanBuildMode
  ) => boolean | Promise<boolean>;
  /**
   * Run a quick action tapped under this answer (open a recipe, add to the
   * shopping list, go somewhere in the app). Without it no chips are shown.
   */
  onQuickAction?: (action: HoloQuickAction) => void | Promise<void>;
  /** Whether this is the newest assistant answer: only it offers the app-wide chips. */
  isLast?: boolean;
  /** Which chat renders the bubble; drives the quick actions offered. */
  quickActionScope?: HoloQuickActionScope;
  /** Surface-specific chips shown first (e.g. the recipe panel's "Add missing to list"). */
  extraQuickActions?: HoloQuickAction[];
}

export const MessageBubble: React.FC<MessageBubbleProps> = React.memo(({
  message,
  holoBubbleColor,
  userBubbleColor,
  textColor,
  isLight,
  index = 0,
  plainTextOnly = false,
  onPlanModeSelect,
  onQuickAction,
  isLast = false,
  quickActionScope = 'main',
  extraQuickActions,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  // Use dark text in light mode, light text in dark mode for Holo messages
  const holoTextColor = isLight ? '#0D3B3C' : '#FFFFFF';
  const quickActions =
    onQuickAction && message.role === 'assistant' && !message.pending ? (
      <HoloQuickActions
        message={message}
        scope={quickActionScope}
        isLast={isLast}
        extra={extraQuickActions}
        onRun={onQuickAction}
      />
    ) : null;
  
  // Animation for message bubble
  const isUser = message.role === 'user';
  const { animatedStyle } = useMessageBubbleAnimation(index, isUser);
  
  // Glassmorphic styles
  const glassStyle = getGlassmorphicStyle(isLight);
  const shadowStyle = getEnhancedShadow();

  // Long-press on any assistant message opens the AI-content report dialog.
  // Required for App Store / Play Store + EU AI Act compliance.
  const handleReportAssistant = React.useCallback(() => {
    if (message.role !== 'assistant') return;
    presentReportAiDialog({
      feature: 'holo',
      messageId: String(message.id ?? ''),
      contentExcerpt: (message.content ?? '').slice(0, 2048),
    });
  }, [message.id, message.role, message.content]);
  
  // User messages with glassmorphism
  if (message.role === 'user') {
    return (
      <Animated.View
        style={[
          animatedStyle,
          {
            alignSelf: 'flex-end',
            marginBottom: spacing.xs,
            maxWidth: MESSAGE_BUBBLE_MAX_WIDTH,
            flexShrink: 1,
          },
        ]}
      >
        <View
          style={[
            styles.messageBubble,
            styles.userBubble,
            {
              ...shadowStyle,
              backgroundColor: isLight 
                ? 'rgba(50, 192, 181, 0.18)' 
                : 'rgba(50, 192, 181, 0.2)',
              borderColor: isLight
                ? 'rgba(50, 192, 181, 0.4)'
                : 'rgba(50, 192, 181, 0.3)',
              borderWidth: 1,
            },
          ]}
        >
        <Text style={[styles.messageText, { color: textColor, textAlign: 'right' }]}>
          {message.content}
        </Text>
        </View>
      </Animated.View>
    );
  }
  
  // Check for structured data in metadata
  const structuredType = message.metadata?.type;
  const structuredData = message.metadata?.data;
  
  // Render structured responses (unless the caller wants plain text only, e.g.
  // the recipe-scoped chat, which never shows a separate recipe/other card).
  if (structuredType && structuredData && !plainTextOnly) {
    return (
      <Animated.View style={[animatedStyle, styles.structuredMessageContainer]}>
        {/* The gap lives here, not on the container above: the text bubble and
            the card are siblings inside this wrapper, so the container's gap
            never applied between them. */}
        <TouchableOpacity style={styles.structuredMessageStack} activeOpacity={1} onLongPress={handleReportAssistant} accessibilityHint={t('holo.reportResponseHint')}>
        {/* Text message bubble */}
        {message.content?.trim() && (
          <View
            style={[
              styles.messageBubble,
              styles.holoBubble,
              {
                ...shadowStyle,
                ...getChatBubbleStyle(isLight),
              },
            ]}
          >
            <AnswerText
              content={message.content}
              textColor={holoTextColor}
              accentColor={colors.deepTurquoise}
              textStyle={styles.messageText}
            />
          </View>
        )}
        
        {/* Structured card */}
        {structuredType === 'expiring_items' && (
          <ExpiringItemsCard
            items={structuredData.items || []}
            isStreaming={message.pending}
          />
        )}
        
        {structuredType === 'inventory_summary' && structuredData.counts && (
          <InventorySummaryCard
            counts={structuredData.counts}
            isStreaming={message.pending}
          />
        )}
        
        {structuredType === 'inventory_list' && (
          <InventoryListCard
            items={structuredData.items || []}
            title={t('holo.yourInventory')}
            icon="cube-outline"
            isStreaming={message.pending}
          />
        )}
        
        {structuredType === 'shopping_list' && structuredData.shoppingList && (
          <ShoppingListCard
            shoppingList={structuredData.shoppingList}
            isLight={isLight}
            holoTextColor={holoTextColor}
          />
        )}
        
        {structuredType === 'shopping_list' && !structuredData.shoppingList && Array.isArray(structuredData.items) && structuredData.items.length > 0 && (
          <InventoryListCard
            items={structuredData.items}
            title={t('holo.shoppingListTitle')}
            icon="cart-outline"
            isStreaming={message.pending}
          />
        )}
        
        {structuredType === 'recipe_suggestions' && structuredData.recipe && (
          <RecipeCard
            recipe={structuredData.recipe}
            isLight={isLight}
            holoTextColor={holoTextColor}
          />
        )}
        
        {structuredType === 'storage' && structuredData.storage && (
          <StorageCard
            storage={structuredData.storage}
            isLight={isLight}
            holoTextColor={holoTextColor}
          />
        )}
        
        {structuredType === 'howto' && structuredData.howto && (
          <HowToCard
            howto={structuredData.howto}
            isLight={isLight}
            holoTextColor={holoTextColor}
          />
        )}

        {structuredType === 'week_plan' && structuredData.weekPlan && (
          <WeekPlanCard
            weekPlan={structuredData.weekPlan}
            isLight={isLight}
            holoTextColor={holoTextColor}
          />
        )}

        {structuredType === 'plan_mode_choice' && structuredData.planModeChoice && (
          <PlanModeChoiceCard
            modes={structuredData.planModeChoice.modes || []}
            isLight={isLight}
            onSelect={(mode) => onPlanModeSelect?.(message.id, mode) ?? false}
          />
        )}

        {structuredType === 'product_rule' && typeof structuredData.name === 'string' && structuredData.name && (
          <ProductRuleAnswerCard productKey={structuredData.productKey ?? null} name={structuredData.name} />
        )}
        </TouchableOpacity>
        {quickActions}
      </Animated.View>
    );
  }
  
  // Check if message is a structured recipe (assistant messages only). In the
  // recipe-scoped chat (plainTextOnly) we intentionally skip this so answers
  // render as a plain text bubble instead of a full recipe card.
  const isRecipe = !plainTextOnly && message.role === 'assistant' && (
    message.content.includes('Ingredients:') ||
    message.content.includes('Steps:') ||
    message.content.includes('kcal')
  );
  
  // Assistant messages: use RecipeMessageCard for structured content
  if (isRecipe) {
    return (
      <Animated.View style={animatedStyle}>
        <TouchableOpacity activeOpacity={1} onLongPress={handleReportAssistant} accessibilityHint={t('holo.reportResponseHint')}>
          <RecipeMessageCard
            content={message.content}
            imageUrl={message.metadata?.image_url}
            isStreaming={message.pending}
          />
        </TouchableOpacity>
        {quickActions}
      </Animated.View>
    );
  }
  
  // Plain assistant messages
  const trimmedContent = message.content?.trim() || '';
  if (!trimmedContent) return null;
  
  return (
    <>
      <Animated.View
        style={[
          animatedStyle,
          {
            alignSelf: 'flex-start',
            marginBottom: spacing.xs,
            maxWidth: MESSAGE_BUBBLE_MAX_WIDTH,
            flexShrink: 1,
          },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.85}
          onLongPress={handleReportAssistant}
          accessibilityHint={t('holo.reportResponseHint')}
        >
          <View
            style={[
              styles.messageBubble,
              styles.holoBubble,
              {
                ...shadowStyle,
                ...getChatBubbleStyle(isLight),
              },
            ]}
          >
          <AnswerText
            content={trimmedContent}
            textColor={holoTextColor}
            accentColor={colors.deepTurquoise}
            textStyle={styles.messageText}
          />
          </View>
        </TouchableOpacity>
      </Animated.View>
      {quickActions}
    </>
  );
}, (prevProps, nextProps) => {
  return (
    prevProps.message.id === nextProps.message.id &&
    prevProps.message.content === nextProps.message.content &&
    prevProps.message.pending === nextProps.message.pending &&
    prevProps.message.metadata === nextProps.message.metadata &&
    prevProps.isLight === nextProps.isLight &&
    prevProps.plainTextOnly === nextProps.plainTextOnly &&
    prevProps.isLast === nextProps.isLast &&
    prevProps.onQuickAction === nextProps.onQuickAction &&
    prevProps.extraQuickActions === nextProps.extraQuickActions
  );
});

/**
 * Chat v2: the structured card for an answer type the v2 bubble does not
 * restyle (inventory, storage, how-to, week plan, plan-mode choice), drawn
 * with the cards above so every server answer still renders. Recipe
 * suggestions, expiring products and shopping lists have their own v2 cards
 * and only fall through here when their payload is missing its card data.
 */
export function renderLegacyChatCard(
  message: ChatV2Message,
  opts: {
    isLight: boolean;
    holoTextColor: string;
    onPlanModeSelect?: (choiceMessageId: string, mode: PlanBuildMode) => boolean | Promise<boolean>;
  }
): React.ReactNode {
  const type = message.metadata?.type;
  const data = message.metadata?.data as Record<string, any> | undefined;
  if (!type || !data) return null;
  const { isLight, holoTextColor, onPlanModeSelect } = opts;
  switch (type) {
    case 'expiring_items':
      return <ExpiringItemsCard items={data.items || []} isStreaming={message.pending} />;
    case 'inventory_summary':
      return data.counts ? <InventorySummaryCard counts={data.counts} isStreaming={message.pending} /> : null;
    case 'inventory_list':
      return <InventoryListCard items={data.items || []} title={i18nTitle('holo.yourInventory')} icon="cube-outline" isStreaming={message.pending} />;
    case 'shopping_list':
      // With nothing to list, the answer is its text: an empty card here read
      // "Your inventory is empty" under a shopping answer.
      return data.shoppingList ? (
        <ShoppingListCard shoppingList={data.shoppingList} isLight={isLight} holoTextColor={holoTextColor} />
      ) : Array.isArray(data.items) && data.items.length > 0 ? (
        <InventoryListCard items={data.items} title={i18nTitle('holo.shoppingListTitle')} icon="cart-outline" isStreaming={message.pending} />
      ) : null;
    case 'recipe_suggestions':
      return data.recipe ? <RecipeCard recipe={data.recipe} isLight={isLight} holoTextColor={holoTextColor} /> : null;
    case 'storage':
      return data.storage ? <StorageCard storage={data.storage} isLight={isLight} holoTextColor={holoTextColor} /> : null;
    case 'howto':
      return data.howto ? <HowToCard howto={data.howto} isLight={isLight} holoTextColor={holoTextColor} /> : null;
    case 'week_plan':
      return data.weekPlan ? <WeekPlanCard weekPlan={data.weekPlan} isLight={isLight} holoTextColor={holoTextColor} /> : null;
    case 'plan_mode_choice':
      return data.planModeChoice ? (
        <PlanModeChoiceCard modes={data.planModeChoice.modes || []} isLight={isLight} onSelect={(mode) => onPlanModeSelect?.(message.id, mode) ?? false} />
      ) : null;
    case 'product_rule':
      return typeof data.name === 'string' && data.name ? <ProductRuleAnswerCard productKey={data.productKey ?? null} name={data.name} /> : null;
    default:
      return null;
  }
}

// Titles for the two inventory-list fallbacks; a plain function has no hook.
function i18nTitle(key: string): string {
  return i18n.t(key);
}
