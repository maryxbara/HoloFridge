/**
 * ShoppingChatPanel — the full-page "Holo Suggestions" chat on the Shopping
 * List page.
 *
 * Presented as a full-screen modal over the shopping list (no navigation) and
 * styled exactly like the recipe-scoped Holo chat: hero gradient background,
 * Holo avatar, glass chat card and composer. It reuses the extracted
 * `HoloChatComposer`, the shared `useHoloVoiceRecording` hook and the exported
 * `MessageBubble` / `ThinkingDots` from the Holo chat screen — nothing is
 * restyled or reimplemented. The attached context is the current shopping
 * list, rendered by `ShoppingListAttachmentCard` (expandable like the recipe
 * card).
 *
 * Opening state offers the five existing suggestion goals (Budget-Friendly,
 * Balanced, Premium, Weekly Plan, Essentials Only) as tappable cards behind a
 * collapsed "what you can ask" header; tapping one sends it as the user's
 * message and triggers the same
 * /api/shopping-list/ai-suggestions generation flow as the old sheet. Any
 * list Holo proposes — from a goal or from free text — is shown as a card
 * with a single confirm CTA ("Apply to my list"); only on tap does the real
 * shopping list change.
 */

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  TextInput,
  TouchableOpacity,
} from 'react-native';
import { FitText } from '@/components/ui/FitText';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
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
import { useMeasurementSystem } from '@/hooks/useMeasurementSystem';
import { useHoloStore } from '@/store/useHoloStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { holoAlert } from '@/store/useHoloPromptStore';
import { chatService, isPremiumRequiredError, chatRefusalMessage } from '@/services/chatService';
import { apiClient } from '@/services/api';
import { parseLimitError, limitRefusalMessage } from '@/services/limitErrorToast';
import type { ChatMessage } from '@/store/useChatStore';
import { MessageBubble, ThinkingDots } from '@/screens/holo/HoloScreen';
import { HoloChatComposer } from '@/features/holoRecipeChat/HoloChatComposer';
import { useComposerAboveKeyboard } from '@/features/holoRecipeChat/useComposerAboveKeyboard';
import { useChatPhotoAttachment } from '@/features/holoChatPhoto/useChatPhotoAttachment';
import { useHoloVoiceRecording } from '@/features/holoRecipeChat/useHoloVoiceRecording';
import { ShoppingListAttachmentCard } from './ShoppingListAttachmentCard';
import { ShoppingChatViewV2 } from './ShoppingChatViewV2';
import type { ShoppingChatListItem, ShoppingProposal, ShoppingProposalItem } from './types';
import { isFeatureEnabled } from '@/services/featureFlags';
import { matchesAcrossLanguages } from '@/hooks/useProductTranslation';
import { countryAdjustedPriceUSD, estimateItemPriceUSD } from '@/utils/averageProductPrices';
import { convertPrice } from '@/utils/currencyConversion';
import { formatMoney, toMinor } from '@/utils/money';
import { inverseItems, itemsToApply, type ListChange } from '@/components/holo/chatV2/listChanges';
import { buildConversationContext } from '@/utils/conversationMemory';
import { ScopedAnswerCard, type ScopedAnswerData } from '@/components/holo/ScopedAnswerCard';
import {
  HoloQuickActions,
  useHoloQuickActionRunner,
  type HoloQuickAction,
} from '@/components/holo/HoloQuickActions';

// The same five suggestion goals as the old "Holo Suggestions" sheet — ids and
// icons unchanged; titles/subtitles come from the existing
// `shopping.aiSuggestions.goals.*` locale keys.
const SHOPPING_GOALS = [
  { id: 'cheaper', icon: 'trending-down-outline' },
  { id: 'balanced', icon: 'scale-outline' },
  { id: 'premium', icon: 'diamond-outline' },
  { id: 'weekly', icon: 'calendar-outline' },
  { id: 'essentials', icon: 'basket-outline' },
] as const;

// Vertical gap between the suggestion goal cards.
const GOAL_GAP = 8;
// Slightly larger gap between the last goal card and the composer ("Ask me…").
const COMPOSER_GAP = 20;

interface ShoppingChatPanelProps {
  /** Current shopping list items (already merged with family items). */
  items: ShoppingChatListItem[];
  /**
   * Id of the list on screen, or null for a guest list that only exists on the
   * device. Sent so the backend reads the same list wherever it needs the
   * persisted rows instead of picking one of the user's lists at random.
   */
  listId: string | null;
  /** Formatted estimated total for the attachment summary, or '' when unknown. */
  estimatedTotalText: string;
  /** Current budget target (in the user's currency), if set. */
  budget: number | null;
  /** User currency code, e.g. "EUR". */
  currencyCode: string;
  /** Localizes a raw product name for display inside proposal cards. */
  translateProductName: (name: string) => string;
  /**
   * Applies a confirmed proposal to the real shopping list. Only called from
   * the explicit "Apply to my list" CTA — never automatically.
   */
  onApplyProposal: (items: ShoppingProposalItem[]) => Promise<void>;
  /** Close the full-page card (back button, hardware back). */
  onClose: () => void;
  /**
   * Chat v2 (`chat_topics`) only: the estimated total in minor units (for
   * "your list is now about €12.10") and the user's country for the estimated
   * price differences on a changes card.
   */
  estimatedTotalMinor?: number | null;
  countryCode?: string;
}


/**
 * Names and actions of the last list Holo proposed in this session, so it can
 * answer "why isn't X on the list?" without the client resending everything.
 */
const lastProposedItems = (
  messages: ChatMessage[]
): Array<{ name: string; action?: string }> | undefined => {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const proposal = (messages[i].metadata as any)?.shoppingProposal as ShoppingProposal | undefined;
    if (proposal?.items?.length) {
      return proposal.items.map((item) => ({ name: item.name, action: item.action }));
    }
  }
  return undefined;
};

/**
 * ProposalCard — a list Holo proposes, rendered as a confirmable card in chat.
 * Uses the same glass surfaces as the recipe chat answer card and the same
 * action colors/labels as the existing AI suggestions result screen.
 */
interface ProposalCardProps {
  messageId: string;
  proposal: ShoppingProposal;
  isLight: boolean;
  colors: any;
  translateProductName: (name: string) => string;
  applied: boolean;
  applying: boolean;
  /** Takes the message and proposal so the parent can pass one stable handler. */
  onApply: (messageId: string, proposal: ShoppingProposal) => void;
}

// Memoized so a reply streaming in above does not re-render every proposal
// already on screen. The handler is passed by reference rather than as an
// inline closure, otherwise this memo could never bail out.
const ProposalCard: React.FC<ProposalCardProps> = React.memo(function ProposalCard({
  messageId,
  proposal,
  isLight,
  colors,
  translateProductName,
  applied,
  applying,
  onApply,
}: ProposalCardProps) {
  const { t } = useTranslation();
  const { translateUnit } = useMeasurementSystem();

  return (
    <View
      style={[
        styles.proposalCard,
        {
          backgroundColor: isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(0, 0, 0, 0.4)',
          borderColor: isLight ? 'rgba(50, 192, 181, 0.3)' : 'rgba(50, 192, 181, 0.35)',
        },
      ]}
    >
      {proposal.items.map((item, index) => {
        const actionColor = item.action === 'add' ? '#4CAF50'
          : item.action === 'remove' ? '#FF6B6B'
          : item.action === 'replace' ? '#FF9800'
          : colors.deepTurquoise;
        const actionLabel = item.action === 'add' ? t('shopping.aiSuggestions.actionAdd', 'New')
          : item.action === 'remove' ? t('shopping.aiSuggestions.actionRemove', 'Remove')
          : item.action === 'replace' ? t('shopping.aiSuggestions.actionReplace', 'Replace')
          : t('shopping.aiSuggestions.actionKeep', 'Keep');
        const isRemoved = item.action === 'remove';

        return (
          <View key={`prop_${index}_${item.name}`} style={styles.proposalRow}>
            <View style={styles.proposalRowMain}>
              <Text
                style={[
                  styles.proposalItemName,
                  {
                    color: colors.text,
                    textDecorationLine: isRemoved ? 'line-through' : 'none',
                    opacity: isRemoved ? 0.5 : 1,
                  },
                ]}
                numberOfLines={1}
              >
                {translateProductName(item.name)}
              </Text>
              <View style={[styles.proposalQtyBadge, { backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.08)' }]}>
                <Text style={[styles.proposalQtyText, { color: colors.textSecondary }]}>
                  {item.unit && item.unit !== 'pieces' && item.unit !== 'pcs'
                    ? `${item.quantity} ${translateUnit(item.unit)}`
                    : `× ${item.quantity}`}
                </Text>
              </View>
              <View style={[styles.proposalActionBadge, { backgroundColor: actionColor + '18' }]}>
                <Text style={[styles.proposalActionText, { color: actionColor }]}>
                  {actionLabel}
                </Text>
              </View>
            </View>
            {!!item.reason && (
              <Text style={[styles.proposalReason, { color: colors.textSecondary }]} numberOfLines={2}>
                {item.reason}
              </Text>
            )}
          </View>
        );
      })}

      <TouchableOpacity
        style={[
          styles.proposalApplyBtn,
          {
            backgroundColor: applied
              ? (isLight ? 'rgba(50, 192, 181, 0.12)' : 'rgba(50, 192, 181, 0.25)')
              : colors.deepTurquoise,
            opacity: applying ? 0.6 : 1,
          },
        ]}
        onPress={() => onApply(messageId, proposal)}
        disabled={applied || applying}
        activeOpacity={0.85}
      >
        <Ionicons
          name={applied ? 'checkmark-circle' : 'cart-outline'}
          size={18}
          color={applied ? colors.deepTurquoise : '#FFFFFF'}
        />
        <Text style={[styles.proposalApplyText, { color: applied ? colors.deepTurquoise : '#FFFFFF' }]}>
          {applied ? t('holo.shoppingChat.applied') : t('holo.shoppingChat.apply')}
        </Text>
      </TouchableOpacity>
    </View>
  );
});

export const ShoppingChatPanel: React.FC<ShoppingChatPanelProps> = ({
  items,
  listId,
  estimatedTotalText,
  budget,
  currencyCode,
  translateProductName,
  onApplyProposal,
  onClose,
  estimatedTotalMinor = null,
  countryCode,
}) => {
  const { t, i18n } = useTranslation();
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
  // Whether the attached shopping list card is expanded into the full list view.
  const [expanded, setExpanded] = React.useState(false);
  // Whether the "what you can ask" guide reveals the suggestion goal cards.
  // Collapsed by default — the goals appear only after tapping the header.
  const [goalsExpanded, setGoalsExpanded] = React.useState(false);
  // Proposal confirm state: which proposal message was applied / is applying.
  const [appliedMessageIds, setAppliedMessageIds] = React.useState<Set<string>>(new Set());
  const [applyingMessageId, setApplyingMessageId] = React.useState<string | null>(null);
  const inputRef = React.useRef<TextInput>(null);
  const scrollViewRef = React.useRef<any>(null);

  const toggleExpanded = React.useCallback(() => {
    setExpanded((prev) => !prev);
  }, []);

  const toggleGoalsExpanded = React.useCallback(() => {
    setGoalsExpanded((prev) => !prev);
  }, []);

  // Same chevron flip (and spring config) as the attached shopping list card.
  const goalsChevronProgress = useSharedValue(0);
  React.useEffect(() => {
    goalsChevronProgress.value = withSpring(goalsExpanded ? 1 : 0, {
      damping: 15,
      stiffness: 150,
      mass: 0.8,
    });
  }, [goalsExpanded, goalsChevronProgress]);
  const goalsChevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${goalsChevronProgress.value * 180}deg` }],
  }));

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

  // Track scroll position to toggle the floating scroll arrows (same rules as
  // the recipe chat panel).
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

  const appendAssistantMessage = React.useCallback(
    (content: string, metadata?: Record<string, unknown>) => {
      setMessages((prev) => [
        ...prev,
        {
          id: `shopping_chat_assistant_${Date.now()}`,
          role: 'assistant',
          content,
          ...(metadata ? { metadata } : {}),
          created_at: new Date().toISOString(),
        } as ChatMessage,
      ]);
    },
    []
  );

  /**
   * Goal tap — the same generation flow the old sheet triggered: send the goal
   * as the user's message, call /api/shopping-list/ai-suggestions with the
   * same payload, and render the result as a confirmable proposal card.
   */
  const handleGoalPress = React.useCallback(
    async (goalId: string) => {
      if (isSending) return;
      const goalTitle = t(`shopping.aiSuggestions.goals.${goalId}.title`);
      setMessages((prev) => [
        ...prev,
        {
          id: `shopping_chat_user_${Date.now()}`,
          role: 'user',
          content: goalTitle,
          created_at: new Date().toISOString(),
        },
      ]);

      // Same empty-list rule as the old sheet, surfaced as a chat reply.
      if (items.length === 0) {
        appendAssistantMessage(
          t('shopping.aiSuggestions.emptyMessage', 'Add some items to your shopping list first, then use Holo to optimize it.')
        );
        return;
      }

      setIsSending(true);
      setAnimationState('thinking');
      try {
        const token = useAuthStore.getState().session?.access_token;
        const response = await apiClient.post<{
          mode: string;
          summary: string;
          items: ShoppingProposalItem[];
          estimatedSavings?: string;
          /** The conversation this turn was stored in, so the next one appends to it. */
          conversationId?: string | null;
        }>('/api/shopping-list/ai-suggestions', {
          mode: goalId,
          currentItems: items.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            unit: i.unit,
            category: i.category,
          })),
          budget,
          currency: currencyCode,
          language: i18n.language || 'en',
          // A goal tap is a turn of this chat like any other, so it goes into
          // the same conversation. The title travels because it is what the
          // panel showed as the user's message, already in their language.
          conversationId: conversationIdRef.current ?? undefined,
          listId,
          goalTitle,
        }, token || undefined, 45000, { userAction: true });

        if (response.data?.conversationId) setConversationId(response.data.conversationId);

        if (response.success && response.data && Array.isArray(response.data.items)) {
          const summaryText = [response.data.summary, response.data.estimatedSavings]
            .filter(Boolean)
            .join('\n');
          appendAssistantMessage(summaryText, {
            shoppingProposal: {
              summary: response.data.summary,
              items: response.data.items,
            } satisfies ShoppingProposal,
            goalId,
          });
        } else {
          // Same reasoning as the free-text path: a refusal gets the copy that
          // names the spent allowance, not an invitation to try again.
          const refusal = limitRefusalMessage(
            response.limitError ??
              parseLimitError({ error: response.errorCode, code: response.code })
          );
          appendAssistantMessage(
            refusal ??
              t('shopping.aiSuggestions.errorGeneric', 'Failed to generate suggestions. Please try again.')
          );
        }
      } catch (error) {
        console.error('[ShoppingChatPanel] AI suggestions error:', error);
        appendAssistantMessage(
          t('shopping.aiSuggestions.errorGeneric', 'Failed to generate suggestions. Please try again.')
        );
      } finally {
        setIsSending(false);
        setAnimationState('idle');
      }
    },
    [isSending, items, listId, budget, currencyCode, i18n.language, t, appendAssistantMessage]
  );

  // The composer's camera: a photo attached to the next question (chat v2),
  // not the photo-meal flow.
  const photo = useChatPhotoAttachment();

  /** Free-text chat — shopping-list-scoped model call with full context. */
  const sendText = React.useCallback(
    async (rawText: string) => {
      const typed = rawText.trim();
      const attached = isV2 ? photo.attachment : null;
      const displayText = typed || (attached ? t('holoChatV2.photo.defaultQuestion') : '');
      if (!displayText || isSending) return;
      const photoMeta = attached ? { image_uri: attached.uri } : undefined;

      const userMessage: ChatMessage = {
        id: `shopping_chat_user_${Date.now()}`,
        role: 'user',
        content: typed,
        metadata: photoMeta,
        created_at: new Date().toISOString(),
      };
      const assistantId = `shopping_chat_assistant_${Date.now()}`;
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
        const response = await chatService.sendShoppingChatMessage(
          {
            message: displayText,
            personality,
            screenContext: { screen: 'holo' },
            conversationId: conversationIdRef.current ?? undefined,
            photo: uploaded ?? undefined,
            shoppingContext: {
              shoppingList: items.map((i) => ({
                name: i.name,
                quantity: i.quantity,
                unit: i.unit,
                category: i.category,
              })),
              budget,
              currency: currencyCode,
              offTopicMessage: t(
                'holo.shoppingChat.offTopic',
                'Here I can only help with your shopping list. Ask me anything about it.'
              ),
              listId,
              lastProposal: lastProposedItems(messagesRef.current),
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
            sourceFeature: 'shopping.ai_suggestions',
            requiredPlan: 'premium',
            returnRoute: 'Main',
            returnParams: { screen: 'ShoppingList' },
          });
          return;
        }
        console.error('[ShoppingChatPanel] Error sending message:', error);
        // A spent allowance is not a failure, and saying "something went wrong"
        // reads as a bug the user should retry into. The toast named the limit
        // already; the bubble says the same thing where the answer would be.
        const refusal = chatRefusalMessage(error);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: refusal ?? t('holo.shoppingChat.error', 'Something went wrong. Try again.'),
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
    [items, listId, budget, currencyCode, isSending, isV2, navigation, onClose, personality, photo, t]
  );

  const handleSend = React.useCallback(() => {
    const text = input.trim();
    if (!text && !(isV2 && photo.attachment)) return;
    setInput('');
    sendText(text);
  }, [input, isV2, photo.attachment, sendText]);

  const startFreshChat = React.useCallback(() => {
    setMessages([]);
    setConversationId(null);
    setInput('');
    setAppliedMessageIds(new Set());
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
    // A proposal from a past chat was made against the list as it was then, so
    // it starts un-applied: the user decides again with today's list in view.
    setAppliedMessageIds(new Set());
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

  /**
   * The single confirm CTA — the ONLY path that mutates the real shopping
   * list. Everything Holo proposes stays a suggestion until this runs.
   */
  const handleApplyProposal = React.useCallback(
    async (messageId: string, proposal: ShoppingProposal) => {
      if (applyingMessageId || appliedMessageIds.has(messageId)) return;
      setApplyingMessageId(messageId);
      try {
        await onApplyProposal(proposal.items);
        setAppliedMessageIds((prev) => {
          const next = new Set(prev);
          next.add(messageId);
          return next;
        });
      } catch (error) {
        console.error('[ShoppingChatPanel] Apply proposal error:', error);
        appendAssistantMessage(
          t('shopping.aiSuggestions.applyError', 'Failed to apply changes. Please try again.')
        );
      } finally {
        setApplyingMessageId(null);
      }
    },
    [applyingMessageId, appliedMessageIds, onApplyProposal, t, appendAssistantMessage]
  );

  // Chat v2: a proposal is a card of toggled changes. "Apply N changes" sends
  // exactly the ones left on through the same `onApplyProposal`, then a
  // confirmation bubble carries the inverse set so Undo can put the rows back.
  const [keptMessageIds, setKeptMessageIds] = React.useState<Set<string>>(new Set());
  const [undoneMessageIds, setUndoneMessageIds] = React.useState<Set<string>>(new Set());
  const formatMinor = React.useCallback((minor: number) => formatMoney({ amount: minor, currency: currencyCode }), [currencyCode]);
  const priceMinor = React.useCallback(
    (name: string, quantity: number, unit: string): number | null => {
      const usd = estimateItemPriceUSD(name, quantity, unit);
      if (!Number.isFinite(usd) || usd <= 0) return null;
      return toMinor(convertPrice(countryAdjustedPriceUSD(usd, countryCode), currencyCode), currencyCode);
    },
    [countryCode, currencyCode]
  );
  const handleApplyChanges = React.useCallback(
    async (messageId: string, enabled: ListChange[]) => {
      if (applyingMessageId || appliedMessageIds.has(messageId) || enabled.length === 0) return;
      setApplyingMessageId(messageId);
      try {
        const chosen = new Set(enabled.map((c) => c.id));
        await onApplyProposal(itemsToApply(enabled, chosen));
        setAppliedMessageIds((prev) => new Set(prev).add(messageId));
        const delta = enabled.reduce<number | null>((sum, c) => (sum == null || c.deltaMinor == null ? null : sum + c.deltaMinor), 0);
        const newTotal = estimatedTotalMinor != null && delta != null ? estimatedTotalMinor + delta : null;
        appendAssistantMessage(
          newTotal != null
            ? t('holoChatV2.listChat.applied_total', { count: enabled.length, total: formatMinor(Math.max(0, newTotal)) })
            : t('holoChatV2.listChat.applied', { count: enabled.length }),
          { type: 'changes_applied', data: { count: enabled.length, inverse: inverseItems(enabled) } }
        );
      } catch (error) {
        console.error('[ShoppingChatPanel] Apply changes error:', error);
        appendAssistantMessage(t('shopping.aiSuggestions.applyError', 'Failed to apply changes. Please try again.'));
      } finally {
        setApplyingMessageId(null);
      }
    },
    [applyingMessageId, appliedMessageIds, appendAssistantMessage, estimatedTotalMinor, formatMinor, onApplyProposal, t]
  );
  const handleKeepList = React.useCallback((messageId: string) => setKeptMessageIds((prev) => new Set(prev).add(messageId)), []);
  const handleUndo = React.useCallback(
    async (messageId: string) => {
      if (applyingMessageId || undoneMessageIds.has(messageId)) return;
      const message = messagesRef.current.find((m) => String(m.id) === messageId);
      const inverse = ((message?.metadata as any)?.data?.inverse ?? []) as ShoppingProposalItem[];
      if (!inverse.length) return;
      setApplyingMessageId(messageId);
      try {
        await onApplyProposal(inverse);
        setUndoneMessageIds((prev) => new Set(prev).add(messageId));
        appendAssistantMessage(t('holoChatV2.listChat.undone'));
      } catch (error) {
        console.error('[ShoppingChatPanel] Undo error:', error);
        appendAssistantMessage(t('shopping.aiSuggestions.applyError', 'Failed to apply changes. Please try again.'));
      } finally {
        setApplyingMessageId(null);
      }
    },
    [applyingMessageId, appendAssistantMessage, onApplyProposal, t, undoneMessageIds]
  );

  const { isRecording, recordingDuration, handleVoicePress } = useHoloVoiceRecording({
    onTranscript: (text) => sendText(text),
  });

  const { composerRef, onComposerLayout, keyboardSpacerHeight } = useComposerAboveKeyboard({
    scrollViewRef,
    getScrollOffset: () => scrollMetricsRef.current.offsetY,
  });

  const visibleMessages = React.useMemo(
    () => messages.filter((msg) => msg.role !== 'assistant' || msg.content.trim() !== ''),
    [messages],
  );
  const lastAssistantId = React.useMemo(
    () => [...visibleMessages].reverse().find((m) => m.role === 'assistant' && !m.pending)?.id,
    [visibleMessages],
  );

  // Quick actions under every answer — shared with the other Holo chats. The
  // panel is a Modal, so leaving the screen closes it first.
  const extraQuickActions = React.useMemo<HoloQuickAction[]>(
    () => [{ id: 'nav:recipes', label: t('holo.quickActions.openRecipes'), run: { kind: 'navigate', target: 'recipes' } }],
    [t],
  );
  const runQuickAction = useHoloQuickActionRunner({
    send: sendText,
    beforeNavigate: onClose,
    returnRoute: { route: 'Main', params: { screen: 'ShoppingList' } },
  });

  // Attachment summary: "{N} items · est. {total}" — composed from the same
  // localized fragments the shopping page hero already uses.
  const itemsLabel =
    items.length === 1
      ? t('shopping.hero.item', 'item')
      : t('shopping.hero.items', 'items');
  const attachmentTitle = [
    `${items.length} ${itemsLabel}`,
    estimatedTotalText ? `${t('shopping.hero.est', 'est.')} ${estimatedTotalText}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  // The history takes over the whole panel rather than opening a route: this
  // chat is a modal over the shopping list, and pushing a screen from inside it
  // would land behind the modal.
  if (showHistory) {
    return (
      <ChatHistoryPanel
        scope="shopping"
        scopeId={listId}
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
      <ShoppingChatViewV2
        items={items}
        estimatedTotalText={estimatedTotalText}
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
        sendText={sendText}
        runQuickAction={runQuickAction}
        onGoal={(goalId) => void handleGoalPress(goalId)}
        translateProductName={translateProductName}
        sameProduct={matchesAcrossLanguages}
        priceMinor={priceMinor}
        formatMinor={formatMinor}
        priceNote={t('holoChatV2.listChat.price_note')}
        onApplyChanges={handleApplyChanges}
        onKeepList={handleKeepList}
        onUndo={handleUndo}
        appliedMessageIds={appliedMessageIds}
        keptMessageIds={keptMessageIds}
        undoneMessageIds={undoneMessageIds}
        applyingMessageId={applyingMessageId}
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

            {/* Hero card with Holo avatar and the shopping greeting */}
            <Card style={styles.heroCard} padding={spacing['3xl']}>
              <View style={[styles.avatarRing, { backgroundColor: accentSurface, borderColor: accentSurface }]}>
                <HoloHologram size={140} intensity={1.0} interactive={false} animationState={animationState} imageSource={require('@/assets/holo/holo_shopping.png')} />
              </View>
              <Text style={[styles.heroTitle, { color: colors.text }]}>
                {t('holo.shoppingChat.greeting')}
              </Text>
              <TouchableOpacity onPress={handlePlaceholderPress} activeOpacity={0.7}>
                <Text style={[styles.heroSubtitle, { color: colors.textSecondary }]}>
                  {t('holo.placeholder')}
                </Text>
              </TouchableOpacity>
            </Card>

            {/* Attached shopping list — the list this chat is scoped to.
                Tap the chevron to expand the full list. */}
            <View>
              <ShoppingListAttachmentCard
                title={attachmentTitle}
                expanded={expanded}
                onToggleExpand={toggleExpanded}
              />
              {expanded && (
                <View
                  style={[
                    styles.fullList,
                    {
                      backgroundColor: isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(0, 0, 0, 0.4)',
                      borderColor: isLight ? 'rgba(50, 192, 181, 0.3)' : 'rgba(50, 192, 181, 0.35)',
                    },
                  ]}
                >
                  {items.map((item, i) => (
                    <View key={`sli_${i}`} style={styles.fullListRow}>
                      <Text style={[styles.bullet, { color: colors.deepTurquoise }]}>•</Text>
                      <Text style={[styles.fullListItemText, { color: colors.text }]} numberOfLines={1}>
                        {item.displayName}
                      </Text>
                      <Text style={[styles.fullListQtyText, { color: colors.textSecondary }]}>
                        {item.quantityText}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* Opening state — the five suggestion goals as tappable cards
                inside the chat (same content as the old sheet). */}
            {messages.length === 0 && (
              <View style={styles.goalsBlock}>
                {/* Short in-chat guide — what this list-scoped chat can do.
                    Doubles as the toggle that reveals the goal cards. */}
                <TouchableOpacity
                  style={styles.guideBlock}
                  onPress={toggleGoalsExpanded}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: goalsExpanded }}
                  accessibilityLabel={
                    goalsExpanded
                      ? t('holo.shoppingChat.collapse')
                      : t('holo.shoppingChat.expand')
                  }
                  activeOpacity={0.7}
                >
                  <View style={styles.guideTextBlock}>
                    <Text style={[styles.guideTitle, { color: colors.deepTurquoise }]}>
                      {t('holo.shoppingChat.guide.title')}
                    </Text>
                    <Text style={[styles.guideText, { color: colors.textSecondary }]}>
                      {t('holo.shoppingChat.guide.text')}
                    </Text>
                  </View>
                </TouchableOpacity>
                {/* Collapsed keeps the first goal visible as a teaser. */}
                {(goalsExpanded ? SHOPPING_GOALS : SHOPPING_GOALS.slice(0, 1)).map((goal) => (
                  <TouchableOpacity
                    key={goal.id}
                    style={[
                      styles.goalCard,
                      {
                        backgroundColor: isLight ? 'rgba(50, 192, 181, 0.06)' : 'rgba(50, 192, 181, 0.12)',
                        borderColor: isLight ? 'rgba(50, 192, 181, 0.15)' : 'rgba(50, 192, 181, 0.25)',
                      },
                    ]}
                    onPress={() => handleGoalPress(goal.id)}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.goalIconCircle, { backgroundColor: accentSurface }]}>
                      <Ionicons name={goal.icon as any} size={20} color={colors.deepTurquoise} />
                    </View>
                    <View style={styles.goalContent}>
                      <Text style={[styles.goalTitle, { color: colors.text }]}>
                        {t(`shopping.aiSuggestions.goals.${goal.id}.title`)}
                      </Text>
                      <FitText style={[styles.goalSubtitle, { color: colors.textSecondary }]} numberOfLines={2}>
                        {t(`shopping.aiSuggestions.goals.${goal.id}.subtitle`)}
                      </FitText>
                    </View>
                    {goal.id === SHOPPING_GOALS[0].id && (
                      <TouchableOpacity
                        style={[styles.guideToggle, { backgroundColor: accentSurface }]}
                        onPress={toggleGoalsExpanded}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: goalsExpanded }}
                        accessibilityLabel={
                          goalsExpanded
                            ? t('holo.shoppingChat.collapse')
                            : t('holo.shoppingChat.expand')
                        }
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        activeOpacity={0.7}
                      >
                        <Animated.View style={goalsChevronStyle}>
                          <Ionicons name="chevron-down" size={18} color={colors.deepTurquoise} />
                        </Animated.View>
                      </TouchableOpacity>
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Messages — only once the conversation has started. */}
            {messages.length > 0 && (
              <Card style={styles.chatCard} padding={spacing['2xl']}>
                <View
                  style={styles.messagesContainer}
                >
                  {visibleMessages.map((msg, index) => {
                    const proposal = (msg.metadata as any)?.shoppingProposal as
                      | ShoppingProposal
                      | undefined;
                    return (
                      <React.Fragment key={msg.id}>
                        {msg.role === 'assistant' ? (
                          <ScopedAnswerCard
                            content={msg.content}
                            answer={
                              (msg.metadata as any)?.shoppingAnswer as ScopedAnswerData | undefined
                            }
                            iconName="cart-outline"
                            isLight={isLight}
                            textColor={colors.text}
                            secondaryColor={colors.textSecondary}
                            accentColor={colors.deepTurquoise}
                            accentSurface={accentSurface}
                          />
                        ) : (
                          <MessageBubble
                            message={msg}
                            holoBubbleColor={holoBubbleColor}
                            userBubbleColor={userBubbleColor}
                            textColor={colors.text}
                            isLight={isLight}
                            index={index}
                            plainTextOnly
                          />
                        )}
                        {msg.role === 'assistant' && proposal && proposal.items?.length > 0 && (
                          <ProposalCard
                            messageId={String(msg.id)}
                            proposal={proposal}
                            isLight={isLight}
                            colors={colors}
                            translateProductName={translateProductName}
                            applied={appliedMessageIds.has(String(msg.id))}
                            applying={applyingMessageId === String(msg.id)}
                            onApply={handleApplyProposal}
                          />
                        )}
                        {msg.role === 'assistant' && (
                          <HoloQuickActions
                            message={msg}
                            scope="shopping"
                            isLast={msg.id === lastAssistantId}
                            extra={extraQuickActions}
                            onRun={runQuickAction}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                  {isSending && (
                    <View style={styles.thinkingRow}>
                      <ThinkingDots color={isLight ? '#0D3B3C' : '#FFFFFF'} />
                    </View>
                  )}
                </View>
              </Card>
            )}

            {/* In the opening (goals) state the composer sits a fixed
                COMPOSER_GAP below the last goal card. Once the conversation
                starts, the flexible spacer pins the composer to the bottom
                when content is short. */}
            {messages.length === 0 ? (
              <View style={{ height: COMPOSER_GAP }} />
            ) : (
              <View style={styles.composerSpacer} />
            )}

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

        {/* Floating scroll arrows only once a conversation exists: in the
            opening state they land on the goal card's expand chevron (same
            right edge) and swallow its taps. */}
        <ChatScrollButtons
          visibleUp={showScrollUp && messages.length > 0}
          visibleDown={showScrollDown && messages.length > 0}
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
  // Full shopping list view (revealed when the attachment card is expanded).
  fullList: {
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    borderRadius: 22,
    borderWidth: 1,
    padding: spacing.lg,
  },
  fullListRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  bullet: {
    fontSize: 15,
    lineHeight: 21,
  },
  fullListItemText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
  },
  fullListQtyText: {
    fontSize: 13,
    lineHeight: 21,
  },
  // Suggestion goal cards — same values as the old sheet's aiGoalCard styles.
  goalsBlock: {
    marginTop: spacing.md,
    gap: GOAL_GAP,
  },
  // Short in-chat guide above the goal cards — quiet caption + one line,
  // same typography language as the panel header kicker.
  guideBlock: {
    paddingHorizontal: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  guideTextBlock: {
    flex: 1,
    minWidth: 0,
  },
  guideToggle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideTitle: {
    ...textStyles.caption,
    textTransform: 'uppercase',
    letterSpacing: 2,
    fontWeight: '600',
    marginBottom: spacing.xs,
  },
  guideText: {
    fontSize: 13,
    lineHeight: 19,
  },
  goalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  goalIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  goalContent: {
    flex: 1,
    marginRight: 8,
  },
  goalTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 2,
  },
  goalSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  // Assistant answer card — values copied verbatim from the recipe chat
  // panel's answerCard/answerText (no overflow clipping).
  // Proposed list card (confirmable, "Apply to my list").
  proposalCard: {
    alignSelf: 'stretch',
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  proposalRow: {
    gap: 2,
  },
  proposalRowMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  proposalItemName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  proposalQtyBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 10,
  },
  proposalQtyText: {
    fontSize: 12,
    fontWeight: '600',
  },
  proposalActionBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: 10,
  },
  proposalActionText: {
    fontSize: 11,
    fontWeight: '700',
  },
  proposalReason: {
    fontSize: 12,
    lineHeight: 16,
  },
  proposalApplyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 14,
    gap: 8,
    marginTop: spacing.sm,
  },
  proposalApplyText: {
    fontSize: 15,
    fontWeight: '600',
  },
});

export default ShoppingChatPanel;
