/**
 * RecipeChatPanel — the full-page "Ask Holo about this recipe" card.
 *
 * Presented as a full-screen modal over the recipe detail screen (no navigation)
 * and styled exactly like the premium Holo chat: hero gradient background, Holo
 * avatar, glass chat card and composer. It reuses the extracted
 * `RecipeAttachmentCard` (the "Ask me anything about this recipe" hint + the
 * "RECIPE ATTACHED" card — kept as-is), `HoloChatComposer`, the shared
 * `useHoloVoiceRecording` hook and the exported `MessageBubble` / `ThinkingDots`
 * from the Holo chat screen — nothing is restyled or reimplemented.
 *
 * The assistant is scoped to the attached recipe: the structured recipe is sent
 * with every message via `chatService.sendRecipeChatMessage`, which the backend
 * scopes to that recipe.
 *
 * The transcript lives in local state, but it is also stored: the panel opens
 * on a fresh chat and past ones are reached through the history icon, which
 * lists the chats about this recipe alone.
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  TextInput,
  TouchableOpacity,
  PanResponder,
  LayoutAnimation,
  UIManager,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { RootStackParamList } from '@/navigation/types';
import { KeyboardAwareScrollView } from '@/components/ui/KeyboardAwareScrollView';
import { Card } from '@/components/ui/Card';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { HoloHologram } from '@/components/holo/HoloHologram';
import { ChatScrollButtons } from '@/components/holo/ChatScrollButtons';
import { ChatHistoryPanel } from '@/components/holo/ChatHistoryPanel';
import { spacing, layout, textStyles } from '@/theme';
import { useTheme } from '@/hooks/useTheme';
import { useHoloStore } from '@/store/useHoloStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { holoAlert } from '@/store/useHoloPromptStore';
import { chatService, isPremiumRequiredError, chatRefusalMessage } from '@/services/chatService';
import type { ChatMessage } from '@/store/useChatStore';
import { buildConversationContext } from '@/utils/conversationMemory';
import { ScopedAnswerCard, type ScopedAnswerData } from '@/components/holo/ScopedAnswerCard';
import {
  HoloQuickActions,
  useHoloQuickActionRunner,
  type HoloQuickAction,
} from '@/components/holo/HoloQuickActions';
import { useInventoryStore } from '@/store/useInventoryStore';
import { parseIngredientAmount } from '@/utils/ingredientAmount';
import { MessageBubble, ThinkingDots } from '@/screens/holo/HoloScreen';
import { isFeatureEnabled } from '@/services/featureFlags';
import { matchesAcrossLanguages } from '@/hooks/useProductTranslation';
import { detectServingsRequest, scaleIngredients, servingsShortfall } from '@/components/holo/chatV2/servingsScale';
import type { SwapsResult } from '@/recipes/swapApi';
import { RecipeAttachmentCard } from './RecipeAttachmentCard';
import { RecipeChatViewV2, type SwapChoice } from './RecipeChatViewV2';
import { HoloChatComposer } from './HoloChatComposer';
import { useComposerAboveKeyboard } from './useComposerAboveKeyboard';
import { useHoloVoiceRecording } from './useHoloVoiceRecording';
import { useChatPhotoAttachment } from '@/features/holoChatPhoto/useChatPhotoAttachment';
import type { RecipeChatAttachment } from './types';

// Smooth spring reveal for the expandable full-recipe view. LayoutAnimation is
// used (instead of Reanimated entering/layout animations) because this panel is
// presented inside a Modal, where Reanimated entering animations don't fire —
// which would otherwise leave the expanded view stuck invisible.
if (
  Platform.OS === 'android' &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}
const EXPAND_LAYOUT_ANIMATION = {
  duration: 280,
  create: { type: 'easeInEaseOut', property: 'opacity' },
  update: { type: 'spring', springDamping: 0.85 },
  delete: { type: 'easeInEaseOut', property: 'opacity' },
} as const;

interface RecipeChatPanelProps {
  attachment: RecipeChatAttachment;
  /** Close the full-page card (back button, "×" affordance, hardware back). */
  onClose: () => void;
  /**
   * Chat v2 (`chat_topics`) only. The recipe screen's fridge swap plan, so a
   * swap Holo suggests can be applied with the screen's own machinery; and the
   * servings setter for "Use N servings". Without them the cards are informational.
   */
  swapPlan?: SwapsResult | null;
  onApplySwap?: (choice: SwapChoice, mode: 'save' | 'today') => void;
  swapBusy?: boolean;
  onUseServings?: (servings: number) => void;
}

export const RecipeChatPanel: React.FC<RecipeChatPanelProps> = ({ attachment, onClose, swapPlan = null, onApplySwap, swapBusy = false, onUseServings }) => {
  const { t } = useTranslation();
  const isV2 = isFeatureEnabled('chat_topics');
  const theme = useTheme();
  const colors = theme.colors;
  const isLight = colors.scheme === 'light';
  const personality = useHoloStore((s) => s.personality);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();

  // Floating scroll-arrow visibility, derived from the ScrollView's scroll metrics.
  const [showScrollUp, setShowScrollUp] = React.useState(false);
  const [showScrollDown, setShowScrollDown] = React.useState(false);
  const arrowVisibilityRef = React.useRef({ up: false, down: false });
  const scrollMetricsRef = React.useRef({ contentHeight: 0, layoutHeight: 0, offsetY: 0 });

  const accentSurface = isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.28)';
  const holoBubbleColor = isLight ? 'rgba(166, 245, 232, 0.45)' : 'rgba(166, 245, 232, 0.2)';
  const userBubbleColor = isLight ? 'rgba(255, 255, 255, 0.65)' : 'rgba(0, 0, 0, 0.45)';

  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  // Read inside send callbacks, which must not be rebuilt on every new message.
  const messagesRef = React.useRef<ChatMessage[]>(messages);
  React.useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  // The stored conversation these turns belong to. Null on a fresh chat until
  // the first answer comes back with the id its turn created. Mirrored in a ref
  // for the same reason as the messages.
  const [conversationId, setConversationId] = React.useState<string | null>(null);
  const conversationIdRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);
  const [showHistory, setShowHistory] = React.useState(false);
  const [input, setInput] = React.useState('');
  const [isSending, setIsSending] = React.useState(false);
  const [animationState, setAnimationState] = React.useState<'idle' | 'thinking' | 'talking'>('idle');
  // Whether the attached recipe card is expanded into the full recipe view.
  const [expanded, setExpanded] = React.useState(false);
  const inputRef = React.useRef<TextInput>(null);
  const scrollViewRef = React.useRef<any>(null);

  const setExpandedAnimated = React.useCallback((value: boolean) => {
    LayoutAnimation.configureNext(EXPAND_LAYOUT_ANIMATION);
    setExpanded(value);
  }, []);
  const toggleExpanded = React.useCallback(() => {
    LayoutAnimation.configureNext(EXPAND_LAYOUT_ANIMATION);
    setExpanded((prev) => !prev);
  }, []);

  // Swipe up on the recipe card expands the full view; swipe down collapses it.
  // PanResponder (built into RN) is used so it works inside the fullscreen Modal
  // without an extra gesture-handler root.
  const swipePanResponder = React.useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) =>
        Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_evt, g) => {
        if (g.dy < -18) setExpandedAnimated(true);
        else if (g.dy > 18) setExpandedAnimated(false);
      },
    })
  ).current;

  const applyArrowVisibility = React.useCallback((offsetY: number, contentHeight: number, layoutHeight: number) => {
    const threshold = 24;
    const y = Math.max(0, offsetY);
    const canScroll = contentHeight > layoutHeight + threshold;
    const atTop = y <= threshold;
    const atBottom = y >= contentHeight - layoutHeight - threshold;
    const nextUp = canScroll && !atTop;
    const nextDown = canScroll && !atBottom;
    if (nextUp === arrowVisibilityRef.current.up && nextDown === arrowVisibilityRef.current.down) {
      return;
    }
    arrowVisibilityRef.current = { up: nextUp, down: nextDown };
    setShowScrollUp(nextUp);
    setShowScrollDown(nextDown);
  }, []);

  const scrollToBottom = React.useCallback(() => {
    const { contentHeight, layoutHeight } = scrollMetricsRef.current;
    const maxY = Math.max(0, contentHeight - layoutHeight);
    if (maxY > 0) {
      scrollViewRef.current?.scrollTo({ y: maxY, animated: true });
      scrollMetricsRef.current.offsetY = maxY;
      applyArrowVisibility(maxY, contentHeight, layoutHeight);
    } else {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }
  }, [applyArrowVisibility]);

  const scrollToTop = React.useCallback(() => {
    scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    scrollMetricsRef.current.offsetY = 0;
    applyArrowVisibility(0, scrollMetricsRef.current.contentHeight, scrollMetricsRef.current.layoutHeight);
  }, [applyArrowVisibility]);

  // Track scroll position to toggle the floating scroll arrows.
  // - Up chevron shows unless we're already at the top.
  // - Down chevron shows unless we're already at the bottom.
  // - Both hide when the content is shorter than one screen.
  const handleScroll = React.useCallback((event: any) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    scrollMetricsRef.current = {
      contentHeight: contentSize.height,
      layoutHeight: layoutMeasurement.height,
      offsetY: Math.max(0, contentOffset.y),
    };
    applyArrowVisibility(
      scrollMetricsRef.current.offsetY,
      contentSize.height,
      layoutMeasurement.height,
    );
  }, [applyArrowVisibility]);

  React.useEffect(() => {
    if (messages.length > 0) {
      requestAnimationFrame(() => scrollToBottom());
    }
  }, [messages, scrollToBottom]);

  // The composer's camera: a photo attached to the next question (chat v2),
  // not the photo-meal flow.
  const photo = useChatPhotoAttachment();

  const sendText = React.useCallback(
    async (rawText: string) => {
      const typed = rawText.trim();
      const attached = isV2 ? photo.attachment : null;
      const displayText = typed || (attached ? t('holoChatV2.photo.defaultQuestion') : '');
      if (!displayText || isSending) return;
      const photoMeta = attached ? { image_uri: attached.uri } : undefined;

      // Structured recipe JSON for the backend's recipe-scoped system prompt.
      const recipeJson: Record<string, unknown> = {
        title: attachment.title,
        ...(attachment.details?.servings != null ? { servings: attachment.details.servings } : {}),
        ...(attachment.details?.timeMinutes != null ? { time_minutes: attachment.details.timeMinutes } : {}),
        ...(attachment.details?.calories != null ? { calories_kcal: attachment.details.calories } : {}),
        ingredients: attachment.details?.ingredients ?? [],
        steps: attachment.details?.steps ?? [],
      };
      const userMessage: ChatMessage = {
        id: `recipe_chat_user_${Date.now()}`,
        role: 'user',
        content: typed,
        metadata: photoMeta,
        created_at: new Date().toISOString(),
      };
      const assistantId = `recipe_chat_assistant_${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        userMessage,
        { id: assistantId, role: 'assistant', content: '', pending: true },
      ]);
      setIsSending(true);
      setAnimationState('thinking');

      let streamedContent = '';
      try {
        let uploaded: { path: string } | null = null;
        if (attached) {
          uploaded = await photo.upload();
          if (!uploaded) {
            // Told why already; the photo stays in the composer for a retry.
            setMessages((prev) => prev.filter((m) => m.id !== assistantId && m.id !== userMessage.id));
            setInput(typed);
            return;
          }
          photo.clear();
        }
        const response = await chatService.sendRecipeChatMessage(
          {
            message: displayText,
            personality,
            screenContext: { screen: 'recipe' },
            conversationId: conversationIdRef.current ?? undefined,
            photo: uploaded ?? undefined,
            recipeContext: {
              recipe: recipeJson,
              recipeId: attachment.recipeId,
              offTopicMessage: t(
                'holo.recipeChat.offTopic',
                'Here I can only help with this recipe. Ask me anything about it.'
              ),
            },
            conversationContext: buildConversationContext(messagesRef.current),
          },
          (chunk: string) => {
            streamedContent += chunk;
            if (streamedContent.length > 0) setAnimationState('idle');
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: streamedContent, pending: false } : m
              )
            );
          }
        );

        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...response.assistantMessage, id: assistantId, pending: false, metadata: { ...response.assistantMessage.metadata, ...photoMeta } }
              : m
          )
        );
        // The first answer of a fresh chat reports the conversation its turn
        // created; holding it is what keeps the rest of the session in one row
        // of the history list instead of one row per question.
        if (response.conversationId) setConversationId(response.conversationId);
      } catch (error) {
        // The server is the authority on the plan. When it says this chat needs
        // Premium, the local subscription state is stale — refresh it and send
        // the user to the upgrade screen instead of a generic failure message.
        if (isPremiumRequiredError(error)) {
          void useSubscriptionStore.getState().fetchSubscription();
          setMessages((prev) => prev.filter((m) => m.id !== assistantId));
          onClose();
          navigation.navigate('Pricing', {
            source: 'locked_feature',
            sourceFeature: 'chat.premium_holo',
            requiredPlan: 'premium',
          });
          return;
        }
        console.error('[RecipeChatPanel] Error sending message:', error);
        // A spent allowance is not a failure, and saying "something went wrong"
        // reads as a bug the user should retry into. The toast named the limit
        // already; the bubble says the same thing where the answer would be.
        const refusal = chatRefusalMessage(error);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: refusal ?? t('holo.recipeChat.error', 'Something went wrong. Try again.'),
                  pending: false,
                }
              : m
          )
        );
      } finally {
        setIsSending(false);
        setAnimationState('idle');
      }
    },
    [attachment, isSending, isV2, navigation, onClose, personality, photo, t]
  );

  // Chat v2: "Make it for 4." is arithmetic on the recipe's own lines, so it
  // is answered here with the servings card and never sent to the model. The
  // sentence names the first thing the fridge cannot cover.
  const inventoryItemsForScale = useInventoryStore((s) => s.items);
  const [usedServings, setUsedServings] = React.useState<number | null>(null);
  const sendOrScale = React.useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      const lines = attachment.details?.ingredients ?? [];
      const target = isV2 && lines.length > 0 && !isSending ? detectServingsRequest(text, attachment.details?.servings) : null;
      if (target == null) return sendText(text);
      const from = attachment.details?.servings && attachment.details.servings > 0 ? attachment.details.servings : 1;
      const scale = scaleIngredients(lines, from, target);
      if (scale.rows.length === 0) return sendText(text);
      const shortfall = servingsShortfall(scale, inventoryItemsForScale, matchesAcrossLanguages);
      const sentence = shortfall
        ? t(shortfall.missing ? 'holoChatV2.recipeChat.scaled_missing' : 'holoChatV2.recipeChat.scaled_short', { count: target, name: shortfall.name, amount: shortfall.amount })
        : t('holoChatV2.recipeChat.scaled_ok', { count: target });
      const now = Date.now();
      setMessages((prev) => [
        ...prev,
        { id: `recipe_chat_user_${now}`, role: 'user', content: text, created_at: new Date().toISOString() },
        { id: `recipe_chat_assistant_${now}`, role: 'assistant', content: sentence, created_at: new Date().toISOString(), metadata: { type: 'servings_scale', data: { to: target } } } as ChatMessage,
      ]);
    },
    [attachment.details, inventoryItemsForScale, isSending, isV2, sendText, t]
  );
  const handleUseServings = React.useCallback(
    (servings: number) => {
      onUseServings?.(servings);
      setUsedServings(servings);
    },
    [onUseServings]
  );

  const handleSend = React.useCallback(() => {
    const text = input.trim();
    if (!text && !(isV2 && photo.attachment)) return;
    setInput('');
    void sendOrScale(text);
  }, [input, isV2, photo.attachment, sendOrScale]);

  const startFreshChat = React.useCallback(() => {
    setMessages([]);
    setConversationId(null);
    setInput('');
  }, []);

  /**
   * Throw this conversation away for good.
   *
   * A trash icon has to mean gone, so the stored conversation goes with the
   * transcript on screen — leaving it in the history list would make the button
   * look broken. A chat that was never answered has nothing stored yet, so it
   * just clears.
   */
  const handleClearChat = React.useCallback(() => {
    holoAlert(
      t('holo.history.deleteTitle'),
      t('holo.history.deleteMessage'),
      [
        { text: t('holo.history.cancel'), style: 'cancel' },
        {
          text: t('holo.history.delete'),
          style: 'destructive',
          onPress: async () => {
            const stored = conversationIdRef.current;
            if (!stored) {
              startFreshChat();
              return;
            }
            try {
              const deleted = await chatService.deleteConversation(stored);
              if (!deleted) {
                holoAlert(t('holo.history.deleteFailedTitle'), t('holo.history.deleteFailed'));
                return;
              }
              startFreshChat();
            } catch {
              holoAlert(t('holo.history.deleteFailedTitle'), t('holo.history.deleteFailed'));
            }
          },
        },
      ],
      { cancelable: true }
    );
  }, [startFreshChat, t]);

  const handleOpenConversation = React.useCallback(async (id: string) => {
    const restored = await chatService.fetchConversation(id);
    if (!restored) return false;
    setMessages(restored);
    setConversationId(id);
    setShowHistory(false);
    return true;
  }, []);

  const handleHistoryNewChat = React.useCallback(() => {
    startFreshChat();
    setShowHistory(false);
  }, [startFreshChat]);

  const handleConversationDeleted = React.useCallback(
    (id: string) => {
      // The row that just went was the chat behind this list; writing further
      // turns into it would recreate a conversation the user deleted.
      if (conversationIdRef.current === id) startFreshChat();
    },
    [startFreshChat]
  );

  // Tapping the "Ask me..." subtitle scrolls to and focuses the composer.
  const handlePlaceholderPress = React.useCallback(() => {
    scrollToBottom();
    setTimeout(() => inputRef.current?.focus(), 300);
  }, [scrollToBottom]);

  const { isRecording, recordingDuration, handleVoicePress } = useHoloVoiceRecording({
    onTranscript: (text) => void sendOrScale(text),
  });

  const { composerRef, onComposerLayout, keyboardSpacerHeight } = useComposerAboveKeyboard({
    scrollViewRef,
    getScrollOffset: () => scrollMetricsRef.current.offsetY,
  });

  const visibleMessages = messages.filter(
    (msg) => msg.role !== 'assistant' || msg.content.trim() !== '' || msg.pending
  );
  const lastAssistantId = [...visibleMessages].reverse().find((m) => m.role === 'assistant' && !m.pending)?.id;

  // Quick actions under every answer: "Add missing to list" with the recipe's
  // ingredients the fridge does not have, plus the shared app-wide chips. The
  // panel is a Modal, so leaving the screen closes it first.
  const inventoryItems = useInventoryStore((s) => s.items);
  const missingIngredients = React.useMemo(() => {
    const lines = attachment.details?.ingredients ?? [];
    const have = inventoryItems.map((i) => (i.name || '').toLowerCase());
    return lines
      .map((line) => parseIngredientAmount(line).name)
      .filter((name) => {
        const key = name.toLowerCase();
        return key.length > 0 && !have.some((h) => h.includes(key) || key.includes(h));
      });
  }, [attachment.details?.ingredients, inventoryItems]);
  const extraQuickActions = React.useMemo<HoloQuickAction[]>(
    () =>
      missingIngredients.length
        ? [
            {
              id: 'shopping:add',
              label: t('holo.quickActions.addMissingToList'),
              run: {
                kind: 'add_to_shopping',
                items: missingIngredients,
                recipeId: attachment.recipeId,
                recipeTitle: attachment.title,
              },
            },
          ]
        : [],
    [attachment.recipeId, attachment.title, missingIngredients, t]
  );
  const runQuickAction = useHoloQuickActionRunner({
    send: sendOrScale,
    beforeNavigate: onClose,
    returnRoute: { route: 'RecipeDetail', params: { recipeId: attachment.recipeId } },
  });

  // Legacy composer camera: the panel is a Modal, so the photo screen opens
  // after it closes. Chat v2 attaches the photo to the question instead.
  const openCamera = React.useCallback(() => {
    onClose();
    navigation.navigate('PhotoMeal');
  }, [navigation, onClose]);

  // Structured recipe data for the expandable full-recipe view.
  const details = attachment.details;
  const hasTime = details?.timeMinutes != null && details.timeMinutes > 0;
  const hasServings = details?.servings != null && details.servings > 0;

  // The history takes over the whole panel rather than opening a route: this
  // chat is a modal over the recipe, and pushing a screen from inside it would
  // land behind the modal.
  if (showHistory) {
    return (
      <ChatHistoryPanel
        scope="recipe"
        scopeId={attachment.recipeId}
        variant={isV2 ? 'v2' : 'legacy'}
        onOpen={handleOpenConversation}
        onNewChat={handleHistoryNewChat}
        onBack={() => setShowHistory(false)}
        onDeleted={handleConversationDeleted}
      />
    );
  }

  if (isV2) {
    return (
      <RecipeChatViewV2
        attachment={attachment}
        messages={visibleMessages}
        isSending={isSending}
        input={input}
        onChangeInput={setInput}
        onSend={handleSend}
        inputRef={inputRef}
        isRecording={isRecording}
        recordingDuration={recordingDuration}
        onVoicePress={handleVoicePress}
        onCameraPress={photo.pick}
        photoAttachment={photo.attachment ? { uri: photo.attachment.uri, onRemove: photo.clear } : null}
        onClose={onClose}
        onHistory={() => setShowHistory(true)}
        sendText={sendOrScale}
        runQuickAction={runQuickAction}
        missingIngredients={missingIngredients}
        stock={inventoryItems}
        sameProduct={matchesAcrossLanguages}
        swapPlan={swapPlan}
        onApplySwap={onApplySwap}
        swapBusy={swapBusy}
        onUseServings={onUseServings ? handleUseServings : undefined}
        usedServings={usedServings}
        expanded={expanded}
        onToggleExpanded={toggleExpanded}
      />
    );
  }

  return (
    <ScreenBackground variant="hero">
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <KeyboardAwareScrollView
            ref={scrollViewRef}
            // Keyboard avoidance is handled by `useComposerAboveKeyboard`: the
            // library's own does not reach a field inside a Modal, which this
            // panel is presented as.
            enabled={false}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            bounces={Platform.OS === 'ios'}
            overScrollMode={Platform.OS === 'android' ? 'never' : undefined}
            scrollEnabled={true}
            nestedScrollEnabled={true}
            onScroll={handleScroll}
            onScrollBeginDrag={handleScroll}
            onScrollEndDrag={handleScroll}
            onMomentumScrollEnd={handleScroll}
            scrollEventThrottle={16}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <TouchableOpacity
                  style={[styles.clearButton, { backgroundColor: accentSurface }]}
                  onPress={onClose}
                  accessibilityRole="button"
                  accessibilityLabel={t('common.back', 'Back')}
                >
                  <Ionicons name="arrow-back" size={18} color={colors.deepTurquoise} />
                </TouchableOpacity>
                <View>
                  <Text style={[styles.kicker, { color: colors.mintTeal }]}>{t('holo.kicker')}</Text>
                  <Text style={[styles.title, { color: colors.text }]}>{t('holo.title')}</Text>
                </View>
              </View>
              <View style={styles.headerRight}>
                <TouchableOpacity
                  style={[styles.clearButton, { backgroundColor: accentSurface }]}
                  onPress={() => setShowHistory(true)}
                  accessibilityRole="button"
                  accessibilityLabel={t('holo.history.title')}
                >
                  <Ionicons name="time-outline" size={16} color={colors.deepTurquoise} />
                </TouchableOpacity>
                {messages.length > 0 && (
                  <TouchableOpacity
                    style={[styles.clearButton, { backgroundColor: accentSurface }]}
                    onPress={handleClearChat}
                    accessibilityRole="button"
                    accessibilityLabel={t('holo.history.delete')}
                  >
                    <Ionicons name="trash-outline" size={16} color={colors.deepTurquoise} />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Hero card with Holo avatar */}
            <Card style={styles.heroCard} padding={spacing['3xl']}>
              <View style={[styles.avatarRing, { backgroundColor: accentSurface, borderColor: accentSurface }]}>
                <HoloHologram size={140} intensity={1.0} interactive={false} animationState={animationState} imageSource={require('@/assets/holo/holo_chef.png')} />
              </View>
              <Text style={[styles.heroTitle, { color: colors.text }]}>
                {`${t('holo.recipeChat.greeting', "Hi! I'm Holo.")} ${t('holo.recipeChat.hint')}`}
              </Text>
              <TouchableOpacity onPress={handlePlaceholderPress} activeOpacity={0.7}>
                <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]}>
                  {t('holo.placeholder')}
                </Text>
              </TouchableOpacity>
            </Card>

            {/* Attached recipe (accent) — the recipe this chat is scoped to.
                Tap the chevron or swipe the card to expand the full recipe. */}
            <View {...swipePanResponder.panHandlers}>
              <RecipeAttachmentCard
                attachment={attachment}
                showHint={false}
                variant="accent"
                onRemove={onClose}
                expandable
                expanded={expanded}
                onToggleExpand={toggleExpanded}
              />
              {expanded && details && (
                <View
                  style={[
                    styles.fullRecipe,
                    {
                      backgroundColor: isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(0, 0, 0, 0.4)',
                      borderColor: isLight ? 'rgba(50, 192, 181, 0.3)' : 'rgba(50, 192, 181, 0.35)',
                    },
                  ]}
                >
                  <Text style={[styles.fullRecipeTitle, { color: colors.text }]}>
                    {attachment.title}
                  </Text>

                  {(hasTime || hasServings) && (
                    <View style={styles.metaRow}>
                      {hasTime && (
                        <View style={[styles.metaBadge, { backgroundColor: accentSurface }]}>
                          <Ionicons name="time-outline" size={14} color={colors.deepTurquoise} />
                          <Text style={[styles.metaText, { color: colors.deepTurquoise }]}>
                            {details.timeMinutes} {t('recipeDetailScreen.units.min')}
                          </Text>
                        </View>
                      )}
                      {hasServings && (
                        <View style={[styles.metaBadge, { backgroundColor: accentSurface }]}>
                          <Ionicons name="people-outline" size={14} color={colors.deepTurquoise} />
                          <Text style={[styles.metaText, { color: colors.deepTurquoise }]}>
                            {t('recipeDetailScreen.servingsCount', { count: details.servings ?? 0 })}
                          </Text>
                        </View>
                      )}
                    </View>
                  )}

                  {details.ingredients.length > 0 && (
                    <View style={styles.fullRecipeSection}>
                      <Text style={[styles.sectionLabel, { color: colors.deepTurquoise }]}>
                        {t('recipeDetailScreen.ingredients')}
                      </Text>
                      {details.ingredients.map((ing, i) => (
                        <View key={`ing_${i}`} style={styles.ingredientRow}>
                          <Text style={[styles.bullet, { color: colors.deepTurquoise }]}>•</Text>
                          <Text style={[styles.ingredientText, { color: colors.text }]}>{ing}</Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {details.steps.length > 0 && (
                    <View style={styles.fullRecipeSection}>
                      <Text style={[styles.sectionLabel, { color: colors.deepTurquoise }]}>
                        {t('recipeDetailScreen.instructions')}
                      </Text>
                      {details.steps.map((step, i) => (
                        <View key={`step_${i}`} style={styles.stepRow}>
                          <View style={[styles.stepNumber, { backgroundColor: accentSurface }]}>
                            <Text style={[styles.stepNumberText, { color: colors.deepTurquoise }]}>
                              {i + 1}
                            </Text>
                          </View>
                          <Text style={[styles.stepText, { color: colors.text }]}>{step}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* In-chat guide — what this recipe-scoped chat can help with.
                Shown only before the conversation starts. */}
            {messages.length === 0 && (
              <View
                style={[
                  styles.guideCard,
                  {
                    backgroundColor: isLight ? 'rgba(50, 192, 181, 0.06)' : 'rgba(50, 192, 181, 0.12)',
                    borderColor: isLight ? 'rgba(50, 192, 181, 0.15)' : 'rgba(50, 192, 181, 0.25)',
                  },
                ]}
              >
                <Text style={[styles.guideTitle, { color: colors.deepTurquoise }]}>
                  {t('holo.recipeChat.guide.title')}
                </Text>
                {(['item1', 'item2', 'item3', 'item4'] as const).map((key) => (
                  <View key={key} style={styles.guideRow}>
                    <Text style={[styles.guideBullet, { color: colors.deepTurquoise }]}>•</Text>
                    <Text style={[styles.guideText, { color: colors.textSecondary }]}>
                      {t(`holo.recipeChat.guide.${key}`)}
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {/* Messages — only once the conversation has started. */}
            {messages.length > 0 && (
              <Card style={styles.chatCard} padding={spacing['2xl']}>
                <View style={styles.messagesContainer}>
                  {visibleMessages.map((msg, index) =>
                    msg.role === 'assistant' ? (
                      <React.Fragment key={msg.id}>
                        <ScopedAnswerCard
                          content={msg.content}
                          answer={(msg.metadata as any)?.recipeAnswer as ScopedAnswerData | undefined}
                          iconName="restaurant-outline"
                          isLight={isLight}
                          textColor={colors.text}
                          secondaryColor={colors.textSecondary}
                          accentColor={colors.deepTurquoise}
                          accentSurface={accentSurface}
                        />
                        <HoloQuickActions
                          message={msg}
                          scope="recipe"
                          isLast={msg.id === lastAssistantId}
                          extra={extraQuickActions}
                          onRun={runQuickAction}
                        />
                      </React.Fragment>
                    ) : (
                      <MessageBubble
                        key={msg.id}
                        message={msg}
                        holoBubbleColor={holoBubbleColor}
                        userBubbleColor={userBubbleColor}
                        textColor={colors.text}
                        isLight={isLight}
                        index={index}
                        plainTextOnly
                      />
                    )
                  )}
                  {isSending && (
                    <View style={styles.thinkingRow}>
                      <ThinkingDots color={isLight ? '#0D3B3C' : '#FFFFFF'} />
                    </View>
                  )}
                </View>
              </Card>
            )}

            {/* Spacer pins the composer to the bottom when the content is
                shorter than the screen (fresh chat with no messages yet). */}
            <View style={styles.composerSpacer} />

            {/* Composer. The wrapper carries no style of its own — it is only
                there to be measured against the keyboard. */}
            <View ref={composerRef} onLayout={onComposerLayout}>
              <HoloChatComposer
                value={input}
                onChangeText={setInput}
                onSend={handleSend}
                placeholder={t('holo.placeholder')}
                inputRef={inputRef}
                isSending={isSending}
                sendDisabled={!input.trim() || isSending}
                isRecording={isRecording}
                recordingDuration={recordingDuration}
                onVoicePress={handleVoicePress}
                wrapperStyle={styles.composer}
              />
            </View>

            {/* Scroll range for the lift above the keyboard; 0 while it is closed. */}
            {keyboardSpacerHeight > 0 && <View style={{ height: keyboardSpacerHeight }} />}
        </KeyboardAwareScrollView>

        <ChatScrollButtons
          visibleUp={showScrollUp}
          visibleDown={showScrollDown}
          onUp={scrollToTop}
          onDown={scrollToBottom}
          isLight={isLight}
          accentColor={colors.deepTurquoise}
          bottomOffset={insets.bottom + 96}
        />
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    paddingHorizontal: layout.screenPaddingLarge,
    paddingTop: spacing['2xl'],
    paddingBottom: spacing['4xl'],
    flexGrow: 1,
  },
  composerSpacer: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing['2xl'],
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  clearButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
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
  // In-chat guide card — same visual language as the shopping chat's goal
  // cards (subtle turquoise tint, 14px radius, 1px border).
  guideCard: {
    marginTop: spacing.md,
    // Guaranteed breathing room above the composer: the flexible spacer below
    // collapses to 0 once the content is taller than the screen.
    marginBottom: spacing.lg,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  guideTitle: {
    ...textStyles.caption,
    textTransform: 'uppercase',
    letterSpacing: 2,
    fontWeight: '600',
    marginBottom: spacing.sm,
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.xs,
  },
  guideBullet: {
    fontSize: 13,
    lineHeight: 19,
    marginRight: spacing.sm,
  },
  guideText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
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
  thinkingRow: {
    alignSelf: 'flex-start',
    paddingVertical: Platform.OS === 'android' ? 4 : 6,
    paddingHorizontal: spacing.sm,
  },
  composer: {
    marginBottom: spacing['2xl'],
  },
  // Full recipe view (revealed when the recipe card is expanded).
  fullRecipe: {
    marginTop: spacing.sm,
    marginBottom: spacing['2xl'],
    borderRadius: 22,
    borderWidth: 1,
    padding: spacing.lg,
  },
  fullRecipeTitle: {
    ...textStyles.h2,
    fontSize: 18,
    marginBottom: spacing.md,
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
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
  },
  fullRecipeSection: {
    marginTop: spacing.sm,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: spacing.sm,
  },
  ingredientRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  bullet: {
    fontSize: 15,
    lineHeight: 21,
  },
  ingredientText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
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
    fontWeight: '700',
  },
  stepText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
  },
  // Formatted assistant answer card (recipe-scoped chat).
});

export default RecipeChatPanel;
