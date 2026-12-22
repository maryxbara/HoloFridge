/**
 * S19 — one Holo topic chat (Fridge & food, Dieting, Meal plan, Activity,
 * Shopping, Budget, Family), in the chat v2 look (mockups `docs/mockups/chat`,
 * 9 Oct): header with the topic and its status line, the opening card with
 * Holo and two lines from the user's numbers, the product that needs them
 * first, TRY ASKING, then the transcript with the composer pinned under it and
 * the newest answer's follow-ups above the composer.
 *
 * Opening the screen makes no AI call: the status, the opening lines and the
 * highlight are deterministic templates from numbers the stores already hold.
 * The model is reached only when the user taps a suggested question or sends
 * text, and the request carries `topic` so the server narrows its context.
 *
 * Health data stays on the phone. On the Activity topic, the questions flagged
 * `onDevice` are answered here from the on-device activity cache with no
 * request; the header status shows the rounded values from that moment on.
 * No request carries activity.
 *
 * Each topic keeps its own history: the clock lists this topic's past chats,
 * and the main history reopens one here through the `conversationId` param.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FitText } from '@/components/ui/FitText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { RoundButton, useLux } from '@/components/lux/kit';
import { ScreenBackground } from '@/components/ui/ScreenBackground';
import { useTheme } from '@/hooks/useTheme';
import type { RootStackParamList } from '@/navigation/types';
import { layout as layoutTokens, spacing } from '@/theme';
import { chatService, type PlanBuildMode } from '@/services/chatService';
import type { ChatMessage } from '@/store/useChatStore';
import { renderLegacyChatCard } from '@/screens/holo/HoloScreen';
import { deriveQuickActions, useHoloQuickActionRunner, type HoloQuickAction } from '@/components/holo/HoloQuickActions';
import { ChatHistoryPanel } from '@/components/holo/ChatHistoryPanel';
import { chatV2Palette } from '@/components/holo/chatV2/palette';
import { ChatComposerV2 } from '@/components/holo/chatV2/ChatComposerV2';
import { FollowUpChips } from '@/components/holo/chatV2/FollowUpChips';
import { MessageBubbleV2 } from '@/components/holo/chatV2/MessageBubbleV2';
import { ExpiringHighlight, OpeningCard, TryAsking } from '@/components/holo/chatV2/TopicOpening';
import { holoAlert } from '@/store/useHoloPromptStore';
import { enrichForRecipeSearch } from '@/utils/productDetection';
import { useChatPhotoAttachment } from '@/features/holoChatPhoto/useChatPhotoAttachment';
import { useTopicFacts } from '@/holo/useTopicFacts';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useShoppingListStore } from '@/store/useShoppingListStore';
import { useActivityCache } from '@/health';
import {
  contextLine,
  onDeviceAnswer,
  openingLines,
  questionLabelKey,
  statusLine,
  suggestionKey,
  topicHoloImage,
  topicPayload,
  topicTitleKey,
  visibleQuestions,
  type ChatTopic,
  type TopicQuestion,
} from '@/holo/topics';

export { useTopicFacts } from '@/holo/useTopicFacts';

type Route = RouteProp<RootStackParamList, 'HoloTopicChat'>;

interface Turn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  pending?: boolean;
  /** Cards and quick actions the server attached to the answer. */
  metadata?: ChatMessage['metadata'];
  /** The suggested question a user turn was, so a resend asks the same thing. */
  suggestion?: string;
}

export const HoloTopicChatScreen: React.FC = () => {
  const lux = useLux();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const p = chatV2Palette(colors);
  const navigation = useNavigation<any>();
  const route = useRoute<Route>();
  const topic: ChatTopic = route.params.topic;
  const facts = useTopicFacts();

  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const photo = useChatPhotoAttachment();
  const [activityShared, setActivityShared] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const conversationId = useRef<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const requestedConversationId = route.params.conversationId;

  const loadConversation = useCallback(async (id: string): Promise<boolean> => {
    const restored = await chatService.fetchConversation(id);
    if (!restored) return false;
    conversationId.current = id;
    setTurns(
      restored.map((message) => ({
        id: message.id,
        role: message.role === 'user' ? 'user' : 'assistant',
        text: message.content,
        metadata: message.role === 'user' ? undefined : message.metadata,
      }))
    );
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: false }));
    return true;
  }, []);

  const startNewChat = useCallback(() => {
    conversationId.current = null;
    setTurns([]);
    setDraft('');
  }, []);

  useEffect(() => {
    if (!requestedConversationId) return;
    let cancelled = false;
    setRestoring(true);
    loadConversation(requestedConversationId)
      .catch(() => false)
      .then((opened) => {
        if (cancelled) return;
        setRestoring(false);
        if (!opened) holoAlert(t('holo.history.openFailedTitle'), t('holo.history.openFailedMessage'));
      });
    return () => {
      cancelled = true;
    };
    // `t` is left out on purpose: only a new id may reload the transcript.
  }, [requestedConversationId, loadConversation]);

  const handleHistoryOpen = useCallback(
    async (id: string) => {
      const opened = await loadConversation(id);
      if (opened) setShowHistory(false);
      return opened;
    },
    [loadConversation]
  );

  const handleHistoryNewChat = useCallback(() => {
    startNewChat();
    setShowHistory(false);
  }, [startNewChat]);

  const handleConversationDeleted = useCallback(
    (id: string) => {
      if (conversationId.current === id) startNewChat();
    },
    [startNewChat]
  );

  // The header line: the topic's status, or — on Activity, once a question
  // about today was answered on the phone — the rounded values.
  const status = topic === 'activity' && activityShared ? contextLine(topic, facts, { activityShared }) : statusLine(topic, facts);
  const opening = openingLines(topic, facts, { activityShared });
  const isPremium = useSubscriptionStore((s) => s.planId) === 'premium';
  const currentListId = useShoppingListStore((s) => s.currentListId);
  const activityToday = useActivityCache((s) => s.today);
  const questions = useMemo(() => visibleQuestions(topic, facts, { isPremium }), [topic, facts, isPremium]);
  const holoImage = topicHoloImage(topic);

  const send = useCallback(
    async (
      text: string,
      question: TopicQuestion | null,
      options?: {
        /** Set when the send answers the plan-mode question rather than being typed. */
        planMode?: PlanBuildMode;
        /**
         * Holo's line in place of echoing the request: the request is already in
         * the transcript, and what the user needs to see is that their choice
         * was taken.
         */
        holoPrelude?: string;
        /** The suggested question being repeated (a follow-up chip, a plan-mode resend). */
        suggestion?: string;
      }
    ) => {
      const typed = text.trim();
      // A photo waiting in the composer goes with this send; a button-driven
      // resend (plan mode) never takes it. With no text the photo is sent with
      // Holo's standing question, and the bubble shows only the picture.
      const attached = options?.planMode ? null : photo.attachment;
      const message = typed || (attached ? t('holoChatV2.photo.defaultQuestion') : '');
      if (!message || sending) return;
      const local = onDeviceAnswer(topic, question, activityToday);
      if (local) {
        const stamp = Date.now();
        setTurns((prev) => [
          ...prev,
          { id: `u_${stamp}`, role: 'user', text: typed },
          { id: `h_${stamp}`, role: 'assistant', text: t(local.key, local.params) },
        ]);
        setDraft('');
        setActivityShared(true);
        requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
        return;
      }
      const payload = topicPayload(topic);
      const suggestion = options?.suggestion ?? (question ? suggestionKey(topic, question) : undefined);
      const stamp = Date.now();
      const holoId = `h_${stamp}`;
      const prelude = options?.holoPrelude?.trim();
      const photoMeta = attached ? { image_uri: attached.uri } : undefined;
      const opening: Turn[] = prelude
        ? [{ id: `p_${stamp}`, role: 'assistant', text: prelude }]
        : [{ id: `u_${stamp}`, role: 'user', text: typed, metadata: photoMeta, suggestion }];
      setTurns((prev) => [...prev, ...opening, { id: holoId, role: 'assistant', text: '', pending: true }]);
      setDraft('');
      setSending(true);
      try {
        let uploaded: { path: string } | null = null;
        if (attached) {
          uploaded = await photo.upload();
          if (!uploaded) {
            // Told why already; the photo stays in the composer for a retry.
            setTurns((prev) => prev.filter((x) => x.id !== holoId && x.id !== `u_${stamp}`));
            setDraft(typed);
            return;
          }
          photo.clear();
        }
        const response = await chatService.sendMessage({
          message,
          conversationId: conversationId.current ?? undefined,
          screenContext: { screen: 'holo' },
          planMode: options?.planMode,
          photo: uploaded ?? undefined,
          suggestion,
          shoppingListId: currentListId ?? undefined,
          ...payload,
        });
        if (response.conversationId) conversationId.current = response.conversationId;
        const reply = response.assistantMessage?.content || response.message?.content || t('holoTopics.chat.no_reply');
        const metadata = photoMeta ? { ...response.assistantMessage?.metadata, ...photoMeta } : response.assistantMessage?.metadata;
        setTurns((prev) => prev.map((x) => (x.id === holoId ? { ...x, text: reply, metadata, pending: false } : x)));
      } catch {
        setTurns((prev) => prev.map((x) => (x.id === holoId ? { ...x, text: t('holoTopics.chat.failed'), pending: false } : x)));
      } finally {
        setSending(false);
        requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
      }
    },
    [activityToday, currentListId, photo, sending, t, topic]
  );

  const sendQuickReply = useCallback(
    (text: string, suggestion?: string) => send(text, null, suggestion ? { suggestion } : undefined),
    [send]
  );

  // Read by the plan-mode handler below, which the memoized bubbles hold on to
  // across renders: fresh state and the current `send` without a new closure.
  const turnsRef = useRef(turns);
  turnsRef.current = turns;
  const sendRef = useRef(send);
  sendRef.current = send;
  const sendingRef = useRef(sending);
  sendingRef.current = sending;

  /**
   * Build the plan the way the tapped card says. The request is the user's
   * last message before the question, so a user who kept talking while the
   * cards sat there still gets a plan for what they asked for. `false` puts the
   * cards back, which is what the card does when it is told its tap was not
   * acted on.
   */
  const planModeSelect = useCallback(
    async (choiceMessageId: string, mode: PlanBuildMode): Promise<boolean> => {
      if (sendingRef.current) return false;
      const transcript = turnsRef.current;
      const askedAt = transcript.findIndex((turn) => turn.id === choiceMessageId);
      if (askedAt < 0) return false;
      const request = transcript
        .slice(0, askedAt)
        .reverse()
        .find((turn) => turn.role === 'user' && turn.text.trim().length > 0);
      if (!request) return false;
      await sendRef.current(request.text, null, { planMode: mode, holoPrelude: t(`holo.planMode.building.${mode}`), suggestion: request.suggestion });
      return true;
    },
    [t]
  );
  const runQuickAction = useHoloQuickActionRunner({
    send: sendQuickReply,
    returnRoute: { route: 'HoloTopicChat', params: { topic } },
  });

  // The newest answer's follow-ups, shown once above the composer.
  const lastAnswer = [...turns].reverse().find((x) => x.role === 'assistant' && !x.pending);
  const followUps = useMemo<HoloQuickAction[]>(
    () => (lastAnswer ? deriveQuickActions({ message: { role: 'assistant', content: lastAnswer.text, metadata: lastAnswer.metadata }, scope: 'topic', isLast: true, t }) : []),
    [lastAnswer, t]
  );

  const legacyCard = useCallback(
    (message: Parameters<typeof renderLegacyChatCard>[0]) =>
      renderLegacyChatCard(message, { isLight: colors.scheme === 'light', holoTextColor: colors.text, onPlanModeSelect: planModeSelect }),
    [colors.scheme, colors.text, planModeSelect]
  );

  const cookWithFirst = useCallback(() => {
    const first = facts.expiringFirst;
    // This screen sits on the root stack; Recipes is a tab inside `Main`.
    if (first) navigation.popTo('Main', { screen: 'Recipes', params: { selectedItems: enrichForRecipeSearch([first.name]) } });
  }, [facts.expiringFirst, navigation]);

  if (showHistory) {
    return (
      <ChatHistoryPanel
        scope="topic"
        scopeId={topic}
        variant="v2"
        onOpen={handleHistoryOpen}
        onNewChat={handleHistoryNewChat}
        onBack={() => setShowHistory(false)}
        onDeleted={handleConversationDeleted}
      />
    );
  }

  const empty = turns.length === 0 && !restoring;

  return (
    <ScreenBackground>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <RoundButton icon="back" label={t('common.back')} onPress={() => navigation.goBack()} testID="topic-chat-back" />
          <View style={styles.headerText}>
            <Text style={[styles.headerEyebrow, { color: lux.tealSoft }]}>HOLO</Text>
            <FitText style={[styles.headerTitle, { color: lux.ink }]} numberOfLines={1} testID="topic-chat-title">
              {t(topicTitleKey(topic))}
            </FitText>
            {status ? (
              <FitText style={[styles.headerStatus, { color: lux.muted }]} numberOfLines={1} testID="topic-chat-status">
                {t(status.key, status.params)}
              </FitText>
            ) : null}
          </View>
          <RoundButton icon="clock" label={t('holo.history.title')} onPress={() => setShowHistory(true)} testID="topic-chat-history" />
        </View>

        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView ref={scrollRef} style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            {empty ? (
              <>
                <OpeningCard title={opening.title} subtitle={opening.subtitle} holoImage={holoImage} thinking={sending} />
                {topic === 'fridge' && facts.expiringFirst ? <ExpiringHighlight item={facts.expiringFirst} onCook={cookWithFirst} /> : null}
                <TryAsking questions={questions} labelFor={(q) => t(questionLabelKey(topic, q))} onAsk={(q) => send(t(questionLabelKey(topic, q)), q)} />
              </>
            ) : null}

            {turns.map((turn) => (
              <MessageBubbleV2
                key={turn.id}
                message={{ id: turn.id, role: turn.role, content: turn.text, metadata: turn.metadata, pending: turn.pending }}
                onQuickAction={runQuickAction}
                onSend={sendQuickReply}
                renderLegacyCard={legacyCard}
                holoImage={holoImage}
              />
            ))}

            {restoring ? (
              <MessageBubbleV2 message={{ id: 'restoring', role: 'assistant', content: '', pending: true }} holoImage={holoImage} testID="topic-chat-restoring" />
            ) : null}
          </ScrollView>

          <View style={styles.footer}>
            {followUps.length > 0 && !sending ? (
              <FollowUpChips chips={followUps.map((a) => ({ id: a.id, label: a.label }))} onPress={(chip) => {
                const action = followUps.find((a) => a.id === chip.id);
                if (action) void runQuickAction(action);
              }} />
            ) : null}
            <ChatComposerV2
              value={draft}
              onChangeText={setDraft}
              onSend={() => send(draft, null)}
              placeholder={t(`holoChatV2.composer.${topic}`)}
              isSending={sending}
              sendDisabled={sending || (draft.trim().length === 0 && !photo.attachment)}
              onCameraPress={photo.pick}
              attachment={photo.attachment ? { uri: photo.attachment.uri, onRemove: photo.clear } : null}
              testID="topic-chat"
            />
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ScreenBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  // F2 (17 Nov): round back, "HOLO" over the topic, centred; history on the right.
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: spacing.md },
  headerText: { flex: 1, minWidth: 0, alignItems: 'center', marginHorizontal: spacing.sm },
  headerEyebrow: { fontSize: 11, letterSpacing: 2.5, fontWeight: '600' },
  headerTitle: { fontSize: 17, fontWeight: '600', lineHeight: 22, marginTop: 2, textAlign: 'center' },
  headerStatus: { fontSize: 12, lineHeight: 16, marginTop: 1, textAlign: 'center' },
  content: { paddingHorizontal: layoutTokens.screenPaddingLarge, paddingTop: spacing.sm, paddingBottom: spacing.base },
  footer: { paddingHorizontal: layoutTokens.screenPaddingLarge, paddingBottom: spacing.sm },
});
